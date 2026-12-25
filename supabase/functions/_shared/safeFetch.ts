// Outbound requests to addresses an administrator typed in: only public
// http(s) hosts on standard ports, re-checked on every redirect, and loaded
// over a connection pinned to the validated IP.
type Resolver = (host: string) => Promise<string[]>;

export class UnsafeUrlError extends Error {}

const INTERNAL_NAME = /(^|\.)(localhost|local|localdomain|internal|intranet|corp|home|lan|test|invalid|example)$/i;

export function isPrivateIPv4(ip: string): boolean {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = p;
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113);
}

export function isPrivateIPv6(ip: string): boolean {
  const v = ip.toLowerCase();
  return v.startsWith("::") || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith("ff") ||
    v.startsWith("64:ff9b:") || v.startsWith("2001:db8:") || v.startsWith("2002:");
}

const defaultResolver: Resolver = async (host) => {
  // deno-lint-ignore no-explicit-any
  const deno = (globalThis as any).Deno;
  const out: string[] = [];
  for (const type of ["A", "AAAA"]) {
    try { out.push(...(await deno.resolveDns(host, type))); } catch { /* no record of this type */ }
  }
  return out;
};

export interface PublicTarget { url: URL; address: string }

/** Validates the address and returns the exact IP the request must connect to. */
export async function resolvePublicTarget(raw: string, resolve: Resolver = defaultResolver): Promise<PublicTarget> {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw new UnsafeUrlError("invalid_url"); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new UnsafeUrlError("protocol_not_allowed");
  if (u.username || u.password) throw new UnsafeUrlError("credentials_not_allowed");
  if (u.port && u.port !== "80" && u.port !== "443") throw new UnsafeUrlError("port_not_allowed");
  const host = u.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (host.includes(":")) {
    if (isPrivateIPv6(host)) throw new UnsafeUrlError("address_not_public");
    return { url: u, address: host };
  }
  if (/^\d+(\.\d+){3}$/.test(host)) {
    if (isPrivateIPv4(host)) throw new UnsafeUrlError("address_not_public");
    return { url: u, address: host };
  }
  if (!host.includes(".") || INTERNAL_NAME.test(host)) throw new UnsafeUrlError("host_not_public");
  const ips = await resolve(host);
  if (ips.length === 0) throw new UnsafeUrlError("host_not_resolved");
  for (const ip of ips) {
    if (ip.includes(":") ? isPrivateIPv6(ip) : isPrivateIPv4(ip)) throw new UnsafeUrlError("address_not_public");
  }
  return { url: u, address: ips.find((ip) => !ip.includes(":")) ?? ips[0] };
}

export async function assertPublicUrl(raw: string, resolve: Resolver = defaultResolver): Promise<URL> {
  return (await resolvePublicTarget(raw, resolve)).url;
}

const MAX_RESPONSE_BYTES = 3_000_000;
const TIMEOUT_MS = 10_000;

/** Opens the connection; receives the already validated IP, never the host name. */
export type Connector = (address: string, port: number, tlsHost: string | null) => Promise<{
  write(p: Uint8Array): Promise<number>;
  read(p: Uint8Array): Promise<number | null>;
  close(): void;
}>;

const defaultConnector: Connector = async (address, port, tlsHost) => {
  // deno-lint-ignore no-explicit-any
  const deno = (globalThis as any).Deno;
  const tcp = await deno.connect({ hostname: address, port });
  return tlsHost ? await deno.startTls(tcp, { hostname: tlsHost }) : tcp;
};

function indexOf(buf: Uint8Array, seq: number[], from = 0): number {
  outer: for (let i = from; i <= buf.length - seq.length; i++) {
    for (let j = 0; j < seq.length; j++) if (buf[i + j] !== seq[j]) continue outer;
    return i;
  }
  return -1;
}

function dechunk(body: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [];
  let pos = 0;
  while (pos < body.length) {
    const eol = indexOf(body, [13, 10], pos);
    if (eol < 0) break;
    const size = parseInt(new TextDecoder().decode(body.subarray(pos, eol)).split(";")[0].trim(), 16);
    if (!Number.isFinite(size) || size <= 0) break;
    parts.push(body.subarray(eol + 2, eol + 2 + size));
    pos = eol + 2 + size + 2;
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** Turns a raw HTTP/1.1 reply into a Response. */
export function parseHttpResponse(raw: Uint8Array): Response {
  const split = indexOf(raw, [13, 10, 13, 10]);
  if (split < 0) throw new UnsafeUrlError("bad_response");
  const lines = new TextDecoder().decode(raw.subarray(0, split)).split("\r\n");
  const status = Number(lines[0].split(" ")[1]);
  if (!Number.isInteger(status) || status < 200 || status > 599) throw new UnsafeUrlError("bad_response");
  const headers = new Headers();
  for (const line of lines.slice(1)) {
    const i = line.indexOf(":");
    if (i > 0) { try { headers.append(line.slice(0, i).trim(), line.slice(i + 1).trim()); } catch { /* skip malformed header */ } }
  }
  let body = raw.subarray(split + 4);
  if ((headers.get("transfer-encoding") ?? "").toLowerCase().includes("chunked")) body = dechunk(body);
  headers.delete("transfer-encoding");
  headers.delete("content-length");
  const empty = status === 204 || status === 205 || status === 304;
  return new Response(empty ? null : (body as unknown as BodyInit), { status, headers });
}

/** One GET over a connection opened to the validated IP, so a second DNS answer cannot redirect it. */
async function pinnedGet(target: PublicTarget, init: RequestInit, connect: Connector): Promise<Response> {
  const { url, address } = target;
  const https = url.protocol === "https:";
  const port = url.port ? Number(url.port) : https ? 443 : 80;
  const conn = await connect(address, port, https ? url.hostname : null);
  const timer = setTimeout(() => { try { conn.close(); } catch { /* already closed */ } }, TIMEOUT_MS);
  try {
    const headers = new Headers(init.headers ?? {});
    headers.set("Host", url.host);
    headers.set("Accept-Encoding", "identity");
    headers.set("Connection", "close");
    let head = `GET ${url.pathname}${url.search} HTTP/1.1\r\n`;
    headers.forEach((v, k) => { head += `${k}: ${v.replace(/[\r\n]/g, " ")}\r\n`; });
    const out = new TextEncoder().encode(head + "\r\n");
    for (let sent = 0; sent < out.length;) sent += await conn.write(out.subarray(sent));
    const chunks: Uint8Array[] = [];
    let total = 0;
    const buf = new Uint8Array(32_768);
    while (total < MAX_RESPONSE_BYTES) {
      let n: number | null;
      try { n = await conn.read(buf); } catch { break; }
      if (n === null || n === 0) break;
      chunks.push(buf.slice(0, n));
      total += n;
    }
    const raw = new Uint8Array(total);
    let o = 0;
    for (const c of chunks) { raw.set(c, o); o += c.length; }
    return parseHttpResponse(raw);
  } finally {
    clearTimeout(timer);
    try { conn.close(); } catch { /* already closed */ }
  }
}

export interface SafeFetchOptions { maxRedirects?: number; resolve?: Resolver; connect?: Connector }

/**
 * GET that refuses internal addresses, including after redirects. Each hop
 * connects to the IP that was just validated instead of resolving the name a
 * second time, so the address cannot change between the check and the load.
 */
export async function safeFetch(raw: string, init: RequestInit = {}, options: SafeFetchOptions = {}): Promise<Response> {
  const { maxRedirects = 3, resolve = defaultResolver, connect = defaultConnector } = options;
  let current = raw;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const target = await resolvePublicTarget(current, resolve);
    const res = await pinnedGet(target, init, connect);
    const location = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!location) {
      // Keep the final URL for adapters that resolve relative job links after redirects.
      Object.defineProperty(res, "url", { value: target.url.href });
      return res;
    }
    current = new URL(location, target.url).toString();
  }
  throw new UnsafeUrlError("too_many_redirects");
}

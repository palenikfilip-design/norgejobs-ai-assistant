// Outbound requests to addresses an administrator typed in: only public
// http(s) hosts on standard ports, re-checked on every redirect.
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

export async function assertPublicUrl(raw: string, resolve: Resolver = defaultResolver): Promise<URL> {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw new UnsafeUrlError("invalid_url"); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new UnsafeUrlError("protocol_not_allowed");
  if (u.username || u.password) throw new UnsafeUrlError("credentials_not_allowed");
  if (u.port && u.port !== "80" && u.port !== "443") throw new UnsafeUrlError("port_not_allowed");
  const host = u.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (host.includes(":")) {
    if (isPrivateIPv6(host)) throw new UnsafeUrlError("address_not_public");
    return u;
  }
  if (/^\d+(\.\d+){3}$/.test(host)) {
    if (isPrivateIPv4(host)) throw new UnsafeUrlError("address_not_public");
    return u;
  }
  if (!host.includes(".") || INTERNAL_NAME.test(host)) throw new UnsafeUrlError("host_not_public");
  const ips = await resolve(host);
  if (ips.length === 0) throw new UnsafeUrlError("host_not_resolved");
  for (const ip of ips) {
    if (ip.includes(":") ? isPrivateIPv6(ip) : isPrivateIPv4(ip)) throw new UnsafeUrlError("address_not_public");
  }
  return u;
}

/** fetch() that refuses internal addresses, including after redirects. */
export async function safeFetch(raw: string, init: RequestInit = {}, maxRedirects = 3): Promise<Response> {
  let current = raw;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const u = await assertPublicUrl(current);
    const res = await fetch(u, { ...init, redirect: "manual", signal: AbortSignal.timeout(10_000) });
    const location = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!location) return res;
    await res.body?.cancel();
    current = new URL(location, u).toString();
  }
  throw new UnsafeUrlError("too_many_redirects");
}

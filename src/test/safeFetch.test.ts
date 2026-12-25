import { describe, expect, it } from "vitest";
import { assertPublicUrl, parseHttpResponse, safeFetch, type Connector } from "../../supabase/functions/_shared/safeFetch";

const publicDns = async () => ["93.184.216.34"];

describe("source detection only reaches public addresses", () => {
  it("accepts an ordinary public https address", async () => {
    await expect(assertPublicUrl("https://careers.example-hotel.at/jobs", publicDns)).resolves.toBeInstanceOf(URL);
  });
  it.each([
    "http://127.0.0.1/", "http://localhost/", "http://2130706433/", "http://0x7f.0.0.1/",
    "http://10.0.0.5/", "http://172.16.4.1/", "http://192.168.1.1/", "http://169.254.169.254/latest/meta-data/",
    "http://100.64.0.1/", "http://[::1]/", "http://[fd00::1]/", "http://[fe80::1]/", "http://[::ffff:127.0.0.1]/",
    "http://metadata.google.internal/", "http://intranet/", "http://db.internal/",
  ])("rejects internal address %s", async (url) => {
    await expect(assertPublicUrl(url, publicDns)).rejects.toThrow();
  });
  it.each(["file:///etc/passwd", "ftp://example.org/", "gopher://example.org/", "not a url"])("rejects non-web address %s", async (url) => {
    await expect(assertPublicUrl(url, publicDns)).rejects.toThrow();
  });
  it("rejects credentials and unusual ports", async () => {
    await expect(assertPublicUrl("https://user:pass@example.org/", publicDns)).rejects.toThrow("credentials_not_allowed");
    await expect(assertPublicUrl("http://example.org:5432/", publicDns)).rejects.toThrow("port_not_allowed");
  });
  it("rejects a public-looking name that resolves to an internal address", async () => {
    await expect(assertPublicUrl("https://rebind.attacker.org/", async () => ["93.184.216.34", "10.0.0.7"])).rejects.toThrow("address_not_public");
    await expect(assertPublicUrl("https://v6.attacker.org/", async () => ["fd12:3456::1"])).rejects.toThrow("address_not_public");
  });
  it("rejects a name that does not resolve", async () => {
    await expect(assertPublicUrl("https://nowhere.attacker.org/", async () => [])).rejects.toThrow("host_not_resolved");
  });
});

const enc = (t: string) => new TextEncoder().encode(t);

/** A fake server: records where each connection went and replies with canned text. */
function fakeNetwork(replies: string[]) {
  const connections: Array<{ address: string; port: number; tlsHost: string | null; request: string }> = [];
  const connect: Connector = async (address, port, tlsHost) => {
    const entry = { address, port, tlsHost, request: "" };
    connections.push(entry);
    let reply: Uint8Array | null = enc(replies.shift() ?? "HTTP/1.1 200 OK\r\n\r\n");
    return {
      write: async (p) => { entry.request += new TextDecoder().decode(p); return p.length; },
      read: async (p) => { if (!reply) return null; p.set(reply); const n = reply.length; reply = null; return n; },
      close: () => {},
    };
  };
  return { connections, connect };
}

describe("the page is loaded from the address that was checked", () => {
  it("connects to the validated IP even when the name later resolves elsewhere", async () => {
    let lookups = 0;
    // First answer is public (passes the check); every later answer is internal.
    const rebinding = async () => (lookups++ === 0 ? ["93.184.216.34"] : ["127.0.0.1"]);
    const net = fakeNetwork(["HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n\r\n<a href='https://jobs.lever.co/acme'>"]);
    const res = await safeFetch("https://rebind.attacker.org/careers?x=1", {}, { resolve: rebinding, connect: net.connect });
    expect(await res.text()).toContain("jobs.lever.co/acme");
    expect(lookups).toBe(1);
    expect(net.connections).toHaveLength(1);
    expect(net.connections[0]).toMatchObject({ address: "93.184.216.34", port: 443, tlsHost: "rebind.attacker.org" });
    expect(net.connections[0].request).toMatch(/^GET \/careers\?x=1 HTTP\/1\.1\r\n/);
    expect(net.connections[0].request.toLowerCase()).toContain("host: rebind.attacker.org\r\n");
  });
  it("re-checks a redirect and refuses one that points inside", async () => {
    const net = fakeNetwork(["HTTP/1.1 302 Found\r\nLocation: http://169.254.169.254/latest/meta-data/\r\n\r\n"]);
    await expect(safeFetch("http://example.org/", {}, { resolve: async () => ["93.184.216.34"], connect: net.connect }))
      .rejects.toThrow("address_not_public");
    expect(net.connections).toHaveLength(1);
  });
  it("refuses a redirect whose name resolves to an internal address", async () => {
    const answers: Record<string, string[]> = { "example.org": ["93.184.216.34"], "inside.attacker.org": ["10.0.0.7"] };
    const net = fakeNetwork(["HTTP/1.1 301 Moved\r\nLocation: https://inside.attacker.org/\r\n\r\n"]);
    await expect(safeFetch("http://example.org/", {}, { resolve: async (h) => answers[h] ?? [], connect: net.connect }))
      .rejects.toThrow("address_not_public");
    expect(net.connections.map((c) => c.address)).toEqual(["93.184.216.34"]);
  });
  it("stops after too many redirects", async () => {
    const hop = "HTTP/1.1 302 Found\r\nLocation: /again\r\n\r\n";
    const net = fakeNetwork([hop, hop, hop, hop, hop]);
    await expect(safeFetch("http://example.org/", {}, { resolve: async () => ["93.184.216.34"], connect: net.connect }))
      .rejects.toThrow("too_many_redirects");
    expect(net.connections).toHaveLength(4);
  });
  it("reads a chunked reply", async () => {
    const res = parseHttpResponse(enc("HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n5\r\nhello\r\n6\r\n world\r\n0\r\n\r\n"));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("hello world");
  });
});

describe("ingestion resolves links using the final public address", () => {
  it("preserves the final address after a legitimate redirect", async () => {
    const net = fakeNetwork(["HTTP/1.1 302 Found\r\nLocation: https://careers.hotel.at/jobs\r\n\r\n", "HTTP/1.1 200 OK\r\n\r\n<rss/>"]);
    const res = await safeFetch("https://hotel.at/old", {}, { resolve: publicDns, connect: net.connect });
    expect(res.url).toBe("https://careers.hotel.at/jobs");
    expect(await res.text()).toBe("<rss/>");
    expect(net.connections).toHaveLength(2);
  });
  it("rejects redirects to non-web protocols before connecting again", async () => {
    const net = fakeNetwork(["HTTP/1.1 302 Found\r\nLocation: file:///etc/passwd\r\n\r\n"]);
    await expect(safeFetch("https://hotel.at/jobs", {}, { resolve: publicDns, connect: net.connect })).rejects.toThrow("protocol_not_allowed");
    expect(net.connections).toHaveLength(1);
  });
});

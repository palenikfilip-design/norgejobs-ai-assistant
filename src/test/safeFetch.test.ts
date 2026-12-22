import { describe, expect, it } from "vitest";
import { assertPublicUrl } from "../../supabase/functions/_shared/safeFetch";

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

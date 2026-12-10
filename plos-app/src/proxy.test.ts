import { afterEach, describe, expect, it, vi } from "vitest";

async function cspWith(supabaseUrl: string | undefined) {
  vi.resetModules();
  if (supabaseUrl) vi.stubEnv("SUPABASE_URL", supabaseUrl);
  const { contentSecurityPolicy } = await import("./proxy");
  return contentSecurityPolicy("n0nce", true);
}

afterEach(() => vi.unstubAllEnvs());

describe("content security policy (ARCHITECTURE §7.4)", () => {
  it("lets the browser reach only the Storage origin for signed image uploads", async () => {
    const csp = await cspWith("https://abc.supabase.co/some/path");
    expect(csp).toContain("connect-src 'self' https://abc.supabase.co;");
    expect(csp).toContain("img-src 'self' data: blob: https://abc.supabase.co;");
  });

  it("stays same-origin when Storage isn't set up", async () => {
    const csp = await cspWith(undefined);
    expect(csp).toContain("connect-src 'self';");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("script-src 'self' 'nonce-n0nce' 'strict-dynamic'");
  });
});

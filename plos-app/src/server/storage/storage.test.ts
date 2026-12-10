import { afterEach, describe, expect, it, vi } from "vitest";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0];

async function inspectWith(headers: Record<string, string>, status = 206) {
  vi.resetModules();
  vi.stubEnv("SUPABASE_URL", "https://storage.example.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "unit-test-key");
  vi.stubEnv("STORAGE_BUCKET", "plos");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(new Uint8Array(PNG), { status, headers })),
  );
  const { inspectImage } = await import("./index");
  return inspectImage("u1/vision/abc");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("inspectImage size check (API §4: images ≤ 5 MB)", () => {
  it("accepts a small image and reads its type from the bytes", async () => {
    expect(await inspectWith({ "content-range": "bytes 0-15/2048" })).toBe("image/png");
  });

  it("refuses a stored object over 5 MB, whatever size was declared when signing", async () => {
    const over = 5 * 1024 * 1024 + 1;
    expect(await inspectWith({ "content-range": `bytes 0-15/${over}` })).toBe("too_large");
    // Storage ignored the range and sent the whole object.
    expect(await inspectWith({ "content-length": String(over) }, 200)).toBe("too_large");
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0];

function configure() {
  vi.resetModules();
  vi.stubEnv("SUPABASE_URL", "https://storage.example.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "unit-test-key");
  vi.stubEnv("STORAGE_BUCKET", "plos");
}

async function inspectWith(headers: Record<string, string>, status = 206) {
  configure();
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

describe("inspectFile (attachments)", () => {
  async function inspect(body: string, headers: Record<string, string>, status = 206) {
    configure();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(body, { status, headers })),
    );
    const { inspectFile } = await import("./index");
    return inspectFile("u1/files/abc");
  }

  it("reads the type and the stored size of a PDF", async () => {
    expect(await inspect("%PDF-1.7", { "content-range": "bytes 0-11/9000" })).toEqual({
      type: "application/pdf",
      sizeBytes: 9000,
    });
  });

  it("doesn't take the length of a ranged reply for the file's size", async () => {
    expect(await inspect("%PDF-1.7", { "content-length": "12" })).toEqual({
      type: "application/pdf",
      sizeBytes: null,
    });
  });
});

describe("listFiles", () => {
  async function list(entries: unknown, status = 200) {
    configure();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(entries), { status })),
    );
    const { listFiles } = await import("./index");
    return listFiles("u1/files");
  }

  it("dates a file by its latest change, and not at all without a creation date", async () => {
    const created_at = "2027-01-01T00:00:00.000Z";
    const updated_at = "2027-01-02T00:00:00.000Z";
    expect(
      await list([
        { name: "a", id: "1", created_at },
        { name: "b", id: "2", created_at, updated_at },
        { name: "c", id: "3", updated_at },
      ]),
    ).toEqual([
      { path: "u1/files/a", changedAt: Date.parse(created_at) },
      { path: "u1/files/b", changedAt: Date.parse(updated_at) },
      { path: "u1/files/c", changedAt: null },
    ]);
  });

  it("answers null, not a partial list, when Storage fails", async () => {
    expect(await list({}, 500)).toBeNull();
    expect(await list({ error: "unexpected" })).toBeNull();
  });
});

describe("downloadFile (text of attached files)", () => {
  async function download(response: () => Response) {
    configure();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => response()),
    );
    const { downloadFile } = await import("./index");
    return downloadFile("u1/files/abc", 8);
  }

  it("gives the bytes, and nothing for a missing or too large object", async () => {
    expect(await download(() => new Response("12345678"))).toHaveLength(8);
    expect(await download(() => new Response("123456789"))).toBeNull();
    expect(await download(() => new Response("{}", { status: 404 }))).toBeNull();
    await expect(download(() => new Response("{}", { status: 500 }))).rejects.toMatchObject({
      code: "STORAGE_FAILED",
    });
  });
});

describe("removeFolder (account deletion)", () => {
  /** A tiny Storage: lists the direct children of a prefix, deletes by exact path. */
  function fakeStorage(files: Set<string>, listStatus = 200) {
    configure();
    const deleted: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body)) as {
          prefix: string;
          prefixes: string[];
          limit: number;
          offset: number;
        };
        if (init.method === "DELETE") {
          deleted.push(...body.prefixes);
          return new Response("[]");
        }
        if (listStatus !== 200) return new Response("{}", { status: listStatus });
        expect(url).toBe("https://storage.example.test/storage/v1/object/list/plos");
        const children = new Map<string, string | null>();
        for (const file of files) {
          if (!file.startsWith(`${body.prefix}/`)) continue;
          const [name, ...rest] = file.slice(body.prefix.length + 1).split("/");
          children.set(name!, rest.length > 0 ? null : `id-${file}`);
        }
        const page = [...children].slice(body.offset, body.offset + body.limit);
        return new Response(JSON.stringify(page.map(([name, id]) => ({ name, id }))));
      }),
    );
    return deleted;
  }

  it("deletes every object under the prefix, across subfolders and pages, and nothing else", async () => {
    const mine = Array.from({ length: 130 }, (_, i) => `u1/vision/v${i}`).concat("u1/other/x");
    const deleted = fakeStorage(new Set([...mine, "u10/vision/theirs", "u2/vision/theirs"]));
    const { removeFolder } = await import("./index");
    expect(await removeFolder("u1")).toBe(true);
    expect(deleted.sort()).toEqual(mine.sort());
  });

  it("never throws when Storage fails, and says something may be left", async () => {
    const deleted = fakeStorage(new Set(["u1/vision/a"]), 500);
    const { removeFolder } = await import("./index");
    await expect(removeFolder("u1")).resolves.toBe(false);
    expect(deleted).toEqual([]);
  });
});

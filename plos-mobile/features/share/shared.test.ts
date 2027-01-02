import { describe, expect, it } from "vitest";
import { encodeFileUri, isInFolder } from "~/lib/store/temp-paths";
import { createShareQueue } from "./queue";
import { capturedText, isCsv, sortShared } from "./shared";

describe("sharing into PLOS (FR-MOB-11)", () => {
  it("captures shared text as it is, adding the page title to a bare link", () => {
    expect(capturedText({ text: "  Call the bank about the loan " })).toBe(
      "Call the bank about the loan",
    );
    expect(
      capturedText({ text: "https://example.test/a", meta: { title: "A made-up article" } }),
    ).toBe("A made-up article\nhttps://example.test/a");
    expect(
      capturedText({
        text: "A made-up article https://example.test/a",
        meta: { title: "A made-up article" },
      }),
    ).toBe("A made-up article https://example.test/a");
    expect(capturedText({ webUrl: "https://example.test/b" })).toBe("https://example.test/b");
    expect(capturedText({})).toBe("");
  });

  it("recognises CSV files by type or name", () => {
    expect(isCsv({ mimeType: "text/csv", fileName: "export" })).toBe(true);
    expect(isCsv({ mimeType: "text/comma-separated-values" })).toBe(true);
    expect(isCsv({ mimeType: "application/octet-stream", fileName: "Spending.CSV" })).toBe(true);
    expect(isCsv({ mimeType: "text/plain", fileName: "notes.txt" })).toBe(false);
  });
});

const shared = (name: string, mimeType: string, size: number | null = 1000) => ({
  uri: `file:///cache/${name}`,
  name,
  mimeType,
  size,
});

describe("sorting what was shared (FR-MOB-11)", () => {
  const csv = shared("spend.csv", "text/comma-separated-values");
  const photo = shared("Screenshot.png", "image/png");
  const pdf = shared("Made-up lease.pdf", "application/pdf");

  it("sends text to Capture, and nothing at all nowhere", () => {
    expect(sortShared({ text: "Call the bank" }, [])).toEqual({
      kind: "text",
      text: "Call the bank",
    });
    expect(sortShared({}, [])).toBeNull();
  });

  it("opens the import for a CSV, as before", () => {
    expect(sortShared({}, [csv])).toEqual({ kind: "csv", file: csv });
    expect(sortShared({}, [shared("spend.csv", "text/csv", null)])).toMatchObject({ kind: "csv" });
  });

  it("puts a picture, a PDF or several files into one capture, names kept", () => {
    expect(sortShared({}, [photo])).toMatchObject({
      kind: "files",
      files: [{ name: "Screenshot.png", type: "image/png" }],
      refused: [],
    });
    expect(sortShared({}, [pdf])).toMatchObject({ files: [{ name: "Made-up lease.pdf" }] });
    const three = ["a.jpg", "b.jpg", "c.jpg"].map((name) => shared(name, "image/jpeg"));
    expect(sortShared({}, three)).toMatchObject({ kind: "files", files: { length: 3 } });
  });

  it("captures the pictures of a mixed share and says why the CSV was left", () => {
    expect(sortShared({}, [csv, photo])).toMatchObject({
      kind: "files",
      files: [{ name: "Screenshot.png" }],
      refused: [
        { name: "spend.csv", reason: "CSV files are imported on their own. Share it by itself." },
      ],
    });
  });

  it("refuses what it can't take, with the reason", () => {
    expect(sortShared({}, [shared("p.heic", "image/heic")])).toEqual({
      kind: "refused",
      message: "Use a JPEG, PNG or WebP picture, or a PDF.",
    });
    expect(sortShared({}, [shared("big.pdf", "application/pdf", 11 * 1024 * 1024)])).toEqual({
      kind: "refused",
      message: "Use a PDF of 10 MB or less.",
    });
    expect(sortShared({}, [shared("notes.txt", "text/markdown")])).toEqual({
      kind: "refused",
      message: "PLOS imports CSV files. Share text or a link to capture it.",
    });
  });
});

describe("the addresses of temporary copies", () => {
  it("escapes the characters a file name may hold", () => {
    expect(encodeFileUri("file:///data/cache/My bill #2 50%.pdf")).toBe(
      "file:///data/cache/My%20bill%20%232%2050%25.pdf",
    );
    expect(encodeFileUri("content://provider/doc/1%3A2")).toBe("content://provider/doc/1%3A2");
  });

  it("calls only what's inside the cache a copy, never an original", () => {
    const cache = "file:///data/app/cache";
    expect(isInFolder("file:///data/app/cache/shared/a", `${cache}/`)).toBe(true);
    expect(isInFolder("file:///data/app/cache/a.jpg", cache)).toBe(true);
    expect(isInFolder("file:///storage/emulated/0/DCIM/a.jpg", cache)).toBe(false);
    expect(isInFolder("file:///data/app/cache/../files/db", cache)).toBe(false);
    expect(isInFolder("file:///data/app/cache-other/a", cache)).toBe(false);
    expect(isInFolder("content://media/external/images/1", cache)).toBe(false);
  });
});

describe("shares wait their turn", () => {
  it("keeps them in order and tells the reader", () => {
    const queue = createShareQueue<string>();
    let told = 0;
    queue.subscribe(() => told++);
    queue.add("first");
    queue.add("second");
    expect(queue.get()).toEqual(["first", "second"]);
    queue.next();
    expect(queue.get()).toEqual(["second"]);
    expect(told).toBe(3);
  });
});

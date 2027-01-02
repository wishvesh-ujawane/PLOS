import { describe, expect, it } from "vitest";
import { attachmentProblem, MAX_IMAGE_BYTES, MAX_PDF_BYTES } from "@/lib/validations/attachment";
import { ApiError, type ApiClient } from "~/lib/api/client";
import { checkFiles, fileName, fileType, sizeText, type CaptureFile } from "./files";
import { deleteMessage } from "./long-note";
import { attachmentSchema, fileUrlSchema, inboxItemSchema } from "./schemas";
import { uploadAttachment } from "./upload";
import { convertBlocked } from "./waiting";

const photo: CaptureFile = {
  uri: "file:///cache/shared/a",
  name: "Made-up receipt.jpg",
  type: "image/jpeg",
  size: 2048,
};

const picked = (name: string, mimeType: string | null, size: number | null = 1000) => ({
  uri: `file:///cache/${name}`,
  name,
  mimeType,
  size,
});

describe("what can be uploaded (FR-ATT-01..02)", () => {
  it("takes JPEG, PNG, WebP and PDF within their limits", () => {
    const { files, refused } = checkFiles(
      [
        picked("a.jpg", "image/jpeg", MAX_IMAGE_BYTES),
        picked("b.png", "image/png"),
        picked("c.webp", "image/webp"),
        picked("d.pdf", "application/pdf", MAX_PDF_BYTES),
      ],
      0,
    );
    expect(files.map((f) => f.name)).toEqual(["a.jpg", "b.png", "c.webp", "d.pdf"]);
    expect(refused).toEqual([]);
  });

  it("refuses with the reason before anything is sent", () => {
    const { files, refused } = checkFiles(
      [
        picked("big.jpg", "image/jpeg", MAX_IMAGE_BYTES + 1),
        picked("big.pdf", "application/pdf", MAX_PDF_BYTES + 1),
        picked("phone.heic", "image/heic"),
        picked("clip.mp4", "video/mp4"),
        picked("gone.pdf", "application/pdf", null),
        picked("empty.png", "image/png", 0),
      ],
      0,
    );
    expect(files).toEqual([]);
    expect(refused.map((r) => r.reason)).toEqual([
      "Use a picture of 5 MB or less.",
      "Use a PDF of 10 MB or less.",
      "Use a JPEG, PNG or WebP picture, or a PDF.",
      "Use a JPEG, PNG or WebP picture, or a PDF.",
      "PLOS couldn't read this file. Try choosing it with Add file.",
      "This file is empty.",
    ]);
    expect(refused[2]?.reason).toBe(attachmentProblem("image/heic", 1)?.message);
  });

  it("keeps at most 10 files on an item, and one of two that arrived as one", () => {
    const many = Array.from({ length: 4 }, (_, i) => picked(`${i}.jpg`, "image/jpeg"));
    const full = checkFiles(many, 8);
    expect(full.files).toHaveLength(2);
    expect(full.refused[0]?.reason).toBe("An item can hold 10 files.");

    const twice = checkFiles([picked("x.jpg", "image/jpeg"), picked("x.jpg", "image/jpeg")], 0);
    expect(twice.files).toHaveLength(1);
    expect(twice.refused[0]?.reason).toContain("only one arrived");
  });

  it("names and types files that arrive without them", () => {
    expect(fileType(null, "Scan.PDF")).toBe("application/pdf");
    expect(fileType("application/octet-stream", "p.jpeg")).toBe("image/jpeg");
    expect(fileType("IMAGE/PNG", "whatever")).toBe("image/png");
    expect(fileName(null, "application/pdf")).toBe("Document.pdf");
    expect(fileName("  ", "image/png")).toBe("Picture");
    const long = fileName(`${"a".repeat(300)}.pdf`, "application/pdf");
    expect(long).toHaveLength(200);
    expect(long.endsWith(".pdf")).toBe(true);
    expect(sizeText(2048)).toBe("2 KB");
    expect(sizeText(2.5 * 1024 * 1024)).toBe("2.5 MB");
  });
});

interface Sent {
  path: string;
  body?: unknown;
  idempotencyKey?: string | undefined;
}

/** A client that records the steps and fails the one it's told to. */
function fakeApi(
  fail: { step?: "item" | "sign" | "put" | "attach"; error?: unknown } = {},
  attached: { id: string; name: string; sizeBytes: number }[] = [],
) {
  const sent: Sent[] = [];
  const broken = fail.error ?? new ApiError("NETWORK", "You're offline.", 0);
  const api = {
    async request(path: string, options: { body?: unknown; idempotencyKey?: string }) {
      sent.push({ path, body: options.body, idempotencyKey: options.idempotencyKey });
      const step = path.startsWith("/api/inbox/")
        ? "item"
        : path === "/api/uploads/sign"
          ? "sign"
          : "attach";
      if (fail.step === step) throw broken;
      if (step === "item")
        return { data: { attachments: attached.map((a) => ({ ...a, contentType: "x" })) } };
      if (step === "sign")
        return { data: { uploadUrl: "https://files.example.test/put", path: "u1/files/f1" } };
      return { data: { id: "att-new" } };
    },
    async upload(url: string, _file: Blob, contentType: string) {
      sent.push({ path: url, body: contentType });
      if (fail.step === "put") throw broken;
    },
  } as unknown as ApiClient;
  const deps = { api, read: () => new Blob(["made up"]), uuid: () => "key-1" };
  return { deps, sent, paths: () => sent.map((s) => s.path) };
}

describe("uploading one file to a saved item (API §7.6c)", () => {
  const steps = ["/api/uploads/sign", "https://files.example.test/put", "/api/attachments"];

  it("signs, sends the bytes and attaches", async () => {
    const { deps, sent, paths } = fakeApi();
    await expect(uploadAttachment(deps, "i1", photo)).resolves.toEqual({
      status: "saved",
      attachmentId: "att-new",
    });
    expect(paths()).toEqual(steps);
    expect(sent[0]?.body).toEqual({
      kind: "ATTACHMENT",
      contentType: "image/jpeg",
      sizeBytes: 2048,
    });
    expect(sent[1]?.body).toBe("image/jpeg");
    expect(sent[2]?.body).toEqual({
      path: "u1/files/f1",
      name: "Made-up receipt.jpg",
      inboxItemId: "i1",
    });
    expect(sent[2]?.idempotencyKey).toBe("key-1");
  });

  it.each([
    ["sign", 1, false],
    ["put", 2, false],
    ["attach", 3, true],
  ] as const)("stops when %s fails", async (step, sentSteps, maybeSaved) => {
    const { deps, sent } = fakeApi({ step });
    await expect(uploadAttachment(deps, "i1", photo)).resolves.toEqual({
      status: "failed",
      reason: "You're offline.",
      maybeSaved,
    });
    expect(sent).toHaveLength(sentSteps);
  });

  it("knows a refused attach stored nothing, so a retry just starts again", async () => {
    const error = new ApiError("UNSUPPORTED_MEDIA_TYPE", "Use a JPEG.", 415);
    const { deps } = fakeApi({ step: "attach", error });
    await expect(uploadAttachment(deps, "i1", photo)).resolves.toMatchObject({
      reason: "Use a JPEG.",
      maybeSaved: false,
    });
  });

  it("after a lost answer, takes the server's word and uploads nothing twice", async () => {
    const { deps, paths } = fakeApi({}, [
      { id: "att-1", name: "Made-up receipt.jpg", sizeBytes: 2048 },
    ]);
    await expect(uploadAttachment(deps, "i1", photo, { maybeSaved: true })).resolves.toEqual({
      status: "saved",
      attachmentId: "att-1",
    });
    expect(paths()).toEqual(["/api/inbox/i1"]);
  });

  it("uploads again from signing when the server doesn't have it", async () => {
    const other = { id: "att-1", name: "Made-up receipt.jpg", sizeBytes: 2048 };
    const { deps, paths } = fakeApi({}, [other]);
    // The one on the server belongs to another file of the same name and size.
    await uploadAttachment(deps, "i1", photo, { maybeSaved: true, claimed: new Set(["att-1"]) });
    expect(paths()).toEqual(["/api/inbox/i1", ...steps]);
  });

  it("stays unsure while the server's list can't be read", async () => {
    const { deps } = fakeApi({ step: "item" });
    await expect(uploadAttachment(deps, "i1", photo, { maybeSaved: true })).resolves.toMatchObject({
      status: "failed",
      maybeSaved: true,
    });
  });

  it("says so when the copy can't be read", async () => {
    const { deps } = fakeApi();
    const read = () => {
      throw new Error("gone");
    };
    await expect(uploadAttachment({ ...deps, read }, "i1", photo)).resolves.toMatchObject({
      reason: "Couldn't read this file. Discard it and add it again.",
    });
  });
});

describe("items with files in the Inbox", () => {
  const item = { id: "i1", content: "Lease", state: "NEW", createdAt: "2027-01-02T10:00:00Z" };
  const file = { id: "a1", name: "lease.pdf", contentType: "application/pdf", sizeBytes: 900 };

  it("reads answers with and without the new fields", () => {
    expect(inboxItemSchema.parse(item).attachmentCount).toBeUndefined();
    const full = inboxItemSchema.parse({ ...item, attachmentCount: 1, attachments: [file] });
    expect(full).toMatchObject({ attachmentCount: 1, attachments: [file] });
    expect(attachmentSchema.parse(file)).toEqual(file);
  });

  it("opens only https links", () => {
    expect(fileUrlSchema.safeParse({ url: "https://files.example.test/a?token=t" }).success).toBe(
      true,
    );
    expect(fileUrlSchema.safeParse({ url: "file:///data/secret" }).success).toBe(false);
  });

  it("can't be turned into a task or project, and deleting says the files go too", () => {
    const row = { ...item, state: "NEW" as const, waiting: false, attachmentCount: 2 };
    expect(convertBlocked(row, true)).toBe(
      "An item with files can't be turned into a task or project.",
    );
    expect(convertBlocked({ ...row, attachmentCount: 0 }, true)).toBeUndefined();
    expect(deleteMessage(row)).toBe("This deletes the item and its files. This can't be undone.");
  });
});

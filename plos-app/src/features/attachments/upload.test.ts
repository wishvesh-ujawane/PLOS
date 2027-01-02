import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/query";
import { uploadFile, type UploadJob } from "./upload";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/query", async (original) => ({
  ...(await original<typeof import("@/lib/query")>()),
  apiFetch: api,
}));
vi.mock("./put-file", () => ({ putFile: vi.fn() }));

/** What each request to the app's API was for. */
const calls = () => api.mock.calls.map(([url]) => String(url).replace("/api/", ""));
const signed = (n: number) => ({ uploadUrl: "https://storage.test/put", path: `u/files/${n}` });
const attached = { id: "x", name: "scan.pdf", contentType: "application/pdf", sizeBytes: 1 };

const job = (): UploadJob => ({
  name: "scan.pdf",
  blob: new Blob(["%PDF-"], { type: "application/pdf" }),
});
const upload = (it: UploadJob) =>
  uploadFile(it, { noteId: "n" }, new AbortController().signal, () => {});

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  api.mockReset();
});

describe("uploadFile", () => {
  it("starts again from signing after a refusal", async () => {
    const file = job();
    api
      .mockResolvedValueOnce(signed(1))
      .mockRejectedValueOnce(new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use a PDF."))
      .mockResolvedValueOnce(signed(2))
      .mockResolvedValueOnce(attached);

    await expect(upload(file)).rejects.toThrow("Use a PDF.");
    await expect(upload(file)).resolves.toEqual(attached);
    expect(calls()).toEqual(["uploads/sign", "attachments", "uploads/sign", "attachments"]);
  });

  it("re-sends an unanswered attach with its key, so the file isn't kept twice", async () => {
    const file = job();
    api
      .mockResolvedValueOnce(signed(1))
      .mockRejectedValueOnce(ApiError.network())
      .mockResolvedValueOnce(attached);

    await expect(upload(file)).rejects.toThrow();
    await expect(upload(file)).resolves.toEqual(attached);
    expect(calls()).toEqual(["uploads/sign", "attachments", "attachments"]);
    const [first, second] = [api.mock.calls[1]![1], api.mock.calls[2]![1]];
    expect(second.idempotencyKey).toBe(first.idempotencyKey);
    expect(second.body).toEqual(first.body);
  });

  it("uploads again when the re-sent attach finds the file gone", async () => {
    const file = job();
    api
      .mockResolvedValueOnce(signed(1))
      .mockRejectedValueOnce(ApiError.network())
      .mockRejectedValueOnce(new ApiError(422, "VALIDATION_FAILED", "It didn't finish."))
      .mockResolvedValueOnce(signed(2))
      .mockResolvedValueOnce(attached);

    await expect(upload(file)).rejects.toThrow();
    await expect(upload(file)).resolves.toEqual(attached);
    expect(api.mock.calls[4]![1].body).toMatchObject({ path: "u/files/2", noteId: "n" });
  });
});

import { ApiError, apiFetch, newIdempotencyKey } from "@/lib/query";
import { putFile } from "./put-file";

/** Mirrors `AttachmentDto` (src/server/attachments/service.ts, API §7.6c). */
export interface Attachment {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  textStatus: "NONE" | "DONE" | "FAILED";
  /** Null before a read, and once the owner has corrected the text. */
  textSource: "PDF" | "AI" | null;
  textPartial: boolean;
  hasText: boolean;
  /** A picture without text that may be sent to the AI. */
  canReadText: boolean;
}

/** `GET /api/attachments/:id`. */
export type AttachmentDetail = Attachment & { text: string | null; updatedAt: string };

export type Parent = { inboxItemId: string } | { noteId: string };

export interface UploadJob {
  name: string;
  blob: Blob;
  /** Set when an attach went unanswered: the same one is sent again before anything else. */
  resume?: { path: string; key: string };
}

const REQUEST_LIMIT_MS = 30_000;

function limited(signal: AbortSignal): AbortSignal {
  const controller = new AbortController();
  const stop = () => controller.abort(signal.reason);
  if (signal.aborted) stop();
  signal.addEventListener("abort", stop, { once: true });
  setTimeout(() => controller.abort(), REQUEST_LIMIT_MS);
  return controller.signal;
}

/** The server may have kept the file, so a new upload could store it twice. */
const mayBeStored = (err: unknown) =>
  !(err instanceof ApiError) || err.status === 0 || err.status === 409 || err.status >= 500;

/**
 * Signs, uploads and attaches one file (API §7.4, §7.6c). Calling it again after a
 * failure starts from signing; only an unanswered attach is first re-sent with the
 * same key, which the server answers without attaching twice (API §3.6).
 */
export async function uploadFile(
  job: UploadJob,
  parent: Parent,
  signal: AbortSignal,
  onProgress: (percent: number) => void,
): Promise<Attachment> {
  const attach = (path: string, key: string) =>
    apiFetch<Attachment>("/api/attachments", {
      method: "POST",
      body: { path, name: job.name, ...parent },
      idempotencyKey: key,
      signal: limited(signal),
    });
  if (job.resume) {
    try {
      return await attach(job.resume.path, job.resume.key);
    } catch (err) {
      if (mayBeStored(err)) throw err;
      delete job.resume;
    }
  }
  const { uploadUrl, path } = await apiFetch<{ uploadUrl: string; path: string }>(
    "/api/uploads/sign",
    {
      method: "POST",
      body: { kind: "ATTACHMENT", contentType: job.blob.type, sizeBytes: job.blob.size },
      signal: limited(signal),
    },
  );
  await putFile(uploadUrl, job.blob, signal, onProgress);
  const key = newIdempotencyKey();
  try {
    return await attach(path, key);
  } catch (err) {
    if (mayBeStored(err)) job.resume = { path, key };
    throw err;
  }
}

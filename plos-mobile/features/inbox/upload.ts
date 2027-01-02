import { ApiError, type ApiClient } from "~/lib/api/client";
import type { CaptureFile } from "./files";
import { attachmentSchema, inboxItemSchema, signedUploadSchema } from "./schemas";

/**
 * Keeping one file with a saved Inbox item (API §7.6c): sign, PUT to Storage, attach.
 * Online-only (features/inbox/offline.ts). The native parts are passed in, so the steps
 * are tested in Node.
 */
export interface UploadDeps {
  api: Pick<ApiClient, "request" | "upload">;
  /** The file's bytes, as a Blob that can be sent. */
  read: (uri: string) => Blob;
  uuid: () => string;
}

export type UploadOutcome =
  | { status: "saved"; attachmentId: string }
  /** `maybeSaved`: the attach got no clear answer, so the server may have the file. */
  | { status: "failed"; reason: string; maybeSaved: boolean };

const UNREADABLE = "Couldn't read this file. Discard it and add it again.";

/** The server said no: nothing was stored. Anything else may have worked. */
function refused(error: unknown): boolean {
  return (
    error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 429
  );
}

export async function uploadAttachment(
  { api, read, uuid }: UploadDeps,
  itemId: string,
  file: CaptureFile,
  {
    maybeSaved = false,
    claimed = new Set<string>(),
    signal,
  }: { maybeSaved?: boolean; claimed?: ReadonlySet<string>; signal?: AbortSignal } = {},
): Promise<UploadOutcome> {
  const options = signal ? { signal } : {};
  let unsure = maybeSaved;
  try {
    // After a lost answer the server's list says whether the file is there, so it isn't added twice.
    if (unsure) {
      const { data } = await api.request(`/api/inbox/${itemId}`, {
        schema: inboxItemSchema,
        ...options,
      });
      const kept = data.attachments?.find(
        (a) => a.name === file.name && a.sizeBytes === file.size && !claimed.has(a.id),
      );
      if (kept) return { status: "saved", attachmentId: kept.id };
      unsure = false;
    }
    const body = read(file.uri);
    const { data: signed } = await api.request("/api/uploads/sign", {
      method: "POST",
      body: { kind: "ATTACHMENT", contentType: file.type, sizeBytes: file.size },
      schema: signedUploadSchema,
      ...options,
    });
    await api.upload(signed.uploadUrl, body, file.type, signal);
    unsure = true;
    const { data } = await api.request("/api/attachments", {
      method: "POST",
      body: { path: signed.path, name: file.name, inboxItemId: itemId },
      schema: attachmentSchema,
      idempotencyKey: uuid(),
      ...options,
    });
    return { status: "saved", attachmentId: data.id };
  } catch (error) {
    return {
      status: "failed",
      reason: error instanceof ApiError ? error.message : UNREADABLE,
      maybeSaved: unsure && !refused(error),
    };
  }
}

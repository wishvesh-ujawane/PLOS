import "server-only";
import type { NextRequest } from "next/server";
import { AppError } from "@/lib/errors";
import { RESTORE_MAX_BYTES } from "./restore-file";

/** The form around the file adds a little overhead. */
const FORM_OVERHEAD_BYTES = 64 * 1024;
const NOT_A_FORM = "Upload the file as a form with a 'file' field.";

/**
 * Reads a restore upload as bytes: `readUploadedText` (lib/http) only takes
 * text, and an export may be gzip. Same checks: a form, a size limit before
 * and after reading, and the typed confirmation next to the file.
 */
export async function readRestoreUpload(
  req: NextRequest,
): Promise<{ bytes: Uint8Array; confirmation: string | undefined }> {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) {
    throw new AppError("UNSUPPORTED_MEDIA_TYPE", NOT_A_FORM);
  }
  if (Number(req.headers.get("content-length") ?? "0") > RESTORE_MAX_BYTES + FORM_OVERHEAD_BYTES) {
    throw new AppError("PAYLOAD_TOO_LARGE");
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new AppError("UNSUPPORTED_MEDIA_TYPE", NOT_A_FORM);
  }
  const file = form.get("file");
  if (!(file instanceof Blob)) {
    throw new AppError("VALIDATION_FAILED", "Choose a file to upload.", {
      fields: { file: "Choose a file to upload." },
    });
  }
  if (file.size > RESTORE_MAX_BYTES) throw new AppError("PAYLOAD_TOO_LARGE");
  const confirmation = form.get("confirmation");
  return {
    bytes: new Uint8Array(await file.arrayBuffer()),
    confirmation: typeof confirmation === "string" ? confirmation : undefined,
  };
}

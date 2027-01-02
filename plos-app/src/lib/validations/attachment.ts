import { z } from "zod";
import { expectedUpdatedAt } from "./expected-version";

/** Files and uploads (PRD FR-ATT-01..04, API §7.4 and §7.6c). Unknown fields are rejected. */
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const ATTACHMENT_TYPES = [...IMAGE_TYPES, "application/pdf"] as const;
export type AttachmentType = (typeof ATTACHMENT_TYPES)[number];

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_PDF_BYTES = 10 * 1024 * 1024;
export const MAX_FILES_PER_ITEM = 10;
export const MAX_TOTAL_FILE_BYTES = 500 * 1024 * 1024;
export const ATTACHMENT_NAME_MAX = 200;
export const TOO_MANY_FILES = `An item can hold ${MAX_FILES_PER_ITEM} files. Remove one first.`;
/** Of a PDF, only the text of the first pages is read (FR-ATT-05). */
export const PDF_PAGE_LIMIT = 50;
export const MAX_FILE_TEXT = 200_000;

export interface AttachmentProblem {
  code: "UNSUPPORTED_MEDIA_TYPE" | "PAYLOAD_TOO_LARGE";
  message: string;
}

/** Why a file of this type and size can't be attached, or null when it can. */
export function attachmentProblem(
  contentType: string,
  sizeBytes: number,
): AttachmentProblem | null {
  if (!(ATTACHMENT_TYPES as readonly string[]).includes(contentType)) {
    return {
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: "Use a JPEG, PNG or WebP picture, or a PDF.",
    };
  }
  const isPdf = contentType === "application/pdf";
  if (sizeBytes <= (isPdf ? MAX_PDF_BYTES : MAX_IMAGE_BYTES)) return null;
  return {
    code: "PAYLOAD_TOO_LARGE",
    message: isPdf ? "Use a PDF of 10 MB or less." : "Use a picture of 5 MB or less.",
  };
}

const id = z.string().min(1);

export const uploadSignSchema = z
  .object({
    kind: z.enum(["VISION_IMAGE", "ATTACHMENT"]),
    contentType: z.string().min(1).max(100),
    sizeBytes: z.number().int().positive(),
  })
  .strict();

export const attachmentCreateSchema = z
  .object({
    path: z.string().min(1).max(300),
    name: z
      .string()
      .trim()
      .min(1, "Enter the file's name.")
      .max(ATTACHMENT_NAME_MAX, "Keep the name under 200 characters.")
      .refine((name) => !name.includes("\u0000"), "Remove the unreadable characters."),
    inboxItemId: id.optional(),
    noteId: id.optional(),
  })
  .strict()
  .refine((v) => (v.inboxItemId === undefined) !== (v.noteId === undefined), {
    message: "Choose one Inbox item or one Library item.",
    path: ["inboxItemId"],
  });

export const attachmentParamsSchema = z.object({ id });

/** A correction of the text read from a file (FR-ATT-07). Empty removes it. */
export const attachmentTextSchema = z
  .object({
    text: z
      .string()
      .max(MAX_FILE_TEXT, "Keep the text under 200,000 characters.")
      .refine((text) => !text.includes("\u0000"), "Remove the unreadable characters."),
    expectedUpdatedAt,
  })
  .strict();

export type UploadSignInput = z.infer<typeof uploadSignSchema>;
export type AttachmentCreateInput = z.infer<typeof attachmentCreateSchema>;
export type AttachmentTextInput = z.infer<typeof attachmentTextSchema>;

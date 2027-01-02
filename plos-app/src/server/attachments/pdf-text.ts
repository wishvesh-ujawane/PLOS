import "server-only";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { MAX_ATTACHMENT_BYTES } from "@/lib/validations/attachment";
import { downloadFile, storageConfigured } from "@/server/storage";
import { readPdfText } from "./pdf";
import { cleanText, MAX_READ_TRIES } from "./text-rules";

/**
 * Reads the text of attached PDFs into their records (PRD FR-ATT-05): after the attach
 * answer, and again by the daily upkeep when that work was lost.
 */
const PDF = "application/pdf";
/** Younger files may still be being read by the request that attached them. */
const LEFT_ALONE_MS = 10 * 60 * 1000;
const PER_RUN = 10;
const RUN_LIMIT_MS = 60_000;

/** Reads one PDF, unless it was read already. Throws when Storage can't be reached. */
export async function readPdfAttachment(userId: string, id: string): Promise<void> {
  const unread = { id, userId, contentType: PDF, textStatus: "NONE" as const };
  const file = await prisma.attachment.findFirst({
    where: unread,
    select: { path: true, textTries: true },
  });
  if (!file) return;
  if (file.textTries >= MAX_READ_TRIES) {
    await prisma.attachment.updateMany({ where: unread, data: { textStatus: "FAILED" } });
    return;
  }
  // Counted before it starts: a read that takes the function down counts too.
  const claimed = await prisma.attachment.updateMany({
    where: { ...unread, textTries: file.textTries },
    data: { textTries: file.textTries + 1 },
  });
  if (claimed.count === 0) return;
  const bytes = await downloadFile(file.path, MAX_ATTACHMENT_BYTES);
  if (!bytes) return;
  const read = await readPdfText(bytes);
  await prisma.attachment.updateMany({
    where: unread,
    data: read
      ? {
          textStatus: "DONE",
          textSource: "PDF",
          text: cleanText(read.text),
          textPartial: read.partial,
        }
      : { textStatus: "FAILED" },
  });
}

/** Daily: a few PDFs nobody has read yet, the least tried first. Returns how many were tried. */
export async function readUnreadPdfs(now: Date): Promise<number> {
  if (!storageConfigured()) return 0;
  const files = await prisma.attachment.findMany({
    where: {
      contentType: PDF,
      textStatus: "NONE",
      createdAt: { lt: new Date(now.getTime() - LEFT_ALONE_MS) },
    },
    select: { id: true, userId: true },
    orderBy: [{ textTries: "asc" }, { createdAt: "asc" }],
    take: PER_RUN,
  });
  const started = Date.now();
  let tried = 0;
  for (const { id, userId } of files) {
    if (Date.now() - started > RUN_LIMIT_MS) break;
    tried += 1;
    await readPdfAttachment(userId, id).catch((error: unknown) => {
      // The error's name only: its message could hold data.
      logger.warn("pdf_text_failed", {
        userId,
        outcome: error instanceof Error ? error.name : typeof error,
      });
    });
  }
  return tried;
}

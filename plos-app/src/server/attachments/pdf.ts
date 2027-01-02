import "server-only";
import { PDF_PAGE_LIMIT, MAX_FILE_TEXT } from "@/lib/validations/attachment";

/**
 * The text of a PDF (PRD FR-ATT-05), read with unpdf's build of pdf.js, which never runs
 * code from a file and, given the bytes, fetches nothing.
 */
const TIME_LIMIT_MS = 30_000;

export interface PdfText {
  text: string;
  /** The PDF has more pages than were read. */
  partial: boolean;
}

async function extract(bytes: Uint8Array, deadline: number): Promise<PdfText> {
  // Loaded only when a PDF is read: it's large.
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes, {
    // Warnings can quote the file.
    verbosity: 0,
    useSystemFonts: false,
    disableFontFace: true,
    useWorkerFetch: false,
  });
  try {
    let text = "";
    const pages = Math.min(pdf.numPages, PDF_PAGE_LIMIT);
    for (let number = 1; number <= pages && text.length <= MAX_FILE_TEXT; number += 1) {
      // Looked at between pages: a timer may not get a turn while pdf.js works.
      if (Date.now() > deadline) throw new Error("too slow");
      // One page at a time, freed again, to keep memory low.
      const page = await pdf.getPage(number);
      for (const item of (await page.getTextContent()).items) {
        if ("str" in item) text += item.hasEOL ? `${item.str}\n` : item.str;
      }
      text += "\n";
      page.cleanup();
    }
    return { text, partial: pdf.numPages > PDF_PAGE_LIMIT };
  } finally {
    await pdf.loadingTask.destroy();
  }
}

/** Null when the file can't be read: broken, locked with a password, or too slow. */
export async function readPdfText(
  bytes: Uint8Array,
  timeLimitMs = TIME_LIMIT_MS,
): Promise<PdfText | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // For a file that makes pdf.js wait without end.
  const tooSlow = new Promise<null>((resolve) => {
    timer = setTimeout(resolve, Math.max(0, timeLimitMs) + 1_000, null);
  });
  try {
    return await Promise.race([extract(bytes, Date.now() + timeLimitMs), tooSlow]);
  } catch {
    // pdf.js messages can quote the file, so nothing of the error is kept.
    return null;
  } finally {
    clearTimeout(timer);
  }
}

import "server-only";
import { fromDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { excerptAround, rankByWords, searchWords } from "../search";

/**
 * Journal search for chat (ARCHITECTURE §9.9). The journal is private: it's read
 * only while "Let AI learn from journal" is on (FR-AIM-02), and only a few short
 * excerpts leave the server.
 */
const MAX_EXCERPTS = 5;
const CANDIDATES = 100;
const JOURNAL_OFF =
  "The owner hasn't let the AI read the journal. They can turn on 'Let AI learn from journal' in Settings → Memory.";

export type JournalSearch =
  | { off: string; link: string }
  | { entries: Array<{ date: string; excerpt: string; link: string }> };

export async function searchJournal(userId: string, query: string): Promise<JournalSearch> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { aiLearnFromJournal: true },
  });
  if (!user?.aiLearnFromJournal) return { off: JOURNAL_OFF, link: "/settings/memory" };
  const words = searchWords(query);
  if (words.length === 0) return { entries: [] };
  const rows = await prisma.journal.findMany({
    where: {
      userId,
      OR: words.map((w) => ({ contentText: { contains: w, mode: "insensitive" as const } })),
    },
    orderBy: { date: "desc" },
    take: CANDIDATES,
    select: { date: true, contentText: true },
  });
  return {
    entries: rankByWords(rows, (r) => r.contentText, words)
      .slice(0, MAX_EXCERPTS)
      .map((r) => ({
        date: fromDbDate(r.date),
        excerpt: excerptAround(r.contentText, words),
        link: "/journal",
      })),
  };
}

import "server-only";
import type { Note } from "@/generated/prisma/client";
import { todayIst, fromDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import type { NoteKind } from "@/lib/notes";
import { matching } from "@/server/search/rules";
import { dataSection } from "../guardrails";
import { excerptAround, rankByWords, searchWords } from "../search";

/**
 * Library search for chat (ARCHITECTURE §9.9, FR-LIB-05). An item with "Don't use
 * with AI" on is left out by the query itself, so nothing of it, its files included,
 * is ever read here.
 */
const MAX_ITEMS = 5;
const CANDIDATES = 100;
/** A decision's reasons are part of the answer, but a long one is cut too. */
const MAX_DETAIL = 500;
const MAX_FILES = 2;
const FILE_EXCERPT = 300;
const SEARCHED = ["title", "body", "url", "options", "reasoning", "expected", "outcome"] as const;

type FoundNote = Note & { attachments: Array<{ name: string; text: string | null }> };

function toResult(n: FoundNote, words: string[]) {
  const detail = (text: string | null) => text && excerptAround(text, words, MAX_DETAIL);
  // Text read from a file is marked as data (ARCHITECTURE §9.8).
  const files = n.attachments.map((f) => ({
    name: f.name,
    excerpt: dataSection("file_text", excerptAround(f.text ?? "", words, FILE_EXCERPT)),
  }));
  return {
    title: n.title,
    kind: n.kind,
    date: todayIst(n.createdAt),
    excerpt: excerptAround(n.body || n.url || "", words),
    ...(n.kind === "DECISION"
      ? {
          reasoning: detail(n.reasoning),
          expectedOutcome: detail(n.expected),
          reviewOn: n.reviewOn ? fromDbDate(n.reviewOn) : null,
          // Newest first, so a cut excerpt keeps the latest look back.
          pastReviews: detail(n.outcome),
        }
      : {}),
    ...(files.length ? { files } : {}),
    link: `/library?item=${n.id}`,
  };
}

export async function searchLibrary(userId: string, query: string, kind?: NoteKind) {
  const words = searchWords(query);
  if (words.length === 0) return { items: [] };
  const inFiles = {
    userId,
    OR: words.map((word) => ({ text: { contains: word, mode: "insensitive" as const } })),
  };
  const rows = await prisma.note.findMany({
    where: {
      userId,
      useWithAi: true,
      ...(kind ? { kind } : {}),
      // Any of the words, anywhere; the ranking puts the best matches first.
      OR: [...matching(words, SEARCHED), { attachments: { some: inFiles } }],
    },
    include: {
      attachments: {
        where: inFiles,
        select: { name: true, text: true },
        orderBy: { createdAt: "asc" },
        take: MAX_FILES,
      },
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: CANDIDATES,
  });
  const textOf = (n: FoundNote) =>
    [...SEARCHED.map((field) => n[field] ?? ""), ...n.attachments.map((f) => f.text)].join(" ");
  return {
    items: rankByWords(rows, textOf, words)
      .slice(0, MAX_ITEMS)
      .map((n) => toResult(n, words)),
  };
}

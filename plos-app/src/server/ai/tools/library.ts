import "server-only";
import type { Note } from "@/generated/prisma/client";
import { todayIst, fromDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import type { NoteKind } from "@/lib/notes";
import { matching } from "@/server/search/rules";
import { excerptAround, rankByWords, searchWords } from "../search";

/**
 * Library search for chat (ARCHITECTURE §9.9, FR-LIB-05). An item with "Don't use
 * with AI" on is left out by the query itself, so nothing of it is ever read here.
 */
const MAX_ITEMS = 5;
const CANDIDATES = 100;
/** A decision's reasons are part of the answer, but a long one is cut too. */
const MAX_DETAIL = 500;
const SEARCHED = ["title", "body", "url", "options", "reasoning", "expected", "outcome"] as const;

function toResult(n: Note, words: string[]) {
  const detail = (text: string | null) => text && excerptAround(text, words, MAX_DETAIL);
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
    link: `/library?item=${n.id}`,
  };
}

export async function searchLibrary(userId: string, query: string, kind?: NoteKind) {
  const words = searchWords(query);
  if (words.length === 0) return { items: [] };
  const rows = await prisma.note.findMany({
    where: {
      userId,
      useWithAi: true,
      ...(kind ? { kind } : {}),
      // Any of the words, anywhere; the ranking puts the best matches first.
      OR: matching(words, SEARCHED),
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: CANDIDATES,
  });
  const textOf = (n: Note) => SEARCHED.map((field) => n[field] ?? "").join(" ");
  return {
    items: rankByWords(rows, textOf, words)
      .slice(0, MAX_ITEMS)
      .map((n) => toResult(n, words)),
  };
}

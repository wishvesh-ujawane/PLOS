import "server-only";
import { formatDay, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import type { SearchResult } from "@/lib/validations/search";
import { searchWords } from "@/server/ai/search";
import { excerptOf, matching, mergeDays, RESULTS_PER_TYPE, titleOf } from "./rules";

/**
 * Universal search, first slice (V2 Phase 2; API §7.6a, ADL #60): Postgres text
 * matching over the owner's records, newest first, a few per type. Read-only,
 * and every query carries the owner's id.
 */

const newest = { orderBy: { updatedAt: "desc" as const }, take: RESULTS_PER_TYPE };
const withPillar = { pillar: { select: { key: true } } };
/** `@db.Date` values are midnight UTC of the calendar day. */
const isoDay = (date: Date) => date.toISOString().slice(0, 10);

export async function search(userId: string, query: string): Promise<SearchResult[]> {
  const words = searchWords(query);
  if (words.length === 0) return [];

  const [tasks, projects, goals, people, businesses, memories, journals, entries, inbox, notes] =
    await Promise.all([
      prisma.task.findMany({
        where: { userId, AND: matching(words, ["title", "notes"]) },
        include: withPillar,
        ...newest,
      }),
      prisma.project.findMany({
        where: { userId, AND: matching(words, ["title", "description", "notes"]) },
        include: withPillar,
        ...newest,
      }),
      prisma.goal.findMany({
        where: { userId, AND: matching(words, ["title", "description"]) },
        include: withPillar,
        ...newest,
      }),
      prisma.person.findMany({
        where: { userId, AND: matching(words, ["name", "relationship", "city", "notes"]) },
        ...newest,
      }),
      prisma.business.findMany({
        where: { userId, AND: matching(words, ["name"]) },
        ...newest,
      }),
      // Only memories in use: never rejected, waiting or replaced ones.
      prisma.aiMemory.findMany({
        where: { userId, status: "ACTIVE", AND: matching(words, ["content"]) },
        include: withPillar,
        ...newest,
      }),
      prisma.journal.findMany({
        where: { userId, AND: matching(words, ["contentText"]) },
        orderBy: { date: "desc" },
        take: RESULTS_PER_TYPE,
        select: { date: true, contentText: true },
      }),
      prisma.dailyEntry.findMany({
        where: { userId, AND: matching(words, ["oneThing", "did", "offTrack"]) },
        orderBy: { date: "desc" },
        take: RESULTS_PER_TYPE,
        select: { date: true, oneThing: true, did: true, offTrack: true },
      }),
      // A sorted item already shows as the task or project it became.
      prisma.inboxItem.findMany({
        where: { userId, state: { not: "CONVERTED" }, AND: matching(words, ["content"]) },
        ...newest,
      }),
      prisma.note.findMany({
        where: {
          userId,
          AND: matching(words, ["title", "body", "url", "options", "reasoning", "expected"]),
        },
        include: withPillar,
        ...newest,
      }),
    ]);

  const days = mergeDays([
    ...journals.map((j) => ({ day: isoDay(j.date), text: j.contentText })),
    ...entries.map((e) => ({
      day: isoDay(e.date),
      text: [e.oneThing, e.did, e.offTrack].filter(Boolean).join(" "),
    })),
  ]);
  const today = todayIst();

  return [
    ...tasks.map((t) => ({
      type: "task" as const,
      id: t.id,
      title: t.title,
      excerpt: excerptOf(words, t.notes),
      href: `/tasks?item=${t.id}`,
      pillarKey: t.pillar?.key ?? null,
    })),
    ...projects.map((p) => ({
      type: "project" as const,
      id: p.id,
      title: p.title,
      excerpt: excerptOf(words, p.description, p.notes),
      href: `/projects/${p.id}`,
      pillarKey: p.pillar?.key ?? null,
    })),
    ...goals.map((g) => ({
      type: "goal" as const,
      id: g.id,
      title: g.title,
      excerpt: excerptOf(words, g.description),
      href: "/goals",
      pillarKey: g.pillar?.key ?? null,
    })),
    ...people.map((p) => ({
      type: "person" as const,
      id: p.id,
      title: p.name,
      excerpt: excerptOf(words, p.relationship, p.city, p.notes),
      href: `/relations/${p.id}`,
      pillarKey: null,
    })),
    ...businesses.map((b) => ({
      type: "business" as const,
      id: b.id,
      title: b.name,
      excerpt: null,
      href: `/businesses/${b.id}`,
      pillarKey: null,
    })),
    ...memories.map((m) => ({
      type: "memory" as const,
      id: m.id,
      title: titleOf(m.content),
      excerpt: null,
      href: "/settings/memory",
      pillarKey: m.pillar?.key ?? null,
    })),
    ...days.map((d) => ({
      type: "journal" as const,
      id: d.day,
      title: formatDay(d.day, { today }),
      excerpt: excerptOf(words, d.text),
      href: `/journal?item=${d.day}`,
      pillarKey: null,
    })),
    ...inbox.map((i) => ({
      type: "inbox" as const,
      id: i.id,
      title: titleOf(i.content),
      // A long note can match far below its first line.
      excerpt: i.content.length > titleOf(i.content).length ? excerptOf(words, i.content) : null,
      href: `/inbox?item=${i.id}`,
      pillarKey: null,
    })),
    ...notes.map((n) => ({
      type: "note" as const,
      id: n.id,
      title: n.title,
      excerpt: excerptOf(words, n.body, n.reasoning, n.options, n.expected, n.url),
      href: `/library?item=${n.id}`,
      pillarKey: n.pillar?.key ?? null,
    })),
  ];
}

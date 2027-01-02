import "server-only";
import { formatDay, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { plainPreview } from "@/lib/note-format";
import {
  businessHit,
  goalHit,
  inboxHit,
  journalHit,
  noteHit,
  personHit,
  projectHit,
  taskHit,
} from "./hits";
import {
  excerptOf,
  matching,
  mergeDays,
  RESULTS_PER_TYPE,
  titleOf,
  type SearchSource,
} from "./rules";

/**
 * Every kind of record universal search looks in (FR-SRC-01/02, API §7.6a), one
 * entry per kind: adding a kind is adding an entry here. The order is the order
 * the groups are shown in. Every query carries the owner's id, and none selects
 * an amount of money.
 */

const newest = { orderBy: { updatedAt: "desc" as const }, take: RESULTS_PER_TYPE };
const withPillar = { pillar: { select: { key: true } } };
/** `@db.Date` values are midnight UTC of the calendar day. */
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const dayLabel = (date: Date) => formatDay(isoDay(date), { today: todayIst() });
const markIf = (condition: unknown, mark: string) => (condition ? mark : null);

export const SOURCES: SearchSource[] = [
  {
    type: "task",
    group: "Tasks",
    find: async (userId, words) => {
      const rows = await prisma.task.findMany({
        where: { userId, AND: matching(words, ["title", "notes"]) },
        include: withPillar,
        ...newest,
      });
      return rows.map((t) => ({
        ...taskHit(t),
        excerpt: excerptOf(words, t.notes),
        pillarKey: t.pillar?.key ?? null,
      }));
    },
  },
  {
    type: "project",
    group: "Projects",
    find: async (userId, words) => {
      const rows = await prisma.project.findMany({
        where: { userId, AND: matching(words, ["title", "description", "notes"]) },
        include: withPillar,
        ...newest,
      });
      return rows.map((p) => ({
        ...projectHit(p),
        excerpt: excerptOf(words, p.description, p.notes),
        pillarKey: p.pillar?.key ?? null,
      }));
    },
  },
  {
    type: "goal",
    group: "Goals",
    find: async (userId, words) => {
      const rows = await prisma.goal.findMany({
        where: { userId, AND: matching(words, ["title", "description"]) },
        include: withPillar,
        ...newest,
      });
      return rows.map((g) => ({
        ...goalHit(g),
        excerpt: excerptOf(words, g.description),
        pillarKey: g.pillar?.key ?? null,
      }));
    },
  },
  {
    type: "habit",
    group: "Habits",
    find: async (userId, words) => {
      const rows = await prisma.habit.findMany({
        where: { userId, AND: matching(words, ["title", "description"]) },
        include: withPillar,
        ...newest,
      });
      return rows.map((h) => ({
        id: h.id,
        title: h.title,
        excerpt: excerptOf(words, h.description),
        href: "/habits",
        pillarKey: h.pillar?.key ?? null,
        mark: markIf(h.archivedAt, "Archived"),
      }));
    },
  },
  {
    type: "inbox",
    group: "Inbox",
    find: async (userId, words) => {
      // A sorted item already shows as the task or project it became.
      const rows = await prisma.inboxItem.findMany({
        where: { userId, state: { not: "CONVERTED" }, AND: matching(words, ["content"]) },
        ...newest,
      });
      return rows.map((i) => ({
        ...inboxHit(i),
        // A long note can match far below its first line.
        excerpt: i.content.length > titleOf(i.content).length ? excerptOf(words, i.content) : null,
      }));
    },
  },
  {
    type: "note",
    group: "Library",
    find: async (userId, words) => {
      const rows = await prisma.note.findMany({
        where: {
          userId,
          AND: matching(words, [
            "title",
            "body",
            "url",
            "options",
            "reasoning",
            "expected",
            "outcome",
          ]),
        },
        include: withPillar,
        ...newest,
      });
      return rows.map((n) => ({
        ...noteHit(n),
        excerpt: excerptOf(words, n.body, n.reasoning, n.options, n.expected, n.outcome, n.url),
        pillarKey: n.pillar?.key ?? null,
      }));
    },
  },
  {
    type: "file",
    group: "Files",
    find: async (userId, words) => {
      const rows = await prisma.attachment.findMany({
        where: { userId, AND: matching(words, ["name", "text"]) },
        ...newest,
        select: { id: true, name: true, text: true, noteId: true, inboxItemId: true },
      });
      // Opens the item that holds it; a sorted item's files have moved to its Library item.
      return rows.map((f) => ({
        id: f.id,
        title: f.name,
        excerpt: excerptOf(words, f.text),
        href: f.noteId ? `/library?item=${f.noteId}` : `/inbox?item=${f.inboxItemId}`,
      }));
    },
  },
  {
    type: "journal",
    group: "Journal",
    find: async (userId, words) => {
      const [journals, entries] = await Promise.all([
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
      ]);
      const days = mergeDays([
        ...journals.map((j) => ({ day: isoDay(j.date), text: j.contentText })),
        ...entries.map((e) => ({
          day: isoDay(e.date),
          text: [e.oneThing, e.did, e.offTrack].filter(Boolean).join(" "),
        })),
      ]);
      const today = todayIst();
      return days.map((d) => ({
        ...journalHit(d.day, today),
        excerpt: excerptOf(words, d.text),
      }));
    },
  },
  {
    type: "person",
    group: "People",
    find: async (userId, words) => {
      const rows = await prisma.person.findMany({
        where: { userId, AND: matching(words, ["name", "relationship", "city", "notes"]) },
        ...newest,
      });
      return rows.map((p) => ({
        ...personHit(p),
        excerpt: excerptOf(words, p.relationship, p.city, p.notes),
      }));
    },
  },
  {
    type: "key_date",
    group: "Key dates",
    find: async (userId, words) => {
      const rows = await prisma.keyDate.findMany({
        where: { userId, AND: matching(words, ["title"]) },
        ...newest,
      });
      return rows.map((k) => ({
        id: k.id,
        title: k.title,
        excerpt: dayLabel(k.date),
        href: k.personId ? `/relations/${k.personId}` : "/relations",
      }));
    },
  },
  {
    type: "business",
    group: "Businesses",
    find: async (userId, words) => {
      const rows = await prisma.business.findMany({
        where: { userId, AND: matching(words, ["name"]) },
        ...newest,
      });
      return rows.map((b) => ({ ...businessHit(b), excerpt: null }));
    },
  },
  {
    type: "learning",
    group: "Learning",
    find: async (userId, words) => {
      const rows = await prisma.learningItem.findMany({
        where: { userId, AND: matching(words, ["title", "provider", "notes", "url"]) },
        include: withPillar,
        ...newest,
      });
      return rows.map((l) => ({
        id: l.id,
        title: l.title,
        excerpt: excerptOf(words, l.provider, l.notes, l.url),
        href: "/learning",
        pillarKey: l.pillar?.key ?? null,
        mark: l.archivedAt ? "Archived" : markIf(l.status === "COMPLETED", "Completed"),
      }));
    },
  },
  {
    type: "review",
    group: "Reviews",
    find: async (userId, words) => {
      // Every word in one pillar's answers; one result per review.
      const answers = matching(words, ["summary", "nowText", "targetText", "nextText"]);
      const rows = await prisma.review.findMany({
        where: { userId, pillars: { some: { userId, AND: answers } } },
        orderBy: { weekStart: "desc" },
        take: RESULTS_PER_TYPE,
        select: {
          id: true,
          weekStart: true,
          pillars: { where: { userId, AND: answers }, orderBy: { id: "asc" }, take: 1 },
        },
      });
      return rows.map((r) => {
        const pillar = r.pillars[0];
        return {
          id: r.id,
          title: `Week of ${dayLabel(r.weekStart)}`,
          excerpt: excerptOf(
            words,
            pillar?.summary ?? null,
            pillar?.nowText ?? null,
            pillar?.targetText ?? null,
            pillar?.nextText ?? null,
          ),
          href: `/reviews/${r.id}`,
        };
      });
    },
  },
  {
    type: "vision",
    group: "Vision board",
    find: async (userId, words) => {
      const rows = await prisma.vision.findMany({
        where: { userId, AND: matching(words, ["title"]) },
        ...newest,
      });
      return rows.map((v) => ({
        id: v.id,
        title: v.title,
        excerpt: null,
        href: "/board",
        mark: markIf(v.archivedAt, "Archived"),
      }));
    },
  },
  {
    type: "focus",
    group: "Focus",
    find: async (userId, words) => {
      const rows = await prisma.focus.findMany({
        where: { userId, AND: matching(words, ["text", "why"]) },
        ...newest,
      });
      return rows.map((f) => ({
        id: f.id,
        title: titleOf(f.text),
        excerpt: excerptOf(words, f.why),
        href: "/board",
        mark:
          f.status === "COMPLETED" ? "Completed" : markIf(f.status === "ABANDONED", "Abandoned"),
      }));
    },
  },
  {
    type: "life_event",
    group: "Life events",
    find: async (userId, words) => {
      const rows = await prisma.lifeEvent.findMany({
        where: { userId, AND: matching(words, ["title", "notes"]) },
        include: withPillar,
        ...newest,
      });
      return rows.map((e) => ({
        id: e.id,
        title: e.title,
        excerpt: excerptOf(words, e.notes),
        href: "/profile",
        pillarKey: e.pillar?.key ?? null,
      }));
    },
  },
  {
    type: "memory",
    group: "Memories",
    find: async (userId, words) => {
      // Only memories in use: never rejected, waiting or replaced ones.
      const rows = await prisma.aiMemory.findMany({
        where: { userId, status: "ACTIVE", AND: matching(words, ["content"]) },
        include: withPillar,
        ...newest,
      });
      return rows.map((m) => ({
        id: m.id,
        title: titleOf(m.content),
        excerpt: null,
        href: "/settings/memory",
        pillarKey: m.pillar?.key ?? null,
      }));
    },
  },
  {
    type: "medicine",
    group: "Medicines",
    find: async (userId, words) => {
      const rows = await prisma.medication.findMany({
        where: { userId, AND: matching(words, ["name", "dose", "notes"]) },
        ...newest,
      });
      const today = todayIst();
      return rows.map((m) => ({
        id: m.id,
        title: m.name,
        excerpt: excerptOf(words, m.dose, m.notes),
        href: "/health",
        mark: markIf(!m.active || (m.endDate && isoDay(m.endDate) < today), "Stopped"),
      }));
    },
  },
  {
    type: "checkup",
    group: "Check-ups",
    find: async (userId, words) => {
      const rows = await prisma.checkup.findMany({
        where: { userId, AND: matching(words, ["type", "notes"]) },
        ...newest,
      });
      return rows.map((c) => ({
        id: c.id,
        title: c.type,
        excerpt: excerptOf(words, c.notes),
        href: "/health",
      }));
    },
  },
  {
    type: "transaction",
    group: "Transactions",
    find: async (userId, words) => {
      const rows = await prisma.financeTransaction.findMany({
        where: {
          userId,
          AND: words.map((word) => {
            const contains = { contains: word, mode: "insensitive" as const };
            return { OR: [{ note: contains }, { category: { name: contains } }] };
          }),
        },
        orderBy: [{ occurredOn: "desc" }, { createdAt: "desc" }],
        take: RESULTS_PER_TYPE,
        // Never the amount (B-05 criterion 5).
        select: { id: true, occurredOn: true, note: true, category: { select: { name: true } } },
      });
      return rows.map((t) => ({
        id: t.id,
        title: t.note ? titleOf(t.note) : t.category.name,
        excerpt: [t.note ? t.category.name : null, dayLabel(t.occurredOn)]
          .filter(Boolean)
          .join(" · "),
        href: `/finance?tab=transactions&month=${isoDay(t.occurredOn).slice(0, 7)}`,
      }));
    },
  },
  {
    type: "chat",
    group: "Chats",
    find: async (userId, words) => {
      // Every word in one message; one result per chat.
      const said = matching(words, ["content"]);
      const rows = await prisma.chatSession.findMany({
        where: { userId, messages: { some: { userId, AND: said } } },
        ...newest,
        select: {
          id: true,
          title: true,
          archivedAt: true,
          messages: {
            where: { userId, AND: said },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { content: true },
          },
        },
      });
      return rows.map((s) => ({
        id: s.id,
        title: s.title,
        excerpt: excerptOf(words, plainPreview(s.messages[0]?.content ?? "")),
        href: `/chat?s=${s.id}`,
        mark: markIf(s.archivedAt, "Archived"),
      }));
    },
  },
];

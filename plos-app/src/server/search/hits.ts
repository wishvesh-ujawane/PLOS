import "server-only";
import { formatDay } from "@/lib/dates";
import { titleOf } from "./rules";

/**
 * How a record of each linkable kind is named, opened and marked, shared by universal
 * search (API §7.6a) and related items (§7.6d).
 */
const markIf = (condition: unknown, mark: string) => (condition ? mark : null);
const archivedMark = (record: { archivedAt: Date | null }) => markIf(record.archivedAt, "Archived");

export const taskHit = (t: { id: string; title: string; completedAt: Date | null }) => ({
  id: t.id,
  title: t.title,
  href: `/tasks?item=${t.id}`,
  mark: markIf(t.completedAt, "Done"),
});

export const projectHit = (p: { id: string; title: string; stage: string }) => ({
  id: p.id,
  title: p.title,
  href: `/projects/${p.id}`,
  mark: markIf(p.stage === "ARCHIVED", "Archived"),
});

export const goalHit = (g: {
  id: string;
  title: string;
  completedAt: Date | null;
  archivedAt: Date | null;
}) => ({
  id: g.id,
  title: g.title,
  href: `/goals?item=${g.id}`,
  mark: archivedMark(g) ?? markIf(g.completedAt, "Completed"),
});

export const personHit = (p: { id: string; name: string; archivedAt: Date | null }) => ({
  id: p.id,
  title: p.name,
  href: `/relations/${p.id}`,
  mark: archivedMark(p),
});

export const businessHit = (b: { id: string; name: string; archivedAt: Date | null }) => ({
  id: b.id,
  title: b.name,
  href: `/businesses/${b.id}`,
  mark: archivedMark(b),
});

export const noteHit = (n: { id: string; title: string }) => ({
  id: n.id,
  title: n.title,
  href: `/library?item=${n.id}`,
  mark: null,
});

export const inboxHit = (i: { id: string; content: string }) => ({
  id: i.id,
  title: titleOf(i.content),
  href: `/inbox?item=${i.id}`,
  mark: null,
});

export const journalHit = (day: string, today: string) => ({
  id: day,
  title: formatDay(day, { today }),
  href: `/journal?item=${day}`,
  mark: null,
});

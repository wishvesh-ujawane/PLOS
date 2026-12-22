import "server-only";
import { prisma } from "@/lib/db";

/** About me sections (PRD FR-PRF-01, DATABASE §9.9): general ones in page order, then one per pillar. */
export const GENERAL_ORDER = ["BASICS", "WORK_STYLE", "GOALS", "PEOPLE", "PATTERNS"] as const;
export const TITLES: Record<string, string> = {
  BASICS: "Basics",
  WORK_STYLE: "How I work best",
  GOALS: "Goals and priorities",
  PEOPLE: "People and dates",
  PATTERNS: "Patterns over time",
};

/** One row per general section and per pillar; safe to call on every read. */
export async function ensureSections(userId: string): Promise<void> {
  const pillars = await prisma.pillar.findMany({ where: { userId }, select: { id: true } });
  await prisma.profileSection.createMany({
    data: [
      ...GENERAL_ORDER.map((key) => ({ userId, key })),
      ...pillars.map((p) => ({ userId, key: "PILLAR" as const, pillarId: p.id })),
    ],
    skipDuplicates: true,
  });
}

/** Section summaries and owner notes for AI context (FR-PRF-07); empty sections are left out. */
export async function profileForContext(userId: string): Promise<
  Array<{
    key: string;
    title: string;
    pillarKey: string | null;
    summary: string | null;
    ownerNotes: string | null;
  }>
> {
  const rows = await prisma.profileSection.findMany({
    where: { userId, OR: [{ summary: { not: null } }, { ownerNotes: { not: null } }] },
    include: { pillar: { select: { name: true, key: true, sortOrder: true } } },
  });
  // Same order as the page: Basics, the pillars, then the other general sections.
  const order = (r: (typeof rows)[number]) =>
    r.pillar
      ? 1 + r.pillar.sortOrder / 100
      : r.key === "BASICS"
        ? 0
        : 2 + GENERAL_ORDER.findIndex((k) => k === r.key);
  return [...rows]
    .sort((a, b) => order(a) - order(b))
    .map((r) => ({
      key: r.key,
      title: r.pillar?.name ?? TITLES[r.key] ?? r.key,
      pillarKey: r.pillar?.key ?? null,
      summary: r.summary,
      ownerNotes: r.ownerNotes,
    }));
}

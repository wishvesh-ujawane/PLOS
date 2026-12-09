import "server-only";
import type { LifeEvent, ProfileRevision, ProfileSection } from "@/generated/prisma/client";
import { fromDbDate, toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type {
  LifeEventCreateInput,
  LifeEventUpdateInput,
  SectionUpdateInput,
} from "@/lib/validations/profile";
import { computeFacts, type Fact } from "./facts";

/**
 * About me profile (PRD §7.21, API §7.3). Sections are created on first read;
 * every change to a summary or the owner's notes bumps the version and adds a
 * revision, so any earlier version can be restored (FR-PRF-04, FR-PRF-05).
 */
const SECTION_NOT_FOUND = "This profile section doesn't exist.";
const REVISION_LIMIT = 50;
const GENERAL_ORDER = ["BASICS", "WORK_STYLE", "GOALS", "PEOPLE", "PATTERNS"] as const;
const TITLES: Record<string, string> = {
  BASICS: "Basics",
  WORK_STYLE: "How I work best",
  GOALS: "Goals and priorities",
  PEOPLE: "People and dates",
  PATTERNS: "Patterns over time",
};

export interface ProfileSectionDto {
  id: string;
  key: ProfileSection["key"];
  pillarKey: string | null;
  title: string;
  facts: Fact[];
  summary: string | null;
  summaryAuthor: ProfileSection["summaryAuthor"];
  summaryUpdatedAt: string | null;
  ownerNotes: string | null;
  version: number;
}

export interface LifeEventDto {
  id: string;
  date: string;
  title: string;
  kind: LifeEvent["kind"];
  pillarId: string | null;
  notes: string | null;
  createdAt: string;
}

export interface ProfileRevisionDto {
  id: string;
  version: number;
  summary: string | null;
  ownerNotes: string | null;
  author: ProfileRevision["author"];
  reason: string | null;
  createdAt: string;
}

const toLifeEventDto = (e: LifeEvent): LifeEventDto => ({
  id: e.id,
  date: fromDbDate(e.date),
  title: e.title,
  kind: e.kind,
  pillarId: e.pillarId,
  notes: e.notes,
  createdAt: e.createdAt.toISOString(),
});

const toRevisionDto = (r: ProfileRevision): ProfileRevisionDto => ({
  id: r.id,
  version: r.version,
  summary: r.summary,
  ownerNotes: r.ownerNotes,
  author: r.author,
  reason: r.reason,
  createdAt: r.createdAt.toISOString(),
});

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

export async function getProfile(
  userId: string,
): Promise<{ sections: ProfileSectionDto[]; lifeEvents: LifeEventDto[]; aiStatus: "FALLBACK" }> {
  await ensureSections(userId);
  const [rows, pillars, facts, events] = await Promise.all([
    prisma.profileSection.findMany({ where: { userId } }),
    prisma.pillar.findMany({ where: { userId }, orderBy: { sortOrder: "asc" } }),
    computeFacts(userId),
    prisma.lifeEvent.findMany({ where: { userId }, orderBy: [{ date: "desc" }, { id: "asc" }] }),
  ]);
  const general = (key: (typeof GENERAL_ORDER)[number]) =>
    rows.find((r) => r.key === key && !r.pillarId)!;
  const factsFor: Record<(typeof GENERAL_ORDER)[number], Fact[]> = {
    BASICS: facts.basics,
    WORK_STYLE: facts.workStyle,
    GOALS: facts.goals,
    PEOPLE: facts.people,
    PATTERNS: facts.patterns,
  };
  const dto = (row: ProfileSection, title: string, list: Fact[], pillarKey: string | null) => ({
    id: row.id,
    key: row.key,
    pillarKey,
    title,
    facts: list,
    summary: row.summary,
    summaryAuthor: row.summaryAuthor,
    summaryUpdatedAt: row.summaryUpdatedAt?.toISOString() ?? null,
    ownerNotes: row.ownerNotes,
    version: row.version,
  });
  const pillarSections = pillars.flatMap((p) => {
    const row = rows.find((r) => r.pillarId === p.id);
    return row ? [dto(row, p.name, facts.pillars.get(p.id) ?? [], p.key)] : [];
  });
  return {
    sections: [
      dto(general("BASICS"), TITLES.BASICS!, factsFor.BASICS, null),
      ...pillarSections,
      ...(["WORK_STYLE", "GOALS", "PEOPLE", "PATTERNS"] as const).map((k) =>
        dto(general(k), TITLES[k]!, factsFor[k], null),
      ),
    ],
    lifeEvents: events.map(toLifeEventDto),
    aiStatus: "FALLBACK",
  };
}

async function ownedSection(userId: string, id: string): Promise<ProfileSection> {
  const section = await prisma.profileSection.findFirst({ where: { id, userId } });
  if (!section) throw new AppError("NOT_FOUND", SECTION_NOT_FOUND);
  return section;
}

const STALE = "This section changed since you opened it. Reload to see the latest.";

/** The owner's edit (FR-PRF-05): versioned, with a revision. */
export async function updateSection(
  userId: string,
  id: string,
  input: SectionUpdateInput,
): Promise<{ id: string; version: number }> {
  const current = await ownedSection(userId, id);
  if (current.version !== input.expectedVersion) throw new AppError("CONFLICT", STALE);
  const summaryChanged = input.summary !== undefined && input.summary !== current.summary;
  const notesChanged = input.ownerNotes !== undefined && input.ownerNotes !== current.ownerNotes;
  if (!summaryChanged && !notesChanged) return { id, version: current.version };
  const next = current.version + 1;
  const now = new Date();
  const summary = summaryChanged ? (input.summary ?? null) : current.summary;
  const ownerNotes = notesChanged ? (input.ownerNotes ?? null) : current.ownerNotes;
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.profileSection.updateMany({
      where: { id, userId, version: current.version },
      data: {
        version: next,
        summary,
        ownerNotes,
        ...(summaryChanged ? { summaryAuthor: "OWNER", summaryUpdatedAt: now } : {}),
      },
    });
    if (claimed.count !== 1) throw new AppError("CONFLICT", STALE);
    await tx.profileRevision.create({
      data: {
        userId,
        sectionId: id,
        version: next,
        summary,
        ownerNotes,
        author: "OWNER",
        reason:
          summaryChanged && notesChanged
            ? "You edited the summary and your notes"
            : summaryChanged
              ? "You edited the summary"
              : "You edited your notes",
      },
    });
  });
  return { id, version: next };
}

export async function listRevisions(userId: string, id: string): Promise<ProfileRevisionDto[]> {
  await ownedSection(userId, id);
  const rows = await prisma.profileRevision.findMany({
    where: { sectionId: id, userId },
    orderBy: { version: "desc" },
    take: REVISION_LIMIT,
  });
  return rows.map(toRevisionDto);
}

/** Undo (FR-PRF-04): copies an earlier version back as a new revision. */
export async function restoreRevision(
  userId: string,
  id: string,
  revisionId: string,
): Promise<{ id: string; version: number }> {
  const current = await ownedSection(userId, id);
  const revision = await prisma.profileRevision.findFirst({
    where: { id: revisionId, sectionId: id, userId },
  });
  if (!revision) throw new AppError("NOT_FOUND", "This version doesn't exist.");
  const next = current.version + 1;
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.profileSection.updateMany({
      where: { id, userId, version: current.version },
      data: {
        version: next,
        summary: revision.summary,
        ownerNotes: revision.ownerNotes,
        summaryAuthor: "OWNER",
        summaryUpdatedAt: now,
      },
    });
    if (claimed.count !== 1) throw new AppError("CONFLICT", STALE);
    await tx.profileRevision.create({
      data: {
        userId,
        sectionId: id,
        version: next,
        summary: revision.summary,
        ownerNotes: revision.ownerNotes,
        author: "OWNER",
        reason: `Restored version ${revision.version}`,
      },
    });
  });
  return { id, version: next };
}

/** "Refresh profile" (FR-PRF-03): facts are always fresh; the AI rewrite arrives in Phase 10. */
export function refreshProfile(): { aiStatus: "FALLBACK" } {
  return { aiStatus: "FALLBACK" };
}

/** Section summaries and owner notes for AI context (FR-PRF-07); empty sections are left out. */
export async function profileForContext(
  userId: string,
): Promise<
  Array<{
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
      title: r.pillar?.name ?? TITLES[r.key] ?? r.key,
      pillarKey: r.pillar?.key ?? null,
      summary: r.summary,
      ownerNotes: r.ownerNotes,
    }));
}

// Life events (FR-PRF-06)

async function checkPillar(userId: string, pillarId: string | null | undefined) {
  if (!pillarId) return;
  const found = await prisma.pillar.findFirst({
    where: { id: pillarId, userId },
    select: { id: true },
  });
  if (!found) throw new AppError("NOT_FOUND", "This pillar doesn't exist.");
}

export async function listLifeEvents(userId: string): Promise<LifeEventDto[]> {
  const rows = await prisma.lifeEvent.findMany({
    where: { userId },
    orderBy: [{ date: "desc" }, { id: "asc" }],
  });
  return rows.map(toLifeEventDto);
}

export async function createLifeEvent(
  userId: string,
  input: LifeEventCreateInput,
): Promise<LifeEventDto> {
  await checkPillar(userId, input.pillarId);
  const row = await prisma.lifeEvent.create({
    data: {
      userId,
      date: toDbDate(input.date),
      title: input.title,
      kind: input.kind,
      pillarId: input.pillarId ?? null,
      notes: input.notes ?? null,
    },
  });
  return toLifeEventDto(row);
}

export async function updateLifeEvent(
  userId: string,
  id: string,
  input: LifeEventUpdateInput,
): Promise<LifeEventDto> {
  const current = await prisma.lifeEvent.findFirst({ where: { id, userId } });
  if (!current) throw new AppError("NOT_FOUND", "This life event doesn't exist.");
  await checkPillar(userId, input.pillarId);
  const { date, ...rest } = input;
  const row = await prisma.lifeEvent.update({
    where: { id },
    data: { ...rest, ...(date ? { date: toDbDate(date) } : {}) },
  });
  return toLifeEventDto(row);
}

export async function deleteLifeEvent(userId: string, id: string): Promise<null> {
  const { count } = await prisma.lifeEvent.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", "This life event doesn't exist.");
  return null;
}

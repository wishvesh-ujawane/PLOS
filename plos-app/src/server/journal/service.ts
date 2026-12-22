import "server-only";
import type { DailyEntry, Journal, Prisma } from "@/generated/prisma/client";
import { diffDays, fromDbDate, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { runAfterResponse } from "@/lib/http";
import { docToText } from "@/lib/tiptap";
import type { DailyEntryInput, JournalInput } from "@/lib/validations/journal";
import { learnFromJournal } from "@/server/memory/extract";

/**
 * Daily entries and the rich-text journal (PRD FR-JRN-01..04, API §7.7).
 * Both autosave with `expectedUpdatedAt`: a stale value is a 409, so edits
 * from two devices never overwrite each other silently (API §3.5).
 */
export const MAX_ENTRY_RANGE_DAYS = 31;
const STALE = "This changed elsewhere. Reload to see the latest.";

export interface DailyEntryDto {
  date: string;
  oneThing: string | null;
  oneThingDone: boolean;
  oneThingDoneAt: string | null;
  did: string | null;
  offTrack: string | null;
  mood: number | null;
  energy: number | null;
  workMode: DailyEntry["workMode"];
  createdAt: string;
  updatedAt: string;
}

export interface JournalDto {
  date: string;
  contentJson: unknown;
  contentText: string;
  createdAt: string;
  updatedAt: string;
}

function toEntryDto(e: DailyEntry): DailyEntryDto {
  return {
    date: fromDbDate(e.date),
    oneThing: e.oneThing,
    oneThingDone: e.oneThingDoneAt !== null,
    oneThingDoneAt: e.oneThingDoneAt?.toISOString() ?? null,
    did: e.did,
    offTrack: e.offTrack,
    mood: e.mood,
    energy: e.energy,
    workMode: e.workMode,
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
  };
}

function toJournalDto(j: Journal): JournalDto {
  return {
    date: fromDbDate(j.date),
    contentJson: j.contentJson,
    contentText: j.contentText,
    createdAt: j.createdAt.toISOString(),
    updatedAt: j.updatedAt.toISOString(),
  };
}

function checkPastOrToday(date: string) {
  if (date > todayIst()) {
    throw new AppError("VALIDATION_FAILED", "You can't write about a future day yet.", {
      fields: { date: "You can't write about a future day yet." },
    });
  }
}

/** Entries in a range (at most 31 days), oldest first. */
export async function listEntries(
  userId: string,
  from: string,
  to: string,
): Promise<DailyEntryDto[]> {
  const span = diffDays(from, to);
  if (span < 0 || span >= MAX_ENTRY_RANGE_DAYS) {
    throw new AppError("VALIDATION_FAILED", "Pick a range of at most 31 days.", {
      fields: { to: "Pick a range of at most 31 days." },
    });
  }
  const rows = await prisma.dailyEntry.findMany({
    where: { userId, date: { gte: toDbDate(from), lte: toDbDate(to) } },
    orderBy: { date: "asc" },
  });
  return rows.map(toEntryDto);
}

export async function getEntry(userId: string, date: string): Promise<DailyEntryDto | null> {
  const row = await prisma.dailyEntry.findUnique({
    where: { userId_date: { userId, date: toDbDate(date) } },
  });
  return row ? toEntryDto(row) : null;
}

/** A save based on nothing (no version) that would replace something already written. */
function replacesWithoutVersion(
  current: DailyEntry,
  fields: Partial<Pick<DailyEntry, "oneThing" | "did" | "offTrack" | "mood" | "energy">>,
  oneThingDone: boolean | undefined,
): boolean {
  if (oneThingDone === false && current.oneThingDoneAt) return true;
  return (["oneThing", "did", "offTrack", "mood", "energy"] as const).some(
    (key) => fields[key] !== undefined && current[key] !== null && current[key] !== fields[key],
  );
}

/**
 * Autosave. Creates the row on the first save. With `expectedUpdatedAt`, the
 * write only happens if the stored row is still that version. Without it, only
 * empty fields may be filled: a screen that never saw the day can't replace
 * what was written elsewhere (D-01).
 */
export async function saveEntry(
  userId: string,
  date: string,
  input: DailyEntryInput,
  now = new Date(),
): Promise<DailyEntryDto> {
  checkPastOrToday(date);
  const { expectedUpdatedAt, oneThingDone, ...fields } = input;
  const key = { userId_date: { userId, date: toDbDate(date) } };
  const current = await prisma.dailyEntry.findUnique({ where: key });

  const data: Prisma.DailyEntryUpdateInput = { ...fields };
  if (oneThingDone !== undefined) {
    data.oneThingDoneAt = oneThingDone ? (current?.oneThingDoneAt ?? now) : null;
  } else if (fields.oneThing !== undefined && fields.oneThing !== current?.oneThing) {
    // A new One Thing starts not done.
    data.oneThingDoneAt = null;
  }

  if (!current) {
    if (expectedUpdatedAt) throw new AppError("CONFLICT", STALE);
    try {
      const created = await prisma.dailyEntry.create({
        data: {
          userId,
          date: toDbDate(date),
          ...fields,
          oneThingDoneAt: oneThingDone ? now : null,
        },
      });
      return toEntryDto(created);
    } catch (err) {
      // Another device created the day first: this save is based on nothing.
      if ((err as { code?: string }).code === "P2002") throw new AppError("CONFLICT", STALE);
      throw err;
    }
  }

  if (!expectedUpdatedAt && replacesWithoutVersion(current, fields, oneThingDone)) {
    throw new AppError("CONFLICT", STALE);
  }
  const { count } = await prisma.dailyEntry.updateMany({
    where: {
      id: current.id,
      updatedAt: expectedUpdatedAt ? new Date(expectedUpdatedAt) : current.updatedAt,
    },
    data: data as Prisma.DailyEntryUpdateManyMutationInput,
  });
  if (count === 0) throw new AppError("CONFLICT", STALE);
  return toEntryDto(await prisma.dailyEntry.findUniqueOrThrow({ where: { id: current.id } }));
}

export async function getJournal(userId: string, date: string): Promise<JournalDto | null> {
  const row = await prisma.journal.findUnique({
    where: { userId_date: { userId, date: toDbDate(date) } },
  });
  return row ? toJournalDto(row) : null;
}

/** Autosave of the rich-text journal; `content_text` is derived here, never sent by the client. */
/** FR-AIM-02: a saved journal may teach the AI (only when the owner turned it on). */
async function learnAfterSave(userId: string, row: Journal): Promise<JournalDto> {
  await runAfterResponse(() => learnFromJournal(userId, { id: row.id, text: row.contentText }));
  return toJournalDto(row);
}
export async function saveJournal(
  userId: string,
  date: string,
  input: JournalInput,
): Promise<JournalDto> {
  checkPastOrToday(date);
  const contentJson = input.contentJson as unknown as Prisma.InputJsonValue;
  const contentText = docToText(input.contentJson);
  const key = { userId_date: { userId, date: toDbDate(date) } };
  const current = await prisma.journal.findUnique({
    where: key,
    select: { id: true, contentText: true, updatedAt: true },
  });

  if (!current) {
    if (input.expectedUpdatedAt) throw new AppError("CONFLICT", STALE);
    try {
      return await learnAfterSave(
        userId,
        await prisma.journal.create({
          data: { userId, date: toDbDate(date), contentJson, contentText },
        }),
      );
    } catch (err) {
      if ((err as { code?: string }).code === "P2002") throw new AppError("CONFLICT", STALE);
      throw err;
    }
  }

  // Without a version, only an empty day may be filled (D-01).
  if (!input.expectedUpdatedAt && current.contentText && current.contentText !== contentText) {
    throw new AppError("CONFLICT", STALE);
  }
  const { count } = await prisma.journal.updateMany({
    where: {
      id: current.id,
      updatedAt: input.expectedUpdatedAt ? new Date(input.expectedUpdatedAt) : current.updatedAt,
    },
    data: { contentJson, contentText },
  });
  if (count === 0) throw new AppError("CONFLICT", STALE);
  return learnAfterSave(
    userId,
    await prisma.journal.findUniqueOrThrow({ where: { id: current.id } }),
  );
}

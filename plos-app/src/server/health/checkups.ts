import "server-only";
import type { Checkup } from "@/generated/prisma/client";
import { fromDbDate, toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { nextDueFrom } from "@/lib/health";
import type { CheckupCreateInput, CheckupUpdateInput } from "@/lib/validations/health";
import { assertSaved, atVersion } from "@/lib/versions";
import { checkNotFuture } from "./service";

/**
 * Checkups (PRD FR-HLT-04, API §7.13): how often they repeat, when they were
 * last done and when they're next due. Every id is looked up with the owner.
 */
const NOT_FOUND = "This checkup doesn't exist.";

export interface CheckupDto {
  id: string;
  type: string;
  intervalMonths: number | null;
  lastDoneOn: string | null;
  nextDueOn: string | null;
  notes: string | null;
  updatedAt: string;
}

const day = (d: Date | null) => (d ? fromDbDate(d) : null);
const dbDay = (v: string | null | undefined) => (v ? toDbDate(v) : null);

function toCheckupDto(c: Checkup): CheckupDto {
  return {
    id: c.id,
    type: c.type,
    intervalMonths: c.intervalMonths,
    lastDoneOn: day(c.lastDoneOn),
    nextDueOn: day(c.nextDueOn),
    notes: c.notes,
    updatedAt: c.updatedAt.toISOString(),
  };
}

async function ownedCheckup(userId: string, id: string): Promise<Checkup> {
  const c = await prisma.checkup.findFirst({ where: { id, userId } });
  if (!c) throw new AppError("NOT_FOUND", NOT_FOUND);
  return c;
}

/** Soonest due first; checkups without a due date last. */
export async function listCheckups(userId: string): Promise<CheckupDto[]> {
  const rows = await prisma.checkup.findMany({
    where: { userId },
    orderBy: [{ nextDueOn: { sort: "asc", nulls: "last" } }, { type: "asc" }, { id: "asc" }],
  });
  return rows.map(toCheckupDto);
}

export async function createCheckup(
  userId: string,
  input: CheckupCreateInput,
): Promise<CheckupDto> {
  const nextDue =
    input.nextDueOn ?? nextDueFrom(input.lastDoneOn ?? null, input.intervalMonths ?? null);
  const c = await prisma.checkup.create({
    data: {
      userId,
      type: input.type,
      intervalMonths: input.intervalMonths ?? null,
      lastDoneOn: dbDay(input.lastDoneOn),
      nextDueOn: dbDay(nextDue),
      notes: input.notes ?? null,
    },
  });
  return toCheckupDto(c);
}

export async function updateCheckup(
  userId: string,
  id: string,
  input: CheckupUpdateInput,
): Promise<CheckupDto> {
  const current = await ownedCheckup(userId, id);
  const { lastDoneOn, nextDueOn, expectedUpdatedAt, ...rest } = input;
  const last = lastDoneOn === undefined ? day(current.lastDoneOn) : lastDoneOn;
  const interval =
    input.intervalMonths === undefined ? current.intervalMonths : input.intervalMonths;
  // An explicit due date wins; otherwise it follows a changed last date or interval.
  const recompute = lastDoneOn !== undefined || input.intervalMonths !== undefined;
  const next =
    nextDueOn !== undefined
      ? nextDueOn
      : recompute
        ? (nextDueFrom(last, interval) ?? day(current.nextDueOn))
        : day(current.nextDueOn);
  const { count } = await prisma.checkup.updateMany({
    where: { id, userId, ...atVersion(expectedUpdatedAt) },
    data: { ...rest, lastDoneOn: dbDay(last), nextDueOn: dbDay(next) },
  });
  assertSaved(count, expectedUpdatedAt, "checkup");
  return toCheckupDto(await ownedCheckup(userId, id));
}

/** Marks it done on `doneOn` and moves the next due date on by the interval. */
export async function completeCheckup(
  userId: string,
  id: string,
  doneOn: string,
): Promise<CheckupDto> {
  const current = await ownedCheckup(userId, id);
  checkNotFuture(doneOn);
  const c = await prisma.checkup.update({
    where: { id },
    data: {
      lastDoneOn: toDbDate(doneOn),
      nextDueOn: dbDay(nextDueFrom(doneOn, current.intervalMonths)),
    },
  });
  return toCheckupDto(c);
}

export async function deleteCheckup(userId: string, id: string): Promise<null> {
  const { count } = await prisma.checkup.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", NOT_FOUND);
  return null;
}

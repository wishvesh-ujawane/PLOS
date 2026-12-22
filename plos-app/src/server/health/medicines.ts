import "server-only";
import type { Medication } from "@/generated/prisma/client";
import { addDays, fromDbDate, istDayRange, istMinutes, todayIst, toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { MISSED_AFTER_MINUTES, doseTimesOn } from "@/lib/health";
import type {
  DoseInput,
  MedicationCreateInput,
  MedicationUpdateInput,
} from "@/lib/validations/health";
import { assertSaved, atVersion } from "@/lib/versions";

/**
 * Medicines and doses (PRD FR-HLT-03, API §7.13). The dose is free text as
 * prescribed; PLOS never calculates or suggests doses. Every id is looked up
 * with the owner (API §2.2).
 */
const MED_NOT_FOUND = "This medicine doesn't exist.";

export interface MedicationDto {
  id: string;
  name: string;
  dose: string;
  timesMin: number[];
  daysOfWeek: number[];
  startDate: string;
  endDate: string | null;
  active: boolean;
  notes: string | null;
  updatedAt: string;
}

export interface DoseDto {
  medicationId: string;
  name: string;
  dose: string;
  scheduledFor: string;
  timeMin: number;
  status: "TAKEN" | "SKIPPED" | "MISSED" | null;
}

const day = (d: Date | null) => (d ? fromDbDate(d) : null);

function toMedicationDto(m: Medication): MedicationDto {
  return {
    id: m.id,
    name: m.name,
    dose: m.dose,
    timesMin: [...m.timesMin].sort((a, b) => a - b),
    daysOfWeek: m.daysOfWeek,
    startDate: fromDbDate(m.startDate),
    endDate: day(m.endDate),
    active: m.active,
    notes: m.notes,
    updatedAt: m.updatedAt.toISOString(),
  };
}

async function ownedMedication(userId: string, id: string): Promise<Medication> {
  const med = await prisma.medication.findFirst({ where: { id, userId } });
  if (!med) throw new AppError("NOT_FOUND", MED_NOT_FOUND);
  return med;
}

export async function listMedications(userId: string): Promise<MedicationDto[]> {
  const rows = await prisma.medication.findMany({
    where: { userId },
    orderBy: [{ active: "desc" }, { name: "asc" }, { id: "asc" }],
  });
  return rows.map(toMedicationDto);
}

export async function createMedication(
  userId: string,
  input: MedicationCreateInput,
): Promise<MedicationDto> {
  const med = await prisma.medication.create({
    data: {
      userId,
      name: input.name,
      dose: input.dose,
      timesMin: input.timesMin,
      daysOfWeek: input.daysOfWeek ?? [],
      startDate: toDbDate(input.startDate),
      endDate: input.endDate ? toDbDate(input.endDate) : null,
      active: input.active ?? true,
      notes: input.notes ?? null,
    },
  });
  return toMedicationDto(med);
}

const sameNumbers = (a: readonly number[], b: readonly number[]) =>
  [...new Set(a)].sort((x, y) => x - y).join() === [...new Set(b)].sort((x, y) => x - y).join();

/**
 * Whether an edit starts a new schedule: other times, days or start date, or
 * taking it up again after it was stopped or had ended. The form sends every
 * field, so the values are compared.
 */
function startsNewSchedule(current: Medication, input: MedicationUpdateInput, now: Date): boolean {
  const ended = current.endDate !== null && fromDbDate(current.endDate) < todayIst(now);
  return (
    (input.timesMin !== undefined && !sameNumbers(input.timesMin, current.timesMin)) ||
    (input.daysOfWeek !== undefined && !sameNumbers(input.daysOfWeek, current.daysOfWeek)) ||
    (!!input.startDate && input.startDate !== fromDbDate(current.startDate)) ||
    (input.active === true && !current.active) ||
    (ended && input.endDate !== undefined && input.endDate !== day(current.endDate))
  );
}

export async function updateMedication(
  userId: string,
  id: string,
  input: MedicationUpdateInput,
  now = new Date(),
): Promise<MedicationDto> {
  const current = await ownedMedication(userId, id);
  const { startDate, endDate, expectedUpdatedAt, ...rest } = input;
  const start = startDate ?? fromDbDate(current.startDate);
  const end = endDate === undefined ? day(current.endDate) : endDate;
  if (end && end < start) {
    throw new AppError("VALIDATION_FAILED", "End on or after the start date.", {
      fields: { endDate: "End on or after the start date." },
    });
  }
  const { count } = await prisma.medication.updateMany({
    where: { id, userId, ...atVersion(expectedUpdatedAt) },
    data: {
      ...rest,
      ...(startDate ? { startDate: toDbDate(startDate) } : {}),
      ...(endDate === undefined ? {} : { endDate: endDate ? toDbDate(endDate) : null }),
      // Doses before a new schedule were never expected, so they can't be missed.
      ...(startsNewSchedule(current, input, now) ? { scheduleFrom: now } : {}),
    },
  });
  assertSaved(count, expectedUpdatedAt, "medicine");
  return toMedicationDto(await ownedMedication(userId, id));
}

export async function deleteMedication(userId: string, id: string): Promise<null> {
  const { count } = await prisma.medication.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", MED_NOT_FOUND);
  return null;
}

function scheduleOf(m: Medication) {
  return {
    timesMin: m.timesMin,
    daysOfWeek: m.daysOfWeek,
    startDate: fromDbDate(m.startDate),
    endDate: day(m.endDate),
    active: m.active,
  };
}

const instantOf = (date: string, minutes: number) =>
  new Date(istDayRange(date).start.getTime() + minutes * 60_000);

/**
 * The day's doses for active medicines, with what was recorded (API §7.13).
 * Times before `schedule_from` (the medicine was added or its schedule changed
 * later) weren't expected: they're listed only if something was recorded.
 */
export async function dosesOn(userId: string, date: string): Promise<DoseDto[]> {
  const { start, end } = istDayRange(date);
  const [meds, recorded] = await Promise.all([
    prisma.medication.findMany({ where: { userId, active: true }, orderBy: { name: "asc" } }),
    prisma.medicationDose.findMany({
      where: { userId, scheduledFor: { gte: start, lt: end } },
      select: { medicationId: true, scheduledFor: true, status: true },
    }),
  ]);
  const statusOf = new Map(
    recorded.map((r) => [`${r.medicationId}:${r.scheduledFor.toISOString()}`, r.status]),
  );
  return meds
    .flatMap((m) =>
      doseTimesOn(scheduleOf(m), date).flatMap((timeMin) => {
        const instant = instantOf(date, timeMin);
        const at = instant.toISOString();
        const status = statusOf.get(`${m.id}:${at}`) ?? null;
        if (status === null && instant < m.scheduleFrom) return [];
        return [
          { medicationId: m.id, name: m.name, dose: m.dose, scheduledFor: at, timeMin, status },
        ];
      }),
    )
    .sort((a, b) => a.timeMin - b.timeMin || a.name.localeCompare(b.name));
}

/** Records a dose as taken or skipped; recording again replaces it (also a MISSED one). */
export async function recordDose(
  userId: string,
  medicationId: string,
  input: DoseInput,
  now = new Date(),
): Promise<{ medicationId: string; scheduledFor: string; status: string }> {
  const med = await ownedMedication(userId, medicationId);
  const at = new Date(input.scheduledFor);
  const date = todayIst(at);
  if (date > todayIst(now) || !doseTimesOn(scheduleOf(med), date).includes(istMinutes(at))) {
    throw new AppError("VALIDATION_FAILED", "This medicine isn't scheduled at that time.", {
      fields: { scheduledFor: "This medicine isn't scheduled at that time." },
    });
  }
  const dose = await prisma.medicationDose.upsert({
    where: { medicationId_scheduledFor: { medicationId, scheduledFor: at } },
    create: { userId, medicationId, scheduledFor: at, status: input.status, recordedAt: now },
    update: { status: input.status, recordedAt: now },
  });
  return { medicationId, scheduledFor: dose.scheduledFor.toISOString(), status: dose.status };
}

/**
 * Tick job (DATABASE §8.7): doses from today and yesterday still unrecorded 2
 * hours after their time are written as MISSED. Repeat-safe (one row per dose).
 */
export async function markMissedDoses(userId: string, now = new Date()): Promise<number> {
  const today = todayIst(now);
  const cutoff = now.getTime() - MISSED_AFTER_MINUTES * 60_000;
  const due: Array<{ medicationId: string; scheduledFor: Date }> = [];
  for (const date of [addDays(today, -1), today]) {
    for (const d of await dosesOn(userId, date)) {
      if (d.status === null && new Date(d.scheduledFor).getTime() <= cutoff) {
        due.push({ medicationId: d.medicationId, scheduledFor: new Date(d.scheduledFor) });
      }
    }
  }
  if (due.length === 0) return 0;
  const { count } = await prisma.medicationDose.createMany({
    data: due.map((d) => ({ userId, ...d, status: "MISSED" as const, recordedAt: now })),
    skipDuplicates: true,
  });
  return count;
}

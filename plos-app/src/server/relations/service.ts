import "server-only";
import type { ContactLog, KeyDate, Person, Task } from "@/generated/prisma/client";
import { diffDays, fromDbDate, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import {
  KEPT_PROMISES_SHOWN,
  nextOccurrence,
  reachOutStatus,
  splitPromises,
} from "@/lib/relations";
import type {
  ContactCreateInput,
  KeyDateCreateInput,
  KeyDateUpdateInput,
  PersonCreateInput,
  PersonUpdateInput,
} from "@/lib/validations/relations";
import { assertSaved, atVersion } from "@/lib/versions";
import { removeLinks } from "@/server/links/remove";

/**
 * People, contact logs and key dates (PRD §7.12, API §7.14). Every id is looked
 * up together with the owner; anything not owned is NOT_FOUND (API §2.2).
 */
const CONTACT_HISTORY_LIMIT = 50;
const PERSON_NOT_FOUND = "This person doesn't exist.";
const KEY_DATE_NOT_FOUND = "This key date doesn't exist.";

export interface PersonDto {
  id: string;
  name: string;
  relationship: string | null;
  city: string | null;
  notes: string | null;
  contactEveryDays: number | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  lastContactOn: string | null;
  dueToReachOut: boolean;
  openPromises: number;
}

/** A task that belongs to a person (FR-REL-06): what their page shows of it. */
export interface PromiseDto {
  id: string;
  title: string;
  priority: Task["priority"];
  dueDate: string | null;
  plannedFor: string | null;
  completedAt: string | null;
  source: Task["source"];
  createdAt: string;
}

export interface ContactLogDto {
  id: string;
  personId: string;
  contactedOn: string;
  note: string | null;
  createdAt: string;
}

export interface KeyDateDto {
  id: string;
  personId: string | null;
  title: string;
  date: string;
  repeatsYearly: boolean;
  leadDays: number[];
  createdAt: string;
  updatedAt: string;
  nextOccurrence: string | null;
}

export interface PersonDetailDto extends PersonDto {
  keyDates: KeyDateDto[];
  contacts: ContactLogDto[];
  /** Open ones soonest first; the last few kept, newest first. */
  promises: { open: PromiseDto[]; kept: PromiseDto[] };
}

export interface UpcomingKeyDate {
  keyDate: KeyDateDto;
  nextOccurrence: string;
  daysAway: number;
}

function toPersonDto(
  p: Person,
  lastContactOn: string | null,
  openPromises: number,
  today: string,
): PersonDto {
  const { dueToReachOut } = reachOutStatus(
    {
      contactEveryDays: p.contactEveryDays,
      archived: p.archivedAt !== null,
      addedOn: todayIst(p.createdAt),
    },
    lastContactOn,
    today,
  );
  return {
    id: p.id,
    name: p.name,
    relationship: p.relationship,
    city: p.city,
    notes: p.notes,
    contactEveryDays: p.contactEveryDays,
    archivedAt: p.archivedAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    lastContactOn,
    dueToReachOut,
    openPromises,
  };
}

// Promises: tasks linked to a person (no table of their own).

const PROMISE_SELECT = {
  id: true,
  title: true,
  priority: true,
  dueDate: true,
  plannedFor: true,
  completedAt: true,
  source: true,
  createdAt: true,
} as const;

type PromiseRow = Pick<Task, keyof typeof PROMISE_SELECT>;

function toPromiseDto(t: PromiseRow): PromiseDto {
  return {
    id: t.id,
    title: t.title,
    priority: t.priority,
    dueDate: t.dueDate ? fromDbDate(t.dueDate) : null,
    plannedFor: t.plannedFor ? fromDbDate(t.plannedFor) : null,
    completedAt: t.completedAt?.toISOString() ?? null,
    source: t.source,
    createdAt: t.createdAt.toISOString(),
  };
}

async function promisesOf(userId: string, personId: string, today: string) {
  const [open, kept] = await Promise.all([
    prisma.task.findMany({
      where: { userId, personId, completedAt: null },
      select: PROMISE_SELECT,
    }),
    prisma.task.findMany({
      where: { userId, personId, completedAt: { not: null } },
      orderBy: [{ completedAt: "desc" }, { id: "desc" }],
      take: KEPT_PROMISES_SHOWN,
      select: PROMISE_SELECT,
    }),
  ]);
  return splitPromises([...open, ...kept].map(toPromiseDto), today);
}

async function openPromiseCounts(userId: string): Promise<Map<string | null, number>> {
  const rows = await prisma.task.groupBy({
    by: ["personId"],
    where: { userId, personId: { not: null }, completedAt: null },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.personId, r._count._all]));
}

function toContactDto(c: ContactLog): ContactLogDto {
  return {
    id: c.id,
    personId: c.personId,
    contactedOn: fromDbDate(c.contactedOn),
    note: c.note,
    createdAt: c.createdAt.toISOString(),
  };
}

function toKeyDateDto(k: KeyDate, today: string): KeyDateDto {
  const date = fromDbDate(k.date);
  return {
    id: k.id,
    personId: k.personId,
    title: k.title,
    date,
    repeatsYearly: k.repeatsYearly,
    leadDays: k.leadDays,
    createdAt: k.createdAt.toISOString(),
    updatedAt: k.updatedAt.toISOString(),
    nextOccurrence: nextOccurrence(date, k.repeatsYearly, today),
  };
}

/** Latest contact day per person (index `contact_logs(user_id, person_id, contacted_on DESC)`). */
export async function lastContactDays(userId: string): Promise<Map<string, string>> {
  const rows = await prisma.contactLog.groupBy({
    by: ["personId"],
    where: { userId },
    _max: { contactedOn: true },
  });
  const map = new Map<string, string>();
  for (const r of rows) {
    if (r._max.contactedOn) map.set(r.personId, fromDbDate(r._max.contactedOn));
  }
  return map;
}

async function lastContactOf(userId: string, personId: string): Promise<string | null> {
  const last = await prisma.contactLog.findFirst({
    where: { userId, personId },
    orderBy: { contactedOn: "desc" },
    select: { contactedOn: true },
  });
  return last ? fromDbDate(last.contactedOn) : null;
}

async function ownedPerson(userId: string, id: string): Promise<Person> {
  const person = await prisma.person.findFirst({ where: { id, userId } });
  if (!person) throw new AppError("NOT_FOUND", PERSON_NOT_FOUND);
  return person;
}

// People

export async function listPeople(
  userId: string,
  options: { archived?: boolean; today?: string } = {},
): Promise<PersonDto[]> {
  const today = options.today ?? todayIst();
  const [people, last, promised] = await Promise.all([
    prisma.person.findMany({
      where: { userId, archivedAt: options.archived ? { not: null } : null },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    lastContactDays(userId),
    openPromiseCounts(userId),
  ]);
  return people.map((p) => toPersonDto(p, last.get(p.id) ?? null, promised.get(p.id) ?? 0, today));
}

export async function getPerson(
  userId: string,
  id: string,
  today = todayIst(),
): Promise<PersonDetailDto> {
  const person = await ownedPerson(userId, id);
  const [keyDates, contacts, promises] = await Promise.all([
    prisma.keyDate.findMany({ where: { userId, personId: id } }),
    prisma.contactLog.findMany({
      where: { userId, personId: id },
      orderBy: [{ contactedOn: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      take: CONTACT_HISTORY_LIMIT,
    }),
    promisesOf(userId, id, today),
  ]);
  const lastContactOn = contacts[0] ? fromDbDate(contacts[0].contactedOn) : null;
  return {
    ...toPersonDto(person, lastContactOn, promises.open.length, today),
    keyDates: keyDates.map((k) => toKeyDateDto(k, today)).sort(byNextOccurrence),
    contacts: contacts.map(toContactDto),
    promises,
  };
}

export async function createPerson(userId: string, input: PersonCreateInput): Promise<PersonDto> {
  const person = await prisma.person.create({
    data: {
      userId,
      name: input.name,
      relationship: input.relationship ?? null,
      city: input.city ?? null,
      notes: input.notes ?? null,
      contactEveryDays: input.contactEveryDays ?? null,
    },
  });
  return toPersonDto(person, null, 0, todayIst());
}

export async function updatePerson(
  userId: string,
  id: string,
  input: PersonUpdateInput,
): Promise<PersonDto> {
  const current = await ownedPerson(userId, id);
  const { archived, expectedUpdatedAt, ...fields } = input;
  const archivedAt =
    archived === undefined ? undefined : archived ? (current.archivedAt ?? new Date()) : null;
  const { count } = await prisma.person.updateMany({
    where: { id, userId, ...atVersion(expectedUpdatedAt) },
    data: { ...fields, ...(archivedAt === undefined ? {} : { archivedAt }) },
  });
  assertSaved(count, expectedUpdatedAt, "person");
  return toPersonDto(
    await ownedPerson(userId, id),
    await lastContactOf(userId, id),
    await prisma.task.count({ where: { userId, personId: id, completedAt: null } }),
    todayIst(),
  );
}

/** Deletes the person and their contact history; their key dates stay, unlinked. */
export async function deletePerson(userId: string, id: string): Promise<null> {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.person.deleteMany({ where: { id, userId } });
    if (count === 0) throw new AppError("NOT_FOUND", PERSON_NOT_FOUND);
    await removeLinks(tx, userId, "person", id);
  });
  return null;
}

// Contact logs

export async function logContact(
  userId: string,
  personId: string,
  input: ContactCreateInput,
  today = todayIst(),
): Promise<ContactLogDto> {
  await ownedPerson(userId, personId);
  if (input.contactedOn > today) {
    throw new AppError("VALIDATION_FAILED", "Pick today or an earlier day.", {
      fields: { contactedOn: "Pick today or an earlier day." },
    });
  }
  const log = await prisma.contactLog.create({
    data: { userId, personId, contactedOn: toDbDate(input.contactedOn), note: input.note ?? null },
  });
  return toContactDto(log);
}

export async function deleteContact(userId: string, id: string): Promise<null> {
  const { count } = await prisma.contactLog.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", "This contact entry doesn't exist.");
  return null;
}

// Key dates

function byNextOccurrence(a: KeyDateDto, b: KeyDateDto): number {
  if (a.nextOccurrence !== b.nextOccurrence) {
    if (a.nextOccurrence === null) return 1;
    if (b.nextOccurrence === null) return -1;
    return a.nextOccurrence < b.nextOccurrence ? -1 : 1;
  }
  return a.title.localeCompare(b.title);
}

/** All key dates, soonest next occurrence first; passed one-off dates last. */
export async function listKeyDates(userId: string, today = todayIst()): Promise<KeyDateDto[]> {
  const rows = await prisma.keyDate.findMany({ where: { userId } });
  return rows.map((k) => toKeyDateDto(k, today)).sort(byNextOccurrence);
}

export async function upcomingKeyDates(
  userId: string,
  days: number,
  today = todayIst(),
): Promise<UpcomingKeyDate[]> {
  const all = await listKeyDates(userId, today);
  return all.flatMap((keyDate) => {
    if (keyDate.nextOccurrence === null) return [];
    const daysAway = diffDays(today, keyDate.nextOccurrence);
    return daysAway <= days ? [{ keyDate, nextOccurrence: keyDate.nextOccurrence, daysAway }] : [];
  });
}

async function ownedKeyDate(userId: string, id: string): Promise<KeyDate> {
  const keyDate = await prisma.keyDate.findFirst({ where: { id, userId } });
  if (!keyDate) throw new AppError("NOT_FOUND", KEY_DATE_NOT_FOUND);
  return keyDate;
}

async function checkPersonLink(userId: string, personId: string | null | undefined) {
  if (personId) await ownedPerson(userId, personId);
}

export async function createKeyDate(
  userId: string,
  input: KeyDateCreateInput,
): Promise<KeyDateDto> {
  await checkPersonLink(userId, input.personId);
  const row = await prisma.keyDate.create({
    data: {
      userId,
      title: input.title,
      date: toDbDate(input.date),
      personId: input.personId ?? null,
      ...(input.repeatsYearly === undefined ? {} : { repeatsYearly: input.repeatsYearly }),
      ...(input.leadDays === undefined ? {} : { leadDays: input.leadDays }),
    },
  });
  return toKeyDateDto(row, todayIst());
}

export async function updateKeyDate(
  userId: string,
  id: string,
  input: KeyDateUpdateInput,
): Promise<KeyDateDto> {
  await ownedKeyDate(userId, id);
  await checkPersonLink(userId, input.personId);
  const { date, expectedUpdatedAt, ...rest } = input;
  const { count } = await prisma.keyDate.updateMany({
    where: { id, userId, ...atVersion(expectedUpdatedAt) },
    data: { ...rest, ...(date === undefined ? {} : { date: toDbDate(date) }) },
  });
  assertSaved(count, expectedUpdatedAt, "key date");
  return toKeyDateDto(await ownedKeyDate(userId, id), todayIst());
}

export async function deleteKeyDate(userId: string, id: string): Promise<null> {
  const { count } = await prisma.keyDate.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", KEY_DATE_NOT_FOUND);
  return null;
}

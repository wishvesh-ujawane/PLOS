import type {
  ContactLog,
  KeyDate,
  Person as WebPerson,
  PersonDetail as WebPersonDetail,
  PersonPromise,
  Promises,
  UpcomingKeyDate,
} from "@/features/relations/use-relations";
import { PRIORITIES, TASK_SOURCES } from "@/lib/tasks";
import {
  contactCreateSchema,
  personUpdateSchema,
  type PersonUpdateInput,
} from "@/lib/validations/relations";
import { z } from "zod";
import type { QueuedChange } from "~/lib/sync/outbox";
import { definedOnly, type EditRule } from "~/lib/sync/overlay";
import { madeOn, queueAction } from "~/lib/sync/registry";

/** Optional on the phone: an older server, or an answer saved before promises, has neither. */
type Person = Omit<WebPerson, "openPromises"> & { openPromises?: number | undefined };
type PersonDetail = Omit<WebPersonDetail, "openPromises" | "promises"> & {
  openPromises?: number | undefined;
  promises?: Promises | undefined;
};

/** People and key dates (API §7.14), checked on arrival and typed against the web's DTOs. */
const personShape = {
  id: z.string(),
  name: z.string(),
  relationship: z.string().nullable(),
  city: z.string().nullable(),
  notes: z.string().nullable(),
  contactEveryDays: z.number().nullable(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastContactOn: z.string().nullable(),
  dueToReachOut: z.boolean(),
  openPromises: z.number().optional(),
};
const promiseSchema: z.ZodType<PersonPromise> = z.object({
  id: z.string(),
  title: z.string(),
  priority: z.enum(PRIORITIES),
  dueDate: z.string().nullable(),
  plannedFor: z.string().nullable(),
  completedAt: z.string().nullable(),
  source: z.enum(TASK_SOURCES),
  createdAt: z.string(),
});
const keyDateSchema: z.ZodType<KeyDate> = z.object({
  id: z.string(),
  personId: z.string().nullable(),
  title: z.string(),
  date: z.string(),
  repeatsYearly: z.boolean(),
  leadDays: z.array(z.number()),
  createdAt: z.string(),
  updatedAt: z.string(),
  nextOccurrence: z.string().nullable(),
});
const contactSchema: z.ZodType<ContactLog> = z.object({
  id: z.string(),
  personId: z.string(),
  contactedOn: z.string(),
  note: z.string().nullable(),
  createdAt: z.string(),
});
export const peopleSchema: z.ZodType<Person[]> = z.array(z.object(personShape));
export const personDetailSchema: z.ZodType<PersonDetail> = z.object({
  ...personShape,
  keyDates: z.array(keyDateSchema),
  contacts: z.array(contactSchema),
  promises: z.object({ open: z.array(promiseSchema), kept: z.array(promiseSchema) }).optional(),
});
export const upcomingSchema: z.ZodType<UpcomingKeyDate[]> = z.array(
  z.object({ keyDate: keyDateSchema, nextOccurrence: z.string(), daysAway: z.number() }),
);
export type { ContactLog, KeyDate, Person, PersonDetail, PersonPromise, Promises, UpcomingKeyDate };

/**
 * Editing a person and logging contact work offline (PRD FR-MOB-04). Adding
 * or deleting people and key dates is online-only.
 */
export const editPerson = queueAction<{
  id: string;
  name: string;
  patch: PersonUpdateInput;
  /** The person as the form showed them; left out by quick actions. */
  from?: Person;
}>("person.update", {
  build: ({ id, name, patch, from }) => ({
    method: "PATCH",
    path: `/api/people/${id}`,
    body: patch,
    label: `Person: ${name}`,
    ...madeOn(from, patch),
  }),
});

export const logContact = queueAction<{
  personId: string;
  name: string;
  contactedOn: string;
  note: string | null;
}>("person.contact", {
  creates: true,
  build: ({ personId, name, contactedOn, note }) => ({
    method: "POST",
    path: `/api/people/${personId}/contacts`,
    body: { contactedOn, ...(note ? { note } : {}) },
    label: `Contact with ${name}`,
  }),
});

export const personEdits: EditRule<Person> = {
  action: editPerson.name,
  path: /^\/api\/people\/([^/]+)$/,
  patch: (body) => {
    const parsed = personUpdateSchema.safeParse(body);
    if (!parsed.success) return null;
    const { archived, ...fields } = parsed.data;
    return {
      ...definedOnly({ ...fields, expectedUpdatedAt: undefined }),
      // Only whether it's archived is shown; the server sets the real time.
      ...(archived !== undefined ? { archivedAt: archived ? "waiting" : null } : {}),
    };
  },
};

const CONTACT_PATH = /^\/api\/people\/([^/]+)\/contacts$/;

/** Contact logged on this phone and not yet sent: newest last contact, and in the history. Pure. */
export function withWaitingContacts<P extends Person & { contacts?: ContactLog[] }>(
  person: P,
  waiting: readonly QueuedChange[],
): P {
  let next = person;
  for (const change of waiting) {
    if (change.action !== logContact.name || CONTACT_PATH.exec(change.path)?.[1] !== person.id)
      continue;
    const body = contactCreateSchema.safeParse(change.body);
    if (!body.success) continue;
    const entry: ContactLog = {
      id: change.createsId ?? `pending-${change.id}`,
      personId: person.id,
      contactedOn: body.data.contactedOn,
      note: body.data.note ?? null,
      createdAt: change.createdAt,
    };
    next = {
      ...next,
      lastContactOn:
        !next.lastContactOn || entry.contactedOn > next.lastContactOn
          ? entry.contactedOn
          : next.lastContactOn,
      dueToReachOut: false,
      ...(next.contacts ? { contacts: [entry, ...next.contacts] } : {}),
    };
  }
  return next;
}

import { describe, expect, it } from "vitest";
import {
  completeTask,
  createTask,
  deleteTask,
  uncompleteTask,
  updateTask,
} from "~/features/tasks/offline";
import type { QueuedChange } from "~/lib/sync/outbox";
import { changeFor, type QueueAction } from "~/lib/sync/registry";
import {
  logContact,
  peopleSchema,
  personDetailSchema,
  withWaitingContacts,
  type ContactLog,
  type Person,
  type PersonPromise,
} from "./schemas";
import { promiseRow, waitingOpenPromises, withWaitingPromises } from "./waiting";

const TODAY = "2026-12-18";
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

function queued<I>(action: QueueAction<I>, input: I): QueuedChange {
  const { change } = changeFor(action, input, uuid);
  return {
    ...change,
    id: ++n,
    idempotencyKey: uuid(),
    createdAt: `${TODAY}T10:00:00.000Z`,
    attempts: 0,
    nextAttemptAt: null,
    issue: null,
  };
}

const promise = (id: string, over: Partial<PersonPromise> = {}): PersonPromise => ({
  id,
  title: `Made-up ${id}`,
  priority: "P3",
  dueDate: null,
  plannedFor: null,
  completedAt: null,
  source: "MANUAL",
  createdAt: "2026-12-01T00:00:00.000Z",
  ...over,
});

const person: Person = {
  id: "p1",
  name: "Asha",
  relationship: "Friend",
  city: null,
  notes: null,
  contactEveryDays: 30,
  archivedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  lastContactOn: "2026-11-01",
  dueToReachOut: true,
};

describe("contact logged offline (PRD FR-MOB-04)", () => {
  it("updates the last contact and the history, and clears the reach-out flag", () => {
    const { change } = changeFor(
      logContact,
      { personId: "p1", name: "Asha", contactedOn: "2026-12-18", note: "Coffee" },
      () => "00000000-0000-4000-8000-000000000001",
    );
    const queued: QueuedChange = {
      ...change,
      id: 1,
      idempotencyKey: "k",
      createdAt: "2026-12-18T10:00:00.000Z",
      attempts: 0,
      nextAttemptAt: null,
      issue: null,
    };
    const withHistory: Person & { contacts: ContactLog[] } = { ...person, contacts: [] };
    const shown = withWaitingContacts(withHistory, [queued]);
    expect(shown).toMatchObject({ lastContactOn: "2026-12-18", dueToReachOut: false });
    expect(shown.contacts.map((c) => [c.contactedOn, c.note])).toEqual([["2026-12-18", "Coffee"]]);
  });
});

describe("promises with waiting changes (FR-REL-06)", () => {
  const saved = {
    open: [promise("a", { dueDate: "2026-12-20" }), promise("b")],
    kept: [promise("k", { completedAt: "2026-12-10T10:00:00.000Z" })],
  };
  const ids = (lists: { open: { id: string }[]; kept: { id: string }[] }) => [
    lists.open.map((p) => p.id),
    lists.kept.map((p) => p.id),
  ];

  it("adds a promise made here, for this person only, in its place", () => {
    const mine = queued(createTask, {
      title: "Send photos",
      personId: "p1",
      dueDate: "2026-12-19",
    });
    const theirs = queued(createTask, { title: "Not theirs", personId: "p2" });
    const plain = queued(createTask, { title: "Nobody's" });
    const shown = withWaitingPromises(saved, "p1", [mine, theirs, plain], TODAY);
    expect(shown.open.map((p) => [p.title, p.waiting])).toEqual([
      ["Send photos", true],
      ["Made-up a", false],
      ["Made-up b", false],
    ]);
  });

  it("moves a ticked one to kept and an unticked one back", () => {
    const done = queued(completeTask, { id: "a", title: "A" });
    expect(ids(withWaitingPromises(saved, "p1", [done], TODAY))).toEqual([["b"], ["a", "k"]]);
    const undone = queued(uncompleteTask, { id: "k", title: "K" });
    expect(ids(withWaitingPromises(saved, "p1", [undone], TODAY))).toEqual([["a", "b", "k"], []]);
    // The row stays put for the undo window.
    expect(ids(withWaitingPromises(saved, "p1", [done], TODAY, new Set(["a"])))).toEqual([
      ["a", "b"],
      ["k"],
    ]);
  });

  it("follows edits, and drops one deleted or given to someone else", () => {
    const renamed = queued(updateTask, { id: "b", title: "B", patch: { title: "Call first" } });
    expect(withWaitingPromises(saved, "p1", [renamed], TODAY).open[1]).toMatchObject({
      title: "Call first",
      waiting: true,
    });
    const moved = queued(updateTask, { id: "a", title: "A", patch: { personId: "p2" } });
    const deleted = queued(deleteTask, { id: "b", title: "B" });
    expect(ids(withWaitingPromises(saved, "p1", [moved, deleted], TODAY))).toEqual([[], ["k"]]);
  });

  it("can tick a promise added offline before it has a real id", () => {
    const made = queued(createTask, { title: "Send photos", personId: "p1" });
    const done = queued(completeTask, { id: made.createsId!, title: "Send photos" });
    const shown = withWaitingPromises({ open: [], kept: [] }, "p1", [made, done], TODAY);
    expect(ids(shown)).toEqual([[], [made.createsId]]);
  });

  it("moves the People list's count by what is still waiting", () => {
    const listed = { ...person, openPromises: 2 };
    const detail = { ...listed, keyDates: [], contacts: [], promises: saved };
    const made = queued(createTask, { title: "Send photos", personId: "p1" });
    const done = queued(completeTask, { id: "a", title: "A" });
    expect(waitingOpenPromises(listed, detail, [made, done], TODAY)).toBe(2);
    expect(waitingOpenPromises(listed, detail, [done], TODAY)).toBe(1);
    // Never opened: only what was added here is known.
    expect(waitingOpenPromises(listed, undefined, [made, done], TODAY)).toBe(3);
    expect(waitingOpenPromises(person, detail, [made], TODAY)).toBeUndefined();
  });

  it("shows an overdue one as overdue in the task row", () => {
    const late = { ...promise("a", { dueDate: "2026-12-17" }), waiting: false };
    expect(promiseRow(late, "p1", TODAY).isOverdue).toBe(true);
    const kept = { ...late, completedAt: `${TODAY}T10:00:00.000Z` };
    expect(promiseRow(kept, "p1", TODAY).isOverdue).toBe(false);
  });

  it("accepts answers from before promises (older server, saved copy)", () => {
    expect(peopleSchema.parse([person])[0]?.openPromises).toBeUndefined();
    const old = { ...person, keyDates: [], contacts: [] };
    expect(personDetailSchema.parse(old).promises).toBeUndefined();
    const now = { ...old, openPromises: 1, promises: { open: [promise("a")], kept: [] } };
    expect(personDetailSchema.parse(now).promises?.open).toHaveLength(1);
  });
});

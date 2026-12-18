import { describe, expect, it } from "vitest";
import type { QueuedChange } from "~/lib/sync/outbox";
import { changeFor } from "~/lib/sync/registry";
import { logContact, withWaitingContacts, type ContactLog, type Person } from "./schemas";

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

import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "~/lib/api/client";
import { keyValue, migrate, outboxStore } from "~/lib/store/database";
import { documentVersions, isDocumentChange } from "~/lib/sync/documents";
import { createSyncEngine, type QueuedChange } from "~/lib/sync/outbox";
import { changeFor } from "~/lib/sync/registry";
import { memoryDb } from "~/tests/memory-db";
import {
  checkInChanges,
  formFromCheckIn,
  NUMBER_FIELDS,
  sleepLine,
  storedCheckIn,
} from "./check-in";
import { recordDose, saveCheckIn, withWaitingDoses, type CheckIn, type Dose } from "./schemas";

const dose: Dose = {
  medicationId: "m1",
  name: "Vitamin D",
  dose: "1 tablet",
  scheduledFor: "2026-12-18T02:30:00.000Z",
  timeMin: 480,
  status: null,
};

describe("medicine doses offline (PRD FR-MOB-04)", () => {
  it("shows a dose recorded on this phone, for that time only", () => {
    const { change } = changeFor(
      recordDose,
      { medicationId: "m1", name: "Vitamin D", scheduledFor: dose.scheduledFor, status: "TAKEN" },
      () => "u",
    );
    const queued: QueuedChange = {
      ...change,
      id: 1,
      idempotencyKey: "k",
      createdAt: "2026-12-18T03:00:00.000Z",
      attempts: 0,
      nextAttemptAt: null,
      issue: null,
    };
    const evening = { ...dose, scheduledFor: "2026-12-18T14:30:00.000Z", timeMin: 1200 };
    expect(withWaitingDoses([dose, evening], [queued]).map((d) => [d.status, d.waiting])).toEqual([
      ["TAKEN", true],
      [null, false],
    ]);
  });
});

describe("the check-in form sends only what changed (PRD FR-HLT-01)", () => {
  const blank = formFromCheckIn(null);

  it("never clears fields the owner didn't touch, also on a day not loaded yet", () => {
    expect(checkInChanges({ ...blank, weightKg: "70,5", mood: 4 }, ["weightKg", "mood"])).toEqual({
      ok: true,
      fields: { weightKg: 70.5, mood: 4 },
    });
  });

  it("clears a field the owner emptied", () => {
    expect(checkInChanges(blank, ["steps", "workoutType"])).toEqual({
      ok: true,
      fields: { steps: null, workoutType: null },
    });
  });

  it("names the field to fix", () => {
    expect(checkInChanges({ ...blank, steps: "many" }, ["steps"])).toEqual({
      ok: false,
      errors: { steps: "Use a number." },
    });
    expect(checkInChanges({ ...blank, waterL: "30" }, ["waterL"])).toEqual({
      ok: false,
      errors: { waterL: "Use 0 to 15 litres." },
    });
  });

  it("matches the saved copy after a save", () => {
    const typed = { ...blank, weightKg: "70,50", workoutType: " Run " };
    expect(storedCheckIn(typed)).toMatchObject({ weightKg: "70.5", workoutType: "Run" });
  });
});

describe("sleep is asked in Plan your day, not in the check-in (PRD FR-HLT-01)", () => {
  const saved: CheckIn = {
    date: "2026-12-18",
    sleepHours: 7.5,
    steps: 4000,
    workoutMin: null,
    workoutType: null,
    weightKg: null,
    waterL: null,
    mood: 3,
    energy: null,
    logged: true,
  };

  it("has no sleep field, so saving the form never changes or clears it", () => {
    expect(NUMBER_FIELDS.map((f) => f.key)).not.toContain("sleepHours");
    const form = formFromCheckIn(saved);
    expect(form).not.toHaveProperty("sleepHours");
    const everything = checkInChanges(form, Object.keys(form) as (keyof typeof form)[]);
    expect(everything.ok && "sleepHours" in everything.fields).toBe(false);
    expect(storedCheckIn(form)).not.toHaveProperty("sleepHours");
  });

  it("says what was logged, or where it's asked", () => {
    expect(sleepLine(7.5)).toBe("Last night's sleep: 7.5 hrs");
    expect(sleepLine(0)).toBe("Last night's sleep: 0 hrs");
    expect(sleepLine(null)).toBe("Last night's sleep is asked in Plan your day.");
    expect(sleepLine(undefined)).toBe("Last night's sleep is asked in Plan your day.");
  });

  it("still sends a check-in with sleep that an older app version queued", async () => {
    const db = memoryDb();
    await migrate(db);
    const store = outboxStore(db);
    // As version 0.1.x saved it: the form's fields, sleep among them.
    await store.add({
      action: saveCheckIn.name,
      method: "PUT",
      path: "/api/health/check-in/2026-12-18",
      body: { sleepHours: 6, steps: 4000 },
      label: "Health check-in for 2026-12-18",
      createsId: null,
      idempotencyKey: "old",
      createdAt: "2026-12-18T15:00:00.000Z",
    });
    const request = vi.fn(async () => ({ data: saved, meta: undefined }));
    const engine = createSyncEngine({
      store,
      api: () => ({ request }) as unknown as ApiClient,
      now: () => new Date("2026-12-19T02:00:00.000Z"),
      uuid: () => "u",
      documents: {
        isDocument: isDocumentChange,
        versions: documentVersions(keyValue(db, "meta")),
      },
    });

    await expect(engine.flush()).resolves.toEqual({ status: "done" });
    expect(request).toHaveBeenCalledWith(
      "/api/health/check-in/2026-12-18",
      expect.objectContaining({ method: "PUT", body: { sleepHours: 6, steps: 4000 } }),
    );
    expect(await store.list()).toEqual([]);
  });
});

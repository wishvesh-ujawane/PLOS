import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "~/lib/api/client";
import { keyValue, migrate, outboxStore } from "~/lib/store/database";
import { memoryDb } from "~/tests/memory-db";
import { OWNER_KEY, runBackgroundWork, type BackgroundDeps } from "./background";
import { LAST_SYNCED_KEY } from "./runner";

const NOW = new Date("2026-12-18T10:00:00.000Z");

async function setup(overrides: Partial<BackgroundDeps> = {}, owner = "user-1") {
  const db = memoryDb();
  await migrate(db);
  await keyValue(db, "meta").set(OWNER_KEY, owner);
  let n = 0;
  await outboxStore(db).add({
    action: "inbox.create",
    method: "POST",
    path: "/api/inbox",
    body: { content: "Made-up capture" },
    label: "Inbox: Made-up capture",
    createsId: null,
    idempotencyKey: "00000000-0000-4000-8000-000000000001",
    createdAt: NOW.toISOString(),
  });
  const request = vi.fn(async () => ({ data: {}, meta: undefined }));
  const api = { request } as unknown as ApiClient;
  const checkForUpdate = vi.fn(async () => undefined);
  const rebuildReminders = vi.fn(async () => 0);
  const refreshWidget = vi.fn(async () => undefined);
  const deps: BackgroundDeps = {
    signedInAs: async () => "user-1",
    appActive: () => false,
    online: async () => true,
    openDb: async () => db,
    api: () => api,
    now: () => NOW,
    uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
    rebuildReminders,
    refreshWidget,
    checkForUpdate,
    ...overrides,
  };
  return { db, deps, request, checkForUpdate, rebuildReminders, refreshWidget };
}

describe("background work (ARCHITECTURE §19.5, §19.6)", () => {
  it("sends waiting changes, records the sync, rebuilds reminders and the widget, then checks for an update", async () => {
    const t = await setup();
    expect(await runBackgroundWork(t.deps)).toBe("done");
    expect(t.request).toHaveBeenCalledTimes(1);
    expect(await outboxStore(t.db).list()).toEqual([]);
    expect(await keyValue(t.db, "meta").get(LAST_SYNCED_KEY)).toBe(NOW.toISOString());
    expect(t.rebuildReminders).toHaveBeenCalledTimes(1);
    expect(t.refreshWidget).toHaveBeenCalledTimes(1);
    expect(t.checkForUpdate).toHaveBeenCalledTimes(1);
  });

  it("still checks for an update when reminders or the widget can't be refreshed", async () => {
    const fail = async () => Promise.reject(new Error("offline"));
    const t = await setup({ rebuildReminders: fail, refreshWidget: fail });
    expect(await runBackgroundWork(t.deps)).toBe("done");
    expect(t.checkForUpdate).toHaveBeenCalledTimes(1);
  });

  it("leaves the sending to the app while it's on screen", async () => {
    const t = await setup({ appActive: () => true });
    expect(await runBackgroundWork(t.deps)).toBe("foreground");
    expect(t.request).not.toHaveBeenCalled();
  });

  it("does nothing when signed out or offline", async () => {
    const signedOut = await setup({ signedInAs: async () => null });
    expect(await runBackgroundWork(signedOut.deps)).toBe("signedOut");
    const offline = await setup({ online: async () => false });
    expect(await runBackgroundWork(offline.deps)).toBe("offline");
    expect(offline.request).not.toHaveBeenCalled();
    expect(offline.checkForUpdate).not.toHaveBeenCalled();
  });

  it("never sends or erases another account's changes", async () => {
    const t = await setup({}, "user-2");
    expect(await runBackgroundWork(t.deps)).toBe("otherAccount");
    expect(t.request).not.toHaveBeenCalled();
    expect(await outboxStore(t.db).list()).toHaveLength(1);
  });
});

/**
 * M5 — Daily Planning.
 *
 * Covers the M2.6 redesign (ADL #33): planner is template-as-source +
 * per-date overrides, no "Apply template" button needed.
 */
import { test, expect } from "../e2e/fixtures";

test.describe("M5 — Daily Planning", () => {
  test("planning page renders heading + work-mode toggle", async ({ authedPage }) => {
    await authedPage.goto("/planning");
    await expect(authedPage.getByRole("heading", { name: "Daily Planning" })).toBeVisible();
  });

  test("can fetch today's daily plan via API", async ({ authedRequest }) => {
    const today = new Date().toISOString().slice(0, 10);
    const res = await authedRequest.get(`/api/daily-plan?date=${today}`);
    expect(res.ok()).toBe(true);
  });

  test("GET /api/planning/day returns merged template blocks for a fresh day", async ({
    authedRequest,
  }) => {
    const today = new Date().toISOString().slice(0, 10);
    const res = await authedRequest.get(`/api/planning/day?date=${today}`);
    expect(res.ok()).toBe(true);
    const body = await res.json();
    expect(body.date).toBe(today);
    expect(["WFH", "WFO", "SATURDAY", "SUNDAY"]).toContain(body.workMode);
    expect(Array.isArray(body.blocks)).toBe(true);
    expect(Array.isArray(body.topPriorities)).toBe(true);
    // A brand-new account with no overrides should still see template slots.
    expect(body.blocks.length).toBeGreaterThan(0);
    for (const b of body.blocks) {
      expect(typeof b.startMin).toBe("number");
      expect(typeof b.endMin).toBe("number");
      expect(b.endMin).toBeGreaterThan(b.startMin);
      expect(typeof b.persistent).toBe("boolean");
    }
  });

  test("a manual TimeBlock override replaces the template slot it overlaps", async ({
    authedRequest,
  }) => {
    const today = new Date().toISOString().slice(0, 10);
    // Read the default plan first.
    const before = await (await authedRequest.get(`/api/planning/day?date=${today}`)).json();
    const target = before.blocks.find((b: { persistent: boolean }) => !b.persistent);
    expect(target).toBeTruthy();

    // Drop a manual override that overlaps the chosen template slot.
    const overrideStart = target.startMin;
    const overrideEnd = target.endMin;
    const createRes = await authedRequest.post(`/api/time-blocks`, {
      data: {
        date: today,
        startMin: overrideStart,
        endMin: overrideEnd,
        title: "override-by-test",
        kind: "DEEP_WORK",
        source: "MANUAL",
      },
    });
    expect(createRes.ok()).toBe(true);

    // Refetch and confirm the merged day contains the override, not the slot.
    const after = await (await authedRequest.get(`/api/planning/day?date=${today}`)).json();
    const sameWindow = after.blocks.filter(
      (b: { startMin: number; endMin: number }) =>
        b.startMin === overrideStart && b.endMin === overrideEnd,
    );
    expect(sameWindow.length).toBe(1);
    expect(sameWindow[0].title).toBe("override-by-test");
    expect(sameWindow[0].persistent).toBe(true);
    expect(sameWindow[0].source).toBe("MANUAL");
  });
});

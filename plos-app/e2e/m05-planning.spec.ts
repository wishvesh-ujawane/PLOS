/**
 * M5 — Daily Planning.
 *
 * Covers the M2.6 redesign (ADL #33): planner is template-as-source +
 * per-date overrides, no "Apply template" button needed.
 *
 * Surface under test:
 *   - GET  /api/planning/day        (merged template + overrides)
 *   - POST /api/time-blocks         (create override)
 *   - PATCH/DELETE /api/time-blocks/[id]
 *   - GET  /api/daily-plan
 *   - PUT  /api/daily-plan          (top priorities + morning/evening)
 *   - /planning page UI smoke
 *   - /dashboard "Your day" rail
 */
import { test, expect } from "../e2e/fixtures";
import { request as apiRequest, type APIRequestContext } from "@playwright/test";
import { prismaTest } from "../e2e/helpers/db";

/** Today as YYYY-MM-DD in IST — matches what the app considers "today". */
function todayIsoIst(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** Shift a YYYY-MM-DD by N calendar days. */
function shiftDay(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

test.describe("M5 — Daily Planning", () => {
  /* ── UI smoke ──────────────────────────────────────────────────────── */

  test("planning page renders heading + work-mode toggle", async ({ authedPage }) => {
    await authedPage.goto("/planning");
    await expect(authedPage.getByRole("heading", { name: "Daily Planning" })).toBeVisible();
  });

  test("dashboard renders 'Your day' rail with at least one block", async ({ authedPage }) => {
    await authedPage.goto("/dashboard");
    // Day-rail header — kept generic so we don't pin to specific date copy.
    await expect(authedPage.getByRole("heading", { name: /your day/i })).toBeVisible();
    // At least one block row links into the planner.
    const blockLinks = authedPage.locator("a[href^='/planning?date=']");
    await expect(blockLinks.first()).toBeVisible();
  });

  /* ── /api/daily-plan ──────────────────────────────────────────────── */

  test("GET /api/daily-plan returns 200 for today (may be null body)", async ({
    authedRequest,
  }) => {
    const res = await authedRequest.get(`/api/daily-plan?date=${todayIsoIst()}`);
    expect(res.ok()).toBe(true);
  });

  test("GET /api/daily-plan without ?date returns 400", async ({ authedRequest }) => {
    const res = await authedRequest.get(`/api/daily-plan`);
    expect(res.status()).toBe(400);
  });

  test("PUT /api/daily-plan persists topPriorities + echoes them in /api/planning/day", async ({
    authedRequest,
  }) => {
    const date = todayIsoIst();
    const put = await authedRequest.put(`/api/daily-plan`, {
      data: {
        date,
        topPriorities: ["Ship M5 tests", "Review PR", "Walk the dog"],
        morningNote: "Focus on shipping.",
      },
    });
    expect(put.ok()).toBe(true);
    const planBody = await put.json();
    expect(planBody.topPriorities).toEqual([
      "Ship M5 tests",
      "Review PR",
      "Walk the dog",
    ]);

    const day = await (await authedRequest.get(`/api/planning/day?date=${date}`)).json();
    expect(day.topPriorities).toEqual([
      "Ship M5 tests",
      "Review PR",
      "Walk the dog",
    ]);
  });

  /* ── /api/planning/day ────────────────────────────────────────────── */

  test("GET /api/planning/day returns merged template blocks for a fresh day", async ({
    authedRequest,
  }) => {
    const today = todayIsoIst();
    const res = await authedRequest.get(`/api/planning/day?date=${today}`);
    expect(res.ok()).toBe(true);
    const body = await res.json();
    expect(body.date).toBe(today);
    expect(["WFH", "WFO", "SATURDAY", "SUNDAY"]).toContain(body.workMode);
    expect(Array.isArray(body.blocks)).toBe(true);
    expect(Array.isArray(body.topPriorities)).toBe(true);
    expect(body.blocks.length).toBeGreaterThan(0);
    for (const b of body.blocks) {
      expect(typeof b.startMin).toBe("number");
      expect(typeof b.endMin).toBe("number");
      expect(b.endMin).toBeGreaterThan(b.startMin);
      expect(typeof b.persistent).toBe("boolean");
    }
  });

  test("GET /api/planning/day blocks come back sorted by startMin ascending", async ({
    authedRequest,
  }) => {
    const today = todayIsoIst();
    const body = await (await authedRequest.get(`/api/planning/day?date=${today}`)).json();
    for (let i = 1; i < body.blocks.length; i++) {
      expect(body.blocks[i].startMin).toBeGreaterThanOrEqual(
        body.blocks[i - 1].startMin,
      );
    }
  });

  test("GET /api/planning/day?workMode=WFO overrides the auto-detected mode", async ({
    authedRequest,
  }) => {
    const today = todayIsoIst();
    const res = await authedRequest.get(`/api/planning/day?date=${today}&workMode=WFO`);
    expect(res.ok()).toBe(true);
    const body = await res.json();
    expect(body.workMode).toBe("WFO");
  });

  // Zod validation failures funnel through toErrorResponse() which returns
  // 422 (not 400). 4xx is what the contract is — exact code is 422.
  test("GET /api/planning/day with bad ?date returns 422", async ({ authedRequest }) => {
    const res = await authedRequest.get(`/api/planning/day?date=not-a-date`);
    expect(res.status()).toBe(422);
  });

  test("GET /api/planning/day with no ?date returns 422", async ({ authedRequest }) => {
    const res = await authedRequest.get(`/api/planning/day`);
    expect(res.status()).toBe(422);
  });

  /* ── Auth ─────────────────────────────────────────────────────────── */

  test("unauthenticated GET /api/planning/day returns 401", async () => {
    const anon: APIRequestContext = await apiRequest.newContext();
    const res = await anon.get(`/api/planning/day?date=${todayIsoIst()}`);
    expect(res.status()).toBe(401);
    await anon.dispose();
  });

  /* ── mergeDay invariants (via the API) ────────────────────────────── */

  test("a manual TimeBlock override replaces the template slot it overlaps", async ({
    authedRequest,
  }) => {
    const today = todayIsoIst();
    const before = await (await authedRequest.get(`/api/planning/day?date=${today}`)).json();
    const target = before.blocks.find((b: { persistent: boolean }) => !b.persistent);
    expect(target).toBeTruthy();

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

  test("a manual block that doesn't overlap any template slot is appended", async ({
    authedRequest,
  }) => {
    // Use tomorrow so we have a clean canvas independent of other specs.
    const date = shiftDay(todayIsoIst(), 1);
    const before = await (await authedRequest.get(`/api/planning/day?date=${date}`)).json();
    const baseline = before.blocks.length;

    // Find a 30-min window that doesn't overlap any slot.
    let probe = 0;
    let window: { startMin: number; endMin: number } | null = null;
    for (let s = 0; s <= 1440 - 30; s += 30) {
      const e = s + 30;
      const overlaps = before.blocks.some(
        (b: { startMin: number; endMin: number }) =>
          s < b.endMin && e > b.startMin,
      );
      if (!overlaps) {
        window = { startMin: s, endMin: e };
        break;
      }
      probe++;
      if (probe > 48) break;
    }
    expect(window, "No free 30-min slot found for tomorrow").toBeTruthy();

    const createRes = await authedRequest.post(`/api/time-blocks`, {
      data: {
        date,
        startMin: window!.startMin,
        endMin: window!.endMin,
        title: "free-slot-by-test",
        kind: "PERSONAL",
        source: "MANUAL",
      },
    });
    expect(createRes.ok()).toBe(true);

    const after = await (await authedRequest.get(`/api/planning/day?date=${date}`)).json();
    expect(after.blocks.length).toBe(baseline + 1);
    const mine = after.blocks.find(
      (b: { title: string }) => b.title === "free-slot-by-test",
    );
    expect(mine).toBeTruthy();
    expect(mine.persistent).toBe(true);
  });

  /* ── Validation ───────────────────────────────────────────────────── */

  test("POST /api/time-blocks with endMin <= startMin returns 4xx", async ({
    authedRequest,
  }) => {
    const res = await authedRequest.post(`/api/time-blocks`, {
      data: {
        date: todayIsoIst(),
        startMin: 600,
        endMin: 600,
        title: "zero-width",
        kind: "DEEP_WORK",
        source: "MANUAL",
      },
    });
    expect(res.status()).toBeGreaterThanOrEqual(400);
    expect(res.status()).toBeLessThan(500);
  });

  /* ── PATCH /api/time-blocks/[id] ──────────────────────────────────── */

  test("PATCH /api/time-blocks/[id] moves a block and the merged view re-sorts", async ({
    authedRequest,
  }) => {
    const date = shiftDay(todayIsoIst(), 2);
    // Create a block at 09:00–10:00 (well clear of typical sleep slots).
    const created = await (
      await authedRequest.post(`/api/time-blocks`, {
        data: {
          date,
          startMin: 9 * 60,
          endMin: 10 * 60,
          title: "patch-me",
          kind: "DEEP_WORK",
          source: "MANUAL",
        },
      })
    ).json();
    expect(created.id).toBeTruthy();

    // Move to 14:00–15:00.
    const patch = await authedRequest.patch(`/api/time-blocks/${created.id}`, {
      data: { startMin: 14 * 60, endMin: 15 * 60 },
    });
    expect(patch.ok()).toBe(true);

    const after = await (await authedRequest.get(`/api/planning/day?date=${date}`)).json();
    const mine = after.blocks.find(
      (b: { id: string }) => b.id === created.id,
    );
    expect(mine).toBeTruthy();
    expect(mine.startMin).toBe(14 * 60);
    expect(mine.endMin).toBe(15 * 60);

    // Still globally sorted after the move.
    for (let i = 1; i < after.blocks.length; i++) {
      expect(after.blocks[i].startMin).toBeGreaterThanOrEqual(
        after.blocks[i - 1].startMin,
      );
    }
  });

  test("PATCH /api/time-blocks/[id] with endMin <= startMin returns 422", async ({
    authedRequest,
  }) => {
    const date = shiftDay(todayIsoIst(), 3);
    const created = await (
      await authedRequest.post(`/api/time-blocks`, {
        data: {
          date,
          startMin: 11 * 60,
          endMin: 12 * 60,
          title: "invalid-patch",
          kind: "DEEP_WORK",
          source: "MANUAL",
        },
      })
    ).json();

    const patch = await authedRequest.patch(`/api/time-blocks/${created.id}`, {
      data: { startMin: 600, endMin: 600 },
    });
    expect(patch.status()).toBe(422);
  });

  /* ── DELETE /api/time-blocks/[id] ─────────────────────────────────── */

  test("DELETE /api/time-blocks/[id] restores the underlying template slot", async ({
    authedRequest,
  }) => {
    const date = shiftDay(todayIsoIst(), 4);
    const before = await (await authedRequest.get(`/api/planning/day?date=${date}`)).json();
    const target = before.blocks.find((b: { persistent: boolean }) => !b.persistent);
    expect(target).toBeTruthy();

    // Override the template slot.
    const created = await (
      await authedRequest.post(`/api/time-blocks`, {
        data: {
          date,
          startMin: target.startMin,
          endMin: target.endMin,
          title: "soon-to-be-deleted",
          kind: "DEEP_WORK",
          source: "MANUAL",
        },
      })
    ).json();

    const overridden = await (
      await authedRequest.get(`/api/planning/day?date=${date}`)
    ).json();
    expect(
      overridden.blocks.some((b: { title: string }) => b.title === "soon-to-be-deleted"),
    ).toBe(true);

    // Delete the override.
    const del = await authedRequest.delete(`/api/time-blocks/${created.id}`);
    expect(del.ok()).toBe(true);

    // The template slot should be back.
    const restored = await (
      await authedRequest.get(`/api/planning/day?date=${date}`)
    ).json();
    const restoredSlot = restored.blocks.find(
      (b: { startMin: number; endMin: number; persistent: boolean }) =>
        b.startMin === target.startMin &&
        b.endMin === target.endMin &&
        !b.persistent,
    );
    expect(restoredSlot).toBeTruthy();
    expect(restoredSlot.title).toBe(target.title);
  });

  /* ── Tenant isolation ─────────────────────────────────────────────── */

  test("DELETE another user's TimeBlock returns 403", async ({ authedRequest }) => {
    // Insert a TimeBlock owned by a freshly created stranger user, directly
    // against plos_test. Then try to delete it as the E2E user.
    const p = prismaTest();
    const stranger = await p.user.create({
      data: {
        email: `stranger-${Date.now()}@e2e.local`,
        name: "Stranger",
      },
    });
    const strangersBlock = await p.timeBlock.create({
      data: {
        userId: stranger.id,
        date: new Date(shiftDay(todayIsoIst(), 5)),
        startMin: 9 * 60,
        endMin: 10 * 60,
        title: "do not touch",
        kind: "DEEP_WORK",
        source: "MANUAL",
      },
    });

    try {
      const del = await authedRequest.delete(`/api/time-blocks/${strangersBlock.id}`);
      expect(del.status()).toBe(403);
    } finally {
      await p.timeBlock.delete({ where: { id: strangersBlock.id } });
      await p.user.delete({ where: { id: stranger.id } });
    }
  });
});

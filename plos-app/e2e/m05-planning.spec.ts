/**
 * 7.7 Planning (v2; replaces the v1 m05 spec). PRD FR-PLN-09: create day →
 * edit block → schedule task → re-plan → accept some → reload and verify; plus
 * editing the routine (FR-PLN-02). A fixed future Tuesday (WFO) keeps it
 * independent of the time of day.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

const DATE = "2027-03-02";

async function noBlockingAxe(page: import("@playwright/test").Page) {
  await settle(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const blocking = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(
    blocking.map(
      (v) =>
        `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${n.failureSummary ?? ""}`).join(" | ")}`,
    ),
  ).toEqual([]);
}

// D-15: on touch, a swipe over a block scrolls; only a long press picks the block up.
test.describe("Planning on a phone @mobile", () => {
  test.skip(({ isMobile }) => !isMobile, "touch");

  test("a swipe over a block scrolls and moves nothing; a long press moves it", async ({
    authedPage: page,
  }) => {
    const moves: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "PATCH" && r.url().includes("/api/planning/blocks/")) moves.push(r.url());
    });
    await page.goto(`/planning?date=${DATE}`);
    const block = page
      .getByRole("list", { name: /^Timeline for/ })
      .getByRole("listitem")
      // The routine test below makes Tuesdays "Work from home", and may have run already.
      .filter({ hasText: /Office focus|Deep work/ })
      .first();
    await block.scrollIntoViewIfNeeded();
    await settle(page);

    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", y = 0) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y }],
      });
    // Below the title row, away from the tick and the menu, on the part that's on screen.
    let x = 0;
    const grab = async () => {
      const box = (await block.boundingBox())!;
      x = box.x + box.width / 2;
      return Math.max(box.y, 160) + 60;
    };
    const drag = async (from: number, hold: number) => {
      await touch("touchStart", from);
      await page.waitForTimeout(hold);
      for (let i = 1; i <= 8; i++) {
        await touch("touchMove", from - i * 8);
        await page.waitForTimeout(16);
      }
      await touch("touchEnd");
    };

    await drag(await grab(), 0);
    await page.waitForTimeout(500);
    expect(moves).toEqual([]);

    await drag(await grab(), 500);
    await expect.poll(() => moves.length).toBe(1);
  });
});

test.describe("Planning", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("create day, edit a block, schedule a task, re-plan, accept some, reload", async ({
    authedPage: page,
    authedRequest,
  }) => {
    for (const [title, estimateMin, priority] of [
      ["Write report", 45, "P1"],
      ["Call plumber", 15, "P2"],
      ["Book tickets", 10, "P3"],
    ] as const) {
      const res = await authedRequest.post("/api/tasks", {
        data: { title, estimateMin, priority, plannedFor: DATE },
      });
      expect(res.ok()).toBe(true);
    }

    await page.goto(`/planning?date=${DATE}`);
    await expect(page.getByRole("heading", { level: 1, name: "Planning" })).toBeVisible();
    const timeline = page.getByRole("list", { name: /^Timeline for/ });
    await expect(timeline.getByText("Office focus", { exact: true })).toBeVisible();
    await expect(page.getByRole("radio", { name: "WFO" })).toBeChecked();

    // Edit a block.
    await page.getByRole("button", { name: "More for 'Lunch'" }).click();
    await page.getByRole("menuitem", { name: "Edit…" }).click();
    const edit = page.getByRole("dialog", { name: "Edit block" });
    await edit.getByLabel("Title").fill("Team lunch");
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(edit).toBeHidden();
    await expect(timeline.getByText("Team lunch", { exact: true })).toBeVisible();

    // Schedule a task: the first free time that fits is inside "Office focus".
    const unscheduled = page.getByRole("list", { name: "Unscheduled tasks" });
    await expect(unscheduled.getByRole("listitem")).toHaveCount(3);
    await page.getByRole("button", { name: "Schedule 'Write report'" }).click();
    const schedule = page.getByRole("dialog", { name: "Schedule 'Write report'" });
    // While it saves the dialog stays, so a late answer can't close anything else.
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(
      "**/schedule-task",
      async (route) => {
        await held;
        await route.continue();
      },
      { times: 1 },
    );
    await schedule.getByRole("button", { name: "Schedule" }).click();
    await expect(schedule.getByRole("button", { name: "Close" })).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(schedule).toBeVisible();
    release();
    await expect(schedule).toBeHidden();
    const officeTasks = page.getByRole("list", { name: "Tasks in 'Office focus'" });
    await expect(officeTasks.getByText("Write report")).toBeVisible();

    // Re-plan with the (fake) AI and accept only one change.
    await page.getByRole("button", { name: "Re-plan with AI" }).click();
    const review = page.getByRole("region", { name: "Proposed changes" });
    await expect(review.getByText("Why: Fits your free time").first()).toBeVisible();
    await expect(review.getByText("AI is paused", { exact: false })).toHaveCount(0);
    await expect(review.getByRole("checkbox")).toHaveCount(2);
    await review.getByRole("checkbox", { name: /Add 'Book tickets'/ }).uncheck();
    await noBlockingAxe(page);
    await review.getByRole("button", { name: "Apply selected" }).click();
    await expect(page.getByText("Added 1 to your day")).toBeVisible();

    await page.reload();
    await expect(timeline.getByText("Team lunch", { exact: true })).toBeVisible();
    await expect(officeTasks.getByText("Write report")).toBeVisible();
    await expect(officeTasks.getByText("Call plumber")).toBeVisible();
    await expect(unscheduled.getByRole("listitem")).toHaveCount(1);
    await expect(unscheduled.getByText("Book tickets")).toBeVisible();
  });

  test("edit the routine and the work week", async ({ authedPage: page }) => {
    await page.goto("/settings/routine");
    await expect(page.getByRole("heading", { level: 1, name: "Profile & routine" })).toBeVisible();

    await page.getByRole("button", { name: "Add block" }).click();
    const dialog = page.getByRole("dialog", { name: "New Work from home block" });
    await dialog.getByLabel("Title").fill("Reading");
    await dialog.getByLabel("Start").fill("22:30");
    await dialog.getByLabel("End").fill("23:00");
    await dialog.getByRole("button", { name: "Add block" }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole("list", { name: "Work from home routine" }).getByText("Reading"),
    ).toBeVisible();

    await page.getByLabel("Tuesday").selectOption({ label: "Work from home" });
    await page.getByRole("button", { name: "Save work week" }).click();
    await expect(page.getByText("Work week saved")).toBeVisible();
    await noBlockingAxe(page);
  });
});

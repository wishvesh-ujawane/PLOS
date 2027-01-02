/**
 * 7.7 Plan your day (PRD FR-PLN-10): the first home-page visit of the day opens
 * the flow; finishing saves the One Thing and returns to the Board; it
 * doesn't open again that day. Skipping works the same way.
 */
import AxeBuilder from "@axe-core/playwright";
import { toDbDate, todayIst } from "@/lib/dates";
import { expect, test } from "./fixtures";
import { markDayStarted, prismaTest } from "./helpers/db";
import { settle } from "./support/settle";

test.describe("Plan your day", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("opens on the first visit, walks the four steps and starts the day", async ({
    authedPage: page,
    authedRequest,
    e2eUserId,
  }) => {
    await markDayStarted(e2eUserId, false);
    const res = await authedRequest.post("/api/tasks", {
      data: { title: "Renew passport", estimateMin: 20, priority: "P1", plannedFor: todayIst() },
    });
    expect(res.ok()).toBe(true);

    await page.goto("/board");
    await expect(page).toHaveURL(/\/today$/);
    await expect(page.getByRole("heading", { level: 1, name: "Plan your day" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Today at a glance" })).toBeVisible();

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);

    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Step 2 of 4 · One Thing")).toBeVisible();
    const oneThing = page.getByRole("textbox", { name: "One Thing" });
    await expect(oneThing).toHaveValue("Renew passport");
    await oneThing.fill("Finish the planner");
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page.getByRole("checkbox", { name: "Plan 'Renew passport' today" })).toBeChecked();
    await page.getByLabel("Add a task for today").fill("Water plants");
    // F4: a duration can be set when adding.
    await page.getByRole("spinbutton", { name: "Minutes (optional)" }).fill("30");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    // F5: a task added here starts unticked; the owner ticks what to plan.
    const added = page.getByRole("checkbox", { name: "Plan 'Water plants' today" });
    await expect(added).toBeVisible();
    await expect(added).not.toBeChecked();
    await expect(page.getByRole("checkbox", { name: "Plan 'Renew passport' today" })).toBeChecked();
    await added.check();
    await page.getByRole("button", { name: "Place my tasks" }).click();

    await expect(page.getByRole("region", { name: "Your day" })).toBeVisible();
    await page.getByRole("button", { name: "Start my day" }).click();
    await expect(page).toHaveURL(/\/board$/);

    const entry = await prismaTest().dailyEntry.findUniqueOrThrow({
      where: { userId_date: { userId: e2eUserId, date: toDbDate(todayIst()) } },
    });
    expect(entry.oneThing).toBe("Finish the planner");
    expect(entry.dayStartedAt).not.toBeNull();
    const plants = await prismaTest().task.findFirstOrThrow({
      where: { userId: e2eUserId, title: "Water plants" },
    });
    expect(plants.estimateMin).toBe(30);

    await page.goto("/board");
    await expect(page).toHaveURL(/\/board$/);
  });

  test("a task added in the flow stays listed when edited, and goes when deleted", async ({
    authedPage: page,
    e2eUserId,
  }) => {
    await markDayStarted(e2eUserId, false);
    await page.goto("/today");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Add a task for today").fill("Water plants");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    const ticked = page.getByRole("checkbox", { name: "Plan 'Water plants' today" });
    await ticked.check();

    // Opened and closed with nothing changed.
    await page.getByRole("button", { name: "Edit 'Water plants'" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit task" });
    await expect(dialog.getByLabel("Title")).toHaveValue("Water plants");
    // No way out to a related item here: it would lose the plan.
    await expect(dialog.getByRole("region", { name: "Related" })).toHaveCount(0);
    const read = page.waitForResponse((r) => r.url().includes("/api/tasks/"));
    await dialog.getByRole("button", { name: "Close" }).click();
    await read;
    await expect(dialog).toBeHidden();
    await expect(ticked).toBeChecked();

    await page.getByRole("button", { name: "Edit 'Water plants'" }).click();
    await dialog.getByLabel("Title").fill("Water the ferns");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await dialog.getByRole("button", { name: "Close" }).click();
    const renamed = page.getByRole("checkbox", { name: "Plan 'Water the ferns' today" });
    await expect(renamed).toBeChecked();
    await expect(ticked).toHaveCount(0);

    await page.getByRole("button", { name: "Edit 'Water the ferns'" }).click();
    await dialog.getByRole("button", { name: "Delete task" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect(renamed).toHaveCount(0);
  });

  test("Skip for today goes to the Board and records the skip", async ({
    authedPage: page,
    e2eUserId,
  }) => {
    await markDayStarted(e2eUserId, false);
    await page.goto("/board");
    await expect(page).toHaveURL(/\/today$/);
    await page.getByRole("button", { name: "Skip for today" }).click();
    await expect(page).toHaveURL(/\/board$/);
    const entry = await prismaTest().dailyEntry.findUniqueOrThrow({
      where: { userId_date: { userId: e2eUserId, date: toDbDate(todayIst()) } },
    });
    expect(entry.dayStartSkipped).toBe(true);
  });
});

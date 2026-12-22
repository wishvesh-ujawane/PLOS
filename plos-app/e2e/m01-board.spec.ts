/**
 * 8.9 Board (v2; replaces the v1 m01 dashboard spec). PRD J2 "Morning plan":
 * the Board shows the One Thing, Do now (≤3) and Today (≤5); accept the
 * suggestion, finish and snooze items, and capture to the Inbox.
 */
import AxeBuilder from "@axe-core/playwright";
import { addDays, todayIst } from "@/lib/dates";
import { expect, test } from "./fixtures";
import { prismaTest } from "./helpers/db";
import { expectNoA11yViolations } from "./support/a11y";
import { settle } from "./support/settle";

test.describe("Board", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("morning plan: One Thing, Do now, Today, snooze, done and capture", async ({
    authedPage: page,
    authedRequest,
  }) => {
    const today = todayIst();
    const tasks: Array<[string, Record<string, unknown>]> = [
      ["Pay electricity bill", { priority: "P1", dueDate: addDays(today, -1) }],
      ["Send the proposal", { priority: "P1", dueDate: today }],
      ["Call the bank", { priority: "P2", dueDate: today }],
      ...Array.from({ length: 6 }, (_, i): [string, Record<string, unknown>] => [
        `Small task ${i + 1}`,
        { plannedFor: today },
      ]),
    ];
    for (const [title, extra] of tasks) {
      const res = await authedRequest.post("/api/tasks", { data: { title, ...extra } });
      expect(res.ok()).toBe(true);
    }

    await page.goto("/");
    await expect(page).toHaveURL(/\/board$/);
    const doNow = page.getByRole("list", { name: "Do now" });
    await expect(doNow.getByRole("listitem")).toHaveCount(3);
    await expect(doNow.getByRole("listitem").first()).toContainText("Pay electricity bill");
    await expect(page.getByRole("list", { name: "Today" }).getByRole("listitem")).toHaveCount(5);

    // Accept the suggested One Thing.
    const oneThing = page.getByRole("region", { name: "One Thing today" });
    await expect(oneThing.getByText("Pay electricity bill")).toBeVisible();
    await oneThing.getByRole("button", { name: "Accept" }).click();
    await expect(
      oneThing.getByRole("checkbox", { name: "Mark 'Pay electricity bill' done" }),
    ).toBeVisible();

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(
      blocking.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
    ).toEqual([]);

    // Why am I seeing this? (F8): the factors in plain words and a link to the source.
    await doNow.getByRole("listitem").first().getByRole("button", { name: "Why this?" }).click();
    const why = page.getByRole("dialog", { name: "Why am I seeing this?" });
    const factors = why.getByRole("list", { name: "Ranking factors" });
    await expect(factors).toContainText("Overdue by 1 day");
    await expect(factors).toContainText("P1 priority");
    await expect(why.getByRole("button", { name: "Open tasks" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(why).toHaveCount(0);

    // Snooze one, finish another.
    await page.getByRole("button", { name: "Snooze 'Call the bank'" }).click();
    await page.getByRole("menuitem", { name: "Tomorrow" }).click();
    await expect(page.getByText(/^Snoozed until/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Snooze 'Call the bank'" })).toHaveCount(0);

    await doNow
      .getByRole("checkbox", { name: "Mark 'Send the proposal' done" })
      .click({ force: true });
    await expect(page.getByText("Done", { exact: true })).toBeVisible();
    await expect(doNow.getByText("Send the proposal")).toHaveCount(0);

    // Today's progress and the day rail (FR-BRD-10..11).
    const progress = page.getByRole("region", { name: "Today's progress" });
    await expect(progress.getByRole("img", { name: "Tasks today: 1 of 8 done" })).toBeVisible();
    await expect(progress.getByRole("link", { name: "1 task" })).toHaveAttribute(
      "href",
      "/tasks?view=OVERDUE",
    );
    const rail = page.getByRole("region", { name: "Your day" });
    await expect(rail.getByRole("listitem").first()).toBeVisible();
    await expect(rail.getByText(/^Now( · .+)?$/)).toBeVisible();
    await expect(rail.getByRole("link", { name: "Open Planning" })).toHaveAttribute(
      "href",
      "/planning",
    );

    // Capture to the Inbox.
    await page.getByLabel("Capture to Inbox").fill("Look into solar panels");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Captured to Inbox")).toBeVisible();
  });

  // V2 Phase 1 (FR-APR-03): decided on the Board, with the Approvals page's Undo.
  test("approvals are approved and rejected in place; a health one is reviewed first", async ({
    authedPage: page,
    e2eUserId: userId,
  }) => {
    const day = 86_400_000;
    const proposals = [
      { title: "Sort the bookshelf", days: 2 },
      { title: "Clean the balcony", days: 3 },
      { title: "Walk after lunch", days: 4, pillarKey: "HEALTH" },
    ];
    for (const { days, ...payload } of proposals) {
      await prismaTest().aiAction.create({
        data: {
          userId,
          type: payload.pillarKey ? "habit.create" : "task.create",
          tier: 2,
          status: "PENDING",
          payload,
          reason: "You mentioned it in chat.",
          sourceType: "MANUAL",
          expiresAt: new Date(Date.now() + days * day),
        },
      });
    }
    await page.goto("/board");
    const card = page.getByRole("region", { name: /^Approvals/ });
    await expect(card.getByRole("heading", { name: "Approvals (3)" })).toBeVisible();
    await expectNoA11yViolations(page);

    // Reject: gone at once, back with Undo, and the focus moves on.
    await card.getByRole("button", { name: "Reject 'Sort the bookshelf'" }).click();
    await expect(card.getByText("Sort the bookshelf")).toHaveCount(0);
    await expect(card.getByRole("link", { name: "Clean the balcony" })).toBeFocused();
    await expect(card.getByRole("heading", { name: "Approvals (2)" })).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(card.getByRole("link", { name: "Sort the bookshelf" })).toBeVisible();
    expect(await prismaTest().aiAction.count({ where: { userId, status: "PENDING" } })).toBe(3);

    await card.getByRole("button", { name: "Approve 'Sort the bookshelf'" }).click();
    await expect(page.getByText("Approved: Sort the bookshelf")).toBeVisible();
    await expect(card.getByText("Sort the bookshelf")).toHaveCount(0);
    expect(await prismaTest().task.count({ where: { userId, title: "Sort the bookshelf" } })).toBe(
      1,
    );

    // Leaving sends a reject that is still waiting; the health one opens in full.
    await card.getByRole("button", { name: "Reject 'Clean the balcony'" }).click();
    await expect(card.getByRole("button", { name: "Approve 'Walk after lunch'" })).toHaveCount(0);
    await card.getByRole("link", { name: "Review 'Walk after lunch' before approving" }).click();
    // From 700 px the proposal opens beside the list and its id moves into the query.
    await expect(page).toHaveURL(/\/approvals(#approval-|\?item=)/);
    await expect(page.getByRole("button", { name: "Approve" }).first()).toBeVisible();
    await expect
      .poll(() => prismaTest().aiAction.count({ where: { userId, status: "REJECTED" } }))
      .toBe(1);
  });

  test("a pillar card opens the pillar page, where status text saves", async ({
    authedPage: page,
  }) => {
    await page.goto("/board");
    await page
      .getByRole("region", { name: "Pillars" })
      .getByRole("link", { name: "Health", exact: true })
      .click();
    await expect(page).toHaveURL(/\/pillars\/health$/);
    await expect(page.getByRole("heading", { level: 1, name: "Health" })).toBeVisible();
    await page.getByLabel("Now").fill("Walking 3 times a week");
    await page.getByLabel("Target").click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Now")).toHaveValue("Walking 3 times a week");

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      results.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map(
          (v) =>
            `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${n.failureSummary ?? ""}`).join(" | ")}`,
        ),
    ).toEqual([]);
  });
});

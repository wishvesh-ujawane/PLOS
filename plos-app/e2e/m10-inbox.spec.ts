/**
 * 6.4 Inbox (v2; replaces the v1 m10 Ideas spec). PRD FR-INB-01..02:
 * capture, park, and turn an item into a task.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { prismaTest } from "./helpers/db";
import { expectNoA11yViolations } from "./support/a11y";
import { settle } from "./support/settle";

test.describe("Inbox", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("capture, park and turn an item into a task", async ({ authedPage: page }) => {
    await page.goto("/ideas");
    await expect(page).toHaveURL(/\/inbox$/);
    await expect(page.getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible();
    await expect(page.getByText("Inbox zero.")).toBeVisible();

    const field = page.getByLabel("Capture a thought");
    await field.fill("Renew passport");
    await page.locator("#main").getByRole("button", { name: "Capture", exact: true }).click();
    const fresh = page.getByRole("list", { name: "New items" });
    await expect(fresh.getByText("Renew passport")).toBeVisible();
    await field.fill("Learn the ukulele");
    await field.press("Enter");
    await expect(fresh.getByText("Learn the ukulele")).toBeVisible();
    await expect(fresh.getByText("Renew passport")).toBeVisible();

    // The item opens beside the list, where it is sorted (DESIGN §8.30).
    await fresh.getByRole("button", { name: /Learn the ukulele/ }).click();
    const item = page.getByRole("region", { name: "Captured today" });
    await item.getByRole("button", { name: "Park", exact: true }).click();
    await expect(fresh.getByText("Learn the ukulele")).toBeHidden();
    // The next one takes its place.
    await expect(item.getByText("Renew passport")).toBeVisible();
    await page.getByRole("radio", { name: "Parked" }).check({ force: true });
    await expect(page.getByRole("list", { name: "Parked items" })).toContainText(
      "Learn the ukulele",
    );
    await page.getByRole("radio", { name: "New" }).check({ force: true });

    await fresh.getByRole("button", { name: /Renew passport/ }).click();
    await item.getByRole("button", { name: "To task" }).click();
    await expect(page.getByText("Turned into a task")).toBeVisible();
    await expect(page.getByText("Inbox zero.")).toBeVisible();

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);

    await page.goto("/tasks?view=INBOX");
    await expect(page.getByText("Renew passport")).toBeVisible();
  });

  test("accepting everything leaves sensitive suggestions waiting", async ({
    authedPage: page,
    e2eUserId,
  }) => {
    // The suite shares one hourly AI allowance.
    await prismaTest().rateLimit.deleteMany({ where: { key: { startsWith: "ai:user:" } } });
    await page.goto("/inbox");
    const field = page.getByLabel("Capture a thought");
    await field.fill(
      [
        "Book the campsite",
        "Water the plants",
        "person: Asha Example",
        "remember: Takes a medicine at night",
      ].join("\n"),
    );
    await field.press("Enter");
    await page.getByRole("button", { name: /^Book the campsite/ }).click();

    const suggestions = page.getByRole("region", { name: "AI suggestions" });
    await suggestions.getByRole("button", { name: "Sort with AI" }).click();
    await expect(suggestions.getByRole("heading", { name: "Needs your review" })).toBeVisible();
    await expect(suggestions.getByRole("link", { name: "Review in Approvals" })).toBeVisible();
    await expectNoA11yViolations(page);

    await suggestions.getByRole("button", { name: "Accept 2" }).click();
    await expect(page.getByText("Accepted 2")).toBeVisible();
    await expect(suggestions.getByRole("button", { name: /^Accept/ })).toHaveCount(0);
    await expect(suggestions.getByRole("listitem")).toHaveText([
      /Asha Example/,
      /Takes a medicine at night/,
    ]);

    const db = prismaTest();
    const tasks = await db.task.findMany({ where: { userId: e2eUserId } });
    expect(tasks.map((t) => t.title).sort()).toEqual(["Book the campsite", "Water the plants"]);
    expect(await db.person.count({ where: { userId: e2eUserId } })).toBe(0);
    expect(await db.aiMemory.count({ where: { userId: e2eUserId, status: "PENDING" } })).toBe(1);
  });

  test("a long note keeps its lines and opens in full @mobile", async ({ authedPage: page }) => {
    await page.goto("/inbox");
    const note = `Made-up dump\n${"thought ".repeat(100)}\nlast line`;
    const field = page.getByLabel("Capture a thought");
    await field.fill(note);
    await field.press("Enter");

    await page.getByRole("button", { name: /^Made-up dump/ }).click();
    await expect(page.getByText("last line")).toBeVisible();
    await expect(
      page.getByText("A long note can't be turned into one task or project."),
    ).toBeVisible();
    await expectNoA11yViolations(page);
  });
});

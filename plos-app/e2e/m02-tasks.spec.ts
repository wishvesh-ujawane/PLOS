/**
 * 6.1 Tasks (v2; replaces the v1 m02 spec). PRD FR-TSK-01..03, DESIGN §8.4,
 * §14.3: views, create, details with subtasks, complete with undo, repeats.
 */
import AxeBuilder from "@axe-core/playwright";
import { addDays, todayIst } from "../src/lib/dates";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

test.describe("Tasks", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("create, open details, add a subtask and complete with undo", async ({
    authedPage: page,
  }) => {
    await page.goto("/tasks");
    await expect(page.getByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();
    await expect(page.getByText("Nothing for today.")).toBeVisible();

    await page.getByRole("button", { name: "New task" }).first().click();
    const dialog = page.getByRole("dialog", { name: "New task" });
    await dialog.getByLabel("Title").fill("Book dentist");
    await expect(dialog.getByRole("switch", { name: "Add to Today" })).toBeChecked();
    await dialog.getByLabel("Priority").selectOption("P1");
    await dialog.getByRole("button", { name: "Add task" }).click();
    await expect(dialog).toBeHidden();

    const today = page.getByRole("list", { name: "Today tasks" });
    await expect(today.getByText("Book dentist")).toBeVisible();
    await expect(today.getByText("P1")).toBeVisible();

    await today.getByText("Book dentist").click();
    const sheet = page.getByRole("dialog", { name: "Book dentist" });
    await sheet.getByLabel("New subtask").fill("Find the clinic number");
    await sheet.getByRole("button", { name: "Add", exact: true }).click();
    await expect(sheet.getByRole("list", { name: "Subtasks" })).toContainText(
      "Find the clinic number",
    );
    await page.keyboard.press("Escape");
    await expect(today.getByText("0/1 subtasks")).toBeVisible();

    await today.getByRole("checkbox", { name: "Mark 'Book dentist' done" }).check({ force: true });
    // The "Done" toast (the Tasks page also has a "Done" view link).
    await expect(
      page.getByRole("region", { name: /^Notifications/ }).getByText("Done", { exact: true }),
    ).toBeVisible();
    await expect(today.getByText("Book dentist")).toBeHidden({ timeout: 10_000 });

    await page.getByRole("link", { name: "Done" }).click();
    await expect(page).toHaveURL(/view=DONE/);
    await expect(
      page.getByRole("list", { name: "Done tasks" }).getByText("Book dentist"),
    ).toBeVisible();

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
  });

  test("overdue tasks are flagged and a repeating task creates the next one", async ({
    authedPage: page,
    authedRequest,
  }) => {
    const today = todayIst();
    await authedRequest.post("/api/tasks", {
      data: { title: "Pay electricity bill", dueDate: addDays(today, -2) },
    });
    await authedRequest.post("/api/tasks", {
      data: { title: "Water plants", dueDate: today, repeatRule: "WEEKLY" },
    });

    await page.goto("/tasks?view=OVERDUE");
    const overdue = page.getByRole("list", { name: "Overdue tasks" });
    await expect(overdue.getByText("Pay electricity bill")).toBeVisible();
    await expect(overdue.getByText(/^Overdue · /)).toBeVisible();

    await page.goto("/tasks?view=TODAY");
    const todayList = page.getByRole("list", { name: "Today tasks" });
    const open = todayList.getByRole("checkbox", { name: "Mark 'Water plants' done" });
    // A forced click skips Playwright's stability wait, so let the rows finish their
    // entrance first. The list is also server-rendered, so the box exists before React
    // hydrates; on slow CI runners an early tick was lost. Tick until it registers. The
    // input is visually hidden behind the round check (DESIGN §8.4).
    await expect(open).toHaveCount(1);
    await settle(page);
    await expect(async () => {
      if ((await open.count()) > 0)
        await open.check({ force: true, timeout: 2_000 }).catch(() => {});
      await expect(
        todayList.getByRole("checkbox", { name: "Mark 'Water plants' not done" }),
      ).toBeChecked({ timeout: 2_000 });
    }).toPass({ timeout: 15_000 });
    await expect(page.getByText("Done. Next one in 7 days")).toBeVisible();

    await page.goto("/tasks?view=ALL");
    await expect(
      page.getByRole("list", { name: "Later tasks" }).getByText("Water plants"),
    ).toBeVisible();
  });
});

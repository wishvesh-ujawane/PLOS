/**
 * V2 Phase 1: list and detail side by side from 700 px (DESIGN §8.30, §12). Runs on the
 * tablet in both directions; the phone keeps its sheet and pages (@mobile).
 */
import type { APIRequestContext, Page } from "@playwright/test";
import { todayIst } from "@/lib/dates";
import { prismaTest } from "./helpers/db";
import { expect, test } from "./fixtures";
import { expectNoA11yViolations } from "./support/a11y";

async function addTasks(request: APIRequestContext, titles: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const title of titles) {
    const res = await request.post("/api/tasks", { data: { title, plannedFor: todayIst() } });
    expect(res.ok()).toBe(true);
    ids.push(((await res.json()) as { data: { id: string } }).data.id);
  }
  return ids;
}

const row = (page: Page, title: string) =>
  page
    .getByRole("list", { name: "Today tasks" })
    .getByRole("button", { name: new RegExp(`^${title}`) });
const pane = (page: Page, title: string) => page.getByRole("region", { name: title, exact: true });
const titleField = (page: Page) => page.getByRole("textbox", { name: "Title" });
const ask = (page: Page) => page.getByRole("alertdialog", { name: "Discard changes?" });

test.describe("Two panes", () => {
  test.skip(({ isMobile }) => isMobile, "tablet and desktop layout");

  test("a task opens beside the list, by keyboard too, and Back closes it", async ({
    authedPage: page,
    authedRequest,
  }) => {
    await addTasks(authedRequest, ["Pay rent", "Call the bank"]);
    await page.goto("/tasks");
    await expect(page.getByText("No task selected.")).toBeVisible();
    await expectNoA11yViolations(page);

    await row(page, "Pay rent").click();
    await expect(page).toHaveURL(/[?&]item=/);
    await expect(pane(page, "Pay rent").getByRole("heading", { level: 2 })).toBeFocused();
    await expect(row(page, "Pay rent")).toHaveAttribute("aria-current", "true");
    await expect(row(page, "Call the bank")).toBeVisible();
    await expectNoA11yViolations(page);

    await page.keyboard.press("Escape");
    await expect(row(page, "Pay rent")).toBeFocused();
    await expect(page).not.toHaveURL(/item=/);

    const rows = page
      .getByRole("list", { name: "Today tasks" })
      .getByRole("button", { name: /^(Pay rent|Call the bank)/ });
    await page.keyboard.press("Home");
    await expect(rows.first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(rows.last()).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(rows.first()).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/[?&]item=/);
    await page.goBack();
    await expect(page.getByText("No task selected.")).toBeVisible();
  });

  test("a link opens the task, and turning the tablet keeps what was typed", async ({
    authedPage: page,
    authedRequest,
  }) => {
    const [id] = await addTasks(authedRequest, ["Pay rent"]);
    await page.goto(`/tasks?item=${id}`);
    await expect(pane(page, "Pay rent").getByRole("heading", { level: 2 })).toBeVisible();
    await titleField(page).fill("Pay rent and water");

    // As narrow as a phone and back: the same form, in the sheet and in the pane.
    await page.setViewportSize({ width: 600, height: 960 });
    const sheet = page.getByRole("dialog", { name: "Pay rent" });
    await expect(sheet.getByRole("textbox", { name: "Title" })).toHaveValue("Pay rent and water");
    await expect(sheet.getByRole("textbox", { name: "Title" })).toBeFocused();
    await sheet.getByRole("textbox", { name: "Notes" }).click();
    await expect(sheet).toBeVisible();
    await page.setViewportSize({ width: 1180, height: 820 });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(titleField(page)).toHaveValue("Pay rent and water");
    await page.setViewportSize({ width: 820, height: 1180 });
    await expect(titleField(page)).toHaveValue("Pay rent and water");
  });

  test("unsaved text is never lost by choosing another task, Back or a link", async ({
    authedPage: page,
    authedRequest,
  }) => {
    await addTasks(authedRequest, ["Pay rent", "Call the bank"]);
    await page.goto("/tasks");
    await row(page, "Pay rent").click();
    await titleField(page).fill("Pay rent early");

    const leaving = [
      () => row(page, "Call the bank").click(),
      () => page.goBack(),
      () => page.getByRole("link", { name: "Week", exact: true }).click(),
      () =>
        page
          .getByRole("navigation", { name: "Main navigation" })
          .getByRole("link", { name: "Habits" })
          .click(),
    ];
    for (const leave of leaving) {
      await leave();
      await ask(page).getByRole("button", { name: "Keep editing" }).click();
      await expect(ask(page)).toHaveCount(0);
      await expect(page).toHaveURL(/\/tasks\?item=/);
      await expect(titleField(page)).toHaveValue("Pay rent early");
    }

    // Back pressed again while the question is open: still here, still asking.
    await page.goBack();
    await expect(ask(page)).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/tasks\?item=/);
    await ask(page).getByRole("button", { name: "Keep editing" }).click();
    await expect(titleField(page)).toHaveValue("Pay rent early");

    await titleField(page).fill("Pay rent today");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(pane(page, "Pay rent today")).toBeVisible();
    await row(page, "Call the bank").click();
    await expect(titleField(page)).toHaveValue("Call the bank");

    await titleField(page).fill("Something else");
    await row(page, "Pay rent today").click();
    await ask(page).getByRole("button", { name: "Discard" }).click();
    await expect(titleField(page)).toHaveValue("Pay rent today");
  });

  test("a late Mark done doesn't close the task opened since", async ({
    authedPage: page,
    authedRequest,
  }) => {
    const [first] = await addTasks(authedRequest, ["Pay rent", "Call the bank"]);
    // The save before Mark done takes its time.
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route(`**/api/tasks/${first}`, async (route) => {
      if (route.request().method() === "PATCH") await held;
      await route.continue();
    });
    await page.goto(`/tasks?item=${first}`);
    await titleField(page).fill("Pay rent early");
    await page.getByRole("button", { name: "Mark done" }).click();
    await row(page, "Call the bank").click();
    const question = ask(page).getByRole("button", { name: "Discard" });
    await question.click({ timeout: 3_000 }).catch(() => undefined);
    // Leaving can also be held back until the save is through; then there is nothing to lose.
    const moved = await expect(titleField(page))
      .toHaveValue("Call the bank", { timeout: 2_000 })
      .then(
        () => true,
        () => false,
      );
    if (moved) await titleField(page).fill("Call the bank at ten");
    answer();
    await expect
      .poll(async () => {
        const res = await authedRequest.get(`/api/tasks/${first}`);
        return ((await res.json()) as { data: { completedAt: string | null } }).data.completedAt;
      })
      .not.toBeNull();
    if (moved) await expect(titleField(page)).toHaveValue("Call the bank at ten");
  });

  test("Mark done keeps the task open for a subtask that isn't added yet", async ({
    authedPage: page,
    authedRequest,
  }) => {
    const [id] = await addTasks(authedRequest, ["Pay rent"]);
    await page.goto(`/tasks?item=${id}`);
    const subtask = page.getByRole("textbox", { name: "New subtask" });
    await subtask.fill("Find the account number");
    await page.getByRole("button", { name: "Mark done" }).click();
    await expect(page.getByText("This subtask isn't added yet.")).toBeVisible();
    await expect(subtask).toBeFocused();
    await expect(subtask).toHaveValue("Find the account number");

    await subtask.fill("");
    await page.getByRole("button", { name: "Mark done" }).click();
    await expect(page.getByText("No task selected.")).toBeVisible();
  });
  test("a person's pane shows an edit at once", async ({ authedPage: page, authedRequest }) => {
    await authedRequest.post("/api/people", { data: { name: "Asha" } });
    await page.goto("/relations");
    await page.getByRole("list", { name: "People" }).getByRole("link", { name: /Asha/ }).click();
    await pane(page, "Asha").getByRole("button", { name: "Edit" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Asha Rao");
    await dialog.getByLabel("City").fill("Pune");
    await dialog.getByRole("button", { name: /^Save/ }).click();
    await expect(dialog).toHaveCount(0);
    await expect(pane(page, "Asha Rao").getByText(/Pune/)).toBeVisible();
  });

  test("a double click decides only one proposal", async ({ authedPage: page, e2eUserId }) => {
    for (const title of ["Compare term plans", "Book an eye test", "Clean the balcony"]) {
      await prismaTest().aiAction.create({
        data: {
          userId: e2eUserId,
          type: "task.create",
          tier: 2,
          status: "PENDING",
          payload: { title },
          sourceType: "JOB",
          expiresAt: new Date(Date.now() + 3 * 86_400_000),
        },
      });
    }
    await page.goto("/approvals");
    const rows = page.getByRole("list", { name: "Pending approvals" }).getByRole("listitem");
    await rows.first().getByRole("button").click();
    await page.getByRole("article").getByRole("button", { name: "Reject" }).dblclick();
    await expect(rows).toHaveCount(2);
    await expect(page.getByRole("heading", { name: "Proposal 1 of 2" })).toBeVisible();
    // A later click counts again.
    await page.waitForTimeout(600);
    await page.getByRole("article").getByRole("button", { name: "Reject" }).click();
    await expect(rows).toHaveCount(1);
  });

  test("approvals are read and decided one after the other", async ({
    authedPage: page,
    e2eUserId,
  }) => {
    const expiresAt = new Date(Date.now() + 3 * 86_400_000);
    for (const [title, priority] of [
      ["Compare term plans", "P2"],
      ["Book an eye test", "P3"],
    ]) {
      await prismaTest().aiAction.create({
        data: {
          userId: e2eUserId,
          type: "task.create",
          tier: 2,
          status: "PENDING",
          payload: { title, priority },
          reason: "You mentioned it twice.",
          sourceType: "JOB",
          expiresAt,
        },
      });
    }
    await page.goto("/approvals");
    const waiting = page.getByRole("list", { name: "Pending approvals" });
    await waiting.getByRole("button", { name: /^Compare term plans/ }).click();
    const first = page.getByRole("article", { name: "Compare term plans" });
    await expect(first.getByText("You mentioned it twice.")).toBeVisible();
    await expect(page.getByRole("region", { name: "What it sets" })).toContainText("P2");
    await expectNoA11yViolations(page);
    await first.getByRole("button", { name: "Approve" }).click();
    const second = page.getByRole("article", { name: "Book an eye test" });
    await second.getByRole("button", { name: "Reject" }).click();
    await expect(page.getByText("Nothing waiting for you.")).toBeVisible();
    await expect(page.getByText("No proposal selected.")).toBeVisible();
  });

  test("Back asks about a dialog before the text in the pane under it", async ({
    authedPage: page,
    authedRequest,
  }) => {
    await addTasks(authedRequest, ["Pay rent"]);
    await page.goto("/tasks");
    await row(page, "Pay rent").click();
    await titleField(page).fill("Pay rent early");
    await page.getByRole("button", { name: "New task" }).first().click();
    const dialog = page.getByRole("dialog", { name: "New task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill("Buy stamps");

    await page.goBack();
    await ask(page).getByRole("button", { name: "Discard" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(ask(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/tasks\?item=/);
    await expect(titleField(page)).toHaveValue("Pay rent early");

    await page.goBack();
    await ask(page).getByRole("button", { name: "Keep editing" }).click();
    await expect(page).toHaveURL(/\/tasks\?item=/);
    await expect(titleField(page)).toHaveValue("Pay rent early");
  });

  test("a new task is asked about before Back or the palette, and an empty one isn't", async ({
    authedPage: page,
  }) => {
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    const dialog = page.getByRole("dialog", { name: "New task" });
    const title = dialog.getByRole("textbox", { name: "Title" });
    const openNewTask = async () => {
      await nav.getByRole("link", { name: "Tasks" }).click();
      await page.getByRole("button", { name: "New task" }).first().click();
      await expect(dialog).toBeVisible();
    };
    await page.goto("/habits");

    await openNewTask();
    await page.goBack();
    await expect(page).toHaveURL(/\/habits$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(ask(page)).toHaveCount(0);

    await openNewTask();
    await title.fill("Buy stamps");
    await page.goBack();
    await expect(ask(page)).toBeVisible();
    await expect(page).toHaveURL(/\/tasks$/);
    await ask(page).getByRole("button", { name: "Keep editing" }).click();
    await expect(title).toHaveValue("Buy stamps");

    await page.keyboard.press("Control+k");
    await page
      .getByRole("dialog", { name: "Command palette" })
      .getByRole("option", { name: "Habits" })
      .click();
    await ask(page).getByRole("button", { name: "Keep editing" }).click();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(title).toHaveValue("Buy stamps");

    await page.goBack();
    await ask(page).getByRole("button", { name: "Discard" }).click();
    await expect(page).toHaveURL(/\/habits$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // A save that is on its way can't be left; afterwards Back works again.
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/api/tasks", async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue();
    });
    await openNewTask();
    await title.fill("Buy stamps");
    await dialog.getByRole("button", { name: "Add task" }).click();
    await expect(title).toBeDisabled();
    await page.goBack();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(ask(page)).toHaveCount(0);
    await expect(dialog).toBeVisible();
    answer();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/habits$/);
  });

  test("chats and conversation share the screen; an unsent message stays with its chat", async ({
    authedPage: page,
  }) => {
    await page.goto("/chat");
    const chats = page.getByRole("region", { name: "Chats" });
    // Chats without a message have the same name, so the button is the first match.
    const newChat = chats.getByRole("button", { name: "New chat" }).first();
    await newChat.click();
    await expect(page).toHaveURL(/s=/);
    const first = page.url();
    await page.getByLabel("Message").fill("Half a thought");
    await newChat.click();
    await expect(page).not.toHaveURL(first);
    await expect(page.getByLabel("Message")).toHaveValue("");
    const other = chats.locator("li > button:not([aria-current]):not([aria-haspopup])");
    await other.click();
    await expect(page).toHaveURL(first);
    await expect(page.getByLabel("Message")).toHaveValue("Half a thought");
    await expectNoA11yViolations(page);
  });
});

test("a phone keeps the sheet and the person's own page @mobile", async ({
  authedPage: page,
  authedRequest,
  isMobile,
}) => {
  test.skip(!isMobile, "phone layout");
  await addTasks(authedRequest, ["Pay rent"]);
  await authedRequest.post("/api/people", { data: { name: "Asha" } });
  await page.goto("/tasks");
  await expect(page.getByText("No task selected.")).toBeHidden();
  await row(page, "Pay rent").click();
  await expect(page.getByRole("dialog", { name: "Pay rent" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();

  await page.goto("/relations");
  await page.getByRole("list", { name: "People" }).getByRole("link", { name: /Asha/ }).click();
  await expect(page).toHaveURL(/\/relations\/[^/?]+$/);
  await expect(page.getByRole("heading", { level: 1, name: "Asha" })).toBeVisible();
});

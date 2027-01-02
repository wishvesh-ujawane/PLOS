/**
 * V2 Phase 2, B-05: the command palette also finds the owner's records, grouped by
 * kind (DESIGN §7.4, API §7.6a).
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { expectNoA11yViolations } from "./support/a11y";

async function openPalette(page: Page, isMobile: boolean) {
  await page.goto("/tasks");
  // The phone's app bar has a search button; wider screens also take the shortcut.
  if (isMobile) await page.getByRole("button", { name: /search/i }).click();
  else {
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.keyboard.press("Control+k");
  }
  return page.getByRole("dialog", { name: "Command palette" });
}

test("search finds a record and opens it @mobile", async ({
  authedPage: page,
  authedRequest,
  isMobile,
}) => {
  const task = await authedRequest.post("/api/tasks", { data: { title: "Renew zebra permit" } });
  expect(task.ok()).toBe(true);
  const item = await authedRequest.post("/api/inbox", { data: { content: "Zebra crossing idea" } });
  expect(item.ok()).toBe(true);

  const palette = await openPalette(page, isMobile);
  await palette.getByRole("combobox").fill("zebra");

  const inbox = palette.getByRole("group", { name: "Inbox" });
  await expect(inbox.getByRole("option", { name: /Zebra crossing idea/ })).toBeVisible();
  await expectNoA11yViolations(page);

  await palette
    .getByRole("group", { name: "Tasks" })
    .getByRole("option", { name: /Renew zebra permit/ })
    .click();
  await expect(page).toHaveURL(/\/tasks\?item=/);
  await expect(palette).toBeHidden();
});

test("shows three of a kind, then all, and opens a goal at the goal @mobile", async ({
  authedPage: page,
  authedRequest,
  isMobile,
}) => {
  for (const n of [1, 2, 3, 4]) {
    const habit = await authedRequest.post("/api/habits", { data: { title: `Zebra walk ${n}` } });
    expect(habit.ok()).toBe(true);
  }
  const created = await authedRequest.post("/api/goals", { data: { title: "See a zebra" } });
  expect(created.ok()).toBe(true);
  const { data: goal } = (await created.json()) as { data: { id: string } };
  const archived = await authedRequest.patch(`/api/goals/${goal.id}`, {
    data: { archived: true },
  });
  expect(archived.ok()).toBe(true);

  const palette = await openPalette(page, isMobile);
  let requests = 0;
  page.on("request", (request) => {
    if (request.url().includes("/api/search")) requests += 1;
  });
  await palette.getByRole("combobox").pressSequentially("zebra");

  const habits = palette.getByRole("group", { name: "Habits" });
  await expect(habits.getByRole("option", { name: /Zebra walk/ })).toHaveCount(3);
  expect(requests).toBe(1);

  await habits.getByRole("option", { name: "Show all 4 in Habits" }).click();
  await expect(habits.getByRole("option", { name: /Zebra walk/ })).toHaveCount(4);
  await expect(habits.getByRole("option", { name: "Show fewer in Habits" })).toBeVisible();
  await expectNoA11yViolations(page);

  // An archived goal is marked, and the goals page brings it into view with the focus.
  await palette
    .getByRole("group", { name: "Goals" })
    .getByRole("option", { name: /See a zebra.*Archived/ })
    .click();
  await expect(page).toHaveURL(`/goals?item=${goal.id}`);
  await expect(page.locator("li:focus")).toContainText("See a zebra");
});

test("an old answer never shows, and a missing kind is said", async ({ authedPage: page }) => {
  const answer = (title: string, partial: boolean) => ({
    ok: true,
    data: [
      {
        type: "task",
        group: "Tasks",
        id: title,
        title,
        excerpt: null,
        href: "/tasks",
        pillarKey: null,
        mark: null,
      },
    ],
    meta: { partial },
  });
  await page.route(/\/api\/search\?q=first$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    // The palette has given this request up by now, so there may be nobody to answer.
    await route.fulfill({ json: answer("first old answer", false) }).catch(() => {});
  });
  await page.route(/\/api\/search\?q=second$/, (route) =>
    route.fulfill({ json: answer("second new answer", true) }),
  );

  const palette = await openPalette(page, false);
  const asked = page.waitForRequest(/\/api\/search\?q=first$/);
  await palette.getByRole("combobox").fill("first");
  await asked;
  await palette.getByRole("combobox").fill("second");

  await expect(palette.getByRole("option", { name: "second new answer" })).toBeVisible();
  await expect(palette.getByText("Some results are missing.")).toBeVisible();
  await page.waitForTimeout(2000);
  await expect(palette.getByRole("option", { name: "first old answer" })).toHaveCount(0);
  await expect(palette.getByRole("option", { name: "second new answer" })).toBeVisible();
});

// Where two kinds of result land: an archived chat, and a transaction's month.
test("an archived chat opens and can be restored; finance opens on the asked month", async ({
  authedPage: page,
  authedRequest,
}) => {
  const created = await authedRequest.post("/api/chat/sessions", { data: {} });
  expect(created.ok()).toBe(true);
  const { data: chat } = (await created.json()) as { data: { id: string } };
  const archived = await authedRequest.patch(`/api/chat/sessions/${chat.id}`, {
    data: { archived: true },
  });
  expect(archived.ok()).toBe(true);

  await page.goto(`/chat?s=${chat.id}`);
  await expect(page.getByText("This chat is archived.")).toBeVisible();
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(page.getByText("This chat is archived.")).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "New chat" })).toBeVisible();

  await page.goto("/finance?tab=transactions&month=2026-11");
  await expect(page.getByLabel("Month", { exact: true })).toHaveValue("2026-11");
});

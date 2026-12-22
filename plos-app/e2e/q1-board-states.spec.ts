/**
 * Phone journeys and Board failure states (PRD US-20, J2, J3 and §14).
 * Tagged @mobile, so it runs on desktop Chromium and on the Pixel 7 profile.
 */
import type { Page } from "@playwright/test";
import { todayIst } from "@/lib/dates";
import { expectNoA11yViolations } from "./support/a11y";
import { expect, test } from "./fixtures";

const BOARD_API = /\/api\/board\?/;

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, "page scrolls sideways").toBeLessThanOrEqual(0);
}

const serverError = {
  status: 500,
  contentType: "application/json",
  body: JSON.stringify({
    ok: false,
    error: { code: "INTERNAL", message: "Something went wrong.", requestId: "e2e" },
  }),
};

/** Taps the 44 px tick target, as a person would (the input itself is visually hidden). */
async function tick(page: Page, title: string) {
  await page
    .locator("label")
    .filter({ has: page.getByRole("checkbox", { name: `Mark '${title}' done` }) })
    .click();
}

test.describe("Board journeys and states @mobile", () => {
  test("J2/J3: plan, finish a task and capture an idea", async ({
    authedPage: page,
    authedRequest,
    isMobile,
  }) => {
    const today = todayIst();
    for (const [title, priority] of [
      ["Renew car insurance", "P1"],
      ["Book dentist", "P2"],
      ["Reply to Anil", "P2"],
      ["Water the plants", "P3"],
    ]) {
      const res = await authedRequest.post("/api/tasks", {
        data: { title, priority, dueDate: today },
      });
      expect(res.ok()).toBe(true);
    }

    await page.goto("/board");
    const doNow = page.getByRole("list", { name: "Do now" });
    await expect(doNow.getByRole("listitem")).toHaveCount(3);
    await expect(doNow.getByRole("listitem").first()).toContainText("Renew car insurance");
    await expectNoHorizontalScroll(page);
    await expectNoA11yViolations(page);

    await tick(page, "Renew car insurance");
    await expect(page.getByText("Done", { exact: true })).toBeVisible();
    await expect(doNow.getByText("Renew car insurance")).toHaveCount(0);

    if (isMobile) {
      await page
        .getByRole("navigation", { name: "Main navigation" })
        .getByRole("button", { name: "Capture" })
        .click();
      const sheet = page.getByRole("dialog", { name: "Capture" });
      await sheet.getByLabel("What's on your mind?").fill("Compare term plans");
      await sheet.getByRole("button", { name: "Capture" }).click();
      await expect(page.getByText("Captured to Inbox")).toBeVisible();
      await expect(sheet).toBeHidden();
    } else {
      await page.getByLabel("Capture to Inbox").fill("Compare term plans");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByText("Captured to Inbox")).toBeVisible();
    }

    await page.goto("/inbox");
    await expect(page.getByText("Compare term plans")).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test("capture refuses an empty idea", async ({ authedPage: page, isMobile }) => {
    await page.goto("/board");
    await expect(page.getByRole("region", { name: "One Thing today" })).toBeVisible();
    if (isMobile) {
      await page
        .getByRole("navigation", { name: "Main navigation" })
        .getByRole("button", { name: "Capture" })
        .click();
      const sheet = page.getByRole("dialog", { name: "Capture" });
      await sheet.getByRole("button", { name: "Capture" }).click();
      await expect(sheet.getByText("Type what you want to capture.")).toBeVisible();
    } else {
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByText("Type what you want to capture.")).toBeVisible();
    }
    const inbox = await page.request.get("/api/inbox");
    const body = (await inbox.json()) as { data: unknown[] };
    expect(body.data).toHaveLength(0);
  });

  // PRD §14.2: "If the summary request fails: show cached sections + Retry". The first
  // load is filled in on the server, so a failure shows up when the Board refreshes.
  test("a failed refresh keeps the cached Board and offers Retry, in plain words", async ({
    authedPage: page,
    authedRequest,
  }) => {
    for (const title of ["Pay school fees", "Call the plumber"]) {
      await authedRequest.post("/api/tasks", {
        data: { title, priority: "P1", dueDate: todayIst() },
      });
    }
    await page.goto("/board");
    const doNow = page.getByRole("list", { name: "Do now" });
    await expect(doNow.getByText("Call the plumber")).toBeVisible();

    await page.route(BOARD_API, (route) => route.fulfill(serverError));
    await tick(page, "Pay school fees");
    await expect(page.getByText("Done", { exact: true })).toBeVisible();

    // The refetch fails (after the client's GET retries); the last good Board must stay.
    await expect(page.getByText(/Couldn.t refresh your Board\. Nothing was changed/)).toBeVisible({
      timeout: 15_000,
    });
    await expect(doNow.getByText("Call the plumber")).toBeVisible();
    await expect(page.getByText("INTERNAL")).toHaveCount(0);
    await expect(page.getByText("Something went wrong.")).toHaveCount(0);
    await expectNoHorizontalScroll(page);

    await page.unroute(BOARD_API);
    await page.getByRole("button", { name: /Try again|Retry/ }).click();
    await expect(doNow.getByText("Pay school fees")).toHaveCount(0);
  });

  // DESIGN §14.1: a phone shows what to do first; Today's progress follows Today.
  test("the order fits the screen: actions first on a phone, progress first above", async ({
    authedPage: page,
    authedRequest,
    isMobile,
  }) => {
    for (const title of ["Task A", "Task B", "Task C", "Task D"]) {
      await authedRequest.post("/api/tasks", { data: { title, dueDate: todayIst() } });
    }
    await page.goto("/board");
    const names = ["One Thing today", "Do now", "Today", "Today's progress"];
    const top = async (name: string) =>
      (await page.getByRole("region", { name, exact: true }).boundingBox())!.y;
    await expect(page.getByRole("region", { name: "Today", exact: true })).toBeVisible();
    await expect(async () => {
      const tops = await Promise.all(names.map(top));
      const order = names
        .map((name, i) => ({ name, y: tops[i]! }))
        .sort((a, b) => a.y - b.y)
        .map((r) => r.name);
      expect(order).toEqual(
        isMobile ? names : ["One Thing today", "Today's progress", "Do now", "Today"],
      );
    }).toPass();
    // Reading order matches what is on screen.
    await expect
      .poll(async () => {
        const headings = await page.getByRole("heading", { level: 2 }).allTextContents();
        return headings.indexOf("Do now") < headings.indexOf("Today's progress");
      })
      .toBe(isMobile);
  });

  // D-07: a change made on another device shows up when you come back to the window.
  test("an open Board catches up after a task is finished elsewhere", async ({
    authedPage: page,
    authedRequest,
  }) => {
    const res = await authedRequest.post("/api/tasks", {
      data: { title: "Post the parcel", priority: "P1", dueDate: todayIst() },
    });
    const { data } = (await res.json()) as { data: { id: string } };
    await page.clock.install();
    await page.goto("/board");
    const doNow = page.getByRole("list", { name: "Do now" });
    await expect(doNow.getByText("Post the parcel")).toBeVisible();

    await authedRequest.post(`/api/tasks/${data.id}/complete`);
    // Data counts as fresh for 30 s; after that, coming back refetches it.
    await page.clock.fastForward(31_000);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByText("Post the parcel")).toHaveCount(0);
  });

  // PRD §14.2: Board Do now empty state.
  test("an empty Do now explains what to do next", async ({ authedPage: page }) => {
    await page.goto("/board");
    await expect(page.getByRole("region", { name: "One Thing today" })).toBeVisible();
    await expect(
      page.getByText("Nothing urgent. Pick from Today or capture an idea."),
    ).toBeVisible();
  });
});

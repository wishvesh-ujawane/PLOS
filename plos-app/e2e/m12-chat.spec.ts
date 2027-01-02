/**
 * 10.5 Chat (replaces the v1 m12 spec). PRD §7.15 with the fake AI provider:
 * a streamed reply, a tier-1 task with Undo, a tier-2 goal waiting in
 * Approvals, a question answered from the owner's data, an AI outage with
 * Retry, persona switching, and the sessions sheet on a phone.
 */
import { expect, test } from "./fixtures";
import { expectNoA11yViolations } from "./support/a11y";

test.describe("Chat", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("creates a task with undo, proposes a goal, and answers from data", async ({
    authedPage: page,
  }) => {
    await page.goto("/chat");
    await expect(page.getByText("Ask PLOS anything.")).toBeVisible();
    await page.getByRole("button", { name: "New chat" }).first().click();
    await expect(page).toHaveURL(/\/chat\?s=/);

    // New chats start with the PLOS manager (22 Dec 2026).
    await expect(page.getByLabel("Persona")).toHaveValue("manager");
    const input = page.getByLabel("Message");
    await input.fill("add task: Renew the passport");
    await input.press("Enter");
    await expect(page.getByText("Sure, I'll add that.")).toBeVisible();
    await expect(page.getByText("```actions")).toHaveCount(0);
    const chip = page.getByRole("list", { name: "What PLOS did" }).getByRole("listitem");
    await expect(chip).toContainText("Saved task: Renew the passport");
    await expect(
      page.getByRole("heading", { level: 1, name: "add task: Renew the passport" }),
    ).toBeVisible();
    await expectNoA11yViolations(page);

    await chip.getByRole("button", { name: "Undo" }).click();
    await expect(chip).toContainText("Undone: Renew the passport");

    await input.fill("add goal: Run a 10K");
    await page.getByRole("button", { name: "Send" }).click();
    const pending = page.getByRole("link", { name: "Needs approval: Run a 10K" });
    await expect(pending).toBeVisible();
    // The chip can show before the reply's stream ends, and a send while it streams is ignored.
    await expect(page.getByRole("button", { name: "Stop" })).toHaveCount(0);

    await input.fill("How much did I spend on dining last month?");
    await input.press("Enter");
    await expect(page.getByText(/^Here's what I found:/)).toBeVisible();

    await page.getByLabel("Persona").selectOption({ label: "Career coach" });
    // The controlled select shows the new persona once it is saved.
    await expect(page.getByLabel("Persona")).toHaveValue("career");
    await page.reload();
    await expect(page.getByLabel("Persona")).toHaveValue("career");
    await expect(page.getByText("Sure, I'll add that.")).toBeVisible();

    await pending.click();
    await expect(page).toHaveURL(/\/approvals$/);
    await expect(page.getByText("Run a 10K")).toBeVisible();
  });

  test("shows the memories a reply used, and opens one", async ({
    authedPage: page,
    authedRequest,
  }) => {
    const res = await authedRequest.post("/api/memories", {
      data: { content: "Likes early starts", kind: "FACT" },
    });
    expect(res.ok()).toBe(true);
    await page.goto("/chat");
    await page.getByRole("button", { name: "New chat" }).first().click();
    const input = page.getByLabel("Message");
    await input.fill("Plan my morning");
    await input.press("Enter");

    await page.getByText("Used 1 memory").click();
    await expectNoA11yViolations(page);
    await page.getByRole("link", { name: "Likes early starts" }).click();
    await expect(page).toHaveURL(/\/settings\/memory\?item=/);
    const opened = page.getByRole("dialog", { name: "Memory" });
    await expect(opened.getByRole("link", { name: /Plan my morning/ })).toBeVisible();
    await expectNoA11yViolations(page);
    await opened.getByRole("button", { name: "Still true" }).click();
    await expect(opened.getByText("Last checked")).toBeVisible();
    await opened.getByRole("button", { name: "Close" }).click();
    await expect(opened).toBeHidden();
  });

  test("keeps the message when the AI is down and offers Retry", async ({ authedPage: page }) => {
    await page.goto("/chat");
    await page.getByRole("button", { name: "New chat" }).first().click();
    const input = page.getByLabel("Message");
    await input.fill("[fake:fail] plan my afternoon");
    await input.press("Enter");
    const conversation = page.getByRole("region", { name: "Conversation" });
    await expect(conversation.getByText("AI is paused. Your message is saved.")).toBeVisible();
    // The chat's title and the message itself.
    await expect(conversation.getByText("[fake:fail] plan my afternoon")).toHaveCount(2);
    await conversation.getByRole("button", { name: "Retry" }).click();
    await expect(conversation.getByText("AI is paused. Your message is saved.")).toBeVisible();
    // Retrying doesn't add a second copy of the message.
    await expect(conversation.getByText("[fake:fail] plan my afternoon")).toHaveCount(2);
  });
});

test("chat on a phone @mobile", async ({ authedPage: page, isMobile }) => {
  test.skip(!isMobile, "phone layout");
  await page.goto("/chat");
  await page.getByRole("button", { name: "New chat" }).first().click();
  const input = page.getByLabel("Message");
  await input.fill("Hello there");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("(Fake AI) You said: Hello there")).toBeVisible();
  await page.getByRole("button", { name: "Chats" }).click();
  const sheet = page.getByRole("dialog", { name: "Chats" });
  await expect(sheet.getByRole("button", { name: "Hello there", exact: true })).toBeVisible();
  await expectNoA11yViolations(page);
});

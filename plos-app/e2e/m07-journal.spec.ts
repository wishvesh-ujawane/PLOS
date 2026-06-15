/**
 * M7 — Journal.
 */
import { test, expect } from "../e2e/fixtures";
import { prismaTest } from "../e2e/helpers/db";

test.describe("M7 — Journal", () => {
  test("journal page renders for today", async ({ authedPage }) => {
    await authedPage.goto("/journal");
    await expect(authedPage.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("can save a journal entry via API", async ({ authedRequest, e2eUserId }) => {
    const today = new Date().toISOString().slice(0, 10);
    const res = await authedRequest.put("/api/journal", {
      data: { date: today, contentText: "E2E journal entry for today." },
    });
    expect(res.ok()).toBe(true);

    const row = await prismaTest().journal.findFirst({
      where: { userId: e2eUserId },
      orderBy: { date: "desc" },
    });
    expect(row).not.toBeNull();
    expect(row?.contentText).toContain("E2E journal entry");
  });
});

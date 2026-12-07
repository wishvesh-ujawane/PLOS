/**
 * M3 — Projects.
 */
import { test, expect } from "../e2e/fixtures";
import { prismaTest } from "../e2e/helpers/db";

test.describe("M3 — Projects", () => {
  test("projects page renders heading", async ({ authedPage }) => {
    await authedPage.goto("/projects");
    await expect(authedPage.getByRole("heading", { name: "Projects" })).toBeVisible();
  });

  test("can create a project via API and see it on the page", async ({
    authedPage,
    authedRequest,
    e2eUserId,
  }) => {
    const res = await authedRequest.post("/api/projects", {
      data: { title: "E2E Project Alpha", type: "PERSONAL" },
    });
    expect(res.ok()).toBe(true);

    await authedPage.goto("/projects");
    await expect(authedPage.getByText("E2E Project Alpha")).toBeVisible({ timeout: 5_000 });

    const row = await prismaTest().project.findFirst({
      where: { userId: e2eUserId, title: "E2E Project Alpha" },
    });
    expect(row).not.toBeNull();
    expect(row?.status).toBe("ACTIVE");
  });
});

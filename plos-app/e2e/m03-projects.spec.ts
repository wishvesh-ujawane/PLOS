/**
 * 6.2 Projects (v2; replaces the v1 m03 spec). PRD FR-PRJ-01..02, DESIGN
 * §14.3: stage groups with Focus now first, the "exactly one" notice,
 * project detail with milestones and tasks.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

test.describe("Projects", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("create, focus, warn about two in focus, and add a task from the detail", async ({
    authedPage: page,
  }) => {
    await page.goto("/projects");
    await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
    await expect(page.getByText("No projects yet.")).toBeVisible();

    await page.getByRole("button", { name: "New project" }).first().click();
    const dialog = page.getByRole("dialog", { name: "New project" });
    await dialog.getByLabel("Title").fill("Launch the course");
    await dialog.getByLabel("Stage").selectOption("FOCUS");
    await dialog.getByLabel("Milestones").fill("Outline\nRecord\nPublish");
    await dialog.getByRole("button", { name: "Add project" }).click();
    await expect(dialog).toBeHidden();

    const focus = page.getByRole("list", { name: "Focus now projects" });
    await expect(focus.getByText("Launch the course")).toBeVisible();
    await expect(
      page.getByText(/projects are in Focus now|No project is in Focus now/),
    ).toHaveCount(0);

    await page.getByRole("button", { name: "New project" }).first().click();
    await dialog.getByLabel("Title").fill("Renovate the kitchen");
    await dialog.getByRole("button", { name: "Add project" }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole("button", { name: "Move 'Renovate the kitchen'" }).click();
    await page.getByRole("menuitem", { name: "Focus now" }).click();
    await expect(page.getByText("2 projects are in Focus now.", { exact: false })).toBeVisible();

    await focus.getByText("Launch the course").click();
    await expect(page.getByRole("heading", { level: 1, name: /Launch the course/ })).toBeVisible();
    await expect(page.getByRole("list", { name: "Milestones" })).toContainText("Record");

    await page.getByRole("button", { name: "Add task" }).click();
    const taskDialog = page.getByRole("dialog", { name: "New task" });
    await taskDialog.getByLabel("Title").fill("Write the outline");
    await taskDialog.getByRole("button", { name: "Add task" }).click();
    await expect(taskDialog).toBeHidden();
    await expect(page.getByRole("list", { name: "Project tasks" })).toContainText(
      "Write the outline",
    );

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
  });

  // V2 Phase 1: an edit dialog checks the version it was opened with (API §3.5).
  test("an edit never overwrites the same field changed on another device", async ({
    authedPage: page,
    authedRequest,
  }) => {
    const res = await authedRequest.post("/api/projects", {
      data: { title: "Paint the fence", description: "Brown" },
    });
    const { data } = (await res.json()) as { data: { id: string } };
    const url = `/api/projects/${data.id}`;
    const saved = async () =>
      ((await (await authedRequest.get(url)).json()) as { data: Record<string, unknown> }).data;
    await page.goto(`/projects/${data.id}`);
    const dialog = page.getByRole("dialog", { name: "Edit project" });
    const title = dialog.getByRole("textbox", { name: "Title" });

    // Another field changed there: both changes are kept, without a question.
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await title.fill("Paint the old fence");
    await authedRequest.patch(url, { data: { description: "Green" } });
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
    expect(await saved()).toMatchObject({ title: "Paint the old fence", description: "Green" });

    // The same field changed there: nothing is saved until the owner chooses.
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await title.fill("Paint both fences");
    await authedRequest.patch(url, { data: { title: "Replace the fence" } });
    await dialog.getByRole("button", { name: "Save" }).click();
    const choice = dialog.getByRole("group", { name: "Choose which version to keep first." });
    await expect(choice).toBeFocused();
    await expect(choice).toContainText("Replace the fence");
    await expect(title).toHaveValue("Paint both fences");
    expect((await saved()).title).toBe("Replace the fence");
    await choice.getByRole("button", { name: "Keep mine: Title" }).click();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
    expect((await saved()).title).toBe("Paint both fences");
  });
});

/**
 * 6.8 Learning (v2; replaces the v1 m09 spec). PRD FR-LRN-01..02: a
 * certification with pillar, exam date and voucher shows its countdowns
 * under Certifications; completing it moves it to Completed.
 */
import AxeBuilder from "@axe-core/playwright";
import { addDays, todayIst } from "@/lib/dates";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

test.describe("Learning", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("add a certification with exam and voucher, then complete it", async ({
    authedPage: page,
  }) => {
    const today = todayIst();
    await page.goto("/learning");
    await expect(page.getByRole("heading", { level: 1, name: "Learning" })).toBeVisible();
    await expect(page.getByText("Nothing to learn yet.")).toBeVisible();

    await page.getByRole("button", { name: "New item" }).first().click();
    const dialog = page.getByRole("dialog", { name: "New learning item" });
    await dialog.getByLabel("Title").fill("Cloud Architect");
    await dialog.getByLabel("Type").selectOption({ label: "Certification" });
    await dialog.getByLabel("Pillar").selectOption({ label: "Career" });
    await dialog.getByLabel("Exam date").fill(addDays(today, 10));
    await dialog.getByLabel("Voucher value").fill("150");
    await dialog.getByLabel("Currency").selectOption("USD");
    await dialog.getByLabel("Voucher expires").fill(addDays(today, 20));
    await dialog.getByRole("button", { name: "Add item" }).click();
    await expect(dialog).toBeHidden();

    await page.getByRole("radio", { name: "Certifications" }).check({ force: true });
    const certs = page.getByRole("list", { name: "Certifications learning" });
    await expect(certs.getByText("Cloud Architect")).toBeVisible();
    await expect(certs.getByText(/Exam .* · in 10 days/)).toBeVisible();
    await expect(certs.getByText(/Voucher \$150 expires .* · in 20 days/)).toBeVisible();

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);

    await page.getByRole("button", { name: "More for 'Cloud Architect'" }).click();
    await page.getByRole("menuitem", { name: "Mark complete" }).click();
    await expect(certs).toBeHidden();
    await page.getByRole("radio", { name: "Completed" }).check({ force: true });
    await expect(
      page.getByRole("list", { name: "Completed learning" }).getByText("Cloud Architect"),
    ).toBeVisible();
  });
});

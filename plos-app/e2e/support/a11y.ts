import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { settle } from "./settle";

/**
 * DESIGN.md §13: no serious or critical accessibility violations.
 * Use in v2 specs: `await expectNoA11yViolations(page);`
 */
export async function expectNoA11yViolations(page: Page) {
  await settle(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const blocking = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(
    blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`),
    "serious/critical accessibility violations",
  ).toEqual([]);
}

/**
 * M1 — Dashboard (Morning Dashboard).
 * Just verifies the page loads and renders the greeting + key sections.
 */
import { test, expect } from "../e2e/fixtures";

test.describe("M1 — Dashboard", () => {
  test("dashboard renders greeting and key sections", async ({ authedPage }) => {
    await authedPage.goto("/dashboard");

    // Greeting (dynamic by IST hour):
    //   00–11 → "Good morning"
    //   12–16 → "Good afternoon"
    //   17–21 → "Good evening"
    //   22–23 → "Winding down"
    await expect(authedPage.getByRole("heading", { level: 1 })).toContainText(
      /Good (morning|afternoon|evening)|Winding down/i,
      { timeout: 5_000 },
    );
  });

  test("sidebar navigation shows core modules", async ({ authedPage }) => {
    await authedPage.goto("/dashboard");
    for (const label of ["Tasks", "Projects", "Habits", "Goals", "Planning", "Journal"]) {
      await expect(authedPage.getByRole("link", { name: label })).toBeVisible();
    }
  });
});

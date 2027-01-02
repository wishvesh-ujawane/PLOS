/**
 * 14.2 Accessibility pass: every page in both themes, no serious or critical
 * axe findings (WCAG 2.2 AA tags). Flow specs check pages after their journeys;
 * this one opens each page as it first loads, in light and in dark.
 */
import AxeBuilder from "@axe-core/playwright";
import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

const PAGES = [
  "/board",
  "/today",
  "/inbox",
  "/tasks",
  "/projects",
  "/planning",
  "/goals",
  "/habits",
  "/journal",
  "/reviews",
  "/health",
  "/learning",
  "/library",
  "/finance",
  "/finance/import",
  "/businesses",
  "/relations",
  "/approvals",
  "/chat",
  "/profile",
  "/pillars/health",
  "/onboarding",
  "/settings",
  "/settings/routine",
  "/settings/pillars",
  "/settings/notifications",
  "/settings/connections",
  "/settings/memory",
  "/settings/system",
  "/settings/system?tab=metrics",
  "/settings/system?tab=usage",
  "/settings/system?tab=model",
  "/settings/data",
];

/** The id of whatever a create endpoint returned (`{ data: { id } }` or `{ data: { item: { id } } }`). */
async function createdId(res: Awaited<ReturnType<APIRequestContext["post"]>>): Promise<string> {
  expect(res.ok()).toBe(true);
  const { data } = (await res.json()) as { data: Record<string, unknown> };
  if (typeof data.id === "string") return data.id;
  const nested = Object.values(data).find(
    (v): v is { id: string } => !!v && typeof (v as { id?: unknown }).id === "string",
  );
  if (!nested) throw new Error("No id in the create response");
  return nested.id;
}

async function blockingViolations(page: Page, path: string): Promise<string[]> {
  await page.goto(path);
  const heading = page.locator("h1").first();
  try {
    // Attached, not visible: a screen-reader-only page title is fine.
    await heading.waitFor({ state: "attached", timeout: 10_000 });
  } catch {
    return [`${path} → no h1 (page title)`];
  }
  await page.waitForLoadState("networkidle");
  await settle(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map(
      (v) =>
        `${path} → ${v.id}: ${v.help} (${v.nodes.length}, e.g. ${v.nodes[0]?.target.join(" ")})`,
    );
}

test.describe("Accessibility sweep", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout; the mobile shell has its own checks");

  for (const theme of ["LIGHT", "DARK"] as const) {
    test(`every page in the ${theme.toLowerCase()} theme`, async ({
      authedPage: page,
      authedRequest,
    }) => {
      test.setTimeout(240_000);
      const project = await createdId(
        await authedRequest.post("/api/projects", { data: { title: "Launch the course" } }),
      );
      const business = await createdId(
        await authedRequest.post("/api/businesses", {
          data: { name: "Apexoria", slug: "apexoria", type: "EDUCATION" },
        }),
      );
      const person = await createdId(
        await authedRequest.post("/api/people", { data: { name: "Mahima" } }),
      );
      const note = await createdId(
        await authedRequest.post("/api/notes", {
          data: {
            kind: "DECISION",
            title: "Rent for one more year",
            body: "## Why now\n\nSee https://example.com/flats",
            reasoning: "Flexibility matters more",
            reviewOn: "2026-01-01",
            useWithAi: false,
          },
        }),
      );
      expect((await authedRequest.patch("/api/me", { data: { theme } })).ok()).toBe(true);
      try {
        const found: string[] = [];
        for (const path of [
          ...PAGES,
          `/projects/${project}`,
          `/businesses/${business}`,
          `/relations/${person}`,
          `/library?item=${note}`,
        ]) {
          found.push(...(await blockingViolations(page, path)));
        }
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme.toLowerCase());
        expect(found).toEqual([]);
      } finally {
        await authedRequest.patch("/api/me", { data: { theme: "SYSTEM" } });
      }
    });
  }
});

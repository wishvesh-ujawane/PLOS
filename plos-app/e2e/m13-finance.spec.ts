/**
 * 9.12 Finance (replaces the v1 m13 spec). PRD J5 "Finance sync": import a
 * Finance Clarity CSV through the wizard (invalid file, Unknown category,
 * mapping, confirm, re-import), sync the Master Planner, link a category to a
 * plan line, enter a loan's EMI and try a prepayment, and measure a goal by
 * its planner goal. Made-up data only.
 */
import type { APIRequestContext } from "@playwright/test";
import { todayIst } from "@/lib/dates";
import { expect, test } from "./fixtures";
import { expectNoA11yViolations } from "./support/a11y";

const PLANNER = "https://finance.wishveshujawane.in";
const HEADER = "Date,Category,Amount,Note,Type,Savings correction,Payment method";

/** Rows dated this month (the first days are always in the current month). */
function csvFile(rows: string[]) {
  return {
    name: "financial-clarity-all.csv",
    mimeType: "text/csv",
    buffer: Buffer.from([HEADER, ...rows].join("\n") + "\n"),
  };
}
const month = todayIst().slice(0, 7);
const day = (n: number) => `${month}-0${n}`;
const ROWS = [
  `"${day(2)}","Groceries","1250.5","Weekly shopping","expense","","credit-card"`,
  `"${day(1)}","Salary","85000","","income","",""`,
  `"${day(3)}","Credit card bill","12000","","expense","","credit-card-payment"`,
  `"${day(4)}","Emergency fund","5000","","expense","",""`,
  `"${day(5)}","Savings correction","2000","Interest not logged","income","increase",""`,
  `"${day(6)}","Unknown","99","","expense","","cash"`,
];

const plan = {
  sampleData: false,
  profile: { age: 30, monthlyIncome: 90000, monthlyExpenses: 40000 },
  holdings: [
    {
      id: "h1",
      name: "Savings",
      category: "Cash & deposits · Savings account",
      value: 150000,
      invested: 150000,
      sip: 0,
    },
    {
      id: "h2",
      name: "Index fund",
      category: "Mutual funds · Index",
      value: 300000,
      invested: 250000,
      sip: 10000,
    },
  ],
  assets: [],
  liabilities: [{ id: "l1", name: "Car loan", amount: 100000, group: "Loan" }],
  inflows: [{ id: "i1", name: "Salary", amount: 90000, group: "Salary" }],
  outflows: [{ id: "o1", name: "Food", amount: 10000, group: "Essential" }],
  goals: [
    {
      id: "g1",
      name: "Home",
      priority: "High",
      years: 5,
      current: 50000,
      target: 1000000,
      inflation: 6,
      stepUp: 5,
      sip: 8000,
    },
  ],
  assumptions: [],
};

async function syncPlanner(request: APIRequestContext) {
  const created = await request.post("/api/tokens", {
    data: { name: "Planner", scopes: ["IMPORT_PLANNER"], allowedOrigin: PLANNER },
  });
  expect(created.ok()).toBe(true);
  const { secret } = ((await created.json()) as { data: { secret: string } }).data;
  const res = await request.post("/api/ext/v1/ingest/planner", {
    headers: { authorization: `Bearer ${secret}`, origin: PLANNER },
    data: plan,
  });
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { data: { status: string } }).data.status).toBe("CREATED");
}

/** Imports one Groceries row through the API, mapped to a new SPEND category. */
async function importGroceries(request: APIRequestContext) {
  const up = await request.post("/api/imports/finance-clarity", {
    multipart: { file: csvFile([ROWS[0]!]) },
  });
  expect(up.status()).toBe(201);
  const { id } = ((await up.json()) as { data: { id: string } }).data;
  await request.patch(`/api/imports/${id}/mappings`, {
    data: {
      mappings: [{ sourceName: "Groceries", newCategory: { name: "Groceries", class: "SPEND" } }],
    },
  });
  expect((await request.post(`/api/imports/${id}/confirm`)).ok()).toBe(true);
}

test.describe("Finance", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("J5: import a CSV through the wizard, then re-import it", async ({ authedPage: page }) => {
    await page.goto("/finance");
    await expect(page.getByText("No finance data yet")).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByRole("link", { name: "Import a file" }).click();
    await expect(page).toHaveURL(/\/finance\/import$/);
    await expect(page.getByRole("heading", { level: 1, name: "Import" })).toBeVisible();
    await expectNoA11yViolations(page);

    // An invalid file blocks the import and lists each problem.
    const file = page.locator('input[type="file"]');
    await file.setInputFiles(csvFile([`"${day(2)}","Refund","10","","income","","credit-card"`]));
    await expect(page.getByText("1 invalid row", { exact: false })).toBeVisible();
    await expect(
      page.getByText("Row 2, Payment method: A card payment method can't be on an income row."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Choose another file" }).click();

    await file.setInputFiles(csvFile(ROWS));
    await expect(page.getByText("Finance Clarity CSV · v2")).toBeVisible();
    await expect(page.getByText("Card bill payments → Debt payment: 1")).toBeVisible();
    await expectNoA11yViolations(page);
    await page.getByRole("button", { name: "Continue" }).click();

    // Mapping: unmapped first; Unknown is flagged and needs a name.
    const item = (name: string) =>
      page.getByRole("listitem").filter({ has: page.getByText(name, { exact: true }) });
    await expect(item("Unknown").getByText("Deleted in Finance Clarity")).toBeVisible();
    await item("Salary").getByLabel("Class").selectOption("INCOME");
    await item("Emergency fund").getByLabel("Class").selectOption("SAVING_TRANSFER");
    await item("Unknown").getByLabel("New category name").fill("Misc");
    await expectNoA11yViolations(page);
    await page.getByRole("button", { name: "Save 6 mappings" }).click();
    await expect(page.getByRole("button", { name: "All categories mapped" })).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();

    await page.getByRole("button", { name: "Import 6 new rows" }).click();
    await expect(page.getByText("Imported 6 new transactions.")).toBeVisible();

    await page.getByRole("link", { name: "Open Finance" }).click();
    await expect(page.getByText(/^CSV imported today/)).toBeVisible();
    // Card purchase counts as spending; the card bill and the correction don't.
    await expect(page.getByText("₹1,350", { exact: true })).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByRole("link", { name: "Transactions" }).click();
    const table = page.getByRole("table", { name: "Imported transactions, newest first" });
    await expect(table.getByRole("row")).toHaveCount(7);
    await expect(table.getByText("Card bill")).toBeVisible();
    await page.getByLabel("Payment method").selectOption("CREDIT_CARD");
    await expect(table.getByRole("row")).toHaveCount(2);
    await expectNoA11yViolations(page);

    // Re-import: everything is already in PLOS.
    await page.goto("/finance/import");
    await page.locator('input[type="file"]').setInputFiles(csvFile(ROWS));
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Import 0 new rows" }).click();
    await expect(
      page.getByText("Imported 0 new transactions; 6 were already in PLOS."),
    ).toBeVisible();
  });

  test("J5: planner sync, budgets, loans and a planner-measured goal", async ({
    authedPage: page,
    authedRequest: request,
  }) => {
    await syncPlanner(request);
    await importGroceries(request);

    await page.goto("/finance");
    await expect(page.getByText("₹3,50,000", { exact: true })).toBeVisible();
    await expect(page.getByText("Target ₹2,40,000 (6 months of expenses)")).toBeVisible();

    await page.getByRole("link", { name: "Budgets" }).click();
    const groceries = page
      .getByRole("listitem")
      .filter({ has: page.getByText("Groceries", { exact: true }) });
    await groceries.getByLabel("Plan line").selectOption({ label: "Food (Essential)" });
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "Food" })).toHaveAttribute(
      "aria-valuenow",
      "125050",
    );
    await expectNoA11yViolations(page);

    await page.getByRole("link", { name: "Investments & loans" }).click();
    await expect(
      page.getByRole("table", { name: "Holdings from the latest planner data" }),
    ).toContainText("Index fund");
    const trend = page.getByRole("img", { name: /The trend line starts after your next/ });
    await expect(trend.locator("circle")).toHaveCount(2);
    await page.getByRole("button", { name: "Add EMI" }).click();
    const dialog = page.getByRole("dialog", { name: "Car loan" });
    await dialog.getByLabel("EMI").fill("10000");
    await dialog.getByLabel("Interest rate (% a year)").fill("10");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("EMI saved")).toBeVisible();
    await dialog.getByLabel("Prepay once").fill("30000");
    await dialog.getByRole("button", { name: "See the effect" }).click();
    await expect(dialog.getByRole("status")).toContainText("months sooner");
    await expectNoA11yViolations(page);
    await page.keyboard.press("Escape");

    await page.goto("/goals");
    await page.getByRole("button", { name: "New goal" }).first().click();
    const goal = page.getByRole("dialog", { name: "New goal" });
    await goal.getByLabel("Title").fill("Own a home");
    await goal.getByLabel("Measured by").selectOption("PLANNER_GOAL");
    await goal.getByLabel("Planner goal").selectOption({ label: "Home" });
    await goal.getByRole("button", { name: "Add goal" }).click();
    await expect(page.getByText("Planner: ₹50,000 of ₹10,00,000")).toBeVisible();
  });

  test("a planner backup file that matches the latest sync is already up to date", async ({
    authedPage: page,
    authedRequest: request,
  }) => {
    await syncPlanner(request);
    await page.goto("/finance/import");
    await page.locator('input[type="file"]').setInputFiles({
      name: "goodmeasure-backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(plan)),
    });
    await expect(page.getByText("Already up to date.", { exact: false })).toBeVisible();
    await expect(page.getByRole("button", { name: "Choose another file" })).toBeVisible();
  });
});

test("finance overview and import on a phone @mobile", async ({
  authedPage: page,
  authedRequest: request,
}) => {
  await syncPlanner(request);
  await page.goto("/finance");
  await expect(page.getByRole("heading", { level: 1, name: "Finance" })).toBeVisible();
  await expect(page.getByText("Net worth", { exact: true })).toBeVisible();
  await expectNoA11yViolations(page);
  await page.goto("/finance/import");
  await expect(page.getByRole("button", { name: "Choose file" })).toBeVisible();
  await expectNoA11yViolations(page);
});

import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as overviewGet } from "@/app/api/finance/overview/route";
import { GET as txGet } from "@/app/api/finance/transactions/route";
import * as txRoute from "@/app/api/finance/transactions/route";
import { PATCH as categoryPatch } from "@/app/api/finance/categories/[id]/route";
import { PUT as termsPut } from "@/app/api/finance/loans/[liabilityKey]/terms/route";
import { POST as prepayPost } from "@/app/api/finance/loans/[liabilityKey]/prepay-preview/route";
import { todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import { createCategory, createNoteRule, listNoteRules } from "@/server/finance/categories";
import {
  getBudgets,
  getHoldings,
  getNetWorth,
  getOverview,
  rangeFinance,
  spendingByCategory,
} from "@/server/finance/service";
import { createGoal, getGoal } from "@/server/goals/service";
import { createCsvPreview } from "@/server/imports/finance-clarity/pipeline";
import { ingestPlanner } from "@/server/imports/planner/service";
import { applyMappings, confirmImport } from "@/server/imports/service";

/** IMPLEMENTATION-PLAN 9.9: finance views (PRD FR-FIN-07..10, API §7.10). */
const ORIGIN = "http://localhost:3000";
const month = todayIst().slice(0, 7);
const day = (d: number) => `${month}-${String(d).padStart(2, "0")}`;
let userId = "";
let session = "";
let otherSession = "";

const plan = {
  sampleData: false,
  profile: { age: 30, monthlyIncome: 100000, monthlyExpenses: 40000 },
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
  inflows: [{ id: "i1", name: "Salary", amount: 100000, group: "Salary" }],
  outflows: [
    { id: "o1", name: "Food", amount: 10000, group: "Essential" },
    { id: "o2", name: "Fun", amount: 5000, group: "Flexible" },
  ],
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

const V2 = "Date,Category,Amount,Note,Type,Savings correction,Payment method";
const csv = [
  V2,
  `"${day(2)}","Groceries","1200","","expense","","credit-card"`,
  `"${day(3)}","Groceries","800","","expense","","cash"`,
  `"${day(4)}","Movies","700","","expense","","bank"`,
  `"${day(5)}","Card bill","5000","","expense","","credit-card-payment"`,
  `"${day(1)}","Salary","90000","","income","",""`,
  `"${day(6)}","Home fund","5000","","expense","",""`,
  `"${day(7)}","Correction","300","","expense","spent",""`,
].join("\n");

async function seed() {
  await ingestPlanner(userId, plan);
  const food = await createCategory(userId, { name: "Food", class: "SPEND", planLineKey: "o1" });
  const fun = await createCategory(userId, { name: "Fun", class: "SPEND", planLineKey: "o2" });
  const salary = await createCategory(userId, {
    name: "Salary",
    class: "INCOME",
    planLineKey: "i1",
  });
  const home = await createCategory(userId, {
    name: "Home fund",
    class: "SAVING_TRANSFER",
    plannerGoalKey: "g1",
  });
  const bills = await createCategory(userId, { name: "Bills", class: "SPEND", planLineKey: "o1" });
  const preview = await createCsvPreview(userId, csv);
  await applyMappings(userId, preview.id, {
    mappings: [
      { sourceName: "Groceries", categoryId: food.id },
      { sourceName: "Movies", categoryId: fun.id },
      { sourceName: "Card bill", categoryId: bills.id },
      { sourceName: "Salary", categoryId: salary.id },
      { sourceName: "Home fund", categoryId: home.id },
      { sourceName: "Correction", categoryId: fun.id },
    ],
  });
  await confirmImport(userId, preview.id);
  return { food, fun };
}

type Handler = (req: NextRequest, ctx?: unknown) => Promise<NextResponse>;
async function call<T = unknown>(
  handler: unknown,
  method: string,
  path: string,
  opts: { body?: unknown; params?: Record<string, string>; as?: "other" } = {},
) {
  const res = await (handler as Handler)(
    new NextRequest(`${ORIGIN}${path}`, {
      method,
      headers: {
        origin: ORIGIN,
        cookie: `plos_session=${opts.as ? otherSession : session}`,
        ...(opts.body ? { "content-type": "application/json" } : {}),
      },
      ...(opts.body ? { body: JSON.stringify(opts.body) } : {}),
    }),
    { params: Promise.resolve(opts.params ?? {}) },
  );
  return {
    status: res.status,
    json: (await res.json()) as {
      data: T;
      meta?: { nextCursor: string | null };
      error?: { code: string };
    },
  };
}

beforeEach(async () => {
  await prisma.financeTransaction.deleteMany();
  await prisma.user.deleteMany();
  userId = (
    await prisma.user.create({ data: { email: "fin-views@example.test", passwordHash: "x" } })
  ).id;
  session = (await createSession(userId, "vitest")).token;
  const other = await prisma.user.create({
    data: { email: "fin-views2@example.test", passwordHash: "x" },
  });
  otherSession = (await createSession(other.id, "vitest")).token;
});

afterAll(async () => {
  await prisma.financeTransaction.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("finance views", () => {
  it("adds up the overview: spending, plan, emergency fund, corrections, goals", async () => {
    await seed();
    const res = await call<{ freshness: { lastCsvImportAt: string | null } }>(
      overviewGet,
      "GET",
      `/api/finance/overview?month=${month}`,
    );
    expect(res.status).toBe(200);
    expect(res.json.data).toMatchObject({
      netWorth: "350000.00",
      liquidAssets: "450000.00",
      // Card purchase counted when bought; the card bill and the correction are not spending.
      monthSpend: "2700.00",
      monthIncome: "90000.00",
      monthPlanned: "15000.00",
      emergencyFund: { current: "150000.00", target: "240000.00" },
      savingsCorrections: { increase: "0.00", spent: "300.00", transfer: "0.00" },
      goalFunding: [
        {
          goalKey: "g1",
          saved: "50000.00",
          monthlyNeeded: "8000.00",
          monthContributions: "5000.00",
          behind: true,
        },
      ],
      loans: [{ liabilityKey: "l1", outstanding: "100000.00", emi: null, monthsLeft: null }],
    });
    expect(res.json.data.freshness.lastCsvImportAt).not.toBeNull();
    expect(
      (await call(overviewGet, "GET", "/api/finance/overview", { as: "other" })).json.data,
    ).toMatchObject({
      netWorth: null,
      monthSpend: "0.00",
      goalFunding: [],
    });
  });

  it("works out budget vs actual per planned line (FR-FIN-08)", async () => {
    await seed();
    const lines = await getBudgets(userId, month);
    expect(lines.map((l) => [l.planLineKey, l.planned, l.actual, l.difference])).toEqual([
      ["i1", "100000.00", "90000.00", "10000.00"],
      // Groceries 2,000; the card bill (also mapped to o1 through Bills) is left out.
      ["o1", "10000.00", "2000.00", "8000.00"],
      ["o2", "5000.00", "700.00", "4300.00"],
    ]);
  });

  it("takes refunds off the spending, plan line and goal they belong to (D-09)", async () => {
    await seed();
    const refunds = await createCsvPreview(
      userId,
      [
        V2,
        `"${day(8)}","Groceries","300","Refund","income","","bank"`,
        `"${day(8)}","Salary","1000","Paid back","expense","","bank"`,
        `"${day(8)}","Home fund","2000","Withdrawn","income","",""`,
      ].join("\n"),
    );
    await confirmImport(userId, refunds.id);

    const overview = await getOverview(userId, month);
    expect(overview).toMatchObject({ monthSpend: "2400.00", monthIncome: "89000.00" });
    expect(overview.goalFunding[0]).toMatchObject({ monthContributions: "3000.00" });
    expect(overview.budgets.map((l) => [l.planLineKey, l.actual])).toEqual([
      ["i1", "89000.00"],
      ["o1", "1700.00"],
      ["o2", "700.00"],
    ]);
    expect(await spendingByCategory(userId, month)).toEqual([
      { category: "Food", amount: "1700.00" },
      { category: "Fun", amount: "700.00" },
    ]);
    expect(await rangeFinance(userId, day(8), day(8))).toMatchObject({
      spend: "-300.00",
      income: "-1000.00",
      monthSpend: "2400.00",
    });
  });

  it("refuses a date that doesn't exist instead of failing", async () => {
    const res = await call(txGet, "GET", "/api/finance/transactions?from=2026-02-30");
    expect(res).toMatchObject({ status: 422, json: { error: { code: "VALIDATION_FAILED" } } });
  });

  it("re-classifies only category-classed rows when a class changes", async () => {
    const { fun } = await seed();
    const res = await call(categoryPatch, "PATCH", `/api/finance/categories/${fun.id}`, {
      params: { id: fun.id },
      body: { class: "SAVING_TRANSFER" },
    });
    expect(res.json.data).toMatchObject({ class: "SAVING_TRANSFER", reclassifiedCount: 1 });
    const rows = await prisma.financeTransaction.findMany({
      where: { categoryId: fun.id },
      orderBy: { amount: "asc" },
    });
    expect(rows.map((r) => [r.class, r.classSource])).toEqual([
      ["RECONCILIATION", "SAVINGS_CORRECTION"],
      ["SAVING_TRANSFER", "CATEGORY"],
    ]);
    const other = await call(categoryPatch, "PATCH", `/api/finance/categories/${fun.id}`, {
      params: { id: fun.id },
      body: { class: "SPEND" },
      as: "other",
    });
    expect(other.status).toBe(404);
  });

  it("lists transactions read-only with filters, for the owner only", async () => {
    await seed();
    expect(Object.keys(txRoute)).toEqual(["GET"]);
    type Tx = Array<{ amount: string; occurredOn: string }>;
    const cards = await call<Tx>(
      txGet,
      "GET",
      "/api/finance/transactions?paymentMethod=CREDIT_CARD",
    );
    expect(cards.json.data.map((t) => t.amount)).toEqual(["1200.00"]);
    const page = await call<Tx>(txGet, "GET", "/api/finance/transactions?limit=3");
    expect(page.json.data).toHaveLength(3);
    expect(page.json.meta?.nextCursor).toBe("3");
    expect(page.json.data[0]!.occurredOn >= page.json.data[1]!.occurredOn).toBe(true);
    expect(
      (await call(txGet, "GET", "/api/finance/transactions", { as: "other" })).json.data,
    ).toEqual([]);
  });

  it("saves loan terms and previews a prepayment (FR-FIN-10)", async () => {
    await seed();
    const params = { liabilityKey: "l1" };
    const early = await call(prepayPost, "POST", "/api/finance/loans/l1/prepay-preview", {
      params,
      body: { amount: "10000" },
    });
    expect(early.status).toBe(422);
    const saved = await call(termsPut, "PUT", "/api/finance/loans/l1/terms", {
      params,
      body: { emi: "10000", annualRatePct: 10 },
    });
    expect(saved.json.data).toMatchObject({ emi: "10000.00", annualRatePct: 10, monthsLeft: 11 });
    const what = await call<{ monthsSaved: number; interestSaved: string; newEndDate: string }>(
      prepayPost,
      "POST",
      "/api/finance/loans/l1/prepay-preview",
      {
        params,
        body: { amount: "30000" },
      },
    );
    expect(what.json.data.monthsSaved).toBeGreaterThan(2);
    expect(Number(what.json.data.interestSaved)).toBeGreaterThan(0);
    expect(what.json.data.newEndDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(
      (
        await call(termsPut, "PUT", "/api/finance/loans/nope/terms", {
          params: { liabilityKey: "nope" },
          body: { emi: "1" },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(termsPut, "PUT", "/api/finance/loans/l1/terms", {
          params,
          body: { emi: "1" },
          as: "other",
        })
      ).status,
    ).toBe(404);
  });

  it("returns net worth and holdings from snapshots", async () => {
    await seed();
    const trend = await getNetWorth(userId, {});
    expect(trend).toEqual([
      expect.objectContaining({ netWorth: "350000.00", liquidAssets: "450000.00" }),
    ]);
    const holdings = await getHoldings(userId);
    expect(holdings?.holdings.map((h) => h.id)).toEqual(["h1", "h2"]);
    expect(holdings?.outflows).toHaveLength(2);
  });

  it("keeps note rules in priority order and checks category ownership", async () => {
    await createNoteRule(userId, { pattern: "paid", class: "DEBT_PAYMENT", priority: 5 });
    await createNoteRule(userId, { pattern: "salary", class: "INCOME", priority: 1 });
    expect((await listNoteRules(userId)).map((r) => r.pattern)).toEqual(["salary", "paid"]);
    const other = await prisma.user.findFirstOrThrow({
      where: { email: "fin-views2@example.test" },
    });
    const theirs = await createCategory(other.id, { name: "X", class: "SPEND" });
    await expect(
      createNoteRule(userId, { pattern: "x", class: "SPEND", categoryId: theirs.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      createCategory(userId, { name: "Trip", class: "SPEND", plannerGoalKey: "g1" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("raises finance nudges after an import (9.10)", async () => {
    await seed();
    const kinds = (await prisma.nudge.findMany({ where: { userId } })).map((n) => n.kind);
    expect(kinds).toContain("savings_spent");
    expect(kinds).toContain("emergency_fund");
    const finance = await prisma.pillar.findFirst({ where: { userId, key: "FINANCE" } });
    const spent = await prisma.nudge.findFirstOrThrow({ where: { userId, kind: "savings_spent" } });
    expect(spent.pillarId).toBe(finance?.id ?? null);
  });

  it("measures a goal by its planner goal and follows new syncs (FR-GOL-01)", async () => {
    await seed();
    const goal = await createGoal(userId, {
      title: "Own a home",
      measure: "PLANNER_GOAL",
      plannerGoalKey: "g1",
    });
    expect(goal).toMatchObject({ progress: 5, currentValue: 50000, targetValue: 1000000 });
    await expect(
      createGoal(userId, { title: "X", measure: "PLANNER_GOAL", plannerGoalKey: "nope" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(createGoal(userId, { title: "X", measure: "PLANNER_GOAL" })).rejects.toMatchObject(
      {
        code: "VALIDATION_FAILED",
      },
    );

    await ingestPlanner(userId, { ...plan, goals: [{ ...plan.goals[0]!, current: 250000 }] });
    expect((await getGoal(userId, goal.id)).progress).toBe(25);
    expect((await prisma.goal.findUniqueOrThrow({ where: { id: goal.id } })).progress).toBe(25);
  });
});

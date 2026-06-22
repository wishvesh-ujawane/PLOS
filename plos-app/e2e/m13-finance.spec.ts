/**
 * M13 — Finance Tracker (Phase 3 slice 1, ADL #38).
 *
 * Covers the four-corner contract:
 *   - account CRUD + computed balance
 *   - category CRUD with @@unique([userId, name, kind])
 *   - transaction CRUD incl. transfer + cross-currency rejection
 *   - budget upsert + spend rollup via summary
 *   - UI smoke (page renders the tabbed shell with empty state)
 *   - tenant isolation (a transaction created for our user is invisible to a
 *     hypothetical other userId scope — exercised via the `userId` field on
 *     the DB row).
 *
 * Decimal values arrive on the wire as strings — every assertion below
 * treats `amount` / `balance` as strings.
 */
import { test, expect } from "../e2e/fixtures";
import { prismaTest } from "../e2e/helpers/db";

test.describe("M13 — Finance Tracker", () => {
  test("finance page renders the tabbed shell", async ({ authedPage }) => {
    // /finance is a brand-new route; first compile + Prisma client cold
    // start on the home PC can blow past 30s under load. Match the other
    // module specs' generous budget.
    test.setTimeout(60_000);
    await authedPage.goto("/finance");
    await expect(authedPage.getByRole("heading", { name: /finance/i })).toBeVisible();
    // The default tab on a brand-new account is Summary — confirm the
    // tab strip is there even when the user has zero accounts.
    await expect(authedPage.getByRole("tab", { name: /summary/i })).toBeVisible();
    await expect(authedPage.getByRole("tab", { name: /accounts/i })).toBeVisible();
  });

  test("create account via API, verify balance + DB row + tenant scoping", async ({
    authedRequest,
    e2eUserId,
  }) => {
    const res = await authedRequest.post("/api/finance/accounts", {
      data: {
        name: "HDFC Savings (E2E)",
        kind: "SAVINGS",
        currency: "INR",
        openingBalance: "10000.00",
      },
    });
    expect(res.ok()).toBe(true);
    const acc = await res.json();
    expect(acc.id).toBeTruthy();
    expect(acc.currency).toBe("INR");
    expect(acc.openingBalance).toBe("10000.00");
    // balance == openingBalance until a transaction lands.
    expect(acc.balance).toBe("10000.00");

    const row = await prismaTest().financeAccount.findUnique({
      where: { id: acc.id },
    });
    expect(row).not.toBeNull();
    expect(row?.userId).toBe(e2eUserId);
    expect(row?.archived).toBe(false);
  });

  test("category create rejects duplicate (userId, name, kind)", async ({
    authedRequest,
  }) => {
    const first = await authedRequest.post("/api/finance/categories", {
      data: { name: "Food", kind: "EXPENSE" },
    });
    expect(first.ok()).toBe(true);

    const dup = await authedRequest.post("/api/finance/categories", {
      data: { name: "Food", kind: "EXPENSE" },
    });
    expect(dup.status()).toBe(409);

    // A category with the same name but a different kind is allowed.
    const incomeFood = await authedRequest.post("/api/finance/categories", {
      data: { name: "Food", kind: "INCOME" },
    });
    expect(incomeFood.ok()).toBe(true);
  });

  test("log an expense — balance shifts, summary reflects spend", async ({
    authedRequest,
    e2eUserId,
  }) => {
    const accRes = await authedRequest.post("/api/finance/accounts", {
      data: { name: "Cash Wallet (E2E)", kind: "CASH", openingBalance: "5000.00" },
    });
    const account = await accRes.json();

    const catRes = await authedRequest.post("/api/finance/categories", {
      data: { name: "Transport", kind: "EXPENSE" },
    });
    const category = await catRes.json();

    const txRes = await authedRequest.post("/api/finance/transactions", {
      data: {
        accountId: account.id,
        categoryId: category.id,
        kind: "EXPENSE",
        amount: "250.00",
        occurredAt: new Date().toISOString(),
        note: "Auto for E2E",
        tags: ["e2e"],
      },
    });
    expect(txRes.ok()).toBe(true);
    const tx = await txRes.json();
    expect(tx.amount).toBe("250.00");
    expect(tx.currency).toBe("INR");

    // DB row carries our userId.
    const txRow = await prismaTest().financeTransaction.findUnique({
      where: { id: tx.id },
    });
    expect(txRow?.userId).toBe(e2eUserId);

    // Account balance re-computed: 5000 − 250 = 4750.00.
    const accAfter = await authedRequest.get(`/api/finance/accounts/${account.id}`);
    const accBody = await accAfter.json();
    expect(accBody.balance).toBe("4750.00");

    // Summary surfaces the spend under INR/EXPENSE.
    const month = new Date().toISOString().slice(0, 7); // YYYY-MM
    const sumRes = await authedRequest.get(`/api/finance/summary?month=${month}`);
    expect(sumRes.ok()).toBe(true);
    const summary = await sumRes.json();
    const inr = summary.currencies.find((c: { currency: string }) => c.currency === "INR");
    expect(inr).toBeTruthy();
    expect(Number(inr.totalExpense)).toBeGreaterThanOrEqual(250);
    expect(Number(inr.totalIncome)).toBe(0);
  });

  test("transfer between accounts — same-currency OK, cross-currency rejected", async ({
    authedRequest,
  }) => {
    const fromRes = await authedRequest.post("/api/finance/accounts", {
      data: { name: "From (E2E)", kind: "CHECKING", currency: "INR", openingBalance: "1000.00" },
    });
    const from = await fromRes.json();
    const toInrRes = await authedRequest.post("/api/finance/accounts", {
      data: { name: "To INR (E2E)", kind: "SAVINGS", currency: "INR" },
    });
    const toInr = await toInrRes.json();
    const toUsdRes = await authedRequest.post("/api/finance/accounts", {
      data: { name: "To USD (E2E)", kind: "SAVINGS", currency: "USD" },
    });
    const toUsd = await toUsdRes.json();

    // Same-currency transfer — OK.
    const ok = await authedRequest.post("/api/finance/transactions", {
      data: {
        accountId: from.id,
        kind: "TRANSFER",
        amount: "300.00",
        occurredAt: new Date().toISOString(),
        transferToAccountId: toInr.id,
      },
    });
    expect(ok.ok()).toBe(true);

    // Cross-currency transfer — 400.
    const fail = await authedRequest.post("/api/finance/transactions", {
      data: {
        accountId: from.id,
        kind: "TRANSFER",
        amount: "300.00",
        occurredAt: new Date().toISOString(),
        transferToAccountId: toUsd.id,
      },
    });
    expect(fail.status()).toBe(400);
    const failBody = await fail.json();
    expect(failBody.error).toMatch(/cross-currency/i);

    // After the OK transfer: from = 1000 − 300 = 700, toInr = 0 + 300 = 300.
    const fromAfter = await (await authedRequest.get(`/api/finance/accounts/${from.id}`)).json();
    const toInrAfter = await (await authedRequest.get(`/api/finance/accounts/${toInr.id}`)).json();
    expect(fromAfter.balance).toBe("700.00");
    expect(toInrAfter.balance).toBe("300.00");
  });

  test("budget upsert + spent rollup", async ({ authedRequest, e2eUserId }) => {
    const acc = await (
      await authedRequest.post("/api/finance/accounts", {
        data: { name: "Budget Test (E2E)", kind: "CHECKING", openingBalance: "0" },
      })
    ).json();
    const cat = await (
      await authedRequest.post("/api/finance/categories", {
        data: { name: "Groceries", kind: "EXPENSE" },
      })
    ).json();

    const month = new Date().toISOString().slice(0, 7);

    // First write — create.
    const first = await authedRequest.post("/api/finance/budgets", {
      data: { categoryId: cat.id, monthStart: month, amount: "8000.00" },
    });
    expect(first.ok()).toBe(true);
    const firstBody = await first.json();
    expect(firstBody.amount).toBe("8000.00");

    // Second write with same key — upsert (replace).
    const second = await authedRequest.post("/api/finance/budgets", {
      data: { categoryId: cat.id, monthStart: month, amount: "10000.00" },
    });
    expect(second.ok()).toBe(true);
    expect((await second.json()).amount).toBe("10000.00");

    // Confirm one row, not two.
    const rows = await prismaTest().budget.findMany({
      where: { userId: e2eUserId, categoryId: cat.id },
    });
    expect(rows).toHaveLength(1);

    // Spend a bit and verify the budgets endpoint reports `spent`.
    await authedRequest.post("/api/finance/transactions", {
      data: {
        accountId: acc.id,
        categoryId: cat.id,
        kind: "EXPENSE",
        amount: "1200.00",
        occurredAt: new Date().toISOString(),
      },
    });

    const budgets = await (
      await authedRequest.get(`/api/finance/budgets?month=${month}`)
    ).json();
    const budgetForCat = budgets.items.find(
      (b: { categoryId: string }) => b.categoryId === cat.id,
    );
    expect(budgetForCat).toBeTruthy();
    expect(Number(budgetForCat.spent)).toBeGreaterThanOrEqual(1200);
  });

  test("delete account with transactions soft-archives + returns 409", async ({
    authedRequest,
  }) => {
    const acc = await (
      await authedRequest.post("/api/finance/accounts", {
        data: { name: "Soft-archive (E2E)", kind: "CHECKING" },
      })
    ).json();
    const cat = await (
      await authedRequest.post("/api/finance/categories", {
        data: { name: "Misc (E2E)", kind: "EXPENSE" },
      })
    ).json();
    await authedRequest.post("/api/finance/transactions", {
      data: {
        accountId: acc.id,
        categoryId: cat.id,
        kind: "EXPENSE",
        amount: "1.00",
        occurredAt: new Date().toISOString(),
      },
    });

    const del = await authedRequest.delete(`/api/finance/accounts/${acc.id}`);
    expect(del.status()).toBe(409);
    const body = await del.json();
    expect(body.archived).toBe(true);

    const row = await prismaTest().financeAccount.findUnique({ where: { id: acc.id } });
    expect(row?.archived).toBe(true);
  });

  test("transaction zod rules — EXPENSE cannot carry transferToAccountId", async ({
    authedRequest,
  }) => {
    const acc = await (
      await authedRequest.post("/api/finance/accounts", {
        data: { name: "Zod Test (E2E)", kind: "CASH" },
      })
    ).json();
    const other = await (
      await authedRequest.post("/api/finance/accounts", {
        data: { name: "Other (E2E)", kind: "CASH" },
      })
    ).json();

    const res = await authedRequest.post("/api/finance/transactions", {
      data: {
        accountId: acc.id,
        kind: "EXPENSE",
        amount: "50.00",
        occurredAt: new Date().toISOString(),
        transferToAccountId: other.id, // illegal for EXPENSE
      },
    });
    expect(res.status()).toBe(422);
  });
});

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";

/** IMPLEMENTATION-PLAN 9.1: finance schema guards (DATABASE §7.1–7.5). */
let userId = "";
let batchId = "";
let categoryId = "";

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (
    await prisma.user.create({ data: { email: "finance@example.test", passwordHash: "x" } })
  ).id;
  batchId = (
    await prisma.importBatch.create({
      data: { userId, source: "FINANCE_CLARITY_CSV", contentHash: "h1" },
    })
  ).id;
  categoryId = (
    await prisma.financeCategory.create({ data: { userId, name: "Food", class: "SPEND" } })
  ).id;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

let seq = 0;
const row = (over: Record<string, unknown> = {}) =>
  prisma.financeTransaction.create({
    data: {
      userId,
      importBatchId: batchId,
      categoryId,
      occurredOn: toDbDate("2026-12-01"),
      direction: "EXPENSE",
      amount: "100.00",
      sourceCategory: "Food",
      class: "SPEND",
      classSource: "CATEGORY",
      fingerprint: `fp-${++seq}`,
      ...over,
    },
  });

describe("finance_transactions CHECKs (DATABASE §7.5)", () => {
  it("accepts a valid row and rejects a zero amount", async () => {
    await expect(row()).resolves.toMatchObject({ class: "SPEND" });
    await expect(row({ amount: "0" })).rejects.toThrow();
  });

  it("rejects a card payment method on an income row", async () => {
    await expect(
      row({ direction: "INCOME", paymentMethod: "CREDIT_CARD", class: "INCOME" }),
    ).rejects.toThrow();
    await expect(
      row({ direction: "INCOME", paymentMethod: "CREDIT_CARD_PAYMENT", class: "INCOME" }),
    ).rejects.toThrow();
    await expect(
      row({ direction: "INCOME", paymentMethod: "BANK", class: "INCOME" }),
    ).resolves.toBeTruthy();
  });

  it("keeps savings corrections on RECONCILIATION rows with the matching direction", async () => {
    const correction = { class: "RECONCILIATION", classSource: "SAVINGS_CORRECTION" } as const;
    await expect(row({ ...correction, savingsCorrection: "SPENT" })).resolves.toBeTruthy();
    await expect(row({ savingsCorrection: "SPENT" })).rejects.toThrow();
    await expect(row({ ...correction, savingsCorrection: "INCREASE" })).rejects.toThrow();
    await expect(
      row({ ...correction, direction: "INCOME", savingsCorrection: "TRANSFER" }),
    ).rejects.toThrow();
    await expect(
      row({ ...correction, direction: "INCOME", savingsCorrection: "INCREASE" }),
    ).resolves.toBeTruthy();
  });

  it("blocks a duplicate fingerprint for the same owner", async () => {
    await row({ fingerprint: "same" });
    await expect(row({ fingerprint: "same" })).rejects.toThrow();
  });

  it("keeps an import batch and a category with transactions (RESTRICT)", async () => {
    await row();
    await expect(prisma.importBatch.delete({ where: { id: batchId } })).rejects.toThrow();
    await expect(prisma.financeCategory.delete({ where: { id: categoryId } })).rejects.toThrow();
  });
});

describe("finance_categories and import_batches CHECKs", () => {
  it("allows a planner goal key only on SAVING_TRANSFER categories", async () => {
    await expect(
      prisma.financeCategory.create({
        data: { userId, name: "Trip", class: "SPEND", plannerGoalKey: "g1" },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.financeCategory.create({
        data: { userId, name: "Home fund", class: "SAVING_TRANSFER", plannerGoalKey: "g1" },
      }),
    ).resolves.toBeTruthy();
  });

  it("rejects negative counts", async () => {
    await expect(
      prisma.importBatch.update({ where: { id: batchId }, data: { newCount: -1 } }),
    ).rejects.toThrow();
  });
});

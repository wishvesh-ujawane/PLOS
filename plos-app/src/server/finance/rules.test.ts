import { describe, expect, it } from "vitest";
import { addingDirection, isEmergencyFundHolding, netPaise, payoff, prepayment } from "./rules";

/** IMPLEMENTATION-PLAN 9.9: loan maths (FR-FIN-10) and the emergency-fund rule. */
const rupees = (n: number) => n * 100;

describe("payoff", () => {
  it("repays an interest-free loan in whole months", () => {
    expect(payoff(rupees(10_000), rupees(3_000), null)).toEqual({ months: 4, interestPaise: null });
    expect(payoff(0, rupees(3_000), 9)).toEqual({ months: 0, interestPaise: 0 });
  });

  it("matches a standard EMI schedule", () => {
    // ₹1,00,000 at 12% a year, EMI ₹8,885 ≈ 12 months (EMI formula gives ₹8,884.88).
    const result = payoff(rupees(100_000), rupees(8_885), 12);
    expect(result?.months).toBe(12);
    expect(result?.interestPaise).toBeGreaterThan(rupees(6_600));
    expect(result?.interestPaise).toBeLessThan(rupees(6_650));
  });

  it("returns null when the EMI doesn't cover the interest", () => {
    expect(payoff(rupees(1_000_000), rupees(5_000), 12)).toBeNull();
    expect(payoff(rupees(1_000), 0, null)).toBeNull();
  });
});

describe("prepayment", () => {
  it("shortens the loan and saves interest", () => {
    const result = prepayment(rupees(100_000), rupees(8_885), 12, rupees(30_000));
    expect(result?.months).toBe(9);
    expect(result?.monthsSaved).toBe(3);
    expect(result?.interestSavedPaise).toBeGreaterThan(0);
  });

  it("ends the loan when paying it all, and has no interest figure without a rate", () => {
    expect(prepayment(rupees(10_000), rupees(3_000), null, rupees(20_000))).toEqual({
      months: 0,
      monthsSaved: 4,
      interestSavedPaise: null,
    });
  });
});

describe("net totals (owner decision, 22 Dec 2026)", () => {
  const row = (direction: "INCOME" | "EXPENSE", amount: string) => ({ direction, amount });

  it("takes a refund off the category's spending", () => {
    const rows = [row("EXPENSE", "1200.50"), row("EXPENSE", "300"), row("INCOME", "200.25")];
    expect(netPaise(rows, addingDirection("SPEND"))).toBe(130_025);
  });

  it("takes money paid back off income, and a withdrawal off savings", () => {
    expect(
      netPaise([row("INCOME", "90000"), row("EXPENSE", "5000")], addingDirection("INCOME")),
    ).toBe(rupees(85_000));
    expect(
      netPaise([row("EXPENSE", "8000"), row("INCOME", "3000")], addingDirection("SAVING_TRANSFER")),
    ).toBe(rupees(5_000));
  });

  it("goes below zero when more came back than was spent, and is zero without rows", () => {
    expect(netPaise([row("INCOME", "50")], "EXPENSE")).toBe(-5_000);
    expect(netPaise([], "EXPENSE")).toBe(0);
  });
});

describe("emergency fund holdings", () => {
  it("counts only Cash & deposits holdings", () => {
    expect(isEmergencyFundHolding("Cash & deposits · Savings account")).toBe(true);
    expect(isEmergencyFundHolding("Cash & deposits")).toBe(true);
    expect(isEmergencyFundHolding("Mutual funds · Debt")).toBe(false);
  });
});

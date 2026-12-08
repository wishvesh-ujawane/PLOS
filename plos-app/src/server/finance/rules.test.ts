import { describe, expect, it } from "vitest";
import { isEmergencyFundHolding, payoff, prepayment } from "./rules";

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

describe("emergency fund holdings", () => {
  it("counts only Cash & deposits holdings", () => {
    expect(isEmergencyFundHolding("Cash & deposits · Savings account")).toBe(true);
    expect(isEmergencyFundHolding("Cash & deposits")).toBe(true);
    expect(isEmergencyFundHolding("Mutual funds · Debt")).toBe(false);
  });
});

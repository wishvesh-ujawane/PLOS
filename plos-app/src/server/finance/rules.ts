import "server-only";
import type { Direction, FinanceClass } from "@/generated/prisma/client";
import { toPaise, type MoneyInput } from "@/lib/money";

/**
 * Pure finance rules (PRD FR-FIN-07..10). Loan maths runs month by month in
 * paise, like a lender's schedule: interest on the balance, then the EMI.
 */
export const EMERGENCY_FUND_MONTHS = 6;
const MAX_MONTHS = 1_200;

/** Holdings the owner counts as the emergency fund (owner decision, 9 Dec 2026). */
export const isEmergencyFundHolding = (category: string) =>
  category.trim().toLowerCase().startsWith("cash & deposits");

/** The direction that adds to a class's total: income comes in, everything else goes out. */
export const addingDirection = (cls: FinanceClass): Direction =>
  cls === "INCOME" ? "INCOME" : "EXPENSE";

/**
 * Net paise of some rows (owner decision, 22 Dec 2026): rows in the `adds`
 * direction count up and rows the other way count down. So a refund (an income
 * row in a spending category) lowers that spending, and money paid back from
 * an income category lowers that income. Every finance total uses this.
 */
export function netPaise(
  rows: Iterable<{ direction: Direction; amount: MoneyInput }>,
  adds: Direction,
): number {
  let total = 0;
  for (const r of rows) total += r.direction === adds ? toPaise(r.amount) : -toPaise(r.amount);
  return total;
}

export interface Payoff {
  months: number;
  /** Total interest paid, in paise; null without a rate. */
  interestPaise: number | null;
}

/**
 * Months to repay `principalPaise` at `emiPaise` a month and `annualRatePct`
 * (null = rate unknown, counted as interest-free). Null when the EMI doesn't
 * cover the interest, so the loan never ends.
 */
export function payoff(
  principalPaise: number,
  emiPaise: number,
  annualRatePct: number | null,
): Payoff | null {
  if (principalPaise <= 0) return { months: 0, interestPaise: annualRatePct === null ? null : 0 };
  if (emiPaise <= 0) return null;
  const rate = (annualRatePct ?? 0) / 1200;
  let balance = principalPaise;
  let interest = 0;
  let months = 0;
  while (balance > 0) {
    const due = Math.round(balance * rate);
    if (due >= emiPaise) return null;
    interest += due;
    balance = balance + due - emiPaise;
    months += 1;
    if (months > MAX_MONTHS) return null;
  }
  return { months, interestPaise: annualRatePct === null ? null : interest };
}

export interface PrepayResult {
  months: number;
  monthsSaved: number;
  interestSavedPaise: number | null;
}

/** A one-off prepayment now: the new length and the interest saved. */
export function prepayment(
  principalPaise: number,
  emiPaise: number,
  annualRatePct: number | null,
  amountPaise: number,
): PrepayResult | null {
  const before = payoff(principalPaise, emiPaise, annualRatePct);
  const after = payoff(Math.max(0, principalPaise - amountPaise), emiPaise, annualRatePct);
  if (!before || !after) return null;
  return {
    months: after.months,
    monthsSaved: before.months - after.months,
    interestSavedPaise:
      before.interestPaise === null || after.interestPaise === null
        ? null
        : before.interestPaise - after.interestPaise,
  };
}

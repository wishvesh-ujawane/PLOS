import "server-only";
import type { Direction, PaymentMethod, SavingsCorrection } from "@/generated/prisma/client";
import { isIsoDate } from "@/lib/dates";
import { HEADERS, type CsvRecord, type FormatVersion } from "./csv";

/**
 * Row validation for Finance Clarity CSV rows (PRD FR-FIN-01a, §7.9.1).
 * Pure. Any invalid row blocks the whole import.
 */
export const NOTE_MAX = 500;

export interface ParsedRow {
  row: number;
  occurredOn: string;
  sourceCategory: string;
  /** Money string with 2 decimals. */
  amount: string;
  note: string | null;
  noteTruncated: boolean;
  direction: Direction;
  savingsCorrection: SavingsCorrection | null;
  paymentMethod: PaymentMethod | null;
  /** The file used the `card-purchase` alias. */
  usedCardAlias: boolean;
}

export interface InvalidRow {
  row: number;
  column: string;
  reason: string;
}

const DIRECTIONS: Record<string, Direction> = { income: "INCOME", expense: "EXPENSE" };
const CORRECTIONS: Record<string, SavingsCorrection> = {
  increase: "INCREASE",
  spent: "SPENT",
  transfer: "TRANSFER",
};
const METHODS: Record<string, PaymentMethod> = {
  cash: "CASH",
  bank: "BANK",
  "credit-card": "CREDIT_CARD",
  // Owner-confirmed alias (PRD §7.9.1, resolved 6 Dec 2026).
  "card-purchase": "CREDIT_CARD",
  "credit-card-payment": "CREDIT_CARD_PAYMENT",
};
const CARD_METHODS: ReadonlySet<PaymentMethod> = new Set(["CREDIT_CARD", "CREDIT_CARD_PAYMENT"]);

const AMOUNT = /^(\d{1,10})(?:\.(\d+))?$/;
const MAX_PAISE = 10 ** 12;

/** A positive amount as a 2-decimal string (half-up rounding), or null. */
export function parseAmount(value: string): string | null {
  const match = AMOUNT.exec(value.trim());
  if (!match) return null;
  const frac = (match[2] ?? "").padEnd(3, "0");
  // numeric(12,2): at most 10 digits before the point, so this stays a safe integer.
  const paise = Number(match[1]) * 100 + Number(frac.slice(0, 2)) + (Number(frac[2]) >= 5 ? 1 : 0);
  if (paise <= 0 || paise >= MAX_PAISE) return null;
  return `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, "0")}`;
}

export function parseRow(
  record: CsvRecord,
  version: FormatVersion,
): { ok: true; row: ParsedRow } | { ok: false; errors: InvalidRow[] } {
  const expected = HEADERS[version].split(",").length;
  const row = record.line;
  if (record.cells.length !== expected) {
    return {
      ok: false,
      errors: [
        {
          row,
          column: "Row",
          reason: `Expected ${expected} columns, found ${record.cells.length}.`,
        },
      ],
    };
  }
  const [date = "", category = "", amountText = "", note = "", type = "", correction = ""] =
    record.cells.map((c, i) => (i === 3 ? c : c.trim()));
  const methodText = version === "fc-csv-v2" ? (record.cells[6] ?? "").trim() : "";
  const errors: InvalidRow[] = [];
  const fail = (column: string, reason: string) => errors.push({ row, column, reason });

  if (!isIsoDate(date)) fail("Date", "Not a real date in YYYY-MM-DD form.");
  if (!category) fail("Category", "The category is empty.");
  const amount = parseAmount(amountText);
  if (!amount) fail("Amount", "Must be a positive number, like 1250.50.");
  const direction = DIRECTIONS[type];
  if (!direction) fail("Type", "Must be income or expense.");
  const savingsCorrection = correction ? CORRECTIONS[correction] : null;
  if (savingsCorrection === undefined) {
    fail("Savings correction", "Must be empty, increase, spent or transfer.");
  }
  const paymentMethod = methodText ? METHODS[methodText] : null;
  if (paymentMethod === undefined) {
    fail("Payment method", "Must be empty, cash, bank, credit-card or credit-card-payment.");
  }
  if (direction && savingsCorrection) {
    if (savingsCorrection === "INCREASE" && direction !== "INCOME") {
      fail("Savings correction", "An increase must be an income row.");
    }
    if (savingsCorrection !== "INCREASE" && direction !== "EXPENSE") {
      fail("Savings correction", `"${correction}" must be an expense row.`);
    }
  }
  if (direction === "INCOME" && paymentMethod && CARD_METHODS.has(paymentMethod)) {
    fail("Payment method", "A card payment method can't be on an income row.");
  }
  if (errors.length > 0 || !amount || !direction) return { ok: false, errors };

  return {
    ok: true,
    row: {
      row,
      occurredOn: date,
      sourceCategory: category,
      amount,
      note: note.trim() ? note.slice(0, NOTE_MAX) : null,
      noteTruncated: note.length > NOTE_MAX,
      direction,
      savingsCorrection: savingsCorrection ?? null,
      paymentMethod: paymentMethod ?? null,
      usedCardAlias: methodText === "card-purchase",
    },
  };
}

/**
 * Money values (API §2: strings with 2 decimals, `"1250.50"`; DESIGN §4.3 and
 * §8.9 display rules). Arithmetic uses integer paise so sums never drift.
 * Client-safe: Prisma `Decimal` is accepted structurally (anything with `toFixed`).
 */
export type MoneyInput = string | number | { toFixed(digits: number): string };

const MINUS = "\u2212";
const LAKH_PAISE = 100_000 * 100;
const CRORE_PAISE = 10_000_000 * 100;
const MONEY_STRING = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;

/** Converts a money value to integer paise. Throws on malformed input. */
export function toPaise(value: MoneyInput): number {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new RangeError("Money must be a finite number.");
    return Math.round(value * 100);
  }
  const text = typeof value === "string" ? value.trim() : value.toFixed(2);
  const match = MONEY_STRING.exec(text);
  if (!match) throw new RangeError(`Invalid money value: ${text}`);
  const paise = Number(match[2]) * 100 + Number((match[3] ?? "").padEnd(2, "0"));
  return match[1] && paise !== 0 ? -paise : paise;
}

/** Integer paise as the API money string, e.g. `"1250.50"`. */
export function fromPaise(paise: number): string {
  if (!Number.isSafeInteger(paise)) throw new RangeError("Paise must be a safe integer.");
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** Normalises any money value (including a Prisma `Decimal`) to the API string form. */
export function toMoneyString(value: MoneyInput): string {
  return fromPaise(toPaise(value));
}

export function sumMoney(values: Iterable<MoneyInput>): string {
  let total = 0;
  for (const value of values) total += toPaise(value);
  return fromPaise(total);
}

/** Indian digit grouping: 185000 → `1,85,000`. */
function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${head},${digits.slice(-3)}`;
}

function trimDecimals(value: number): string {
  return value.toFixed(2).replace(/\.?0+$/, "");
}

export interface FormatMoneyOptions {
  /** `₹1.85 L` / `₹1.2 Cr` for values of a lakh or more (charts, tiles). */
  compact?: boolean;
  /** Show `+` for positive values (differences such as "+₹3,200 under plan"). */
  signed?: boolean;
}

/**
 * Formats for display: `₹1,85,000`, `₹45.50` (decimals only under ₹100),
 * `−₹2,500` (U+2212 minus), compact `₹1.85 L` / `₹1.2 Cr`.
 */
export function formatMoney(value: MoneyInput, options: FormatMoneyOptions = {}): string {
  const paise = toPaise(value);
  const abs = Math.abs(paise);
  let body: string;

  if (options.compact && abs >= LAKH_PAISE) {
    const lakhs = Math.round((abs / LAKH_PAISE) * 100) / 100;
    body =
      lakhs >= 100
        ? `${trimDecimals(Math.round((abs / CRORE_PAISE) * 100) / 100)} Cr`
        : `${trimDecimals(lakhs)} L`;
  } else if (abs < 100 * 100) {
    const rupees = Math.floor(abs / 100);
    const fraction = abs % 100;
    body = fraction === 0 ? String(rupees) : `${rupees}.${String(fraction).padStart(2, "0")}`;
  } else {
    body = groupIndian(String(Math.round(abs / 100)));
  }

  const sign = paise < 0 ? MINUS : options.signed && paise > 0 ? "+" : "";
  return `${sign}₹${body}`;
}

/**
 * Rounded amount for AI context (data minimisation, ARCHITECTURE §9.4):
 * nearest ₹100 below a lakh (`₹12,300`), then one decimal of lakhs or crores
 * (`₹3.5 L`, `₹1.2 Cr`).
 */
export function formatMoneyRounded(value: MoneyInput): string {
  const paise = toPaise(value);
  const abs = Math.abs(paise);
  const body =
    abs >= CRORE_PAISE
      ? `${trimDecimals(Math.round((abs / CRORE_PAISE) * 10) / 10)} Cr`
      : abs >= LAKH_PAISE
        ? `${trimDecimals(Math.round((abs / LAKH_PAISE) * 10) / 10)} L`
        : groupIndian(String(Math.round(abs / 10_000) * 100));
  return `${paise < 0 ? MINUS : ""}₹${body}`;
}

/**
 * Parses a money form field ("1,85,000", "₹ 1250.5"). Returns the API string,
 * or `null` when the text isn't a non-negative amount with at most 2 decimals.
 */
export function parseMoneyInput(text: string): string | null {
  const cleaned = text.replace(/[₹,\s]/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  return toMoneyString(cleaned);
}

/**
 * Text for a money field after the user leaves it (DESIGN §9.2): Indian
 * grouping, no `₹` (the field shows it as a prefix), decimals only when set.
 */
export function formatMoneyInput(value: MoneyInput): string {
  const paise = Math.abs(toPaise(value));
  const rupees = groupIndian(String(Math.floor(paise / 100)));
  const fraction = paise % 100;
  return fraction === 0 ? rupees : `${rupees}.${String(fraction).padStart(2, "0")}`;
}

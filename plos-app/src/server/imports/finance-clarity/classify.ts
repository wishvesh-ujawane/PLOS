import "server-only";
import { createHash } from "node:crypto";
import type { ClassSource, FinanceClass } from "@/generated/prisma/client";
import { sumMoney } from "@/lib/money";
import type { FormatVersion } from "./csv";
import type { ParsedRow } from "./rows";

/**
 * Classification and duplicate keys for Finance Clarity rows (PRD FR-FIN-01b,
 * FR-FIN-03, FR-FIN-05, FR-FIN-13). Pure.
 */
export interface CategoryTarget {
  categoryId: string;
  class: FinanceClass;
}

export interface NoteRuleInput {
  pattern: string;
  class: FinanceClass;
  categoryId: string | null;
  priority: number;
}

export interface ClassifiedRow extends ParsedRow {
  fingerprint: string;
  /** Null until the source category is mapped (or a note rule gives one). */
  categoryId: string | null;
  /** Null when no rule applies and the category isn't mapped yet. */
  class: FinanceClass | null;
  classSource: ClassSource | null;
}

export const FINANCE_CLASSES = [
  "SPEND",
  "INCOME",
  "SAVING_TRANSFER",
  "DEBT_PAYMENT",
  "RECONCILIATION",
] as const satisfies readonly FinanceClass[];

export type ClassTotals = Record<FinanceClass, string>;

/** `#biz-<slug>` tags in a note, lower-case, without repeats (FR-FIN-13). */
export function extractBizTags(note: string | null): string[] {
  if (!note) return [];
  const slugs = [...note.matchAll(/#biz-([a-z0-9-]{2,40})(?![a-z0-9-])/gi)].map((m) =>
    m[1]!.toLowerCase(),
  );
  return [...new Set(slugs)];
}

const key = (r: ParsedRow) =>
  [r.occurredOn, r.direction, r.amount, r.sourceCategory, r.note ?? "", r.paymentMethod ?? ""].join(
    "\u001f",
  );

/**
 * FR-FIN-05: date + type + amount + category + note + payment method + which
 * occurrence it is among identical rows. Identical rows can't be told apart,
 * so their order in the file doesn't matter.
 */
export function fingerprints(rows: readonly ParsedRow[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const k = key(r);
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    return createHash("sha256").update(`${k}\u001f${n}`).digest("hex");
  });
}

/** Note rules (v1 only): lowest priority first; a case-insensitive substring match. */
export function matchNoteRule(
  note: string | null,
  rules: readonly NoteRuleInput[],
): NoteRuleInput | null {
  if (!note) return null;
  const text = note.toLowerCase();
  const sorted = [...rules].sort((a, b) => a.priority - b.priority);
  return sorted.find((r) => r.pattern && text.includes(r.pattern.toLowerCase())) ?? null;
}

/**
 * FR-FIN-01b, first match wins: card bill payment → DEBT_PAYMENT; any savings
 * correction → RECONCILIATION; v1 note rules; then the category's class.
 * Every row still needs a category (from a note rule or the alias).
 */
export function classifyRows(
  rows: readonly ParsedRow[],
  context: {
    version: FormatVersion;
    aliases: ReadonlyMap<string, CategoryTarget>;
    noteRules: readonly NoteRuleInput[];
  },
): ClassifiedRow[] {
  const prints = fingerprints(rows);
  return rows.map((row, i) => {
    const alias = context.aliases.get(row.sourceCategory) ?? null;
    const rule =
      context.version === "fc-csv-v1" ? matchNoteRule(row.note, context.noteRules) : null;
    const categoryId = rule?.categoryId ?? alias?.categoryId ?? null;
    let cls: FinanceClass | null = null;
    let source: ClassSource | null = null;
    if (row.paymentMethod === "CREDIT_CARD_PAYMENT") {
      cls = "DEBT_PAYMENT";
      source = "PAYMENT_METHOD";
    } else if (row.savingsCorrection) {
      cls = "RECONCILIATION";
      source = "SAVINGS_CORRECTION";
    } else if (rule) {
      cls = rule.class;
      source = "NOTE_RULE";
    } else if (alias) {
      cls = alias.class;
      source = "CATEGORY";
    }
    return { ...row, fingerprint: prints[i]!, categoryId, class: cls, classSource: source };
  });
}

/** Rows classified before category mapping, per rule (shown in the preview). */
export function autoClassifiedCounts(
  rows: readonly ParsedRow[],
  version: FormatVersion,
  noteRules: readonly NoteRuleInput[],
): Array<{ rule: "PAYMENT_METHOD" | "SAVINGS_CORRECTION" | "NOTE_RULE"; count: number }> {
  const counts = { PAYMENT_METHOD: 0, SAVINGS_CORRECTION: 0, NOTE_RULE: 0 };
  for (const r of rows) {
    if (r.paymentMethod === "CREDIT_CARD_PAYMENT") counts.PAYMENT_METHOD += 1;
    else if (r.savingsCorrection) counts.SAVINGS_CORRECTION += 1;
    else if (version === "fc-csv-v1" && matchNoteRule(r.note, noteRules)) counts.NOTE_RULE += 1;
  }
  return (Object.keys(counts) as Array<keyof typeof counts>)
    .filter((rule) => counts[rule] > 0)
    .map((rule) => ({ rule, count: counts[rule] }));
}

/** Sum per class; rows without a class yet are left out. */
export function classTotals(rows: readonly ClassifiedRow[]): ClassTotals {
  const out = {} as ClassTotals;
  for (const c of FINANCE_CLASSES) {
    out[c] = sumMoney(rows.filter((r) => r.class === c).map((r) => r.amount));
  }
  return out;
}

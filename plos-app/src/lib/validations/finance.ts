import { z } from "zod";

// ─── Enums ───────────────────────────────────────────────────────────────────

export const FinanceAccountKindEnum = z.enum([
  "CHECKING",
  "SAVINGS",
  "CREDIT_CARD",
  "CASH",
  "INVESTMENT",
  "LOAN",
]);

export const FinanceCategoryKindEnum = z.enum(["INCOME", "EXPENSE"]);

export const FinanceTransactionKindEnum = z.enum(["INCOME", "EXPENSE", "TRANSFER"]);

// ─── Shared primitives ───────────────────────────────────────────────────────

/**
 * Positive money string with up to 2 decimal places. The sign of a transaction
 * is encoded by `kind`, never by the number, so negative values are rejected.
 * Prisma's `Decimal` accepts strings, so we keep the wire format string and
 * hand it straight to Prisma — see ADL #38 (Decimal handling convention).
 */
export const decimalString = z
  .string()
  .regex(
    /^\d+(\.\d{1,2})?$/,
    "Amount must be a positive number with up to 2 decimal places (e.g. \"1234.50\")",
  );

/** ISO 4217 currency code — 3 uppercase letters. Defaults to INR (ADL #38). */
export const currencyCode = z
  .string()
  .length(3, "Currency must be a 3-letter ISO 4217 code")
  .regex(/^[A-Z]{3}$/, "Currency must be 3 uppercase letters (ISO 4217)");

const hexColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a 6-digit hex (e.g. \"#64748b\")");

// ─── FinanceAccount ──────────────────────────────────────────────────────────

export const financeAccountCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  kind: FinanceAccountKindEnum,
  currency: currencyCode.optional().default("INR"),
  openingBalance: decimalString.optional().default("0"),
  archived: z.boolean().optional().default(false),
});

export const financeAccountUpdateSchema = financeAccountCreateSchema.partial();

// NOTE on z.input vs z.infer: schemas use `.default()` for `currency`,
// `openingBalance`, and `archived`. `z.infer` returns the OUTPUT type where
// defaulted fields are required (post-parse). Form/HTTP callers supply the
// INPUT shape, so the public type alias must use `z.input` — otherwise
// `<AccountFormDialog>` is forced to set `archived: false` on every submit.
// Route handlers consume the parsed output directly via `.parse()` and never
// import the type, so they're unaffected.
export type FinanceAccountCreateInput = z.input<typeof financeAccountCreateSchema>;
export type FinanceAccountUpdateInput = z.input<typeof financeAccountUpdateSchema>;

// ─── FinanceCategory ─────────────────────────────────────────────────────────

export const financeCategoryCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(50),
  kind: FinanceCategoryKindEnum,
  color: hexColor.optional().default("#64748b"),
  icon: z.string().trim().min(1).max(40).optional().default("circle"),
  archived: z.boolean().optional().default(false),
});

export const financeCategoryUpdateSchema = financeCategoryCreateSchema.partial();

export type FinanceCategoryCreateInput = z.input<typeof financeCategoryCreateSchema>;
export type FinanceCategoryUpdateInput = z.input<typeof financeCategoryUpdateSchema>;

// ─── FinanceTransaction ──────────────────────────────────────────────────────

const isoDateOrDate = z.union([z.string().datetime(), z.date()]);

/**
 * Transfer-rule enforcement, applied via `.superRefine` on both create and
 * update schemas. Update is partial, so each rule first checks that the
 * relevant fields are actually present on this payload.
 *
 * Currency-match for transfers is NOT enforced here (zod can't read the DB);
 * it lives in the route handler.
 */
function applyTransferRules(
  data: {
    kind?: "INCOME" | "EXPENSE" | "TRANSFER";
    categoryId?: string | null;
    transferToAccountId?: string | null;
    accountId?: string;
  },
  ctx: z.RefinementCtx,
  opts: { requireTransferTarget: boolean },
) {
  // Rule 1: TRANSFER ⇒ categoryId MUST be null/absent.
  if (data.kind === "TRANSFER" && data.categoryId != null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["categoryId"],
      message: "Transfers cannot have a category",
    });
  }

  // Rule 2: TRANSFER ⇒ transferToAccountId MUST be set (create only;
  // on update the existing row may already carry it).
  if (
    opts.requireTransferTarget &&
    data.kind === "TRANSFER" &&
    (data.transferToAccountId == null || data.transferToAccountId === "")
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["transferToAccountId"],
      message: "Transfers require a destination account",
    });
  }

  // Rule 3: !TRANSFER ⇒ transferToAccountId MUST be null/absent.
  if (data.kind && data.kind !== "TRANSFER" && data.transferToAccountId != null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["transferToAccountId"],
      message: "Only TRANSFER rows may set transferToAccountId",
    });
  }

  // Rule 4: transferToAccountId !== accountId.
  if (
    data.accountId &&
    data.transferToAccountId &&
    data.accountId === data.transferToAccountId
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["transferToAccountId"],
      message: "Transfer destination must differ from the source account",
    });
  }
}

const financeTransactionBase = z.object({
  accountId: z.string().cuid(),
  categoryId: z.string().cuid().nullable().optional(),
  kind: FinanceTransactionKindEnum,
  amount: decimalString,
  currency: currencyCode.optional(), // denormalised from account if omitted
  occurredAt: isoDateOrDate,
  note: z.string().trim().max(500).optional().or(z.literal("")),
  tags: z.array(z.string()).optional().default([]),
  transferToAccountId: z.string().cuid().nullable().optional(),
});

export const financeTransactionCreateSchema = financeTransactionBase.superRefine(
  (data, ctx) => applyTransferRules(data, ctx, { requireTransferTarget: true }),
);

export const financeTransactionUpdateSchema = financeTransactionBase
  .partial()
  .superRefine((data, ctx) =>
    applyTransferRules(data, ctx, { requireTransferTarget: false }),
  );

export type FinanceTransactionCreateInput = z.input<typeof financeTransactionCreateSchema>;
export type FinanceTransactionUpdateInput = z.input<typeof financeTransactionUpdateSchema>;

// ─── Budget ──────────────────────────────────────────────────────────────────

export const budgetUpsertSchema = z.object({
  categoryId: z.string().cuid(),
  /**
   * Any ISO date or Date — the server normalises to the first-of-month in
   * `Asia/Kolkata` before storage. Accepts either a `YYYY-MM` string or any
   * full ISO timestamp; the handler normalises both.
   */
  monthStart: z.union([
    z.string().regex(/^\d{4}-\d{2}$/, "Use YYYY-MM"),
    z.string().datetime(),
    z.date(),
  ]),
  amount: decimalString,
});

export type BudgetUpsertInput = z.infer<typeof budgetUpsertSchema>;

export const budgetUpdateSchema = z.object({
  amount: decimalString,
});

export type BudgetUpdateInput = z.infer<typeof budgetUpdateSchema>;

// ─── Summary query ───────────────────────────────────────────────────────────

export const financeSummaryQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, "month must be YYYY-MM"),
});

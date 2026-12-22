import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { extractBizTags } from "@/lib/businesses";
import {
  autoClassifiedCounts,
  classTotals,
  classifyRows,
  fingerprints,
  likelyDuplicates,
  type StoredRow,
} from "./classify";
import { readFinanceClarityCsv, splitRecords, unguardCell } from "./csv";
import { parseAmount, parseRow, type ParsedRow } from "./rows";

/** IMPLEMENTATION-PLAN 9.2–9.3 with fake fixture files (PRD §7.9.1). */
const fixture = (name: string) =>
  readFileSync(join(process.cwd(), "tests", "fixtures", "finance-clarity", name), "utf8");

const V2 = "Date,Category,Amount,Note,Type,Savings correction,Payment method";
const V1 = "Date,Category,Amount,Note,Type,Savings correction";

function rowsOf(csv: string): { parsed: ParsedRow[]; invalid: unknown[] } {
  const read = readFinanceClarityCsv(csv);
  if (!read.ok) throw new Error(read.reason);
  const parsed: ParsedRow[] = [];
  const invalid: unknown[] = [];
  for (const r of read.records) {
    const res = parseRow(r, read.version);
    if (res.ok) parsed.push(res.row);
    else invalid.push(...res.errors);
  }
  return { parsed, invalid };
}

describe("reading the file (9.2)", () => {
  it("detects v2 from the exact header and reads the PRD example", () => {
    const read = readFinanceClarityCsv(fixture("v2-example.csv"));
    expect(read).toMatchObject({ ok: true, version: "fc-csv-v2" });
    if (!read.ok) return;
    expect(read.records).toHaveLength(5);
    expect(read.records[0]).toEqual({
      line: 2,
      cells: ["2026-12-05", "Groceries", "1250.5", "Weekly shopping", "expense", "", "credit-card"],
    });
  });

  it("reads v1 with a BOM, \\r\\n endings, quotes, commas and line breaks in cells", () => {
    const read = readFinanceClarityCsv(fixture("v1-bom-crlf.csv"));
    expect(read).toMatchObject({ ok: true, version: "fc-csv-v1" });
    if (!read.ok) return;
    expect(read.records.map((r) => r.line)).toEqual([2, 3, 4, 6]);
    expect(read.records[1]!.cells[3]).toBe('Lunch, with "team"');
    expect(read.records[2]!.cells[3]).toBe("Line one\r\nline two");
  });

  it("rejects any other header, including a quoted one", () => {
    for (const header of [`"Date","Category"`, `${V2},Extra`, "Date,Category,Amount", ""]) {
      expect(readFinanceClarityCsv(`${header}\n"x"`)).toEqual({
        ok: false,
        reason: "NOT_FINANCE_CLARITY",
      });
    }
  });

  it("reports an unclosed quote and ignores blank and final empty lines", () => {
    expect(readFinanceClarityCsv(`${V1}\n"2026-01-01","Food`)).toEqual({
      ok: false,
      reason: "UNCLOSED_QUOTE",
      line: 2,
    });
    const split = splitRecords(`a,b\n\n"c","d"\n`);
    expect(split).toEqual({
      ok: true,
      records: [
        { line: 1, cells: ["a", "b"] },
        { line: 3, cells: ["c", "d"] },
      ],
    });
  });

  it("removes only the export's formula guard", () => {
    expect(unguardCell("'=SUM(A1)")).toBe("=SUM(A1)");
    for (const c of ["+", "-", "@", "\t", "\r"]) expect(unguardCell(`'${c}x`)).toBe(`${c}x`);
    expect(unguardCell("'quoted'")).toBe("'quoted'");
    expect(unguardCell("plain")).toBe("plain");
  });
});

describe("row validation (FR-FIN-01a)", () => {
  it("parses amounts as 2-decimal money", () => {
    expect(parseAmount("1250.5")).toBe("1250.50");
    expect(parseAmount("85000")).toBe("85000.00");
    expect(parseAmount("0.005")).toBe("0.01");
    for (const bad of ["0", "0.004", "-5", "1,250", "₹100", "1e3", "", "12345678901"]) {
      expect(parseAmount(bad), bad).toBeNull();
    }
  });

  it("accepts the PRD example rows and the card-purchase alias", () => {
    const { parsed, invalid } = rowsOf(
      `${fixture("v2-example.csv")}"2026-12-06","Fuel","500","","expense","","card-purchase"\n`,
    );
    expect(invalid).toEqual([]);
    expect(parsed.map((r) => [r.direction, r.paymentMethod, r.savingsCorrection])).toEqual([
      ["EXPENSE", "CREDIT_CARD", null],
      ["INCOME", null, null],
      ["EXPENSE", "CREDIT_CARD_PAYMENT", null],
      ["EXPENSE", null, null],
      ["INCOME", null, "INCREASE"],
      ["EXPENSE", "CREDIT_CARD", null],
    ]);
    expect(parsed[5]!.usedCardAlias).toBe(true);
  });

  it("lists every invalid value with its row and column", () => {
    const csv = [
      V2,
      `"2026-02-30","Food","10","","expense","",""`,
      `"2026-01-01","Food","-10","","spend","",""`,
      `"2026-01-01","Food","10","","expense","maybe","upi"`,
      `"2026-01-01","Savings","10","","expense","increase",""`,
      `"2026-01-01","Savings","10","","income","spent",""`,
      `"2026-01-01","Refund","10","","income","","credit-card"`,
      `"2026-01-01","","10","","expense",""`,
    ].join("\n");
    const { invalid } = rowsOf(csv);
    expect(invalid).toEqual([
      { row: 2, column: "Date", reason: "Not a real date in YYYY-MM-DD form." },
      { row: 3, column: "Amount", reason: "Must be a positive number, like 1250.50." },
      { row: 3, column: "Type", reason: "Must be income or expense." },
      {
        row: 4,
        column: "Savings correction",
        reason: "Must be empty, increase, spent or transfer.",
      },
      {
        row: 4,
        column: "Payment method",
        reason: "Must be empty, cash, bank, credit-card or credit-card-payment.",
      },
      { row: 5, column: "Savings correction", reason: "An increase must be an income row." },
      { row: 6, column: "Savings correction", reason: '"spent" must be an expense row.' },
      {
        row: 7,
        column: "Payment method",
        reason: "A card payment method can't be on an income row.",
      },
      { row: 8, column: "Row", reason: "Expected 7 columns, found 6." },
    ]);
  });

  it("cuts notes at 500 characters and flags them", () => {
    const long = "n".repeat(510);
    const { parsed } = rowsOf(`${V1}\n"2026-01-01","Food","10","${long}","expense",""`);
    expect(parsed[0]!.note).toHaveLength(500);
    expect(parsed[0]!.noteTruncated).toBe(true);
  });
});

describe("classification (FR-FIN-01b, FR-FIN-03)", () => {
  const aliases = new Map([
    ["Groceries", { categoryId: "food", class: "SPEND" as const }],
    ["Salary", { categoryId: "salary", class: "INCOME" as const }],
    ["Credit card bill", { categoryId: "card", class: "SPEND" as const }],
    ["Emergency fund", { categoryId: "ef", class: "SAVING_TRANSFER" as const }],
    ["Savings correction", { categoryId: "rec", class: "SPEND" as const }],
  ]);

  it("gives the PRD example its expected classes", () => {
    const { parsed } = rowsOf(fixture("v2-example.csv"));
    const rows = classifyRows(parsed, { version: "fc-csv-v2", aliases, noteRules: [] });
    expect(rows.map((r) => [r.class, r.classSource])).toEqual([
      ["SPEND", "CATEGORY"],
      ["INCOME", "CATEGORY"],
      ["DEBT_PAYMENT", "PAYMENT_METHOD"],
      ["SAVING_TRANSFER", "CATEGORY"],
      ["RECONCILIATION", "SAVINGS_CORRECTION"],
    ]);
    expect(autoClassifiedCounts(parsed, "fc-csv-v2", [])).toEqual([
      { rule: "PAYMENT_METHOD", count: 1 },
      { rule: "SAVINGS_CORRECTION", count: 1 },
    ]);
    expect(classTotals(rows)).toEqual({
      SPEND: "1250.50",
      INCOME: "85000.00",
      SAVING_TRANSFER: "5000.00",
      DEBT_PAYMENT: "12000.00",
      RECONCILIATION: "2000.00",
    });
  });

  it("applies note rules to v1 files only, in priority order, before the category", () => {
    const noteRules = [
      { pattern: "PAID", class: "SPEND" as const, categoryId: null, priority: 5 },
      { pattern: "credit card", class: "DEBT_PAYMENT" as const, categoryId: "card", priority: 0 },
    ];
    const v1 = rowsOf(fixture("v1-bom-crlf.csv")).parsed;
    const rows = classifyRows(v1, { version: "fc-csv-v1", aliases: new Map(), noteRules });
    expect(rows[0]).toMatchObject({
      class: "DEBT_PAYMENT",
      classSource: "NOTE_RULE",
      categoryId: "card",
    });
    expect(rows[1]).toMatchObject({ categoryId: null, class: null });

    const v2 = rowsOf(`${V2}\n"2026-01-01","Bills","10","credit card paid","expense","",""`).parsed;
    expect(
      classifyRows(v2, { version: "fc-csv-v2", aliases: new Map(), noteRules })[0],
    ).toMatchObject({ class: null, classSource: null });
  });

  it("keeps an auto class while the category is still unmapped", () => {
    const { parsed } = rowsOf(fixture("v2-example.csv"));
    const rows = classifyRows(parsed, { version: "fc-csv-v2", aliases: new Map(), noteRules: [] });
    expect(rows[2]).toMatchObject({ class: "DEBT_PAYMENT", categoryId: null });
    expect(rows[0]).toMatchObject({ class: null, categoryId: null });
  });

  it("extracts #biz tags (FR-FIN-13)", () => {
    expect(extractBizTags("#biz-apexoria invoice, #BIZ-Apexoria and #biz-yt-channel")).toEqual([
      "apexoria",
      "yt-channel",
    ]);
    expect(extractBizTags("#biz-x too short; #business")).toEqual([]);
    expect(extractBizTags(null)).toEqual([]);
  });
});

describe("fingerprints (FR-FIN-05)", () => {
  const line = `"2026-01-01","Tea","20","","expense","","cash"`;
  const parse = (lines: string[]) => rowsOf([V2, ...lines].join("\n")).parsed;

  it("counts identical rows by occurrence, so order doesn't matter", () => {
    const a = fingerprints(parse([line, `"2026-01-02","Tea","20","","expense","","cash"`, line]));
    const b = fingerprints(parse([line, line, `"2026-01-02","Tea","20","","expense","","cash"`]));
    expect(new Set(a)).toEqual(new Set(b));
    expect(new Set(a).size).toBe(3);
  });

  it("gives an overlapping later export the same keys for the shared rows", () => {
    const first = fingerprints(parse([line, line]));
    const later = fingerprints(parse([line, line, line]));
    expect(later.filter((f) => !first.includes(f))).toHaveLength(1);
  });

  it("differs when the payment method or note differs", () => {
    const [x, y, z] = fingerprints(
      parse([
        line,
        `"2026-01-01","Tea","20","","expense","","bank"`,
        `"2026-01-01","Tea","20","office","expense","","cash"`,
      ]),
    );
    expect(new Set([x, y, z]).size).toBe(3);
  });
});

describe("rows that look already imported (D-12)", () => {
  const classify = (lines: string[]) =>
    classifyRows(rowsOf([V2, ...lines].join("\n")).parsed, {
      version: "fc-csv-v2",
      aliases: new Map(),
      noteRules: [],
    });
  const storedFrom = (lines: string[]): StoredRow[] =>
    classify(lines).map((r) => ({ ...r, categoryName: `PLOS ${r.sourceCategory}` }));
  const row = (category: string, note = "", amount = "20", method = "cash", type = "expense") =>
    `"2026-01-01","${category}","${amount}","${note}","${type}","","${method}"`;

  it("finds the same rows after their category was renamed or deleted at the source", () => {
    const file = classify([row("Chai"), row("Unknown", "office", "50")]);
    const found = likelyDuplicates(file, storedFrom([row("Tea"), row("Snacks", "office", "50")]));
    expect(file.map((r) => found.get(r.fingerprint)?.categoryName)).toEqual([
      "PLOS Tea",
      "PLOS Snacks",
    ]);
  });

  it("finds rows a newer export repeats with a payment method", () => {
    const file = classify([row("Tea", "", "20", "bank")]);
    expect(likelyDuplicates(file, storedFrom([row("Tea", "", "20", "")])).size).toBe(1);
  });

  it("leaves a second, equal purchase alone while the first is still in the file", () => {
    const file = classify([row("Tea"), row("Parking")]);
    expect(likelyDuplicates(file, storedFrom([row("Tea")])).size).toBe(0);
  });

  it("matches each stored row once, and never on another amount, note or direction", () => {
    const stored = storedFrom([row("Tea")]);
    expect(likelyDuplicates(classify([row("Chai"), row("Coffee")]), stored).size).toBe(1);
    for (const other of [
      row("Chai", "", "21"),
      row("Chai", "office"),
      row("Chai", "", "20", "cash", "income"),
    ]) {
      expect(likelyDuplicates(classify([other]), stored).size).toBe(0);
    }
  });
});

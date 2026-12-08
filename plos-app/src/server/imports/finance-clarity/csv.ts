import "server-only";

/**
 * Finance Clarity CSV reading (PRD §7.9.1). Pure: splits the file into
 * records (quoted cells may hold commas, `""` and line breaks), detects the
 * format from the exact header row, and removes the export's formula guard.
 */
export const HEADERS = {
  "fc-csv-v2": "Date,Category,Amount,Note,Type,Savings correction,Payment method",
  "fc-csv-v1": "Date,Category,Amount,Note,Type,Savings correction",
} as const;

export type FormatVersion = keyof typeof HEADERS;

export interface CsvRecord {
  /** 1-based line where the record starts; the header is line 1. */
  line: number;
  cells: string[];
}

export type CsvReadResult =
  | { ok: true; version: FormatVersion; records: CsvRecord[] }
  | { ok: false; reason: "NOT_FINANCE_CLARITY" | "UNCLOSED_QUOTE"; line?: number };

const GUARDED_FORMULA = /^'[=+\-@\t\r]/;

/** Reverses the export-side formula guard: `'=SUM(1)` → `=SUM(1)`; any other `'` stays. */
export function unguardCell(value: string): string {
  return GUARDED_FORMULA.test(value) ? value.slice(1) : value;
}

/** Splits CSV text into records. Line breaks inside quotes stay in the cell. */
export function splitRecords(
  text: string,
): { ok: true; records: CsvRecord[] } | { ok: false; line: number } {
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let start = 1;
  let quoteLine = 1;
  const endRecord = () => {
    cells.push(cell);
    records.push({ line: start, cells });
    cells = [];
    cell = "";
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else {
        if (ch === "\n") line += 1;
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
      quoteLine = line;
    } else if (ch === ",") {
      cells.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      endRecord();
      line += 1;
      start = line;
    } else cell += ch;
  }
  if (quoted) return { ok: false, line: quoteLine };
  if (cell !== "" || cells.length > 0) endRecord();
  // Blank lines (including the empty final line) are not rows.
  return { ok: true, records: records.filter((r) => r.cells.length > 1 || r.cells[0] !== "") };
}

/** Reads a whole export: BOM removed, header detected, cells unguarded. */
export function readFinanceClarityCsv(raw: string): CsvReadResult {
  const text = raw.startsWith("\uFEFF") ? raw.slice(1) : raw;
  const firstBreak = text.search(/\r?\n|\r/);
  const header = firstBreak === -1 ? text : text.slice(0, firstBreak);
  const version = (Object.keys(HEADERS) as FormatVersion[]).find((v) => HEADERS[v] === header);
  if (!version) return { ok: false, reason: "NOT_FINANCE_CLARITY" };
  const split = splitRecords(text);
  if (!split.ok) return { ok: false, reason: "UNCLOSED_QUOTE", line: split.line };
  return {
    ok: true,
    version,
    records: split.records.slice(1).map((r) => ({ line: r.line, cells: r.cells.map(unguardCell) })),
  };
}

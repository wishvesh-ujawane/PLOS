import { describe, expect, it } from "vitest";
import {
  formatMoney,
  formatMoneyInput,
  formatMoneyRounded,
  fromPaise,
  parseMoneyInput,
  sumMoney,
  toMoneyString,
  toPaise,
} from "./money";

const decimal = (value: string) => ({ toFixed: (digits: number) => Number(value).toFixed(digits) });

describe("money values", () => {
  it("normalises strings, numbers and Decimal-like values to the API form", () => {
    expect(toMoneyString("1250.5")).toBe("1250.50");
    expect(toMoneyString(1250.5)).toBe("1250.50");
    expect(toMoneyString(decimal("85000"))).toBe("85000.00");
    expect(toMoneyString("-0.00")).toBe("0.00");
  });

  it("rejects malformed values", () => {
    expect(() => toPaise("12.345")).toThrow(RangeError);
    expect(() => toPaise("1,000")).toThrow(RangeError);
    expect(() => toPaise(Number.NaN)).toThrow(RangeError);
  });

  it("sums without floating-point drift", () => {
    expect(sumMoney(["0.10", "0.20"])).toBe("0.30");
    expect(sumMoney(["1250.50", "-250.25", 0.75])).toBe("1001.00");
    expect(fromPaise(-5)).toBe("-0.05");
  });
});

describe("formatMoney", () => {
  it("uses Indian grouping without decimals from ₹100 up", () => {
    expect(formatMoney("185000")).toBe("₹1,85,000");
    expect(formatMoney("12345678.40")).toBe("₹1,23,45,678");
    expect(formatMoney("1250.50")).toBe("₹1,251");
    expect(formatMoney("100")).toBe("₹100");
  });

  it("shows decimals only under ₹100", () => {
    expect(formatMoney("45.5")).toBe("₹45.50");
    expect(formatMoney("45")).toBe("₹45");
    expect(formatMoney("0")).toBe("₹0");
  });

  it("uses a true minus sign and optional plus sign", () => {
    expect(formatMoney("-2500")).toBe("\u2212₹2,500");
    expect(formatMoney("3200", { signed: true })).toBe("+₹3,200");
    expect(formatMoney("0", { signed: true })).toBe("₹0");
  });

  it("has a compact lakh/crore form", () => {
    expect(formatMoney("185000", { compact: true })).toBe("₹1.85 L");
    expect(formatMoney("100000", { compact: true })).toBe("₹1 L");
    expect(formatMoney("12000000", { compact: true })).toBe("₹1.2 Cr");
    expect(formatMoney("9999999", { compact: true })).toBe("₹1 Cr");
    expect(formatMoney("85000", { compact: true })).toBe("₹85,000");
    expect(formatMoney("-250000", { compact: true })).toBe("\u2212₹2.5 L");
  });
});

describe("parseMoneyInput", () => {
  it("accepts grouped input and rejects invalid amounts", () => {
    expect(parseMoneyInput("1,85,000")).toBe("185000.00");
    expect(parseMoneyInput("₹ 1250.5")).toBe("1250.50");
    expect(parseMoneyInput("-5")).toBeNull();
    expect(parseMoneyInput("12.345")).toBeNull();
    expect(parseMoneyInput("")).toBeNull();
  });

  it("formats a field value with Indian grouping and decimals only when set", () => {
    expect(formatMoneyInput("185000.00")).toBe("1,85,000");
    expect(formatMoneyInput("1250.50")).toBe("1,250.50");
    expect(formatMoneyInput("0")).toBe("0");
  });
});

describe("formatMoneyRounded (AI context)", () => {
  it.each([
    ["0", "₹0"],
    ["49.99", "₹0"],
    ["12345.67", "₹12,300"],
    ["99960", "₹1,00,000"],
    ["350000", "₹3.5 L"],
    ["1234567", "₹12.3 L"],
    ["12500000", "₹1.3 Cr"],
    ["-4560", "−₹4,600"],
  ])("%s → %s", (value, expected) => {
    expect(formatMoneyRounded(value)).toBe(expected);
  });
});

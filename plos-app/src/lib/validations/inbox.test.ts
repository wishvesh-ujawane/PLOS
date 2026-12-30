import { describe, expect, it } from "vitest";
import { INBOX_MAX_LENGTH, inboxCreateSchema } from "./inbox";

const parse = (content: string) => inboxCreateSchema.safeParse({ content });

describe("inbox content", () => {
  it("trims a short single line", () => {
    expect(parse("  call mum  ").data?.content).toBe("call mum");
  });

  it("keeps multi-line and long text exactly", () => {
    for (const text of ["  first\n\n  second  \n", ` ${"word ".repeat(200)}`]) {
      expect(parse(text).data?.content).toBe(text);
    }
  });

  it("accepts the limit and refuses more, blank text and NUL", () => {
    expect(parse("x".repeat(INBOX_MAX_LENGTH)).success).toBe(true);
    for (const text of ["x".repeat(INBOX_MAX_LENGTH + 1), " \n ", "a\u0000b"]) {
      expect(parse(text).success).toBe(false);
    }
  });
});

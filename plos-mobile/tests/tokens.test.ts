import { describe, expect, it } from "vitest";
import { colors, radius, text } from "~/lib/theme/tokens";
import { parseTokens, readSourceTokens } from "../scripts/sync-tokens.mts";

describe("design tokens (DESIGN §16, §17.1)", () => {
  it("match the web app's token file; run `npm run tokens` after changing it", () => {
    expect({ colors, radius, text }).toEqual(readSourceTokens());
  });

  it("has every colour in both themes", () => {
    expect(Object.keys(colors.dark).sort()).toEqual(Object.keys(colors.light).sort());
    expect(colors.light.pillarHealth).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("parseTokens", () => {
  const css = [
    ":root {",
    "  color-scheme: light;",
    "  --ink-muted: #4F625D;",
    "  --overlay: rgb(16 32 29 / 0.45);",
    "}",
    ':root[data-theme="dark"] {',
    "  --ink-muted: #9aaea9;",
    "  --overlay: rgb(0 0 0 / 0.6);",
    "}",
    "@theme inline {",
    "  --color-ink: var(--ink);",
    "  --radius-md: 10px;",
    "  --text-hero: 44px;",
    "  --text-hero--line-height: 48px;",
    "  --text-hero--letter-spacing: -0.025em;",
    "  --text-body: 15px;",
    "  --text-body--line-height: 22px;",
    "}",
  ].join("\n");

  it("reads colours, radii and the type scale in the forms React Native takes", () => {
    expect(parseTokens(css)).toEqual({
      colors: {
        light: { inkMuted: "#4f625d", overlay: "rgba(16, 32, 29, 0.45)" },
        dark: { inkMuted: "#9aaea9", overlay: "rgba(0, 0, 0, 0.6)" },
      },
      radius: { md: 10 },
      text: {
        hero: { fontSize: 44, lineHeight: 48, letterSpacing: -1.1 },
        body: { fontSize: 15, lineHeight: 22 },
      },
    });
  });

  it("stops on a value it can't convert instead of guessing", () => {
    expect(() => parseTokens(css.replace("#4F625D", "hsl(160 10% 30%)"))).toThrow(/Unsupported/);
    expect(() => parseTokens("@theme inline {}")).toThrow(/not found/);
  });
});

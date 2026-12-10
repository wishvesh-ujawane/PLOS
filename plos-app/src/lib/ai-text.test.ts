import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AiText } from "@/components/ui/AiText";
import { isInternalPath, parseAiText } from "./ai-text";

describe("parseAiText", () => {
  it("recognises paragraphs, lists, bold and internal links", () => {
    expect(
      parseAiText(
        "Good morning.\nYou have **3 tasks**.\n\n- Call the bank\n- See [your budget](/finance?tab=budgets)\n1. First\n2. Second",
      ),
    ).toEqual([
      {
        type: "p",
        inline: [
          { type: "text", text: "Good morning. You have " },
          { type: "bold", text: "3 tasks" },
          { type: "text", text: "." },
        ],
      },
      {
        type: "ul",
        items: [
          [{ type: "text", text: "Call the bank" }],
          [
            { type: "text", text: "See " },
            { type: "link", text: "your budget", href: "/finance?tab=budgets" },
          ],
        ],
      },
      {
        type: "ol",
        items: [[{ type: "text", text: "First" }], [{ type: "text", text: "Second" }]],
      },
    ]);
  });

  it("keeps external and scheme links as plain text", () => {
    for (const href of ["https://evil.test", "//evil.test", "javascript:alert(1)", "/ok path"]) {
      expect(isInternalPath(href)).toBe(false);
      expect(parseAiText(`[click](${href})`)).toEqual([
        {
          type: "p",
          inline: expect.not.arrayContaining([expect.objectContaining({ type: "link" })]),
        },
      ]);
    }
  });
});

describe("AiText", () => {
  it("never renders HTML from the model", () => {
    const html = renderToStaticMarkup(
      createElement(AiText, {
        text: '<img src=x onerror="alert(1)"> **<b>bold</b>** [x](javascript:alert(1))',
      }),
    );
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
    expect(html).not.toContain('href="javascript');
    expect(html).toContain("&lt;img");
  });

  it("renders internal links as links", () => {
    const html = renderToStaticMarkup(createElement(AiText, { text: "Open [Tasks](/tasks)." }));
    expect(html).toContain('href="/tasks"');
  });
});

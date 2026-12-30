import * as React from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { useNowMinutes } from "./use-planning";

describe("useNowMinutes", () => {
  // The browser's clock is never the server's: a time in the HTML fails hydration.
  it("has no time while the server renders", () => {
    function Now() {
      return React.createElement("p", null, useNowMinutes(true) ?? "none");
    }
    expect(renderToString(React.createElement(Now))).toBe("<p>none</p>");
  });
});

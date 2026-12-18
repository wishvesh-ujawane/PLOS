import { describe, expect, it } from "vitest";
import { issueReason } from "./issues";

describe("sync issue reason (DESIGN §17.2)", () => {
  it("says a conflict changed on another device", () => {
    expect(issueReason({ kind: "conflict", message: "This changed elsewhere. Reload" })).toBe(
      "This changed on another device.",
    );
  });

  it("shows the first field error of a refused input, else the message", () => {
    expect(
      issueReason({
        kind: "invalid",
        message: "Check the highlighted fields.",
        fields: { content: "Keep it under 500 characters." },
      }),
    ).toBe("Keep it under 500 characters.");
    expect(issueReason({ kind: "invalid", message: "Check the highlighted fields." })).toBe(
      "Check the highlighted fields.",
    );
  });

  it("shows the server's message for any other refusal", () => {
    expect(issueReason({ kind: "refused", message: "This isn't allowed." })).toBe(
      "This isn't allowed.",
    );
  });
});

import { describe, expect, it } from "vitest";
import { issueReason, keepMineNote } from "./issues";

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

  it("says a change was set aside after several tries", () => {
    expect(issueReason({ kind: "stuck", message: "Something went wrong." })).toBe(
      "PLOS couldn't save this after several tries.",
    );
  });

  it("explains Keep mine for a journal entry only", () => {
    expect(keepMineNote("Journal for 6 Dec")).toMatch(/keeps your text/);
    expect(keepMineNote("Task: Renew passport")).toBeNull();
  });
});

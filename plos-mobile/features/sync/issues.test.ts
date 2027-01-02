import { describe, expect, it } from "vitest";
import { issueReason, keepMineNote, shortLabel } from "./issues";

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

  it("names a long note by its first 80 characters, also one queued by an older version", () => {
    const note = "Pack the tent.\n".repeat(30);
    const start = "Pack the tent. ".repeat(6).slice(0, 80).trimEnd();
    expect(shortLabel(`Inbox: ${note}`)).toBe(`Inbox: ${start}…`);
    expect(shortLabel(`Move back to New: ${note}`)).toBe(`Move back to New: ${start}…`);
    // A label made short when queued stays the same.
    expect(shortLabel(shortLabel(`Delete: ${note}`))).toBe(`Delete: ${start}…`);
    expect(shortLabel("Task: Renew passport")).toBe("Task: Renew passport");
    expect(shortLabel("Health check-in for 2026-12-18")).toBe("Health check-in for 2026-12-18");
  });
});

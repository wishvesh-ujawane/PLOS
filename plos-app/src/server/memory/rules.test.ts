import { describe, expect, it } from "vitest";
import {
  activeExpiry,
  classifySensitivity,
  decideProposal,
  isSimilar,
  pendingExpiry,
  type ExistingMemory,
} from "./rules";

describe("classifySensitivity", () => {
  it.each([
    ["Prefers deep work before 10 AM", null, "NORMAL"],
    ["Is learning Rust", "LEARNING", "NORMAL"],
    ["His daughter starts school in June", null, "PERSONAL"],
    ["Calls his mother every Sunday", "RELATIONSHIPS", "PERSONAL"],
    ["Sleeps badly after late coffee", null, "SENSITIVE"],
    ["Has a home loan EMI", null, "SENSITIVE"],
    ["Saving for a house", "FINANCE", "SENSITIVE"],
    ["Runs three times a week", "HEALTH", "SENSITIVE"],
  ] as const)("%j (%s) → %s", (content, pillar, expected) => {
    expect(classifySensitivity(content, pillar)).toBe(expected);
  });

  it("lets the model's label only make it stricter", () => {
    expect(classifySensitivity("Likes jazz", null, "PERSONAL")).toBe("PERSONAL");
    expect(classifySensitivity("Has a home loan EMI", null, "NORMAL")).toBe("SENSITIVE");
  });
});

describe("isSimilar", () => {
  it("matches the same text with different case and punctuation", () => {
    expect(isSimilar("Prefers tea, not coffee.", "prefers tea not coffee")).toBe(true);
  });
  it("matches near-duplicates by word overlap", () => {
    expect(isSimilar("Prefers morning workouts", "Prefers workouts in the morning")).toBe(true);
  });
  it("keeps different facts apart", () => {
    expect(isSimilar("Prefers morning workouts", "Prefers evening walks")).toBe(false);
  });
});

describe("decideProposal", () => {
  const existing: ExistingMemory[] = [
    {
      id: "a",
      kind: "PREFERENCE",
      pillarKey: "HEALTH",
      content: "Prefers morning workouts",
      status: "ACTIVE",
    },
    {
      id: "r",
      kind: "FACT",
      pillarKey: null,
      content: "Supports a cricket team",
      status: "REJECTED",
    },
  ];

  it("blocks anything like a rejected memory, whatever its kind", () => {
    expect(
      decideProposal(
        { kind: "PREFERENCE", pillarKey: "MIND", content: "Supports a cricket team." },
        existing,
      ),
    ).toEqual({ action: "blocked", matchId: "r" });
  });

  it("updates a similar memory of the same kind and pillar", () => {
    expect(
      decideProposal(
        { kind: "PREFERENCE", pillarKey: "HEALTH", content: "Prefers workouts in the morning" },
        existing,
      ),
    ).toEqual({ action: "update", matchId: "a" });
  });

  it("creates a new memory when the pillar or kind differs", () => {
    expect(
      decideProposal(
        { kind: "GOAL", pillarKey: "HEALTH", content: "Prefers morning workouts" },
        existing,
      ),
    ).toEqual({ action: "create" });
  });
});

describe("expiry", () => {
  const now = new Date("2026-12-09T00:00:00Z");
  it("gives CONTEXT memories 90 days unless pinned", () => {
    expect(activeExpiry("CONTEXT", false, now)?.toISOString()).toBe("2027-03-09T00:00:00.000Z");
    expect(activeExpiry("CONTEXT", true, now)).toBeNull();
    expect(activeExpiry("FACT", false, now)).toBeNull();
  });
  it("gives proposals 7 days", () => {
    expect(pendingExpiry(now).toISOString()).toBe("2026-12-16T00:00:00.000Z");
  });
});

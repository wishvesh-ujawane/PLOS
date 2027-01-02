import { describe, expect, it } from "vitest";
import {
  activeExpiry,
  classifySensitivity,
  contentKey,
  decideProposal,
  isDuplicate,
  isHealthText,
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

describe("isDuplicate", () => {
  it.each([
    ["Is open to relocating for work next year", "Is not open to relocating for work next year"],
    ["Works on side projects at the weekend", "Never works on side projects at the weekend"],
    [
      "Eats meat with friends and family at home",
      "Doesn’t eat meat with friends and family at home",
    ],
  ])("never treats a negated text as the same: %j / %j", (a, b) => {
    expect(isDuplicate(a, b)).toBe(false);
    expect(isDuplicate(a, a.toUpperCase())).toBe(true);
  });
  it("accepts another wording of the same fact", () => {
    expect(isDuplicate("Prefers morning workouts", "Prefers workouts in the morning")).toBe(true);
    expect(isDuplicate("Doesn't drink coffee", "Does not drink coffee")).toBe(false);
  });
});

describe("isHealthText", () => {
  it("finds health in a memory filed under no pillar", () => {
    expect(isHealthText("Has a knee injury")).toBe(true);
    expect(isHealthText("Takes a tablet every morning")).toBe(true);
    expect(isHealthText("Sends the weekly report on Friday")).toBe(false);
    expect(isHealthText("Prefers short answers")).toBe(false);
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

  const health = (content: string) => ({
    kind: "PREFERENCE" as const,
    pillarKey: "HEALTH",
    content,
  });
  const waiting = (over: Partial<ExistingMemory> = {}): ExistingMemory => ({
    id: "p",
    ...health("Prefers workouts in the early morning"),
    status: "PENDING",
    ...over,
  });

  it("only refreshes a memory when the same text comes again", () => {
    expect(decideProposal(health("prefers morning workouts."), existing)).toEqual({
      action: "refresh",
      matchId: "a",
    });
  });

  it("never overwrites an active memory: a different text waits as its replacement", () => {
    for (const text of ["Prefers workouts in the morning", "Never prefers morning workouts"]) {
      expect(decideProposal(health(text), existing).action).toBe(
        text.startsWith("Never") ? "create" : "replace",
      );
    }
    const open: ExistingMemory[] = [
      { ...existing[0]!, content: "Is open to early morning group workouts" },
    ];
    expect(decideProposal(health("Is not open to early morning group workouts"), open)).toEqual({
      action: "replace",
      matchId: "a",
      openId: null,
    });
  });

  it("keeps one open replacement at a time", () => {
    expect(
      decideProposal(health("Prefers workouts in the morning"), [
        ...existing,
        waiting({ supersedesId: "a" }),
      ]),
    ).toEqual({ action: "replace", matchId: "a", openId: "p" });
  });

  it("may reword a proposal that's still waiting", () => {
    expect(
      decideProposal(health("Prefers early workouts in the morning always"), [
        waiting({ content: "Prefers early workouts in the morning" }),
      ]),
    ).toEqual({ action: "update", matchId: "p" });
  });

  it("isn't blocked by a rejected text that said the opposite, or that the owner kept", () => {
    const rejected = waiting({
      id: "r2",
      status: "REJECTED",
      content: "Is not open to early morning group workouts",
    });
    expect(
      decideProposal(health("Is open to early morning group workouts"), [rejected]).action,
    ).toBe("create");
    expect(
      decideProposal(health("Prefers morning workouts"), [
        ...existing,
        waiting({ id: "r3", status: "REJECTED", content: "Prefers workouts in the morning" }),
      ]),
    ).toEqual({ action: "refresh", matchId: "a" });
  });
  it("creates a new memory when the pillar or kind differs", () => {
    expect(
      decideProposal(
        { kind: "GOAL", pillarKey: "HEALTH", content: "Prefers morning workouts" },
        existing,
      ),
    ).toEqual({ action: "create" });
  });

  it("drops a text deleted from this source, in any case or punctuation (C-07)", () => {
    const forgotten = new Set([contentKey("Prefers the nightjar route.")]);
    const proposal = (content: string) => ({ kind: "FACT" as const, pillarKey: null, content });
    expect(decideProposal(proposal("prefers the Nightjar route!"), existing, forgotten)).toEqual({
      action: "blocked",
      matchId: null,
    });
    // A different wording, or the opposite, can't be known from a hash.
    for (const text of ["Likes the nightjar route", "Never prefers the nightjar route"]) {
      expect(decideProposal(proposal(text), existing, forgotten).action).toBe("create");
    }
    // A memory the owner keeps is still refreshed.
    expect(
      decideProposal(
        health("Prefers morning workouts"),
        existing,
        new Set([contentKey("Prefers morning workouts")]),
      ),
    ).toEqual({ action: "refresh", matchId: "a" });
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

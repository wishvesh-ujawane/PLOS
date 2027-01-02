import { describe, expect, it } from "vitest";
import { assessTier, type RiskInput } from "./risk";

const tier = (
  type: string,
  payload: Record<string, unknown> = {},
  sourceType: RiskInput["sourceType"] = "CHAT_MESSAGE",
) => assessTier({ type, payload, sourceType });

describe("AI risk tiers (PRD §8.4)", () => {
  it("tier 0: NORMAL memories, nudges and ranking", () => {
    expect(tier("memory.create", { sensitivity: "NORMAL" })).toBe(0);
    expect(tier("nudge.create")).toBe(0);
    expect(tier("ranking.set")).toBe(0);
  });

  it("tier 1: low-risk creations get a 24 h undo", () => {
    expect(tier("task.create", { title: "Draft the newsletter outline" })).toBe(1);
    expect(tier("idea.create", { title: "A podcast about running" })).toBe(1);
    expect(tier("today.add", { title: "Stretch for 10 minutes", pillarKey: "HEALTH" })).toBe(1);
    expect(tier("learning.task", { title: "Finish module 3" })).toBe(1);
  });

  it("tier 2: spending, investing and borrowing", () => {
    for (const title of [
      "Buy a standing desk",
      "Pay the ₹4,000 electricity bill",
      "Start a SIP in the index fund",
      "Prepay the home loan EMI",
      "Lend Ravi some money",
    ]) {
      expect(tier("task.create", { title }), title).toBe(2);
    }
    expect(tier("task.create", { title: "Review the plan", pillarKey: "FINANCE" })).toBe(2);
  });

  it("tier 2: medical matters and other people", () => {
    expect(tier("task.create", { title: "Take 500 mg of paracetamol" })).toBe(2);
    expect(tier("task.create", { title: "Book a blood test at the lab" })).toBe(2);
    expect(tier("task.create", { title: "Plan the weekend", personId: "p1" })).toBe(2);
    expect(tier("task.create", { title: "Plan a dinner", pillarKey: "RELATIONSHIPS" })).toBe(2);
  });

  it("tier 2: goals, business stages, re-plans, sensitive memories, edits and review tasks", () => {
    expect(tier("goal.create", { title: "Run a half marathon" })).toBe(2);
    expect(tier("goal.update")).toBe(2);
    expect(tier("business.stage")).toBe(2);
    expect(tier("planning.replan")).toBe(2);
    expect(tier("memory.create", { sensitivity: "PERSONAL" })).toBe(2);
    expect(tier("memory.create", { sensitivity: "SENSITIVE" })).toBe(2);
    expect(tier("memory.update")).toBe(2);
    // Coach steps are accepted by the owner (owner decision 9 Dec 2026).
    expect(tier("business.step", { title: "Write the landing page", effortMin: 60 }, "COACH")).toBe(
      2,
    );
    expect(tier("habit.step", { title: "Walk after dinner" }, "COACH")).toBe(2);
    expect(tier("task.create", { title: "Tidy the desk" }, "REVIEW")).toBe(2);
    expect(tier("task.create", { title: "Plan the nursery" }, "LIFE_EVENT")).toBe(2);
  });

  it("tier 2: goal plans, new habits and routine changes (R2a)", () => {
    expect(tier("task.create", { title: "Practice session", goalId: "g1" }, "GOAL_PLAN")).toBe(2);
    expect(tier("goal_criterion.create", { goalId: "g1", title: "Passed" }, "GOAL_PLAN")).toBe(2);
    expect(tier("habit.create", { title: "Stretch" })).toBe(2);
    expect(tier("routine.block", { title: "Call parents" }, "ROUTINE")).toBe(2);
    // The routine is the only setting the AI may propose; other settings stay tier 3.
    expect(tier("settings.update", { quietStartMin: 0 }, "ROUTINE")).toBe(3);
  });

  it("tier 3: deleting, contacting, finance transactions, settings and unknown types", () => {
    for (const type of [
      "task.delete",
      "finance.transaction.create",
      "log_expense",
      "log_income",
      "contact.send_email",
      "settings.update",
      "permissions.grant",
      "medical.dose",
      "something.unknown",
    ]) {
      expect(tier(type, { title: "x" }), type).toBe(3);
    }
  });

  it("tier 2: a note or decision, whatever its source or words (B-09)", () => {
    for (const source of ["CHAT_MESSAGE", "INBOX", "JOURNAL", "MANUAL"] as const) {
      expect(tier("note.create", { kind: "NOTE", title: "Made-up" }, source)).toBe(2);
    }
  });

  it("ignores any tier the payload claims for itself", () => {
    expect(tier("goal.create", { tier: 0 })).toBe(2);
    expect(tier("task.delete", { tier: 1 })).toBe(3);
  });
});

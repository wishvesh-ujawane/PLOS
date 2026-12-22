import { describe, expect, it } from "vitest";
import { changedFields } from "./changed-fields";
import { commit, edit, receive, resolve, startSync } from "./use-synced-form";

const start = () => startSync({ now: "old", next: "old", days: [1, 2] });

describe("synced form", () => {
  it("lets untouched fields follow the server and keeps edited ones", () => {
    const s = receive(edit(start(), { next: "typing" }), { now: "new", next: "old", days: [3] });
    expect(s.form).toEqual({ now: "new", next: "typing", days: [3] });
    expect(s.clashes).toEqual([]);
  });

  it("flags only the field that was edited here and changed elsewhere", () => {
    const s = receive(edit(start(), { next: "mine" }), {
      now: "new",
      next: "theirs",
      days: [1, 2],
    });
    expect(s.clashes).toEqual(["next"]);
    expect(s.form.next).toBe("mine");
    expect(s.base.next).toBe("theirs");
    // Still undecided after another refresh, and while typing on.
    const later = edit(receive(s, { ...s.base, now: "newer" }), { next: "mine too" });
    expect(later.clashes).toEqual(["next"]);
  });

  it("doesn't clash when both sides wrote the same, or on its own save coming back", () => {
    const typed = edit(start(), { next: "same " });
    expect(receive(typed, { ...typed.base, next: "same" }).clashes).toEqual([]);

    const sent = { ...edit(start(), { next: "first" }), sent: { next: "first" } };
    const typingOn = edit(sent, { next: "first and more" });
    const back = receive(typingOn, { ...typingOn.base, next: "first" });
    expect(back.clashes).toEqual([]);
    expect(back.form.next).toBe("first and more");
  });

  it("keeps the chosen version, and flags a later change again", () => {
    const clash = receive(edit(start(), { next: "mine" }), { ...start().base, next: "theirs" });
    const mine = resolve(clash, "next", "mine");
    expect([mine.form.next, mine.clashes]).toEqual(["mine", []]);
    expect(receive(mine, { ...mine.base, next: "theirs again" }).clashes).toEqual(["next"]);
    const other = resolve(clash, "next", "other");
    expect(other.form).toEqual(other.base);
  });

  it("starts the next edit from what was saved", () => {
    const saved = commit(edit(start(), { next: "mine" }), { next: "mine" });
    const s = receive(edit(saved, { next: "mine, longer" }), { ...saved.base, next: "theirs" });
    expect(s.clashes).toEqual(["next"]);
    expect(receive(saved, { ...saved.base, next: "theirs" }).form.next).toBe("theirs");
  });
});

describe("changedFields", () => {
  it("returns only what differs from the start, including cleared and new fields", () => {
    const from = { title: "a", notes: "n", days: [1, 2], pillarId: "p" };
    const next = { title: "b", notes: "n", days: [1, 2], pillarId: null, progress: 40 };
    expect(changedFields(next, from)).toEqual({ title: "b", pillarId: null, progress: 40 });
    expect(changedFields(from, from)).toEqual({});
  });
});

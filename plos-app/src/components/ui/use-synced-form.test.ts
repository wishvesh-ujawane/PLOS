import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/query";
import { changedFields } from "./changed-fields";
import {
  commit,
  edit,
  receive,
  resolve,
  saveEdit,
  saveEditing,
  startEditing,
  startSync,
  type Editing,
} from "./use-synced-form";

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

describe("saveEdit", () => {
  interface Row {
    title: string;
    notes: string | null;
    updatedAt?: string;
  }
  const opened: Row = { title: "Old", notes: "n", updatedAt: "v1" };
  const toForm = (r: Row) => ({ title: r.title, notes: r.notes ?? "" });
  const editing = (patch: Partial<ReturnType<typeof toForm>>) =>
    edit(startSync(toForm(opened)), patch);

  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  const ok = () => json(200, { ok: true, data: null });
  const conflict = (fields?: Record<string, string>) =>
    json(409, { ok: false, error: { code: "CONFLICT", message: "Changed", fields } });

  /** Answers each PATCH in turn and keeps what was sent; `newest` is what a reload finds. */
  function server(answers: Array<() => Response>, newest?: Row) {
    const sent: unknown[] = [];
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return Promise.resolve(answers[sent.length - 1]!());
    });
    const load = vi.fn(() => Promise.resolve(newest));
    const rules = {
      url: "/api/things/1",
      toForm,
      toBody: (f: ReturnType<typeof toForm>) => ({ title: f.title, notes: f.notes || null }),
      load,
      limit: new AbortController().signal,
    };
    return { sent, load, rules };
  }
  afterEach(() => vi.unstubAllGlobals());

  it("sends only what changed, with the version it started from", async () => {
    const { sent, load, rules } = server([ok]);
    expect(await saveEdit(editing({ title: "New" }), opened, rules)).toBeNull();
    expect(sent).toEqual([{ title: "New", expectedUpdatedAt: "v1" }]);
    expect(load).not.toHaveBeenCalled();
  });

  it("sends nothing when nothing changed, and no version when there is none", async () => {
    const { sent, rules } = server([ok]);
    expect(await saveEdit(editing({}), opened, rules)).toBeNull();
    expect(sent).toEqual([]);
    const old: Row = { title: "Old", notes: "n" };
    await saveEdit(editing({ notes: "" }), old, rules);
    expect(sent).toEqual([{ notes: null }]);
  });

  it("saves on top of a newer version when other fields changed there", async () => {
    const { sent, rules } = server([conflict, ok], {
      title: "Old",
      notes: "theirs",
      updatedAt: "v2",
    });
    expect(await saveEdit(editing({ title: "New" }), opened, rules)).toBeNull();
    expect(sent).toEqual([
      { title: "New", expectedUpdatedAt: "v1" },
      { title: "New", expectedUpdatedAt: "v2" },
    ]);
  });

  it("saves nothing and returns the newer version when the same field changed there", async () => {
    const theirs: Row = { title: "Theirs", notes: "n", updatedAt: "v2" };
    const { sent, rules } = server([conflict], theirs);
    const mine = editing({ title: "Mine", notes: "also mine" });
    expect(await saveEdit(mine, opened, rules)).toBe(theirs);
    expect(sent).toHaveLength(1);
    // Keeping mine then saves against the version that was shown.
    const chosen = resolve(receive(mine, toForm(theirs)), "title", "mine");
    const next = server([ok]);
    expect(await saveEdit(chosen, theirs, next.rules)).toBeNull();
    expect(next.sent).toEqual([{ title: "Mine", notes: "also mine", expectedUpdatedAt: "v2" }]);
  });

  it("has nothing left to send when the other device wrote the same", async () => {
    const { sent, rules } = server([conflict], { title: "Same", notes: "n", updatedAt: "v2" });
    expect(await saveEdit(editing({ title: "Same" }), opened, rules)).toBeNull();
    expect(sent).toHaveLength(1);
  });

  it("leaves out a field that is still waiting for a choice", async () => {
    const waiting = edit(receive(editing({ title: "Mine" }), { title: "Theirs", notes: "n" }), {
      notes: "new notes",
    });
    const { sent, rules } = server([ok]);
    await saveEdit(waiting, { title: "Theirs", notes: "n", updatedAt: "v2" }, rules);
    expect(sent).toEqual([{ notes: "new notes", expectedUpdatedAt: "v2" }]);
  });

  it("retries once only, and passes on every other failure", async () => {
    const newer: Row = { title: "Old", notes: "theirs", updatedAt: "v2" };
    const twice = server([conflict, conflict], newer);
    await expect(saveEdit(editing({ title: "New" }), opened, twice.rules)).rejects.toThrow(
      ApiError,
    );
    expect(twice.sent).toHaveLength(2);

    const nameTaken = server([() => conflict({ title: "In use" })], newer);
    await expect(saveEdit(editing({ title: "New" }), opened, nameTaken.rules)).rejects.toThrow(
      ApiError,
    );
    const gone = server([conflict], undefined);
    await expect(saveEdit(editing({ title: "New" }), opened, gone.rules)).rejects.toThrow(ApiError);
    expect(nameTaken.load).not.toHaveBeenCalled();
  });
});

describe("saveEditing", () => {
  interface Row {
    title: string;
    picture: string;
    updatedAt: string;
  }
  type Form = { title: string; picture: string };
  const toForm = (r: Row | null): Form => ({ title: r?.title ?? "", picture: r?.picture ?? "" });
  const a: Row = { title: "A", picture: "a.png", updatedAt: "a1" };
  const b: Row = { title: "B", picture: "b.png", updatedAt: "b1" };
  const rules = (load: () => Promise<Row>) => ({
    url: "/api/things/a",
    toForm,
    toBody: (f: Form) => f,
    load,
    limit: new AbortController().signal,
  });
  /** What a component does with the state. */
  function screen(start: Editing<Form, Row>) {
    const now = { editing: start };
    const update = (change: (e: Editing<Form, Row>) => Editing<Form, Row>) => {
      now.editing = change(now.editing);
    };
    const type = (patch: Partial<Form>) => update((e) => ({ ...e, sync: edit(e.sync, patch) }));
    return { now, update, type };
  }
  const answer = (status: number) =>
    new Response(
      JSON.stringify(
        status === 200
          ? { ok: true, data: null }
          : { ok: false, error: { code: "CONFLICT", message: "Changed" } },
      ),
      { status },
    );
  afterEach(() => vi.unstubAllGlobals());

  it("never puts one item's late clash into the item opened after it", async () => {
    let reply: (res: Response) => void = () => {};
    vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => (reply = resolve)));
    const { now, update, type } = screen(startEditing(a, toForm));
    type({ title: "A, mine" });
    const saving = saveEditing(
      now.editing,
      update,
      rules(async () => ({ ...a, title: "A, theirs", updatedAt: "a2" })),
    );
    // Closed, and B opened in the same dialog, before the server answers for A.
    now.editing = startEditing(b, toForm);
    type({ title: "B, typing" });
    const before = now.editing;
    reply(answer(409));
    expect(await saving).toBe(false);
    expect(now.editing).toBe(before);
  });

  it("keeps an extra value when the save is held back, and sends it after the choice", async () => {
    const sent: unknown[] = [];
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return Promise.resolve(answer(200));
    });
    const { now, update, type } = screen(startEditing(a, toForm));
    type({ title: "Mine" });
    const theirs: Row = { ...a, title: "Theirs", updatedAt: "a2" };
    update((e) => ({ ...e, record: theirs, sync: receive(e.sync, toForm(theirs)) }));

    const load = () => Promise.reject(new Error("not needed"));
    expect(await saveEditing(now.editing, update, rules(load), { picture: "new.png" })).toBe(false);
    expect(sent).toEqual([]);
    expect([now.editing.sync.form.picture, now.editing.held]).toEqual(["new.png", 1]);

    update((e) => ({ ...e, sync: resolve(e.sync, "title", "mine") }));
    expect(await saveEditing(now.editing, update, rules(load))).toBe(true);
    expect(sent).toEqual([{ title: "Mine", picture: "new.png", expectedUpdatedAt: "a2" }]);
  });
});

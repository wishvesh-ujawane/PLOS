import { showsLink } from "@/features/library/note-form";
import { describe, expect, it, vi } from "vitest";
import { ApiError, type ApiClient } from "~/lib/api/client";
import { migrate, outboxStore } from "~/lib/store/database";
import { createSyncEngine, type QueuedChange } from "~/lib/sync/outbox";
import { changeFor, type QueueAction } from "~/lib/sync/registry";
import { memoryDb } from "~/tests/memory-db";
import { toLibraryBlocked } from "~/features/inbox/waiting";
import { checkNoteEdit, checkNoteForm, newNoteForm, noteForm } from "./form";
import { createNote, deleteNote, updateNote } from "./offline";
import { fileCountOf, hasAllText, noteSchema, type Note, reviewIsDue } from "./schemas";
import {
  copyToShow,
  matches,
  queryWords,
  storedNotes,
  withWaitingNote,
  withWaitingNotes,
} from "./waiting";

const V1 = "2026-12-20T10:00:00.000Z";
const V2 = "2026-12-21T10:00:00.000Z";
const AT = "2026-12-22T10:00:00.000Z";
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

const note = (id: string, changes: Partial<Note> = {}): Note => ({
  id,
  kind: "NOTE",
  title: `Made-up ${id}`,
  body: "High water at six.",
  truncated: false,
  url: null,
  pillarId: null,
  options: null,
  reasoning: null,
  expected: null,
  reviewOn: null,
  useWithAi: true,
  updatedAt: V1,
  attachmentCount: 0,
  ...changes,
});

function queued<I>(action: QueueAction<I>, input: I): QueuedChange {
  const { change } = changeFor(action, input, uuid);
  return {
    ...change,
    id: ++n,
    idempotencyKey: uuid(),
    createdAt: AT,
    attempts: 0,
    nextAttemptAt: null,
    issue: null,
  };
}

const everything = { view: "ALL" as const, words: [], filterAll: false };

describe("Library with waiting changes (ARCHITECTURE §19.5)", () => {
  it("adds, changes and removes rows, and keeps to the view", () => {
    const create = queued(createNote, { kind: "DECISION", title: "Rent", reasoning: "Near work" });
    const edit = queued(updateNote, {
      id: "a",
      title: "Tides",
      patch: { title: "Tides", useWithAi: false },
      from: note("a"),
    });
    const remove = queued(deleteNote, { id: "b", title: "Made-up b" });
    const rows = withWaitingNotes([note("a"), note("b")], [create, edit, remove], everything);
    expect(rows.map((r) => [r.title, r.waiting, r.useWithAi])).toEqual([
      ["Rent", true, true],
      ["Tides", true, false],
    ]);
    expect(rows[0]).toMatchObject({ id: create.createsId, reasoning: "Near work" });
    const decisions = withWaitingNotes([], [create, edit], { ...everything, view: "DECISION" });
    expect(decisions.map((r) => r.title)).toEqual(["Rent"]);
  });

  it("drops a decision's fields when it stops being one, as the server does", () => {
    const decision = note("a", { kind: "DECISION", options: "Stay", reviewOn: "2027-01-01" });
    const edit = queued(updateNote, {
      id: "a",
      title: "a",
      patch: { kind: "NOTE" },
      from: decision,
    });
    expect(withWaitingNote(decision, "a", [edit])).toMatchObject({
      kind: "NOTE",
      options: null,
      reviewOn: null,
    });
  });

  it("shows an item made offline, with its edit, and nothing once deleted", () => {
    const create = queued(createNote, { title: "Rent", body: "Stay." });
    const id = create.createsId!;
    const made = withWaitingNote(null, id, [create])!;
    expect(made).toMatchObject({ title: "Rent", body: "Stay.", truncated: false, waiting: true });
    const edit = queued(updateNote, { id, title: "Rent", patch: { body: "Move." }, from: made });
    expect(withWaitingNote(null, id, [create, edit])?.body).toBe("Move.");
    const remove = queued(deleteNote, { id, title: "Rent" });
    expect(withWaitingNote(null, id, [create, edit, remove])).toBeNull();
  });

  it("searches what is saved, preferring the copy with all of the text", () => {
    const cut = note("a", { body: "High water", truncated: true, updatedAt: V2 });
    const whole = note("a", { body: "High water at six, low at noon." });
    const saved = storedNotes([cut, note("b", { title: "Rent", updatedAt: AT })], [whole]);
    expect(saved.map((s) => [s.id, s.body])).toEqual([
      ["b", "High water at six."],
      ["a", "High water at six, low at noon."],
    ]);
    expect(saved.filter((s) => matches(s, queryWords("NOON water"))).map((s) => s.id)).toEqual([
      "a",
    ]);
    const found = withWaitingNotes(saved, [], {
      view: "ALL",
      words: ["rent"],
      filterAll: true,
    });
    expect(found.map((r) => r.id)).toEqual(["b"]);
  });
});

describe("older saved copies and newer servers", () => {
  const old = {
    id: "a",
    kind: "DECISION",
    title: "Rent",
    body: "Stay",
    url: null,
    pillarId: null,
    options: null,
    reasoning: null,
    expected: null,
    reviewOn: null,
    useWithAi: true,
    updatedAt: V1,
  };

  it("reads an item without the newer fields, and ignores unknown ones", () => {
    const parsed = noteSchema.parse({ ...old, aNewField: "Fine" });
    expect(parsed).not.toHaveProperty("aNewField");
    expect(fileCountOf(parsed)).toBe(0);
    // Without `truncated` nothing says the text is all there.
    expect(hasAllText(parsed)).toBe(false);
    expect(withWaitingNotes([parsed], [], everything)).toHaveLength(1);
  });

  it("is due for review until a review answers its date, also in a copy without reviews", () => {
    const due = { reviewOn: "2026-12-01", reviewedAt: undefined };
    expect(reviewIsDue(due, "2026-12-01")).toBe(true);
    expect(reviewIsDue({ ...due, reviewedAt: "2026-12-02T05:00:00.000Z" }, "2026-12-03")).toBe(
      false,
    );
  });

  it("never sends back a text it may only have the start of", () => {
    for (const cut of [noteSchema.parse(old), note("a", { truncated: true })]) {
      const form = { ...noteForm(cut), title: "New title", body: "Only the start" };
      expect(checkNoteEdit(form, ["title", "body"], cut)).toMatchObject({ ok: false });
      expect(() =>
        changeFor(updateNote, { id: "a", title: "a", patch: { body: "x" }, from: cut }, uuid),
      ).toThrow();
    }
  });
});

describe("the edit form", () => {
  it("sends only the changed fields, as they will be stored", () => {
    const from = note("a", { body: "  Kept as written  " });
    const form = { ...noteForm(from), title: "  Tides  ", useWithAi: false };
    expect(checkNoteEdit(form, ["title", "useWithAi"], from)).toEqual({
      ok: true,
      title: "Tides",
      patch: { title: "Tides", useWithAi: false },
    });
    expect(checkNoteEdit({ ...form, title: " " }, ["title"], from)).toMatchObject({
      ok: false,
      fields: { title: "Enter a title." },
    });
  });

  it("shows the link field for its error after the type was changed", () => {
    const form = { ...noteForm(null), title: "Tides", kind: "NOTE" as const, url: "example.com" };
    const checked = checkNoteForm(form);
    expect(checked).toMatchObject({ ok: false, fields: { url: expect.any(String) } });
    expect(showsLink(form.kind, checked.ok ? undefined : checked.fields.url)).toBe(true);
  });

  it("keeps the whole copy while it is typed over, whatever arrives", () => {
    const whole = note("a");
    const cut = note("a", { body: "High", truncated: true });
    const state = { editing: true, beingSent: false, gone: false };
    expect(copyToShow(cut, whole, state)).toBe(whole);
    expect(copyToShow(null, whole, { ...state, gone: true })).toBe(whole);
    expect(copyToShow(cut, whole, { ...state, editing: false, beingSent: true })).toBe(whole);
    expect(copyToShow(cut, whole, { ...state, editing: false })).toBe(cut);
    expect(copyToShow(whole, whole, { ...state, editing: false, gone: true })).toBeNull();
  });
});

describe("To Library from the phone (FR-LIB-03)", () => {
  const source = (content: string) => ({ id: "i1", content });

  it("is filled in by the web's rule: a saved link is a resource", () => {
    const form = newNoteForm(source("Tide tables\nhttps://example.com/tides"));
    expect(form).toMatchObject({
      kind: "RESOURCE",
      title: "Tide tables",
      url: "https://example.com/tides",
      body: "",
    });
    expect(checkNoteForm(form)).toMatchObject({ ok: true });
  });

  it("keeps a long note word for word", () => {
    const content = `# Tides\n\n${"High water at six. ".repeat(100)}\n`;
    const checked = checkNoteForm(newNoteForm(source(content)));
    expect(checked).toMatchObject({ ok: true, body: { title: "Tides", body: content } });
  });

  it("needs a connection and an item the server has", () => {
    const row = {
      id: "i1",
      content: "x",
      truncated: true,
      attachmentCount: 2,
      state: "NEW" as const,
      createdAt: AT,
      waiting: false,
    };
    expect(toLibraryBlocked(row, true)).toBeUndefined();
    expect(toLibraryBlocked(row, false)).toBe("Needs a connection");
    expect(toLibraryBlocked({ ...row, id: `tmp_${uuid()}` }, true)).toBe("Waiting to sync");
  });
});

describe("sending Library changes", () => {
  async function engineFor(request: ApiClient["request"]) {
    const db = memoryDb();
    await migrate(db);
    const store = outboxStore(db);
    const engine = createSyncEngine({
      store,
      api: () => ({ request }) as unknown as ApiClient,
      now: () => new Date(AT),
      uuid,
    });
    return { engine, store };
  }

  it("gives an item made offline its real id, keeping the edit and delete after it", async () => {
    const request = vi.fn(async (path: string, options?: { method?: string }) => ({
      // A create answers with a preview (API §7.6b).
      data: options?.method === "DELETE" ? null : { id: "real1", updatedAt: V1, truncated: true },
      meta: undefined,
      path,
    }));
    const { engine, store } = await engineFor(request as unknown as ApiClient["request"]);
    const { change, createdId } = changeFor(createNote, { title: "Rent", body: "Stay." }, uuid);
    await engine.enqueue(change);
    const made = withWaitingNote(null, createdId!, await engine.waiting())!;
    await engine.enqueue(
      changeFor(
        updateNote,
        { id: createdId!, title: "Rent", patch: { body: "Move." }, from: made },
        uuid,
      ).change,
    );
    await engine.enqueue(changeFor(deleteNote, { id: createdId!, title: "Rent" }, uuid).change);

    await expect(engine.flush()).resolves.toEqual({ status: "done" });
    expect(request.mock.calls.map(([path, o]) => [o?.method, path])).toEqual([
      ["POST", "/api/notes"],
      ["PATCH", "/api/notes/real1"],
      ["DELETE", "/api/notes/real1"],
    ]);
    expect(request.mock.calls[1]?.[1]).toMatchObject({
      body: { body: "Move.", expectedUpdatedAt: V1 },
    });
    expect(await store.list()).toEqual([]);
  });

  it("asks only about the field that was changed on both sides", async () => {
    const server = note("a", { title: "Made-up a", body: "Written on the web.", updatedAt: V2 });
    const request = vi.fn(
      async (_path: string, options?: { method?: string; body?: Record<string, unknown> }) => {
        if (options?.method !== "PATCH") return { data: server, meta: undefined };
        if (options.body?.expectedUpdatedAt !== V2) {
          throw new ApiError("CONFLICT", "This changed elsewhere. Reload", 409);
        }
        return { data: { ...server, ...options.body, updatedAt: AT }, meta: undefined };
      },
    );
    const { engine } = await engineFor(request as unknown as ApiClient["request"]);
    const patch = { title: "New title", body: "Written on the phone." };
    await engine.enqueue(
      changeFor(updateNote, { id: "a", title: "New title", patch, from: note("a") }, uuid).change,
    );
    await engine.flush();

    const [left] = await engine.waiting();
    expect(left?.issue?.kind).toBe("conflict");
    expect(left?.body).toEqual({ body: "Written on the phone." });
    expect(request.mock.calls.at(-1)?.[1]?.body).toEqual({
      title: "New title",
      expectedUpdatedAt: V2,
    });
  });
});

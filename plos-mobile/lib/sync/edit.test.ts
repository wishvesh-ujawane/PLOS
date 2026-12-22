import { describe, expect, it, vi } from "vitest";
import { ApiError, type ApiClient } from "~/lib/api/client";
import { compareEdit, editBase, loadItem, sendEdit } from "./edit";

const V1 = "2026-12-22T10:00:00.000Z";
const V2 = "2026-12-22T11:00:00.000Z";
const V3 = "2026-12-22T12:00:00.000Z";
const seen = { id: "t1", title: "Old title", notes: null, updatedAt: V1 };
const stale = () => new ApiError("CONFLICT", "This task was changed somewhere else.", 409);

/** Answers each send in turn; an Error is thrown. */
function sending(...answers: unknown[]) {
  return vi.fn(async (_body: Record<string, unknown>, _again: boolean) => {
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    return answer;
  });
}

describe("an edit against the item as it is now", () => {
  it("sorts its fields into saved already, free to send and changed elsewhere", () => {
    const patch = {
      title: "Mine",
      notes: "Same",
      dueDate: "2026-12-24",
      start: 1,
      gone: undefined,
    };
    const base = editBase({ title: "Old", notes: null, dueDate: null, start: 1 }, patch);
    const current = { title: "Theirs", notes: " Same ", dueDate: null, start: 2, gone: "x" };
    // `start` was sent along unchanged, so the newer value stays.
    expect(compareEdit(patch, base, current)).toEqual({ send: ["dueDate"], clashes: ["title"] });
  });
});

describe("saving an edit with a version check (API §3.5)", () => {
  it("names the version it was made on", async () => {
    const saved = { ...seen, title: "Mine", updatedAt: V2 };
    const send = sending(saved);
    const load = vi.fn();
    const patch = { title: "Mine" };
    expect(await sendEdit({ patch, base: editBase(seen, patch), send, load })).toEqual({
      status: "saved",
      data: saved,
      sentOn: V1,
    });
    expect(send).toHaveBeenCalledWith({ title: "Mine", expectedUpdatedAt: V1 }, false);
    expect(load).not.toHaveBeenCalled();
  });

  it("sends no version when the item has none, as from an older server", async () => {
    const send = sending({});
    const patch = { title: "Mine" };
    await sendEdit({ patch, base: editBase({ title: "Old" }, patch), send, load: vi.fn() });
    expect(send).toHaveBeenCalledWith({ title: "Mine" }, false);
  });

  it("tries once more on the fresh version when other fields changed", async () => {
    const send = sending(stale(), { updatedAt: V3 });
    const patch = { title: "Mine" };
    const result = await sendEdit({
      patch,
      base: editBase(seen, patch),
      send,
      load: async () => ({ ...seen, notes: "Theirs", updatedAt: V2 }),
    });
    expect(result).toMatchObject({ status: "saved", sentOn: V2 });
    expect(send.mock.calls[1]).toEqual([{ title: "Mine", expectedUpdatedAt: V2 }, true]);

    const twice = sending(stale(), stale());
    const load = async () => ({ ...seen, notes: "Theirs", updatedAt: V2 });
    await expect(
      sendEdit({ patch, base: editBase(seen, patch), send: twice, load }),
    ).rejects.toMatchObject({ status: 409 });
    expect(twice).toHaveBeenCalledTimes(2);
  });

  it("saves nothing and asks when the same field changed", async () => {
    const send = sending(stale());
    const patch = { title: "Mine", notes: "Mine too" };
    const current = { ...seen, title: "Theirs", updatedAt: V2 };
    const base = editBase(seen, patch);
    expect(await sendEdit({ patch, base, send, load: async () => current })).toMatchObject({
      status: "clash",
      current,
      send: ["notes"],
      clashes: ["title"],
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("leaves a refusal about a field, or about another rule, as it is", async () => {
    const taken = new ApiError("CONFLICT", "You already have this name.", 409, {
      fields: { name: "You already have this name." },
    });
    const patch = { title: "Mine" };
    const load = vi.fn(async () => seen);
    const base = editBase(seen, patch);
    await expect(sendEdit({ patch, base, send: sending(taken), load })).rejects.toBe(taken);
    expect(load).not.toHaveBeenCalled();
    // The version is still the same, so the 409 wasn't about it.
    const rule = stale();
    await expect(sendEdit({ patch, base, send: sending(rule), load })).rejects.toBe(rule);
  });
});

it("reads an item from its list when it has no address of its own", async () => {
  const request = vi.fn(async (path: string) => ({
    data: path.includes("?") ? [{ id: "h2" }, { id: "h1", title: "Walk" }] : { id: "t1" },
    meta: undefined,
  }));
  const api = { request } as unknown as ApiClient;
  expect(await loadItem(api, "/api/habits/h1")).toEqual({ id: "h1", title: "Walk" });
  expect(request.mock.calls[0]?.[0]).toBe("/api/habits?includeArchived=true");
  expect(await loadItem(api, "/api/tasks/t1")).toEqual({ id: "t1" });
  await expect(loadItem(api, "/api/habits/h9")).rejects.toMatchObject({ status: 404 });
});

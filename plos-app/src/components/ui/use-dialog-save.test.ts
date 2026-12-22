import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/query";
import { idempotencyKeys, runSave, type SaveJob } from "./use-dialog-save";

/** A save whose answer comes when the test says so, and what it did to the page. */
function start(options: Partial<SaveJob<unknown>> = {}) {
  let current = true;
  let answer: (value: unknown) => void = () => {};
  let fail: (error: unknown) => void = () => {};
  const page = {
    refresh: vi.fn(() => Promise.resolve()),
    tell: vi.fn(),
    onSaved: vi.fn(),
    onFailed: vi.fn(),
  };
  const outcome = runSave<unknown>({
    request: () =>
      new Promise((resolve, reject) => {
        answer = resolve;
        fail = reject;
      }),
    isCurrent: () => current,
    name: "Walk",
    message: "Saved",
    ...page,
    ...options,
  });
  return {
    ...page,
    outcome,
    answer: (value: unknown) => answer(value),
    fail: (error: unknown) => fail(error),
    /** The dialog was closed, or opened for something else. */
    leave: () => (current = false),
  };
}

describe("idempotencyKeys", () => {
  it("re-uses the key for the same details and gives changed ones their own", () => {
    let n = 0;
    const keyFor = idempotencyKeys(() => `key-${++n}`);
    expect(keyFor({ title: "Walk" })).toBe("key-1");
    expect(keyFor({ title: "Walk" })).toBe("key-1");
    expect(keyFor({ title: "Long walk" })).toBe("key-2");
  });
});

describe("runSave", () => {
  it("closes its own form after the lists are up to date", async () => {
    const s = start();
    s.answer({ id: "1" });
    expect(await s.outcome).toBe("saved");
    expect(s.refresh.mock.invocationCallOrder[0]).toBeLessThan(
      s.onSaved.mock.invocationCallOrder[0]!,
    );
    expect(s.onSaved).toHaveBeenCalledWith({ id: "1" });
    expect(s.tell).toHaveBeenCalledWith("Saved");
  });

  it("never closes or changes a form opened later, but refreshes and says how it ended", async () => {
    for (const [end, said] of [
      [(s: ReturnType<typeof start>) => s.answer(true), "Saved 'Walk'"],
      [(s: ReturnType<typeof start>) => s.answer(false), "'Walk' wasn't saved"],
      [(s: ReturnType<typeof start>) => s.fail(ApiError.network()), "Couldn't save 'Walk'"],
    ] as const) {
      const s = start();
      s.leave();
      end(s);
      await s.outcome;
      expect(s.onSaved).not.toHaveBeenCalled();
      expect(s.onFailed).not.toHaveBeenCalled();
      expect(s.refresh).toHaveBeenCalled();
      expect(s.tell).toHaveBeenCalledWith(expect.stringContaining(said));
    }
  });

  it("gives the form back when the server never answers, and stops the request", async () => {
    let limit: AbortSignal | undefined;
    const s = start({
      limitMs: 20,
      request: (signal) => {
        limit = signal;
        return new Promise(() => {});
      },
    });
    expect(await s.outcome).toBe("failed");
    expect(limit?.aborted).toBe(true);
    expect(s.onFailed).toHaveBeenCalledWith({ _root: expect.stringContaining("in time") });
  });

  it("shows field errors, and stays open while a version has to be chosen", async () => {
    const invalid = start();
    invalid.fail(
      new ApiError(422, "VALIDATION_FAILED", "Check", undefined, { title: "Enter it." }),
    );
    expect(await invalid.outcome).toBe("failed");
    expect(invalid.onFailed).toHaveBeenCalledWith({ title: "Enter it." });

    const held = start();
    held.answer(false);
    expect(await held.outcome).toBe("held");
    expect(held.onSaved).not.toHaveBeenCalled();
    expect(held.tell).not.toHaveBeenCalled();
  });
});

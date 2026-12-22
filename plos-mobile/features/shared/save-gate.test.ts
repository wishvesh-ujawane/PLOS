import { describe, expect, it, vi } from "vitest";
import { createSaveGate, SAVE_LIMIT_MS } from "./save-gate";

/** A form with a save the test answers by hand, and a timer it runs by hand. */
function setup() {
  let pending = false;
  let timer: { run: () => void; ms: number } | null = null;
  const gate = createSaveGate({
    onPending: (now) => {
      pending = now;
    },
    setTimer: (run, ms) => {
      timer = { run, ms };
      return () => {
        timer = null;
      };
    },
  });
  const save = () => {
    const answer = Promise.withResolvers<string>();
    const handlers = { saved: vi.fn(), failed: vi.fn() };
    const start = vi.fn(() => answer.promise);
    gate.run(start, handlers);
    return { ...answer, ...handlers, start };
  };
  return { gate, save, pending: () => pending, timer: () => timer };
}
const tick = () => new Promise((done) => setTimeout(done, 0));

describe("saving a form that closes when it worked", () => {
  it("waits for the answer, then lets go", async () => {
    const t = setup();
    const a = t.save();
    expect(t.pending()).toBe(true);
    a.resolve("saved");
    await tick();
    expect(a.saved).toHaveBeenCalledWith("saved");
    expect([t.pending(), t.timer()]).toEqual([false, null]);
  });

  it("ignores a late answer once the form is open for something else", async () => {
    const t = setup();
    const a = t.save();
    t.gate.opened();
    expect(t.pending()).toBe(false);
    const b = t.save();
    a.resolve("A");
    await tick();
    // A's answer neither closes B's form nor ends B's save.
    expect([a.saved.mock.calls.length, b.saved.mock.calls.length, t.pending()]).toEqual([
      0,
      0,
      true,
    ]);
    b.resolve("B");
    await tick();
    expect(b.saved).toHaveBeenCalledWith("B");
  });

  it("sends once however often Save is tapped", () => {
    const t = setup();
    t.save();
    expect(t.save().start).not.toHaveBeenCalled();
  });

  it("always lets go: when it fails, and when no answer comes in time", async () => {
    const t = setup();
    const failing = t.save();
    failing.reject(new Error("offline"));
    await tick();
    expect(failing.failed).toHaveBeenCalledTimes(1);
    expect(t.pending()).toBe(false);

    const stuck = t.save();
    expect(t.timer()?.ms).toBe(SAVE_LIMIT_MS);
    t.timer()?.run();
    expect(t.pending()).toBe(false);
    expect(stuck.failed).toHaveBeenCalledTimes(1);
    stuck.resolve("late");
    await tick();
    expect(stuck.saved).not.toHaveBeenCalled();
  });
});

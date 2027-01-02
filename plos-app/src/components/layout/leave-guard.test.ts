import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { depthOf } from "./split-selection";

/** Just enough of a browser: one history of entries and the listeners on `window`. */
function browser() {
  const entries: Array<{ url: string; state: object | null }> = [{ url: "/library", state: null }];
  let index = 0;
  const listeners: Array<{ run: (e: unknown) => void; once: boolean }> = [];
  const location = () => new URL(entries[index]!.url, "https://plos.test");
  const pop = () => {
    let stopped = false;
    const event = { stopImmediatePropagation: () => (stopped = true) };
    for (const listener of [...listeners]) {
      if (listener.once) listeners.splice(listeners.indexOf(listener), 1);
      listener.run(event);
      if (stopped) return;
    }
  };
  const history = {
    get state() {
      return entries[index]!.state;
    },
    pushState(state: object | null, _: string, url: string) {
      entries.splice(index + 1, entries.length, { url, state });
      index += 1;
    },
    back: vi.fn(() => {
      index -= 1;
      pop();
    }),
  };
  vi.stubGlobal("window", {
    get location() {
      return location();
    },
    history,
    addEventListener: (_: string, run: (e: unknown) => void, options?: { once?: boolean }) =>
      listeners.push({ run, once: options?.once === true }),
  });
  vi.stubGlobal("document", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  return {
    history,
    push: (url: string) => history.pushState(null, "", url),
    url: () => entries[index]!.url,
  };
}

let page: ReturnType<typeof browser>;
let guard: typeof import("./leave-guard");

beforeEach(async () => {
  page = browser();
  vi.resetModules();
  guard = await import("./leave-guard");
  page.push("/tasks");
  page.push("/tasks?item=t1");
});
afterEach(() => vi.unstubAllGlobals());

/** A holder that keeps the question it was asked, and answers it on demand. */
function holder() {
  const asked: Array<Parameters<Parameters<typeof guard.holdPage>[0]>[0]> = [];
  const release = guard.holdPage((leave) => asked.push(leave), vi.fn());
  const discard = (close?: () => void) => {
    release();
    asked.at(-1)!(close);
  };
  return { asked, release, discard };
}

describe("Back with more than one holder", () => {
  it("asks the newest, and releasing it gives the page to the one below", () => {
    const pane = holder();
    const dialog = holder();
    page.history.back();
    expect(dialog.asked).toHaveLength(1);
    expect(pane.asked).toHaveLength(0);
    expect(page.url()).toBe("/tasks?item=t1");

    dialog.release();
    page.history.back();
    expect(pane.asked).toHaveLength(1);
    expect(page.url()).toBe("/tasks?item=t1");
  });

  it("asks the newest when the one below was released first", () => {
    const pane = holder();
    const dialog = holder();
    pane.release();
    page.history.back();
    expect(dialog.asked).toHaveLength(1);

    dialog.release();
    page.history.back();
    expect(page.url()).toBe("/tasks");
    expect(dialog.asked).toHaveLength(1);
  });

  it("only asks again while the question is open", () => {
    const dialog = holder();
    page.history.back();
    page.history.back();
    expect(dialog.asked).toHaveLength(2);
    expect(page.url()).toBe("/tasks?item=t1");
  });

  it("releasing, even twice, never moves through the history", () => {
    const pane = holder();
    const dialog = holder();
    dialog.release();
    dialog.release();
    pane.release();
    expect(page.history.back).not.toHaveBeenCalled();
    expect(page.url()).toBe("/tasks?item=t1");
  });

  it("goes back after a discard, closing once the page has moved", () => {
    const dialog = holder();
    page.history.back();
    const closedOn: string[] = [];
    dialog.discard(() => closedOn.push(page.url()));
    expect(page.url()).toBe("/tasks");
    expect(closedOn).toEqual(["/tasks"]);
  });

  it("closes only the top one while something below still has unsaved text", () => {
    const pane = holder();
    const dialog = holder();
    page.history.back();
    const close = vi.fn();
    dialog.discard(close);
    expect(close).toHaveBeenCalledOnce();
    expect(page.url()).toBe("/tasks?item=t1");
    expect(pane.asked).toHaveLength(0);

    page.history.back();
    expect(pane.asked).toHaveLength(1);
  });

  it("keeps an entry without an item out of the item depth", () => {
    page.push("/tasks?view=ALL");
    holder();
    page.history.back();
    expect(page.url()).toBe("/tasks?view=ALL");
    expect(depthOf(page.history.state)).toBe(0);
  });
});

describe("a box that stays while items open and close beside it", () => {
  function box() {
    const asked: Array<Parameters<Parameters<typeof guard.holdPage>[0]>[0]> = [];
    guard.holdPage((leave) => asked.push(leave), vi.fn(), true);
    return asked;
  }

  it("lets Back move within the page and asks only when the page would be left", () => {
    const asked = box();
    page.history.back();
    expect(page.url()).toBe("/tasks");
    expect(asked).toHaveLength(0);

    page.history.back();
    expect(asked).toHaveLength(1);
    expect(page.url()).toBe("/tasks");
  });

  it("is not in the way of a newer item with unsaved text", () => {
    const asked = box();
    const pane = holder();
    page.history.back();
    expect(pane.asked).toHaveLength(1);
    pane.discard();
    expect(page.url()).toBe("/tasks");
    expect(asked).toHaveLength(0);
  });

  it("is asked about for another page only", () => {
    const asked = box();
    const within = vi.fn();
    guard.leavePage(within, "/tasks");
    expect(within).toHaveBeenCalledOnce();
    const away = vi.fn();
    guard.leavePage(away, "/board");
    expect(asked).toHaveLength(1);
    expect(away).not.toHaveBeenCalled();
  });
});

describe("a link or a shortcut with more than one holder", () => {
  it("asks each unsaved text in turn, then goes", () => {
    const pane = holder();
    const dialog = holder();
    const go = vi.fn();
    guard.leavePage(go);
    expect(pane.asked).toHaveLength(0);

    const close = vi.fn();
    dialog.discard(close);
    expect(close).toHaveBeenCalledOnce();
    expect(go).not.toHaveBeenCalled();

    pane.discard();
    expect(go).toHaveBeenCalledOnce();
  });

  it("goes at once when nothing is held", () => {
    const go = vi.fn();
    guard.leavePage(go);
    expect(go).toHaveBeenCalledOnce();
  });
});

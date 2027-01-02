import { afterEach, describe, expect, it, vi } from "vitest";
import { ENTER_SENDS_QUERY, submitOnEnter } from "./submit-on-enter";

afterEach(() => vi.unstubAllGlobals());

/** One key press in a capture box, on a screen that is desktop-wide or not. */
function press(wide: boolean, init: { key?: string; shiftKey?: boolean; isComposing?: boolean }) {
  vi.stubGlobal("window", {
    matchMedia: (query: string) => ({ matches: wide && query === ENTER_SENDS_QUERY }),
  });
  const submit = vi.fn();
  const preventDefault = vi.fn();
  submitOnEnter({
    key: init.key ?? "Enter",
    shiftKey: init.shiftKey ?? false,
    nativeEvent: { isComposing: init.isComposing ?? false },
    currentTarget: { form: { requestSubmit: submit } },
    preventDefault,
  } as unknown as Parameters<typeof submitOnEnter>[0]);
  // A key that isn't taken over does what it always does: Enter breaks the line.
  expect(preventDefault).toHaveBeenCalledTimes(submit.mock.calls.length);
  return submit.mock.calls.length === 1;
}

describe("submitOnEnter (DESIGN §8.21)", () => {
  it("saves on Enter with a mouse and keyboard, but not on Shift+Enter", () => {
    expect(press(true, {})).toBe(true);
    expect(press(true, { shiftKey: true })).toBe(false);
    expect(press(true, { key: "a" })).toBe(false);
  });

  it("leaves Enter to start a new line on a phone or a small tablet", () => {
    expect(press(false, {})).toBe(false);
  });

  it("never saves while an input method is composing", () => {
    expect(press(true, { isComposing: true })).toBe(false);
  });
});

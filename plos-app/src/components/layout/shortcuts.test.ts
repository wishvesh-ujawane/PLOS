import { describe, expect, it, vi } from "vitest";
import { createShortcutHandler, isTypingTarget, type ShortcutKeyEvent } from "./shortcuts";

function setup(options: { enabled?: boolean; layer?: boolean } = {}) {
  let t = 0;
  const actions = {
    isEnabled: () => options.enabled ?? true,
    isLayerOpen: () => options.layer ?? false,
    togglePalette: vi.fn(),
    capture: vi.fn(),
    go: vi.fn(),
    now: () => t,
  };
  const handle = createShortcutHandler(actions);
  const press = (key: string, extra: Partial<ShortcutKeyEvent> = {}, advance = 100) => {
    t += advance;
    handle({
      key,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      target: null,
      preventDefault: () => {},
      ...extra,
    });
  };
  return { actions, press };
}

const input = { tagName: "INPUT", getAttribute: () => null } as unknown as EventTarget;

describe("keyboard shortcuts (DESIGN §7.5)", () => {
  it("opens the palette with Ctrl or Cmd K, even while typing", () => {
    const { actions, press } = setup();
    press("k", { ctrlKey: true, target: input });
    press("K", { metaKey: true });
    expect(actions.togglePalette).toHaveBeenCalledTimes(2);
  });

  it("captures with C and navigates with G then a letter", () => {
    const { actions, press } = setup();
    press("c");
    press("g");
    press("t");
    press("g");
    press("f");
    expect(actions.capture).toHaveBeenCalledTimes(1);
    expect(actions.go.mock.calls).toEqual([["/tasks"], ["/finance"]]);
  });

  it("forgets a G that wasn't followed quickly", () => {
    const { actions, press } = setup();
    press("g");
    press("t", {}, 2000);
    expect(actions.go).not.toHaveBeenCalled();
  });

  it("ignores letters while typing, inside layers, or when switched off", () => {
    for (const opts of [{ enabled: false }, { layer: true }]) {
      const { actions, press } = setup(opts);
      press("c");
      press("g");
      press("b");
      expect(actions.capture).not.toHaveBeenCalled();
      expect(actions.go).not.toHaveBeenCalled();
    }
    const { actions, press } = setup();
    press("c", { target: input });
    expect(actions.capture).not.toHaveBeenCalled();
    expect(
      isTypingTarget({ tagName: "DIV", isContentEditable: true } as unknown as EventTarget),
    ).toBe(true);
  });
});

/**
 * Global keyboard shortcuts (DESIGN §7.5): Ctrl/⌘ K palette; C capture;
 * G then B/T/P/F/C go to Board/Tasks/Planning/Finance/Chat. Single-letter
 * shortcuts are ignored while typing and can be switched off (WCAG 2.1.4).
 * `N` and `X` are page-specific and registered by the pages that use them.
 */
export const GO_TARGETS: Record<string, string> = {
  b: "/dashboard",
  t: "/tasks",
  p: "/planning",
  f: "/finance",
  c: "/chat",
};

export const SHORTCUT_HELP: Array<{ keys: string; action: string }> = [
  { keys: "Ctrl K", action: "Open the command palette" },
  { keys: "C", action: "Capture" },
  { keys: "G then B", action: "Go to Board" },
  { keys: "G then T", action: "Go to Tasks" },
  { keys: "G then P", action: "Go to Planning" },
  { keys: "G then F", action: "Go to Finance" },
  { keys: "G then C", action: "Go to Chat" },
  { keys: "Esc", action: "Close the topmost layer" },
];

const SEQUENCE_TIMEOUT_MS = 1200;

export interface ShortcutKeyEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey?: boolean;
  target: EventTarget | null;
  preventDefault: () => void;
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object" || !("tagName" in target)) return false;
  const el = target as HTMLElement;
  return (
    el.isContentEditable === true ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) ||
    el.getAttribute?.("role") === "textbox"
  );
}

export function createShortcutHandler(actions: {
  isEnabled: () => boolean;
  /** True when a dialog, sheet or the palette is open: letters are ignored then. */
  isLayerOpen: () => boolean;
  togglePalette: () => void;
  capture: () => void;
  go: (href: string) => void;
  now?: () => number;
}) {
  let pendingGoAt: number | null = null;
  const now = actions.now ?? (() => Date.now());

  return (event: ShortcutKeyEvent) => {
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && key === "k") {
      event.preventDefault();
      actions.togglePalette();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (!actions.isEnabled() || isTypingTarget(event.target) || actions.isLayerOpen()) {
      pendingGoAt = null;
      return;
    }

    if (pendingGoAt !== null && now() - pendingGoAt <= SEQUENCE_TIMEOUT_MS) {
      pendingGoAt = null;
      const href = GO_TARGETS[key];
      if (href) {
        event.preventDefault();
        actions.go(href);
      }
      return;
    }
    pendingGoAt = null;

    if (key === "g") {
      pendingGoAt = now();
    } else if (key === "c") {
      event.preventDefault();
      actions.capture();
    }
  };
}

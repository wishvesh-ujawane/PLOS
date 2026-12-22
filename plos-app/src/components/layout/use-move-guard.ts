"use client";

import * as React from "react";

const SETTLE_MS = 500;
const SAME_SPOT_PX = 24;

export interface Press {
  at: number;
  x: number;
  y: number;
}

/** The second half of a double click, landing on what has just moved under the pointer. Pure. */
export function repeatsPress(press: Press, last: Press | null, movedAt: number | null): boolean {
  if (!last || movedAt === null || movedAt < last.at) return false;
  return (
    press.at - movedAt < SETTLE_MS &&
    Math.abs(press.x - last.x) <= SAME_SPOT_PX &&
    Math.abs(press.y - last.y) <= SAME_SPOT_PX
  );
}

/**
 * When an item is decided and the next one takes its place, a double click must not decide
 * that one too (DESIGN §8.30). Call `moved` when that happens; put `onClickCapture` around
 * the items. The keyboard and clicks anywhere else are never held back.
 */
export function useMoveGuard() {
  const last = React.useRef<Press | null>(null);
  const movedAt = React.useRef<number | null>(null);
  const moved = React.useCallback(() => {
    movedAt.current = performance.now();
  }, []);
  const onClickCapture = React.useCallback((event: React.MouseEvent) => {
    // A click made with the keyboard has no count.
    if (event.detail === 0) return;
    const press = { at: performance.now(), x: event.clientX, y: event.clientY };
    if (repeatsPress(press, last.current, movedAt.current)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    last.current = press;
  }, []);
  return { moved, onClickCapture };
}

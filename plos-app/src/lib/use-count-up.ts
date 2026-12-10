"use client";

import * as React from "react";

/**
 * A number that counts up to `target` (DESIGN §11.2): from 0 on first show,
 * then from the previous value when it changes. Screen readers get the final
 * value from the element's accessible name, not from this.
 */
export function useCountUp(target: number, durationMs = 700): number {
  const [value, setValue] = React.useState(0);
  const from = React.useRef(0);

  React.useEffect(() => {
    const start = performance.now();
    const begin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(begin + (target - begin) * eased);
      setValue(next);
      if (t < 1) frame = requestAnimationFrame(tick);
      else from.current = target;
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      from.current = target;
    };
  }, [target, durationMs]);

  return value;
}

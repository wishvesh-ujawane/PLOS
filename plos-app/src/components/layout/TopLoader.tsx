"use client";

import * as React from "react";
import { useIsFetching, useIsMutating } from "@tanstack/react-query";
import { cn } from "@/lib/utils";

/** Requests faster than this don't flash the bar. */
const SHOW_AFTER_MS = 150;

/**
 * Top progress bar (DESIGN §11.2): while any request is in flight, a glowing
 * bar sweeps the full width again and again, then fades out when all finish.
 */
export function TopLoader() {
  const busy = useIsFetching() + useIsMutating() > 0;
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    if (!busy) {
      const hide = setTimeout(() => setVisible(false), 0);
      return () => clearTimeout(hide);
    }
    const show = setTimeout(() => setVisible(true), SHOW_AFTER_MS);
    return () => clearTimeout(show);
  }, [busy]);

  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none fixed inset-x-0 top-0 z-60 h-[3px] overflow-hidden transition-opacity duration-300",
        visible ? "opacity-100" : "opacity-0",
      )}
    >
      <div className="absolute inset-0 bg-accent/15" />
      <div className="absolute inset-y-0 left-0 w-2/5 animate-[plos-sweep_1.15s_var(--ease-standard)_infinite] rounded-full bg-accent shadow-[0_0_10px_var(--accent)]" />
      <div className="absolute inset-y-0 left-0 w-1/5 animate-[plos-sweep_1.15s_var(--ease-standard)_0.55s_infinite] rounded-full bg-accent/70" />
    </div>
  );
}

"use client";

import { useIsFetching, useIsMutating } from "@tanstack/react-query";

/**
 * Thin top-of-screen progress bar that pulses while any React Query
 * fetch or mutation is in flight. Pure CSS, no extra deps.
 */
export function TopLoader() {
  const fetching = useIsFetching();
  const mutating = useIsMutating();
  const busy = fetching + mutating > 0;

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-0.5 overflow-hidden"
    >
      <div
        className={
          busy
            ? "h-full w-1/2 animate-[toploader_1.1s_ease-in-out_infinite] bg-primary"
            : "h-full w-0 bg-transparent"
        }
      />
      <style>{`
        @keyframes toploader {
          0% { transform: translateX(-100%); }
          50% { transform: translateX(50%); }
          100% { transform: translateX(220%); }
        }
      `}</style>
    </div>
  );
}

"use client";

import { useSyncExternalStore } from "react";

/** Matches a CSS media query; `false` during server rendering. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** DESIGN §6.3 breakpoints. */
export const TABLET_UP = "(min-width: 700px)";
export const DESKTOP_UP = "(min-width: 1024px)";

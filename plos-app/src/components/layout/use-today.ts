"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { addDays, istDayRange, todayIst } from "@/lib/dates";

/** Timers can fire a moment early; a second later it's surely the new day. */
const AFTER_MIDNIGHT_MS = 1000;

function subscribe(onChange: () => void) {
  let timer = 0;
  const schedule = () => {
    window.clearTimeout(timer);
    const midnight = istDayRange(addDays(todayIst(), 1)).start.getTime();
    timer = window.setTimeout(check, midnight - Date.now() + AFTER_MIDNIGHT_MS);
  };
  // Timers sleep with the device, so coming back to the page checks the date too.
  const check = () => {
    onChange();
    schedule();
  };
  schedule();
  document.addEventListener("visibilitychange", check);
  window.addEventListener("focus", check);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("focus", check);
  };
}

const getToday = () => todayIst();

/** Today's IST date; the component re-renders when the day changes while the page stays open. */
export function useToday(): string {
  return React.useSyncExternalStore(subscribe, getToday, getToday);
}

/** Refetches everything when the day changes: "today", "overdue" and streaks all move. */
export function useDayRollover() {
  const client = useQueryClient();
  const today = useToday();
  const seen = React.useRef(today);
  React.useEffect(() => {
    if (seen.current === today) return;
    seen.current = today;
    void client.invalidateQueries();
  }, [client, today]);
}

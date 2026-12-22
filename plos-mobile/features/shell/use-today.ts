import { todayIst } from "@/lib/dates";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

const CHECK_MS = 30_000;

/** Today (IST), changing at midnight and when the app comes back, also offline. */
export function useToday(): string {
  const [today, setToday] = useState(() => todayIst());
  useEffect(() => {
    const check = () => setToday(todayIst());
    const timer = setInterval(check, CHECK_MS);
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
    });
    return () => {
      clearInterval(timer);
      appState.remove();
    };
  }, []);
  return today;
}

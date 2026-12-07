"use client";

import { useEffect, useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { Button } from "@/components/ui/button";
import { cn, formatDateWithWeekday } from "@/lib/utils";
import { Command, Menu } from "lucide-react";
import type { WorkMode } from "@/generated/prisma/client";

const MODES: WorkMode[] = ["WFH", "WFO", "SATURDAY", "SUNDAY"];

export function TopBar({ initialWorkMode }: { initialWorkMode: WorkMode }) {
  const workMode = useAppStore((s) => s.workMode);
  const setWorkMode = useAppStore((s) => s.setWorkMode);
  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen);
  const setMobileNavOpen = useAppStore((s) => s.setMobileNavOpen);
  const [today, setToday] = useState<string>("");

  useEffect(() => {
    // "Monday, 15-06-2026" — weekday + DD-MM-YYYY in IST.
    setToday(formatDateWithWeekday(new Date()));
    // hydrate workMode from server on first mount
    setWorkMode(initialWorkMode);
  }, [initialWorkMode, setWorkMode]);

  async function onChangeMode(m: WorkMode) {
    setWorkMode(m);
    await fetch("/api/user/work-mode", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workMode: m }),
    });
  }

  return (
    <header className="h-12 border-b bg-card/30 flex items-center justify-between gap-2 px-3 sm:px-4">
      <div className="flex items-center gap-2 min-w-0">
        {/* Mobile hamburger — opens the sidebar drawer. Hidden on md+. */}
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          className="md:hidden grid h-8 w-8 place-items-center rounded-md text-muted-foreground hover:bg-surface-sunken hover:text-foreground"
          aria-label="Open navigation"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div className="hidden sm:block text-xs text-muted-foreground truncate">{today}</div>
      </div>

      <div className="flex items-center gap-2 min-w-0">
        {/* WorkMode: button group on sm+, native select on phones. */}
        <div className="hidden sm:flex items-center gap-1 rounded-md border bg-background/40 p-0.5">
          {MODES.map((m) => (
            <button
              key={m}
              onClick={() => onChangeMode(m)}
              className={cn(
                "rounded px-2 py-1 text-[11px] font-medium transition-colors",
                workMode === m
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {m}
            </button>
          ))}
        </div>
        <select
          aria-label="Work mode"
          value={workMode}
          onChange={(e) => onChangeMode(e.target.value as WorkMode)}
          className="sm:hidden h-8 rounded-md border bg-background/40 px-2 text-[11px] font-medium"
        >
          {MODES.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        <Button
          variant="outline"
          size="sm"
          onClick={() => setPaletteOpen(true)}
          aria-label="Open command palette"
          className="gap-2 text-xs h-8 px-2 sm:px-3"
        >
          <Command className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Quick…</span>
          <kbd className="ml-1 rounded bg-muted px-1 text-[10px] hidden md:inline">⌘K</kbd>
        </Button>
      </div>
    </header>
  );
}

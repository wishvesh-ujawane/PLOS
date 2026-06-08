"use client";

import { useEffect, useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { Button } from "@/components/ui/button";
import { cn, formatDate } from "@/lib/utils";
import { Command } from "lucide-react";
import type { WorkMode } from "@prisma/client";

const MODES: WorkMode[] = ["WFH", "WFO", "SATURDAY", "SUNDAY"];

export function TopBar({ initialWorkMode }: { initialWorkMode: WorkMode }) {
  const workMode = useAppStore((s) => s.workMode);
  const setWorkMode = useAppStore((s) => s.setWorkMode);
  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen);
  const [today, setToday] = useState<string>("");

  useEffect(() => {
    setToday(formatDate(new Date(), { weekday: "long" }));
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
    <header className="h-12 border-b bg-card/30 flex items-center justify-between px-4 gap-3">
      <div className="text-xs text-muted-foreground">{today}</div>

      <div className="flex items-center gap-1 rounded-md border bg-background/40 p-0.5">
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

      <Button
        variant="outline"
        size="sm"
        onClick={() => setPaletteOpen(true)}
        className="gap-2 text-xs"
      >
        <Command className="h-3.5 w-3.5" /> Quick…
        <kbd className="ml-1 rounded bg-muted px-1 text-[10px]">⌘K</kbd>
      </Button>
    </header>
  );
}

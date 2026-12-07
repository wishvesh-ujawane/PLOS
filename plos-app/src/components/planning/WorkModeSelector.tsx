"use client";

import { cn } from "@/lib/utils";
import type { WorkMode } from "@/hooks/useTimeBlocks";

const MODES: { id: WorkMode; label: string }[] = [
  { id: "WFH", label: "WFH" },
  { id: "WFO", label: "WFO" },
  { id: "SATURDAY", label: "Saturday" },
  { id: "SUNDAY", label: "Sunday" },
];

interface Props {
  value: WorkMode;
  auto: WorkMode;
  onChange: (m: WorkMode) => void;
}

export function WorkModeSelector({ value, auto, onChange }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-card/40 p-1">
      {MODES.map((m) => {
        const active = value === m.id;
        const isAuto = auto === m.id;
        return (
          <button
            key={m.id}
            type="button"
            onClick={() => onChange(m.id)}
            className={cn(
              "rounded-md px-3 py-1 text-xs font-medium transition",
              active
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:bg-surface-sunken hover:text-foreground",
            )}
          >
            {m.label}
            {isAuto && !active && <span className="ml-1 text-[9px] opacity-60">auto</span>}
          </button>
        );
      })}
    </div>
  );
}

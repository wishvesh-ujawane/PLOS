"use client";

import { cn } from "@/lib/utils";

export interface BarDatum {
  /** Short label shown under the bar (e.g. "Mon", "T", "15"). */
  label: string;
  /** Bar height value (raw count). */
  value: number;
  /** Optional secondary number shown above the bar (e.g. "3/5"). */
  caption?: string;
  /** Optional override for the bar fill — defaults to currentColor. */
  fillClassName?: string;
  /** When true, the bar is rendered with a brighter highlight. */
  highlight?: boolean;
}

interface MiniBarChartProps {
  data: BarDatum[];
  /** Max value the chart should normalize to. Defaults to max(data) or 1. */
  max?: number;
  /** Pixel height of the chart area (excluding labels). */
  height?: number;
  /** Tailwind text color class applied to the SVG (drives currentColor). */
  accent?: string;
  className?: string;
}

/**
 * Pure-SVG mini bar chart. Each bar is rendered as a rounded rect, vertically
 * stacked under a small caption and over its label. Auto-normalizes to the
 * largest value (or a passed `max`) so adding a 0-bar doesn't squash the
 * others.
 *
 * Designed for compact cards (7-day streaks, weekly habit completion, etc.).
 * Zero dependencies — uses CSS variables via currentColor so it inherits the
 * theme accent.
 */
export function MiniBarChart({
  data,
  max,
  height = 96,
  accent = "text-primary",
  className,
}: MiniBarChartProps) {
  const computedMax =
    typeof max === "number" ? max : Math.max(1, ...data.map((d) => d.value));
  const barWidthPct = data.length > 0 ? 100 / data.length : 0;

  return (
    <div className={cn("w-full", accent, className)}>
      <div
        className="flex items-end gap-1"
        style={{ height }}
        role="img"
        aria-label="Bar chart"
      >
        {data.map((d, i) => {
          const ratio = d.value / computedMax;
          const h = Math.max(2, Math.round(ratio * height));
          return (
            <div
              key={i}
              className="flex flex-1 flex-col items-center justify-end gap-1"
              style={{ flexBasis: `${barWidthPct}%` }}
              title={`${d.label}: ${d.value}`}
            >
              {d.caption ? (
                <span className="text-[9px] font-medium text-muted-foreground">
                  {d.caption}
                </span>
              ) : null}
              <div
                className={cn(
                  "w-full rounded-t-sm transition-[height] duration-500 ease-out",
                  d.fillClassName ?? "bg-current",
                  d.highlight ? "opacity-100" : "opacity-80",
                )}
                style={{ height: h }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-1">
        {data.map((d, i) => (
          <div
            key={i}
            className={cn(
              "flex-1 text-center text-[10px] uppercase tracking-wide",
              d.highlight ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {d.label}
          </div>
        ))}
      </div>
    </div>
  );
}

"use client";

import { cn } from "@/lib/utils";

interface DonutProps {
  /** Number completed / numerator. */
  value: number;
  /** Total / denominator. Donut is empty when total <= 0. */
  total: number;
  /** Pixel size (square). Defaults to 96. */
  size?: number;
  /** Stroke width in pixels. */
  thickness?: number;
  /** Tailwind text color class for the progress arc + center digits. */
  accent?: string;
  /** Caption shown under the center number ("done", "today", etc.). */
  caption?: string;
}

/**
 * Pure-SVG donut/ring chart. Zero dependencies, fully theme-aware via
 * `currentColor` on the progress stroke. The track uses the muted color.
 * Use in dashboard stat cards to turn flat "5 / 12" numbers into a visual
 * completion ring without pulling in a chart library.
 */
export function Donut({
  value,
  total,
  size = 96,
  thickness = 9,
  accent = "text-primary",
  caption,
}: DonutProps) {
  const safeTotal = Math.max(0, total);
  const safeValue = Math.max(0, Math.min(value, safeTotal));
  const pct = safeTotal === 0 ? 0 : safeValue / safeTotal;
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const dash = c * pct;
  const center = size / 2;

  return (
    <div
      className={cn("relative inline-flex items-center justify-center", accent)}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="rotate-[-90deg]"
        aria-hidden="true"
      >
        {/* Track */}
        <circle
          cx={center}
          cy={center}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.12}
          strokeWidth={thickness}
        />
        {/* Progress arc */}
        {safeTotal > 0 ? (
          <circle
            cx={center}
            cy={center}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth={thickness}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${c}`}
            className="transition-[stroke-dasharray] duration-500 ease-out"
          />
        ) : null}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-semibold leading-none">
          {safeValue}
          <span className="text-muted-foreground/70 text-sm">
            {" "}
            / {safeTotal}
          </span>
        </span>
        {caption ? (
          <span className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">
            {caption}
          </span>
        ) : null}
      </div>
    </div>
  );
}

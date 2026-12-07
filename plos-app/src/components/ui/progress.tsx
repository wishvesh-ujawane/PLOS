import { cn } from "@/lib/utils";

/**
 * Progress (DESIGN §8.10): 8 px linear bar with an optional target marker and
 * a visible text value. `attention` fill when behind plan. No rings.
 */
export function ProgressBar({
  value,
  max = 100,
  target,
  behind = false,
  label,
  valueText,
  className,
}: {
  value: number;
  max?: number;
  /** Expected progress ("where you should be"), same unit as `value`. */
  target?: number;
  behind?: boolean;
  /** Accessible name, e.g. "Emergency fund". */
  label: string;
  /** Visible text, e.g. "62% · ₹62,000 of ₹1,00,000". */
  valueText: string;
  className?: string;
}) {
  const pct = (n: number) => `${Math.min(100, Math.max(0, max > 0 ? (n / max) * 100 : 0))}%`;
  return (
    <div className={cn("space-y-1", className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Math.min(max, Math.max(0, value))}
        aria-valuetext={valueText}
        className="relative h-2 overflow-visible rounded-full bg-line"
      >
        <div
          className={cn("h-full rounded-full", behind ? "bg-attention" : "bg-accent")}
          style={{ width: pct(value) }}
        />
        {target !== undefined ? (
          <span
            aria-hidden="true"
            className="absolute -top-1 h-4 w-0.5 bg-ink-muted"
            style={{ left: pct(target) }}
          />
        ) : null}
      </div>
      <p className="text-small text-ink-muted tabular">{valueText}</p>
    </div>
  );
}

/** Read-only 10-segment score scale, e.g. a pillar score of 7/10. */
export function ScoreScale({
  score,
  label,
  className,
}: {
  score: number | null;
  /** E.g. "Health score". */
  label: string;
  className?: string;
}) {
  const filled = score ?? 0;
  return (
    <div
      role="img"
      aria-label={score === null ? `${label}: not rated` : `${label} ${score} out of 10`}
      className={cn("flex gap-0.5", className)}
    >
      {Array.from({ length: 10 }, (_, i) => (
        <span
          key={i}
          className={cn("h-2 flex-1 rounded-sm", i < filled ? "bg-accent" : "bg-line")}
        />
      ))}
    </div>
  );
}

import { cn } from "@/lib/utils";

/**
 * Progress (DESIGN §8.10): 8 px linear bar with an optional target marker and
 * a visible text value. `attention` fill when behind plan. Rings only on the
 * Board's "Today's progress".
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
          className={cn(
            "h-full origin-left rounded-full transition-[width] duration-700 ease-[var(--ease-standard)] animate-[plos-grow_900ms_var(--ease-enter)_both]",
            behind ? "bg-attention" : "bg-accent",
          )}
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
          className={cn(
            "h-2 flex-1 rounded-sm transition-colors duration-300",
            i < filled ? "bg-accent animate-[plos-rise_400ms_var(--ease-enter)_both]" : "bg-line",
          )}
          style={i < filled ? { animationDelay: `${i * 40}ms` } : undefined}
        />
      ))}
    </div>
  );
}

const RING_SIZE = 72;
const RING_STROKE = 8;

/**
 * Progress ring (DESIGN §8.10), only for the Board's "Today's progress": the
 * value in the middle, a caption below, and the full value as its name.
 */
export function ProgressRing({
  value,
  total,
  label,
  caption,
  className,
}: {
  value: number;
  total: number;
  /** Accessible name, e.g. "Tasks today: 3 of 5 done". */
  label: string;
  /** Visible text below the ring, e.g. "Tasks". */
  caption: React.ReactNode;
  className?: string;
}) {
  const r = (RING_SIZE - RING_STROKE) / 2;
  const length = 2 * Math.PI * r;
  const ratio = total > 0 ? Math.min(1, Math.max(0, value / total)) : 0;
  return (
    <figure className={cn("flex flex-col items-center gap-1", className)}>
      <div role="img" aria-label={label} className="relative size-[72px]">
        <svg viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`} className="size-full -rotate-90">
          <circle
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={r}
            fill="none"
            strokeWidth={RING_STROKE}
            className="stroke-line"
          />
          {ratio > 0 ? (
            <circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={r}
              fill="none"
              strokeWidth={RING_STROKE}
              strokeLinecap="round"
              strokeDasharray={`${ratio * length} ${length}`}
              className="stroke-accent transition-[stroke-dasharray] duration-700 ease-[var(--ease-standard)]"
            />
          ) : null}
        </svg>
        <span
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center text-subheading font-semibold tabular"
        >
          {total > 0 ? `${value}/${total}` : "–"}
        </span>
      </div>
      <figcaption className="text-center text-small text-ink-muted">{caption}</figcaption>
    </figure>
  );
}

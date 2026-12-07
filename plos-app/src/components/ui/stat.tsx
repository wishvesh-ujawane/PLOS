import { cn } from "@/lib/utils";
import { formatMoney, type MoneyInput } from "@/lib/money";

/**
 * Money value (DESIGN §8.9): `₹` always shown, Indian grouping, U+2212 minus,
 * tabular figures. The compact form keeps the full value as its accessible
 * name and tooltip.
 */
export function Money({
  value,
  compact = false,
  signed = false,
  className,
}: {
  value: MoneyInput;
  compact?: boolean;
  signed?: boolean;
  className?: string;
}) {
  const full = formatMoney(value, { signed });
  if (!compact) return <span className={cn("tabular", className)}>{full}</span>;
  const short = formatMoney(value, { signed, compact: true });
  return (
    <span className={cn("tabular", className)} title={short === full ? undefined : full}>
      <span aria-hidden={short !== full || undefined}>{short}</span>
      {short !== full ? <span className="sr-only">{full}</span> : null}
    </span>
  );
}

/**
 * Stat (DESIGN §8.9): eyebrow label → value → comparison line with a signed
 * difference and a word ("₹4,200 over plan this month").
 */
export function Stat({
  label,
  value,
  comparison,
  size = "heading",
  className,
}: {
  label: string;
  value: React.ReactNode;
  comparison?: React.ReactNode;
  size?: "heading" | "display";
  className?: string;
}) {
  return (
    <div className={cn("space-y-0.5", className)}>
      <p className="text-eyebrow font-semibold uppercase text-ink-muted">{label}</p>
      <p
        className={cn(
          "font-semibold tabular text-ink",
          size === "display" ? "text-display" : "text-heading",
        )}
      >
        {value}
      </p>
      {comparison ? <p className="text-small text-ink-muted">{comparison}</p> : null}
    </div>
  );
}

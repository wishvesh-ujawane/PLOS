"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { PILLARS, type PillarKey } from "@/lib/pillars";

/** Badges and chips (DESIGN §8.5). Colour is never the only signal: every chip has text. */

/** v1 badge; variants resolve to DESIGN tokens. Prefer `StatusChip` in new code. */
const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-small font-semibold",
  {
    variants: {
      variant: {
        default: "bg-accent-soft text-ink",
        secondary: "bg-surface-sunken text-ink",
        outline: "border border-line-strong text-ink",
        success: "bg-accent-soft text-ink",
        warning: "bg-attention-soft text-ink",
        danger: "bg-danger-soft text-ink",
        muted: "bg-surface-sunken text-ink-muted",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

/** Number > 0 only; renders nothing for 0 (no dot-only badges). */
export function CountBadge({
  count,
  label,
  className,
}: {
  count: number;
  /** Accessible noun, e.g. "approvals waiting". */
  label: string;
  className?: string;
}) {
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-attention px-1.5 text-eyebrow font-semibold tabular text-surface",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
      <span className="sr-only"> {label}</span>
    </span>
  );
}

export type StatusTone = "ok" | "attention" | "danger" | "neutral";
const STATUS_TONES: Record<StatusTone, string> = {
  ok: "bg-accent-soft",
  attention: "bg-attention-soft",
  danger: "bg-danger-soft",
  neutral: "bg-surface-sunken",
};

/** "On track", "At risk", "Overdue", "Paused"; the text carries the meaning. */
export function StatusChip({
  tone = "neutral",
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: StatusTone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-small text-ink",
        STATUS_TONES[tone],
        className,
      )}
      {...props}
    />
  );
}

/** 8 px marker dot (decorative; always next to the pillar name). */
export function PillarDot({ pillar, className }: { pillar: PillarKey; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block size-2 shrink-0 rounded-full", className)}
      style={{ backgroundColor: PILLARS[pillar].color }}
    />
  );
}

export function PillarChip({
  pillar,
  name,
  className,
}: {
  pillar: PillarKey;
  /** The owner's name for the pillar, when renamed. */
  name?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm bg-surface-sunken px-2 py-0.5 text-small text-ink",
        className,
      )}
    >
      <PillarDot pillar={pillar} />
      {name ?? PILLARS[pillar].name}
    </span>
  );
}

/**
 * `AI` badge (DESIGN §3.5). Clickable when it opens "Why this?" / "Undo";
 * pass a menu trigger via `asButton` + `onClick`, or wrap it in a Menu.
 */
export const AiBadge = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { static?: boolean }
>(({ className, static: isStatic, ...props }, ref) => {
  const classes = cn(
    "inline-flex items-center rounded-sm border border-dashed border-line-strong px-1.5 text-eyebrow font-semibold uppercase text-ink-muted",
    className,
  );
  if (isStatic) {
    return (
      <span className={classes} aria-label="Created by AI">
        AI
      </span>
    );
  }
  return (
    <button
      ref={ref}
      type="button"
      className={cn(classes, "hover:bg-surface-sunken")}
      aria-label="Created by AI. Why this?"
      {...props}
    >
      AI
    </button>
  );
});
AiBadge.displayName = "AiBadge";

/** Multi-select filter; selected = `accent-soft` + check icon. */
export function FilterChip({
  selected,
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { selected: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-sm border px-3 text-small tablet:min-h-8",
        selected
          ? "border-accent bg-accent-soft text-ink"
          : "border-line-strong text-ink hover:bg-surface-sunken",
        className,
      )}
      {...props}
    >
      {selected ? <Check aria-hidden="true" className="size-4 text-accent" /> : null}
      {children}
    </button>
  );
}

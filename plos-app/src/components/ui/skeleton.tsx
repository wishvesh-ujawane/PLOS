import { cn } from "@/lib/utils";

/**
 * Skeleton (DESIGN §8.17): `surface-sunken` blocks matching the real layout.
 * A sheen sweeps across it while loading. Loading timing (show after 150 ms,
 * keep ≥300 ms) is handled by `useDelayedLoading` in `@/lib/query`.
 */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "rounded-md bg-[linear-gradient(90deg,var(--surface-sunken)_25%,var(--line)_37%,var(--surface-sunken)_63%)] bg-[length:400%_100%] animate-[plos-shimmer_1.4s_ease-in-out_infinite]",
        className,
      )}
    />
  );
}

/** A title line plus text lines, e.g. for a card or list row. */
export function SkeletonText({ lines = 2, className }: { lines?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("space-y-2", className)}>
      <Skeleton className="h-5 w-2/5" />
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn("h-4", i === lines - 1 ? "w-3/5" : "w-full")} />
      ))}
    </div>
  );
}

/** Region placeholder with an accessible "Loading" status. */
export function SkeletonRegion({
  label = "Loading",
  lines = 2,
  className,
}: {
  label?: string;
  lines?: number;
  className?: string;
}) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">{label}</span>
      <SkeletonText lines={lines} />
    </div>
  );
}

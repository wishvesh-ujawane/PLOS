import { Sparkle } from "lucide-react";
import { cn } from "@/lib/utils";

/** The PLOS mark (DESIGN §7.2): a mint tile with a four-point star that turns on hover. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-md bg-accent text-on-accent shadow-[0_0_18px_-6px_var(--accent)]",
        className,
      )}
    >
      <Sparkle className="size-5 transition-transform duration-500 ease-[var(--ease-spring)] group-hover/brand:rotate-90" />
    </span>
  );
}

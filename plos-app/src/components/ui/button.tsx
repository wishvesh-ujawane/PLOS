"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Button (DESIGN §8.1). One primary per visible region; verb-first labels.
 * v1 variant names (`default`, `outline`, `secondary`, size `lg`) are aliases
 * until every module is rebuilt.
 */
const buttonVariants = cva(
  [
    "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md text-body font-semibold",
    "transition-[background-color,border-color,color,transform,box-shadow] duration-200 ease-[var(--ease-standard)] active:scale-[0.97]",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
    "disabled:cursor-not-allowed disabled:opacity-50 aria-busy:cursor-progress",
    "[&_svg]:size-4 [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        primary:
          "bg-accent text-on-accent shadow-[0_0_0_0_var(--accent-soft)] hover:-translate-y-px hover:bg-accent/90 hover:shadow-[0_6px_20px_-8px_var(--accent)]",
        secondary:
          "border border-line bg-surface-sunken text-ink hover:border-accent-line hover:bg-surface",
        ghost: "text-ink hover:bg-surface-sunken",
        destructive: "bg-danger text-on-danger hover:bg-danger/90",
        "destructive-ghost": "text-danger hover:bg-danger-soft",
        // v1 aliases
        default:
          "bg-accent text-on-accent hover:-translate-y-px hover:bg-accent/90 hover:shadow-[0_6px_20px_-8px_var(--accent)]",
        outline:
          "border border-line bg-surface-sunken text-ink hover:border-accent-line hover:bg-surface",
      },
      size: {
        default: "h-11 px-4 tablet:h-10",
        sm: "h-11 px-3 text-small tablet:h-8",
        icon: "size-11 tablet:size-10 [&_svg]:size-5",
        "icon-sm": "size-11 tablet:size-8",
        lg: "h-11 px-6 tablet:h-10",
      },
    },
    defaultVariants: { variant: "primary", size: "default" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  /** Shows a spinner, keeps the label and width, and disables the button. */
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, loading = false, disabled, children, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : null}
      {/* DESIGN §8.1: while loading, the spinner replaces the button's own icon. */}
      {loading ? <span className="contents [&_svg]:hidden">{children}</span> : children}
    </button>
  ),
);
Button.displayName = "Button";

export { buttonVariants };

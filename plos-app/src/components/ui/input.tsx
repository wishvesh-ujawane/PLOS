"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Text controls (DESIGN §9.1–§9.2): 44 px on mobile / 40 px desktop,
 * `line-strong` border, `surface-sunken` inside cards; `aria-invalid` turns the
 * border `danger`. Text is 16 px on mobile (the `subheading` size), so phones don't zoom in.
 */
export const controlClass = cn(
  "block w-full rounded-md border border-line-strong bg-surface-sunken px-3 text-subheading text-ink tablet:text-body",
  "placeholder:text-ink-muted disabled:cursor-not-allowed disabled:opacity-50",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
  "aria-invalid:border-danger",
);

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type = "text", ...props }, ref) => (
  <input
    ref={ref}
    type={type}
    className={cn(controlClass, "h-11 tablet:h-10", className)}
    {...props}
  />
));
Input.displayName = "Input";

/** Grows with its content up to `maxRows` (default 8), then scrolls. */
export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { maxRows?: number }
>(({ className, maxRows = 8, rows = 3, ...props }, ref) => (
  <textarea
    ref={ref}
    rows={rows}
    className={cn(controlClass, "field-sizing-content resize-y py-2", className)}
    style={{ maxHeight: `calc(${maxRows} * 22px + 18px)` }}
    {...props}
  />
));
Textarea.displayName = "Textarea";

/** Native select for ≤10 options (DESIGN §9.2); the caret uses `currentColor`. */
export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <div className={cn("relative", className)}>
    <select
      ref={ref}
      className={cn(
        controlClass,
        "h-11 appearance-none pr-9 tablet:h-10 [&>option]:bg-surface [&>option]:text-ink",
      )}
      {...props}
    >
      {children}
    </select>
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  </div>
));
Select.displayName = "Select";

export const Label = React.forwardRef<
  HTMLLabelElement,
  React.LabelHTMLAttributes<HTMLLabelElement>
>(({ className, ...props }, ref) => (
  <label
    ref={ref}
    className={cn("block text-small font-semibold text-ink", className)}
    {...props}
  />
));
Label.displayName = "Label";

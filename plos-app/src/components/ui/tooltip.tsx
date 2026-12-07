"use client";

import * as React from "react";
import * as RadixTooltip from "@radix-ui/react-tooltip";
import { cn } from "@/lib/utils";
import { Button, type ButtonProps } from "./button";

/**
 * Tooltips (DESIGN §11.1): only for icon-only buttons and truncated values.
 * 500 ms on hover, immediate on keyboard focus, Esc closes, never interactive.
 */
export function TooltipProvider({ children }: { children: React.ReactNode }) {
  return (
    <RadixTooltip.Provider delayDuration={500} skipDelayDuration={300}>
      {children}
    </RadixTooltip.Provider>
  );
}

export function Tooltip({
  content,
  children,
  side = "bottom",
}: {
  content: string;
  children: React.ReactElement;
  side?: "top" | "right" | "bottom" | "left";
}) {
  return (
    <RadixTooltip.Root>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content
          side={side}
          sideOffset={6}
          className="z-30 max-w-64 rounded-sm bg-ink px-2 py-1 text-small text-bg shadow-float motion-safe:animate-[plos-fade-in_120ms_var(--ease-enter)]"
        >
          {content}
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
}

/** Icon-only button: requires an accessible name, shown as a tooltip on desktop. */
export const IconButton = React.forwardRef<
  HTMLButtonElement,
  Omit<ButtonProps, "size" | "aria-label"> & { label: string; small?: boolean }
>(({ label, small = false, variant = "ghost", className, ...props }, ref) => (
  <Tooltip content={label}>
    <Button
      ref={ref}
      variant={variant}
      size={small ? "icon-sm" : "icon"}
      aria-label={label}
      className={cn(className)}
      {...props}
    />
  </Tooltip>
));
IconButton.displayName = "IconButton";

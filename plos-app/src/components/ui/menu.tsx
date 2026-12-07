"use client";

import * as React from "react";
import * as RadixMenu from "@radix-ui/react-dropdown-menu";
import * as RadixPopover from "@radix-ui/react-popover";
import { cn } from "@/lib/utils";

/**
 * Menus and popovers (DESIGN §8.16). Radix provides arrow keys, type-ahead,
 * Esc and focus return. Items are ≥40 px (44 px on mobile); destructive items
 * go last, after a separator.
 */
const floatingClass =
  "z-30 min-w-48 rounded-md border border-line bg-surface p-1 text-ink shadow-float motion-safe:animate-[plos-pop-in_200ms_var(--ease-enter)]";

export const Menu = RadixMenu.Root;
export const MenuTrigger = RadixMenu.Trigger;

export const MenuContent = React.forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<typeof RadixMenu.Content>
>(({ className, sideOffset = 4, align = "end", ...props }, ref) => (
  <RadixMenu.Portal>
    <RadixMenu.Content
      ref={ref}
      sideOffset={sideOffset}
      align={align}
      className={cn(floatingClass, className)}
      {...props}
    />
  </RadixMenu.Portal>
));
MenuContent.displayName = "MenuContent";

export const MenuItem = React.forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<typeof RadixMenu.Item> & { destructive?: boolean }
>(({ className, destructive = false, ...props }, ref) => (
  <RadixMenu.Item
    ref={ref}
    className={cn(
      "flex min-h-11 cursor-pointer select-none items-center gap-2 rounded-sm px-3 text-body outline-none tablet:min-h-10",
      "data-[highlighted]:bg-surface-sunken data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      "[&_svg]:size-4 [&_svg]:shrink-0",
      destructive ? "text-danger" : "text-ink",
      className,
    )}
    {...props}
  />
));
MenuItem.displayName = "MenuItem";

export function MenuSeparator({ className }: { className?: string }) {
  return <RadixMenu.Separator className={cn("my-1 h-px bg-line", className)} />;
}

export function MenuLabel({ className, ...props }: React.ComponentProps<typeof RadixMenu.Label>) {
  return (
    <RadixMenu.Label
      className={cn("px-3 py-1.5 text-eyebrow font-semibold uppercase text-ink-muted", className)}
      {...props}
    />
  );
}

export const Popover = RadixPopover.Root;
export const PopoverTrigger = RadixPopover.Trigger;
export const PopoverClose = RadixPopover.Close;

export const PopoverContent = React.forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<typeof RadixPopover.Content>
>(({ className, sideOffset = 6, align = "end", ...props }, ref) => (
  <RadixPopover.Portal>
    <RadixPopover.Content
      ref={ref}
      sideOffset={sideOffset}
      align={align}
      className={cn(floatingClass, "w-80 p-4", className)}
      {...props}
    />
  </RadixPopover.Portal>
));
PopoverContent.displayName = "PopoverContent";

"use client";

import * as React from "react";
import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { focusFirstField, overlayClass, useReturnFocus } from "./dialog";

/**
 * Sheet (DESIGN §8.15): `bottom` = mobile bottom sheet (drag handle; a swipe
 * down closes it), `right` = desktop side panel (420 px) for item details while
 * the list stays visible.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  side = "bottom",
  children,
  footer,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  side?: "bottom" | "right";
  children?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}) {
  const contentRef = React.useRef<HTMLDivElement>(null);
  const dragStart = React.useRef<number | null>(null);
  const returnFocus = useReturnFocus(open);

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={overlayClass} />
        <RadixDialog.Content
          ref={contentRef}
          onOpenAutoFocus={(e) => focusFirstField(e, contentRef.current)}
          onCloseAutoFocus={returnFocus}
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn(
            "fixed z-40 flex flex-col bg-surface text-ink shadow-float",
            side === "bottom"
              ? "inset-x-0 bottom-0 max-h-[92dvh] rounded-t-lg pb-[env(safe-area-inset-bottom)] motion-safe:animate-[plos-sheet-up_280ms_var(--ease-standard)]"
              : "inset-y-0 right-0 w-full max-w-[420px] border-l border-line motion-safe:animate-[plos-panel-in_280ms_var(--ease-standard)]",
            className,
          )}
        >
          {side === "bottom" ? (
            <div
              aria-hidden="true"
              className="flex h-6 cursor-grab touch-none items-center justify-center"
              onPointerDown={(e) => {
                dragStart.current = e.clientY;
              }}
              onPointerUp={(e) => {
                if (dragStart.current !== null && e.clientY - dragStart.current > 80) {
                  onOpenChange(false);
                }
                dragStart.current = null;
              }}
            >
              <span className="h-1 w-10 rounded-full bg-line-strong" />
            </div>
          ) : null}
          <div className={cn("px-4 pr-14 desktop:px-6", side === "right" ? "pt-6" : "pt-1")}>
            <RadixDialog.Title
              data-dialog-title
              tabIndex={-1}
              className="text-heading font-semibold outline-none"
            >
              {title}
            </RadixDialog.Title>
            {description ? (
              <RadixDialog.Description className="mt-1 text-small text-ink-muted">
                {description}
              </RadixDialog.Description>
            ) : null}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 desktop:px-6">{children}</div>
          {footer ? (
            <div className="flex flex-col-reverse gap-2 border-t border-line px-4 py-3 tablet:flex-row tablet:justify-end desktop:px-6">
              {footer}
            </div>
          ) : null}
          <RadixDialog.Close asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close"
              className={cn("absolute right-2", side === "right" ? "top-4" : "top-5")}
            >
              <X aria-hidden="true" />
            </Button>
          </RadixDialog.Close>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

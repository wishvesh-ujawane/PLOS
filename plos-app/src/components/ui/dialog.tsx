"use client";

import * as React from "react";
import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { SessionNotice } from "./session-notice";
import { useBusyFocus } from "./use-dialog-save";
import { useUnsavedGuard } from "./use-unsaved-guard";

/**
 * Dialog (DESIGN §8.15, §11.3). Centred, max 560 px on tablet and desktop; a
 * bottom sheet on mobile. Radix traps focus, closes on Esc and returns focus to
 * the opener. Focus starts on the first field, or the title when there is none.
 * `dirty` asks "Discard changes?" before closing, and the browser asks before leaving.
 * `busy`: while a save is pending nothing in it can be changed and it stays open.
 */
export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  /** Secondary action(s) first, primary last; they stack on mobile with primary on top. */
  footer?: React.ReactNode;
  /** Unsaved changes: closing asks for confirmation. */
  dirty?: boolean;
  /** A save is pending. It must always end (`useDialogSave` gives up in time). */
  busy?: boolean;
  className?: string;
  role?: "dialog" | "alertdialog";
}

const FIELD_SELECTOR =
  "input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled])";

export const overlayClass =
  "fixed inset-0 z-40 bg-overlay animate-[plos-fade-in_200ms_var(--ease-enter)]";

/**
 * Radix returns focus only to its own `Dialog.Trigger`. Our dialogs open from
 * any control, so remember what had focus when they opened and return there
 * on close (DESIGN §11.3).
 */
export function useReturnFocus(open: boolean) {
  const opener = React.useRef<HTMLElement | null>(null);
  React.useLayoutEffect(() => {
    if (open && document.activeElement instanceof HTMLElement) {
      opener.current = document.activeElement;
    }
  }, [open]);
  return React.useCallback((event: Event) => {
    const target = opener.current;
    if (target && target.isConnected && target !== document.body) {
      event.preventDefault();
      target.focus();
    }
  }, []);
}

export function focusFirstField(event: Event, content: HTMLElement | null) {
  if (!content) return;
  const field = content.querySelector<HTMLElement>(FIELD_SELECTOR);
  const target = field ?? content.querySelector<HTMLElement>("[data-dialog-title]");
  if (target) {
    event.preventDefault();
    target.focus();
  }
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  dirty = false,
  busy = false,
  className,
  role = "dialog",
}: DialogProps) {
  const contentRef = React.useRef<HTMLDivElement>(null);
  const [confirming, setConfirming] = React.useState(false);
  const returnFocus = useReturnFocus(open);
  useUnsavedGuard(open && (dirty || busy));
  useBusyFocus(busy, contentRef);

  const requestChange = (next: boolean) => {
    if (!next && busy) return;
    if (!next && dirty) setConfirming(true);
    else onOpenChange(next);
  };

  return (
    <RadixDialog.Root open={open} onOpenChange={requestChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={overlayClass} />
        <RadixDialog.Content
          ref={contentRef}
          role={role}
          onOpenAutoFocus={(e) => focusFirstField(e, contentRef.current)}
          onCloseAutoFocus={returnFocus}
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn(
            "fixed z-40 flex max-h-[92dvh] flex-col bg-surface text-ink shadow-float",
            // Mobile: bottom sheet
            "inset-x-0 bottom-0 rounded-t-lg pb-[env(safe-area-inset-bottom)] animate-[plos-sheet-up_280ms_var(--ease-standard)]",
            // Tablet and desktop: centred dialog
            "tablet:inset-x-auto tablet:bottom-auto tablet:left-1/2 tablet:top-[10vh] tablet:max-h-[80vh] tablet:w-[calc(100%-2rem)] tablet:max-w-[560px] tablet:-translate-x-1/2 tablet:rounded-lg tablet:pb-0 tablet:animate-[plos-pop-in_280ms_var(--ease-standard)]",
            className,
          )}
        >
          <div
            aria-hidden="true"
            className="mx-auto mt-2 h-1 w-10 rounded-full bg-line-strong tablet:hidden"
          />
          <div className="px-4 pt-4 pr-14 desktop:px-6 desktop:pt-6">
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
          <div
            // With every field disabled, the keyboard still has to reach what scrolls.
            tabIndex={busy ? 0 : undefined}
            className="min-h-0 flex-1 overflow-y-auto px-4 py-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent desktop:px-6"
          >
            <SessionNotice className="mb-4" />
            <fieldset role="none" disabled={busy} className="contents">
              {children}
            </fieldset>
          </div>
          {footer ? (
            <fieldset role="none" disabled={busy} className="contents">
              <div className="flex flex-col-reverse gap-2 border-t border-line px-4 py-3 tablet:flex-row tablet:items-center tablet:justify-end desktop:px-6 [&>*]:w-full tablet:[&>*]:w-auto">
                {footer}
              </div>
            </fieldset>
          ) : null}
          <p aria-live="polite" className="sr-only">
            {busy ? "Saving…" : ""}
          </p>
          <RadixDialog.Close asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close"
              disabled={busy}
              className="absolute right-2 top-3 tablet:top-2"
            >
              <X aria-hidden="true" />
            </Button>
          </RadixDialog.Close>
        </RadixDialog.Content>
      </RadixDialog.Portal>
      <DiscardDialog
        open={confirming}
        onOpenChange={setConfirming}
        onDiscard={() => onOpenChange(false)}
      />
    </RadixDialog.Root>
  );
}

/** "Discard changes?" before unsaved input is lost (DESIGN §8.15); "Keep editing" has the focus. */
export function DiscardDialog({
  open,
  onOpenChange,
  onDiscard,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDiscard: () => void;
}) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Discard changes?"
      description="Your changes haven't been saved."
      cancelLabel="Keep editing"
      confirmLabel="Discard"
      onConfirm={() => {
        onOpenChange(false);
        onDiscard();
      }}
    />
  );
}

/**
 * Confirmation for actions that can't be undone (DESIGN §8.15, §11.1). The
 * safe choice has the default focus; the confirm button repeats the verb.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  cancelLabel = "Cancel",
  confirmLabel,
  destructive = true,
  loading = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  cancelLabel?: string;
  confirmLabel: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
}) {
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  const returnFocus = useReturnFocus(open);
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={cn(overlayClass, "z-40")} />
        <RadixDialog.Content
          role="alertdialog"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            cancelRef.current?.focus();
          }}
          onCloseAutoFocus={returnFocus}
          {...(description ? {} : { "aria-describedby": undefined })}
          className="fixed inset-x-4 top-1/2 z-40 mx-auto max-w-[440px] -translate-y-1/2 rounded-lg bg-surface p-6 text-ink shadow-float animate-[plos-pop-in_200ms_var(--ease-enter)]"
        >
          <RadixDialog.Title className="text-heading font-semibold">{title}</RadixDialog.Title>
          {description ? (
            <RadixDialog.Description className="mt-2 text-body text-ink-muted">
              {description}
            </RadixDialog.Description>
          ) : null}
          <div className="mt-6 flex flex-col-reverse gap-2 tablet:flex-row tablet:justify-end">
            <RadixDialog.Close asChild>
              <Button ref={cancelRef} variant="secondary">
                {cancelLabel}
              </Button>
            </RadixDialog.Close>
            <Button
              variant={destructive ? "destructive" : "primary"}
              loading={loading}
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

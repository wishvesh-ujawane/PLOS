"use client";

import { Toaster as SonnerToaster, toast } from "sonner";

/**
 * Toasts (DESIGN §8.14): bottom-left on desktop, full width above the tab bar
 * on mobile; 6 s, 10 s with an action, paused while hovered or focused; polite
 * announcements. Never for errors that need attention.
 */
export function Toaster() {
  return (
    <SonnerToaster
      position="bottom-left"
      duration={6000}
      offset={24}
      mobileOffset={{ bottom: "calc(72px + env(safe-area-inset-bottom))", left: 12, right: 12 }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex w-full items-center gap-3 rounded-md border border-line bg-surface px-4 py-3 text-body text-ink shadow-float tablet:w-[360px]",
          title: "flex-1",
          actionButton:
            "shrink-0 rounded-md px-2 py-1 text-body font-semibold text-accent hover:bg-surface-sunken",
        },
      }}
    />
  );
}

/** Confirms something that happened in the background. */
export function notify(message: string) {
  toast(message);
}

/** A reversible action that already happened: "Task done" + Undo (10 s). Returns the toast's id. */
export function notifyUndo(message: string, onUndo: () => void) {
  return toast(message, { duration: 10_000, action: { label: "Undo", onClick: onUndo } });
}

/** Removes a toast whose Undo can no longer work. */
export function dismissToast(id: string | number) {
  toast.dismiss(id);
}

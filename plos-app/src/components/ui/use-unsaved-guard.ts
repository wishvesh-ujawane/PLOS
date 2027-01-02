"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { holdPage, type Leave } from "@/components/layout/leave-guard";

/** While `dirty`, the browser asks before the page is closed or reloaded (DESIGN §8.15). */
export function useUnsavedGuard(dirty: boolean) {
  React.useEffect(() => {
    if (!dirty) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);
}

/**
 * "Discard changes?" for a dialog or sheet (DESIGN §8.15). Closing it asks, and so do Back
 * and links (§8.30). While `busy` it can't be left at all.
 */
export function useDiscardGuard({
  open,
  dirty,
  busy = false,
  guardsPage = true,
  keptOnThisPage = false,
  onOpenChange,
}: {
  open: boolean;
  dirty: boolean;
  busy?: boolean;
  /** `false` when the page already holds for this text, as `SplitView`'s does. */
  guardsPage?: boolean;
  /** What is held stays through moves within the page, so only leaving the page asks. */
  keptOnThisPage?: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  /** `leave`: where Back or a link was going; `null` when the dialog was being closed. */
  const [question, setQuestion] = React.useState<{ leave: Leave | null } | null>(null);
  if (!open && question) setQuestion(null);
  const release = React.useRef<(() => void) | null>(null);
  const unsaved = open && (dirty || busy);
  useUnsavedGuard(unsaved);

  const ask = React.useEffectEvent((leave: Leave) => {
    // A pending save always ends; until then, Back and links do nothing.
    if (!busy) setQuestion({ leave });
  });
  const holds = unsaved && guardsPage;
  // Before the browser can do anything else with what was typed.
  React.useLayoutEffect(() => {
    if (!holds) return;
    const stop = holdPage(
      (leave) => ask(leave),
      (path) => router.push(path),
      keptOnThisPage,
    );
    release.current = stop;
    return stop;
  }, [holds, keptOnThisPage, router]);

  const close = () => onOpenChange(false);
  return {
    requestChange: (next: boolean) => {
      if (!next && busy) return;
      if (!next && dirty) setQuestion({ leave: null });
      else onOpenChange(next);
    },
    question: {
      open: question !== null,
      keep: () => setQuestion(null),
      discard: () => {
        const leave = question?.leave;
        if (!leave) return close();
        release.current?.();
        leave(close);
      },
    },
  };
}

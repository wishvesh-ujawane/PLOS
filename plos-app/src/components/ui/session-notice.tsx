"use client";

import * as React from "react";
import { isSessionEnded, subscribeSession } from "@/lib/query";
import { Notice } from "./notice";

const never = () => false;

export function useSessionEnded(): boolean {
  return React.useSyncExternalStore(subscribeSession, isSessionEnded, never);
}

/** Opens sign-in in a new tab, so this page and everything typed on it stay as they are. */
export function SignInAgainLink() {
  const back = `${window.location.pathname}${window.location.search}`;
  return (
    <a
      href={`/login?reason=expired&callbackUrl=${encodeURIComponent(back)}`}
      target="_blank"
      rel="noopener"
      className="shrink-0 font-semibold text-ink underline underline-offset-4"
    >
      Sign in again
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export const SESSION_ENDED_TEXT =
  "Your session ended. Sign in again, then come back here to save. What you typed is kept.";

/**
 * The ended-session notice for layers and full-screen flows that hide the page
 * banner (dialogs, sheets, the review, Plan your day). DESIGN §8.13, §10.3.
 */
export function SessionNotice({ className }: { className?: string }) {
  const ended = useSessionEnded();
  if (!ended) return null;
  return (
    <Notice tone="attention" action={<SignInAgainLink />} className={className}>
      {SESSION_ENDED_TEXT}
    </Notice>
  );
}

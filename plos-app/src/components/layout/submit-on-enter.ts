import type * as React from "react";

/** Where Enter sends (DESIGN §8.21): from this width there's a keyboard to add Shift with. */
export const ENTER_SENDS_QUERY = "(min-width: 1024px)";

/**
 * Enter saves a capture; Shift+Enter is a new line. On a touch keyboard Enter is a new line,
 * as in chat. Never while an IME is composing.
 */
export function submitOnEnter(event: React.KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
  if (!window.matchMedia(ENTER_SENDS_QUERY).matches) return;
  event.preventDefault();
  event.currentTarget.form?.requestSubmit();
}

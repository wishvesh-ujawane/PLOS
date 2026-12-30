import type * as React from "react";

/** Enter saves a capture; Shift+Enter is a new line. Never while an IME is composing. */
export function submitOnEnter(event: React.KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
  event.preventDefault();
  event.currentTarget.form?.requestSubmit();
}

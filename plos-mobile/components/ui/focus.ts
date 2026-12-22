import { AccessibilityInfo } from "react-native";

type Target = Parameters<typeof AccessibilityInfo.sendAccessibilityEvent>[0];

/** Moves TalkBack to `target`, e.g. the next row when the one it was on goes away (DESIGN §11.3). */
export function focusForReader(target: Target | null | undefined): void {
  if (target) AccessibilityInfo.sendAccessibilityEvent(target, "focus");
}

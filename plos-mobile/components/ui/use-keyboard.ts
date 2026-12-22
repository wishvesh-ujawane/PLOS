import { useEffect, useState } from "react";
import { Keyboard } from "react-native";

/**
 * The top edge of the on-screen keyboard in the window, or `null` while it's
 * closed. The app draws edge to edge, so Android doesn't shrink the window or a
 * modal for the keyboard: layouts make the room themselves.
 */
export function useKeyboardTop(): number | null {
  const [top, setTop] = useState<number | null>(() => Keyboard.metrics()?.screenY ?? null);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", (e) => setTop(e.endCoordinates.screenY));
    const hidden = Keyboard.addListener("keyboardDidHide", () => setTop(null));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return top;
}

/** How much of a full-window layout, from its bottom edge, the keyboard covers. */
export function coveredByKeyboard(layoutHeight: number, keyboardTop: number | null): number {
  return keyboardTop === null || layoutHeight === 0 ? 0 : Math.max(0, layoutHeight - keyboardTop);
}

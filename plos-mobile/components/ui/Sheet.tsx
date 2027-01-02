import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Keyboard,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { elevation1, radius, size, space, useTheme } from "~/lib/theme";
import { AppText } from "./AppText";
import { BusyContext } from "./busy";
import { SheetToast } from "./Toast";
import { coveredByKeyboard, useKeyboardTop } from "./use-keyboard";

/** How far the sheet is dragged down before it closes. */
const CLOSE_DRAG = 80;
/** On a wide window the sheet stays at form width, centred (DESIGN §8.15). */
const SHEET_MAX = 560;

interface SheetProps {
  title: string;
  onClose: () => void;
  /** The form's primary button: stays in view under the scrolling fields, above the keyboard. */
  footer?: ReactNode;
  /** Its form is being saved: the fields and Back, swipe and backdrop wait for the answer. */
  busy?: boolean;
  /** False when the children scroll themselves, e.g. a long list (a FlatList). */
  scrolls?: boolean;
  children: ReactNode;
}

/**
 * Bottom sheet (DESIGN §8.15). The platform's modal keeps focus inside it and
 * Android Back closes it. It closes on swipe down or a backdrop tap: `onClose`
 * decides, so a form with unsaved changes can ask first.
 */
export function Sheet({ open, ...props }: SheetProps & { open: boolean }) {
  return (
    <Modal
      visible={open}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        if (!props.busy) props.onClose();
      }}
    >
      <SheetBody {...props} />
    </Modal>
  );
}

/** Mounted only while the sheet is open, so closed sheets don't follow the keyboard. */
function SheetBody({ title, onClose, footer, busy = false, scrolls = true, children }: SheetProps) {
  // A field that can't be edited any more doesn't close the keyboard by itself.
  useEffect(() => {
    if (busy) Keyboard.dismiss();
  }, [busy]);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  const covered = coveredByKeyboard(height, useKeyboardTop());
  const drag = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > space[2] && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderRelease: (_, g) => {
          if (g.dy > CLOSE_DRAG && !busy) onClose();
        },
      }),
    [busy, onClose],
  );

  return (
    <View style={styles.root} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      <Pressable
        accessibilityLabel="Close"
        accessibilityRole="button"
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
        onPress={onClose}
      />
      <View pointerEvents="box-none" style={[styles.room, { marginBottom: covered }]}>
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              // The keyboard already covers the navigation bar's space.
              paddingBottom: covered > 0 ? space[3] : insets.bottom + space[4],
            },
            elevation1(colors),
          ]}
        >
          <View {...drag.panHandlers} style={styles.top}>
            <View style={[styles.handle, { backgroundColor: colors.lineStrong }]} />
            <AppText variant="title" strong accessibilityRole="header">
              {title}
            </AppText>
          </View>
          {scrolls ? (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.body}
              bounces={false}
            >
              <BusyContext value={busy}>{children}</BusyContext>
            </ScrollView>
          ) : (
            <BusyContext value={busy}>{children}</BusyContext>
          )}
          {footer ? (
            <View style={[styles.footer, { borderTopColor: colors.line }]}>
              <BusyContext value={busy}>{footer}</BusyContext>
            </View>
          ) : null}
          <SheetToast />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  room: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    alignSelf: "center",
    width: "100%",
    maxWidth: SHEET_MAX,
    maxHeight: "90%",
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  top: {
    paddingHorizontal: space[4],
    paddingTop: space[2],
    paddingBottom: space[3],
    gap: space[3],
  },
  handle: {
    alignSelf: "center",
    width: size.handleW,
    height: size.handleH,
    borderRadius: radius.full,
  },
  body: { paddingHorizontal: space[4], paddingBottom: space[1], gap: space[4] },
  footer: {
    marginTop: space[3],
    paddingTop: space[3],
    paddingHorizontal: space[4],
    gap: space[2],
    borderTopWidth: size.border,
  },
});

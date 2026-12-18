import { useMemo, type ReactNode } from "react";
import { Modal, PanResponder, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { elevation1, radius, size, space, useTheme } from "~/lib/theme";
import { AppText } from "./AppText";

/** How far the sheet is dragged down before it closes. */
const CLOSE_DRAG = 80;

/**
 * Bottom sheet (DESIGN §8.15). The platform's modal keeps focus inside it and
 * Android Back closes it. It closes on swipe down or a backdrop tap: `onClose`
 * decides, so a form with unsaved changes can ask first.
 */
export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const drag = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > space[2] && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderRelease: (_, g) => {
          if (g.dy > CLOSE_DRAG) onClose();
        },
      }),
    [onClose],
  );

  return (
    <Modal
      visible={open}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <Pressable
          accessibilityLabel="Close"
          accessibilityRole="button"
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
          onPress={onClose}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, paddingBottom: insets.bottom + space[4] },
            elevation1(colors),
          ]}
        >
          <View {...drag.panHandlers} style={styles.top}>
            <View style={[styles.handle, { backgroundColor: colors.lineStrong }]} />
            <AppText variant="title" strong accessibilityRole="header">
              {title}
            </AppText>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.body}
            bounces={false}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  sheet: {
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
  body: { paddingHorizontal: space[4], gap: space[4] },
});

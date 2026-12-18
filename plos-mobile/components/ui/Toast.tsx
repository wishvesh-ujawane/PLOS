import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { elevation1, radius, size, space, toastMs, useTheme } from "~/lib/theme";
import { AppText } from "./AppText";
import { Button } from "./Button";

/**
 * Toast (DESIGN §8.14): bottom centre, above the tab bar, one line and an
 * optional action. Confirms what happened in the background, and offers undo.
 * Never used for errors that need attention. Announced politely.
 */
export interface ToastAction {
  label: string;
  onPress: () => void;
}

interface ToastItem {
  id: number;
  message: string;
  action?: ToastAction | undefined;
}

type Show = (message: string, action?: ToastAction) => void;

const ToastContext = createContext<Show | null>(null);

export function useToast(): Show {
  const show = useContext(ToastContext);
  if (!show) throw new Error("useToast is used outside ToastProvider.");
  return show;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const show = useCallback<Show>((message, action) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message, action }));
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(
      () => setToast((current) => (current?.id === toast.id ? null : current)),
      toast.action ? toastMs.withAction : toastMs.plain,
    );
    return () => clearTimeout(timer);
  }, [toast]);

  const value = useMemo(() => show, [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast ? <ToastView key={toast.id} toast={toast} onDone={() => setToast(null)} /> : null}
    </ToastContext.Provider>
  );
}

function ToastView({ toast, onDone }: { toast: ToastItem; onDone: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="box-none"
      style={[styles.layer, { bottom: insets.bottom + size.barH + space[3] }]}
    >
      <View
        accessibilityLiveRegion="polite"
        style={[
          styles.toast,
          { backgroundColor: colors.surface, borderColor: colors.line },
          elevation1(colors),
        ]}
      >
        <AppText numberOfLines={1} style={styles.message}>
          {toast.message}
        </AppText>
        {toast.action ? (
          <Button
            label={toast.action.label}
            variant="ghost"
            onPress={() => {
              toast.action?.onPress();
              onDone();
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute", left: space[4], right: space[4], alignItems: "center" },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.controlH,
    maxWidth: "100%",
    paddingLeft: space[4],
    paddingRight: space[1],
    borderWidth: size.border,
    borderRadius: radius.md,
  },
  message: { flexShrink: 1, paddingVertical: space[2], paddingRight: space[3] },
});

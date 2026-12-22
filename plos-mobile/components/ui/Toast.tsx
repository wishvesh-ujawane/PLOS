import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { elevation1, radius, size, space, toastMs, useTheme } from "~/lib/theme";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { coveredByKeyboard, useKeyboardTop } from "./use-keyboard";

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

/** Shows a toast; the returned function hides it early, if it's still the one showing. */
type Show = (message: string, action?: ToastAction) => () => void;

interface ToastStage {
  toast: ToastItem | null;
  done: () => void;
  /** Open sheets, the top one last: a sheet is a window above the app, so it shows the toast itself. */
  sheets: readonly string[];
  addSheet: (id: string) => () => void;
}

const ToastContext = createContext<Show | null>(null);
const StageContext = createContext<ToastStage | null>(null);
let nextId = 0;

export function useToast(): Show {
  const show = useContext(ToastContext);
  if (!show) throw new Error("useToast is used outside ToastProvider.");
  return show;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [sheets, setSheets] = useState<readonly string[]>([]);
  const show = useCallback<Show>((message, action) => {
    const id = ++nextId;
    setToast({ id, message, action });
    return () => setToast((current) => (current?.id === id ? null : current));
  }, []);
  const done = useCallback(() => setToast(null), []);
  const addSheet = useCallback((id: string) => {
    setSheets((open) => [...open, id]);
    return () => setSheets((open) => open.filter((other) => other !== id));
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(
      () => setToast((current) => (current?.id === toast.id ? null : current)),
      toast.action ? toastMs.withAction : toastMs.plain,
    );
    return () => clearTimeout(timer);
  }, [toast]);

  const stage = useMemo(() => ({ toast, done, sheets, addSheet }), [toast, done, sheets, addSheet]);
  return (
    <ToastContext.Provider value={show}>
      <StageContext.Provider value={stage}>
        {children}
        {toast && sheets.length === 0 ? (
          <ToastLayer>
            <ToastCard key={toast.id} toast={toast} onDone={done} />
          </ToastLayer>
        ) : null}
      </StageContext.Provider>
    </ToastContext.Provider>
  );
}

/** The toast inside the top open sheet, under its content so it never covers a button. */
export function SheetToast() {
  const id = useId();
  const stage = useContext(StageContext);
  const addSheet = stage?.addSheet;
  useEffect(() => addSheet?.(id), [addSheet, id]);
  if (!stage?.toast || stage.sheets.at(-1) !== id) return null;
  return (
    <View style={styles.inSheet}>
      <ToastCard key={stage.toast.id} toast={stage.toast} onDone={stage.done} />
    </View>
  );
}

/** Above the tab bar, or above the keyboard while it's open. */
function ToastLayer({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  const covered = coveredByKeyboard(height, useKeyboardTop());
  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.layer,
        { paddingBottom: Math.max(covered, insets.bottom + size.barH) + space[3] },
      ]}
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
    >
      {children}
    </View>
  );
}

function ToastCard({ toast, onDone }: { toast: ToastItem; onDone: () => void }) {
  const { colors } = useTheme();
  return (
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
  );
}

const styles = StyleSheet.create({
  layer: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: space[4],
    right: space[4],
    alignItems: "center",
    justifyContent: "flex-end",
  },
  inSheet: { alignItems: "center", paddingHorizontal: space[4], paddingTop: space[3] },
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

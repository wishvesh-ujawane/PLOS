import { Sparkle } from "lucide-react-native";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState, Modal, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { SwitchField } from "~/components/ui/Fields";
import { canUseBiometrics, checkBiometrics } from "~/lib/auth/biometrics";
import { LOCK_KEY, lockOnReturn } from "~/lib/auth/lock";
import { useSyncMeta } from "~/lib/sync/provider";
import { radius, size, space, useTheme } from "~/lib/theme";

interface AppLock {
  enabled: boolean;
  /** Nothing covers the app: off, or unlocked and on screen. */
  open: boolean;
  setEnabled(on: boolean): Promise<void>;
}

const AppLockContext = createContext<AppLock | null>(null);

/** False while the lock covers the app: sheets and prompts wait until it's open. */
export function useAppOpen(): boolean {
  return useContext(AppLockContext)?.open ?? false;
}

function useAppLock(): AppLock {
  const lock = useContext(AppLockContext);
  if (!lock) throw new Error("useAppLock is used outside AppLockGate.");
  return lock;
}

function LockScreen({ onUnlock }: { onUnlock?: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={[StyleSheet.absoluteFill, styles.lock, { backgroundColor: colors.bg }]}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.mark, { backgroundColor: colors.accent }]}
      >
        <Sparkle size={size.iconLg} color={colors.onAccent} fill={colors.onAccent} />
      </View>
      <AppText variant="heading" strong accessibilityRole="header">
        Unlock PLOS
      </AppText>
      {onUnlock ? <Button label="Unlock" onPress={onUnlock} /> : null}
    </View>
  );
}

/**
 * App lock (PRD FR-MOB-10, DESIGN §17.6), off by default. When on, the app
 * opens locked and locks again after 5 minutes away; nothing behind the lock
 * is visible or read out, and leaving the app covers it for the app switcher.
 */
export function AppLockGate({ children }: { children: ReactNode }) {
  const meta = useSyncMeta();
  const [enabled, setEnabledState] = useState<boolean | null>(null);
  const [locked, setLocked] = useState(true);
  const [away, setAway] = useState(false);
  const leftAt = useRef<number | null>(null);
  // The PIN fallback opens its own screen, so the app briefly leaves and returns mid-check.
  const prompting = useRef(false);

  useEffect(() => {
    let cancelled = false;
    meta.get(LOCK_KEY).then(
      (value) => {
        if (!cancelled) setEnabledState(value === "on");
      },
      // An unreadable setting counts as off, as it was before the owner turned it on.
      () => {
        if (!cancelled) setEnabledState(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [meta]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        if (lockOnReturn(leftAt.current, Date.now())) setLocked(true);
        leftAt.current = null;
        setAway(false);
      } else if (!prompting.current) {
        leftAt.current ??= Date.now();
        setAway(true);
      }
    });
    return () => sub.remove();
  }, []);

  const unlock = useCallback(() => {
    if (prompting.current) return;
    prompting.current = true;
    checkBiometrics()
      .then(
        (ok) => {
          if (ok) setLocked(false);
        },
        // The prompt couldn't open; the lock stays and Unlock can be tried again.
        () => undefined,
      )
      .finally(() => {
        prompting.current = false;
      });
  }, []);

  // Ask straight away when the app opens or comes back locked.
  useEffect(() => {
    if (enabled && locked && !away) unlock();
  }, [enabled, locked, away, unlock]);

  const hidden = Boolean(enabled) && (locked || away);
  const value = useMemo<AppLock>(
    () => ({
      enabled: enabled ?? false,
      open: !hidden,
      async setEnabled(on) {
        await meta.set(LOCK_KEY, on ? "on" : "off");
        // Turning it on follows a fingerprint or face check, so the app stays open.
        setLocked(false);
        setEnabledState(on);
      },
    }),
    [enabled, hidden, meta],
  );

  if (enabled === null) return <LockScreen />;
  return (
    <AppLockContext.Provider value={value}>
      <View
        style={styles.fill}
        accessibilityElementsHidden={hidden}
        importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
      >
        {children}
      </View>
      {/* A window of its own: it opens above any sheet left open when the app went away. */}
      <Modal
        visible={hidden}
        animationType="none"
        statusBarTranslucent
        // Back does nothing: the lock can only be opened with the check.
        onRequestClose={() => undefined}
      >
        <LockScreen {...(locked && !away ? { onUnlock: unlock } : {})} />
      </Modal>
    </AppLockContext.Provider>
  );
}

/** Settings → This phone → App lock (DESIGN §17.6). */
export function AppLockSetting() {
  const lock = useAppLock();
  const [available, setAvailable] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    canUseBiometrics().then(setAvailable, () => setAvailable(false));
  }, []);

  return (
    <SwitchField
      label="App lock"
      description={
        available === false
          ? "Set up a screen lock in Android settings first"
          : "Asks for your fingerprint or face when PLOS opens, and after 5 minutes away."
      }
      value={lock.enabled}
      disabled={busy || available !== true}
      onChange={(on) => {
        setBusy(true);
        // Turning it on asks once, so the owner knows the check works on this phone.
        (on ? checkBiometrics() : Promise.resolve(true))
          .then((ok) => (ok ? lock.setEnabled(on) : undefined))
          .catch(() => undefined)
          .finally(() => setBusy(false));
      }}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  lock: { alignItems: "center", justifyContent: "center", gap: space[4], padding: space[5] },
  mark: {
    width: size.mark * 2,
    height: size.mark * 2,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
});

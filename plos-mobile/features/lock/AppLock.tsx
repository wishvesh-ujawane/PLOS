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
import { Alert, AppState, Linking, Modal, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { SwitchField } from "~/components/ui/Fields";
import { Notice } from "~/components/ui/Notice";
import { signOut } from "~/features/auth/use-auth";
import { signOutWarning } from "~/features/sync/summary";
import { canUseBiometrics, checkOwner } from "~/lib/auth/biometrics";
import { LOCK_KEY, lockOnReturn } from "~/lib/auth/lock";
import { useSyncMeta, useSyncStatus } from "~/lib/sync/provider";
import { refreshWidgetPrivacy } from "~/lib/widget/refresh";
import { showsTitles, WIDGET_TITLES_KEY } from "~/lib/widget/privacy";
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

/**
 * What covers the app. When the phone has no screen lock any more, nothing can
 * open it, so it says why and offers the two ways on: set one up, or sign out.
 */
function LockScreen({
  onUnlock,
  noScreenLock = false,
}: {
  onUnlock?: () => void;
  noScreenLock?: boolean;
}) {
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
      {onUnlock && noScreenLock ? (
        <View style={styles.stuck}>
          <Notice tone="attention">
            This phone has no screen lock any more, so PLOS can&apos;t check that it&apos;s you. Set
            one up in Android settings, then unlock. Or sign out and sign in again.
          </Notice>
          <Button label="Unlock" fill onPress={onUnlock} />
          <Button
            label="Open Android settings"
            variant="secondary"
            fill
            onPress={() =>
              void Linking.sendIntent("android.settings.SECURITY_SETTINGS").catch(() =>
                Linking.openSettings(),
              )
            }
          />
          <SignOutButton />
        </View>
      ) : onUnlock ? (
        <Button label="Unlock" onPress={onUnlock} />
      ) : null}
    </View>
  );
}

/** Signing out from the lock: always confirmed, because it erases this phone's copy. */
function SignOutButton() {
  const { waiting } = useSyncStatus();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const leave = () => {
    setBusy(true);
    setFailed(false);
    signOut().catch(() => {
      setFailed(true);
      setBusy(false);
    });
  };
  return (
    <>
      {failed ? <Notice tone="danger">Couldn&apos;t sign out. Try again.</Notice> : null}
      <Button
        label="Sign out"
        variant="destructive-ghost"
        fill
        loading={busy}
        onPress={() =>
          Alert.alert(
            "Sign out?",
            signOutWarning(waiting) ?? "This phone's copy is erased. Your data stays in PLOS.",
            [
              { text: "Stay signed in", style: "cancel" },
              { text: "Sign out", style: "destructive", onPress: leave },
            ],
          )
        }
      />
    </>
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
  const [noScreenLock, setNoScreenLock] = useState(false);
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
    checkOwner("Unlock PLOS")
      .then(
        (result) => {
          setNoScreenLock(result === "noScreenLock");
          if (result === "passed") setLocked(false);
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
        // Changing it follows a check that it's the owner, so the app stays open.
        setLocked(false);
        setEnabledState(on);
        // Until the owner chooses, the widget hides titles while the lock is on.
        void refreshWidgetPrivacy().catch(() => undefined);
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
        <LockScreen
          {...(locked && !away ? { onUnlock: unlock } : {})}
          noScreenLock={noScreenLock}
        />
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
        available === false && !lock.enabled
          ? "Set up a screen lock in Android settings first"
          : "Asks for your fingerprint or face when PLOS opens, and after 5 minutes away."
      }
      value={lock.enabled}
      // It can always be turned off, also when the fingerprints were removed later.
      disabled={busy || (!lock.enabled && available !== true)}
      onChange={(on) => {
        setBusy(true);
        // On: so the owner knows the check works on this phone. Off: so only the owner can.
        // Without any screen lock there's nothing to check with, and nothing left to protect.
        checkOwner(on ? "Turn on App lock" : "Turn off App lock")
          .then((result) =>
            result === "passed" || (!on && result === "noScreenLock")
              ? lock.setEnabled(on)
              : undefined,
          )
          .catch(() => undefined)
          .finally(() => setBusy(false));
      }}
    />
  );
}

/**
 * Settings → This phone: whether the home-screen widget shows titles. Until the
 * owner chooses, they're hidden while App lock is on (lib/widget/privacy.ts).
 */
export function WidgetTitlesSetting() {
  const lock = useAppLock();
  const meta = useSyncMeta();
  const [shown, setShown] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    showsTitles(meta).then(
      (value) => {
        if (!cancelled) setShown(value);
      },
      // An unreadable setting shows the switch off and leaves the widget as it is.
      () => {
        if (!cancelled) setShown(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [meta, lock.enabled]);

  return (
    <>
      <SwitchField
        label="Show titles on the home-screen widget"
        description="Anyone near your phone can read the widget."
        value={shown ?? false}
        disabled={shown === null}
        onChange={(on) => {
          setFailed(false);
          setShown(on);
          meta
            .set(WIDGET_TITLES_KEY, on ? "show" : "hide")
            .then(() => refreshWidgetPrivacy())
            .catch(() => {
              setShown(!on);
              setFailed(true);
            });
        }}
      />
      {failed ? (
        <Notice tone="danger">Couldn&apos;t save that on this phone. Try again.</Notice>
      ) : null}
    </>
  );
}
const styles = StyleSheet.create({
  fill: { flex: 1 },
  lock: { alignItems: "center", justifyContent: "center", gap: space[4], padding: space[5] },
  stuck: { width: "100%", maxWidth: size.authCardMax, gap: space[3] },
  mark: {
    width: size.mark * 2,
    height: size.mark * 2,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
});

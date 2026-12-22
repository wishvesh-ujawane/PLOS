"use client";

import * as React from "react";
import { PageBanner } from "@/components/ui/notice";
import { SESSION_ENDED_TEXT, SignInAgainLink } from "@/components/ui/session-notice";
import { isSessionEnded, subscribeSession } from "@/lib/query";
// Loaded with the providers of every page, so its Back handler comes before the router's.
import "./leave-guard";

/**
 * Page banners (DESIGN §8.13, §10.3): at most one at a time, by priority
 * Offline > Session > AI paused > Stale data. Offline is detected here; the
 * QueryClient reports an ended session; modules report AI and stale data.
 */
export type BannerKind = "offline" | "session" | "ai" | "stale";
const PRIORITY: BannerKind[] = ["offline", "session", "ai", "stale"];

interface BannerState {
  kind: BannerKind;
  message?: string;
}

interface BannerContextValue {
  show: (kind: BannerKind, message?: string) => void;
  hide: (kind: BannerKind) => void;
  active: BannerState | null;
}

const BannerContext = React.createContext<BannerContextValue | null>(null);

export function useBanners(): BannerContextValue {
  const ctx = React.useContext(BannerContext);
  if (!ctx) throw new Error("useBanners must be used inside BannerProvider");
  return ctx;
}

export function BannerProvider({ children }: { children: React.ReactNode }) {
  const [banners, setBanners] = React.useState<Partial<Record<BannerKind, string | true>>>({});
  const dismissedAi = React.useRef(false);

  const show = React.useCallback((kind: BannerKind, message?: string) => {
    // The AI banner appears once per session; it stays dismissed (DESIGN §10.3).
    if (kind === "ai" && dismissedAi.current) return;
    setBanners((cur) =>
      cur[kind] === (message ?? true) ? cur : { ...cur, [kind]: message ?? true },
    );
  }, []);
  const hide = React.useCallback((kind: BannerKind) => {
    if (kind === "ai") dismissedAi.current = true;
    setBanners((cur) => {
      if (!(kind in cur)) return cur;
      const next = { ...cur };
      delete next[kind];
      return next;
    });
  }, []);

  React.useEffect(() => {
    const update = () => (navigator.onLine ? hide("offline") : show("offline"));
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, [show, hide]);

  // The first request that works after signing in again clears the banner.
  React.useEffect(
    () => subscribeSession(() => (isSessionEnded() ? show("session") : hide("session"))),
    [show, hide],
  );

  const kind = PRIORITY.find((k) => banners[k] !== undefined);
  const value = React.useMemo<BannerContextValue>(
    () => ({
      show,
      hide,
      active: kind
        ? {
            kind,
            message: typeof banners[kind] === "string" ? (banners[kind] as string) : undefined,
          }
        : null,
    }),
    [show, hide, kind, banners],
  );
  return <BannerContext.Provider value={value}>{children}</BannerContext.Provider>;
}

/** Renders the active banner below the top bar. */
export function PageBanners() {
  const { active, hide } = useBanners();
  if (!active) return null;
  switch (active.kind) {
    case "offline":
      return (
        <PageBanner tone="attention">You&apos;re offline. Changes can&apos;t be saved.</PageBanner>
      );
    case "session":
      return (
        <PageBanner tone="attention" action={<SignInAgainLink />}>
          {SESSION_ENDED_TEXT}
        </PageBanner>
      );
    case "ai":
      return (
        <PageBanner onDismiss={() => hide("ai")}>
          {active.message ?? "AI is paused. Showing rule-based suggestions."}
        </PageBanner>
      );
    case "stale":
      return (
        <PageBanner onDismiss={() => hide("stale")}>
          {active.message ?? "Some data is out of date."}
        </PageBanner>
      );
  }
}

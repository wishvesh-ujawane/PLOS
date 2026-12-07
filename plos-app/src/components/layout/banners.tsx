"use client";

import * as React from "react";
import Link from "next/link";
import { PageBanner } from "@/components/ui/notice";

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
    case "session": {
      const back =
        typeof window === "undefined"
          ? "/"
          : `${window.location.pathname}${window.location.search}`;
      return (
        <PageBanner
          tone="attention"
          action={
            <Link
              href={`/login?reason=expired&callbackUrl=${encodeURIComponent(back)}`}
              className="shrink-0 font-semibold text-ink underline underline-offset-4"
            >
              Sign in again
            </Link>
          }
        >
          Your session ended. Sign in again to save changes.
        </PageBanner>
      );
    }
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

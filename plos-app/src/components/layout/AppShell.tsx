"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useAppStore } from "@/store/useAppStore";
import { DESKTOP_UP, TABLET_UP, useMediaQuery } from "@/lib/use-media-query";
import { PageBanners } from "./banners";
import { MobileTabBar } from "./MobileNav";
import { Sidebar } from "./Sidebar";
import { createShortcutHandler } from "./shortcuts";
import { MobileAppBar, TopBar } from "./TopBar";
import { TopLoader } from "./TopLoader";
import { useDayRollover } from "./use-today";

// The palette (and cmdk) loads on first open, not with every page.
const CommandPalette = dynamic(() => import("./CommandPalette").then((m) => m.CommandPalette), {
  ssr: false,
});

/**
 * App shell (DESIGN §7, §12, §13): skip link, sidebar or tab bar, top bar,
 * one page banner, `main` landmark, palette, global shortcuts, and focus on
 * the page's h1 after navigation.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const tabletUp = useMediaQuery(TABLET_UP);
  const desktopUp = useMediaQuery(DESKTOP_UP);
  const mainRef = React.useRef<HTMLElement>(null);
  const firstRender = React.useRef(true);
  useDayRollover();

  // Global shortcuts; the handler reads current state through the store setters' closure.
  const paletteOpen = useAppStore((s) => s.paletteOpen);
  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen);
  const setCaptureOpen = useAppStore((s) => s.setCaptureOpen);
  const shortcutsEnabled = useAppStore((s) => s.shortcutsEnabled);
  const [paletteUsed, setPaletteUsed] = React.useState(false);
  if (paletteOpen && !paletteUsed) setPaletteUsed(true);
  const live = React.useRef({ paletteOpen, shortcutsEnabled });
  React.useEffect(() => {
    live.current = { paletteOpen, shortcutsEnabled };
  }, [paletteOpen, shortcutsEnabled]);

  React.useEffect(() => {
    const handler = createShortcutHandler({
      isEnabled: () => live.current.shortcutsEnabled,
      isLayerOpen: () =>
        live.current.paletteOpen ||
        document.querySelector('[role="dialog"],[role="alertdialog"]') !== null,
      togglePalette: () => setPaletteOpen(!live.current.paletteOpen),
      capture: () => setCaptureOpen(true),
      go: (href) => router.push(href),
    });
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [router, setPaletteOpen, setCaptureOpen]);

  // DESIGN §11.3: after a route change, focus moves to the page's h1. Streamed pages
  // (loading.tsx) show their heading a moment later, so wait for it, unless the
  // person has already moved focus elsewhere.
  React.useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const main = mainRef.current;
    if (!main) return;
    // A link to one item (`#id`) that already has the focus keeps it.
    const focused = document.activeElement;
    if (focused?.id && window.location.hash === `#${focused.id}`) return;
    const focusHeading = () => {
      const heading = main.querySelector<HTMLElement>("h1");
      if (!heading) return false;
      heading.tabIndex = -1;
      heading.focus({ preventScroll: false });
      return true;
    };
    if (focusHeading()) return;
    main.focus();
    const observer = new MutationObserver(() => {
      if (document.activeElement !== main || focusHeading()) observer.disconnect();
    });
    observer.observe(main, { childList: true, subtree: true });
    const stop = window.setTimeout(() => observer.disconnect(), 10_000);
    return () => {
      observer.disconnect();
      window.clearTimeout(stop);
    };
  }, [pathname]);

  return (
    <div className="flex min-h-dvh bg-bg">
      <a
        href="#main"
        className="sr-only z-60 rounded-md bg-surface px-4 py-2 font-semibold text-ink shadow-float focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to content
      </a>
      <TopLoader />
      <Sidebar expandedOnDesktop={desktopUp} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar showCapture={tabletUp} />
        <MobileAppBar />
        <PageBanners />
        <main
          id="main"
          ref={mainRef}
          tabIndex={-1}
          className="flex-1 px-3 pb-[calc(88px+env(safe-area-inset-bottom))] pt-5 outline-none tablet:px-6 tablet:pb-12 desktop:px-8 desktop:pt-8"
        >
          <div key={pathname} className="animate-[plos-fade-in_300ms_var(--ease-enter)]">
            {children}
          </div>
        </main>
      </div>
      {tabletUp ? null : <MobileTabBar />}
      {paletteUsed ? <CommandPalette /> : null}
    </div>
  );
}

"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useAppStore } from "@/store/useAppStore";
import { DESKTOP_UP, TABLET_UP, useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import { PageBanners } from "./banners";
import { leavePage } from "./leave-guard";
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
 * A two-pane page (DESIGN §8.30) fills the space under the top bar and scrolls inside its
 * panes; every other page scrolls as a whole.
 */
const splitShell =
  "tablet:has-[[data-split=tablet]]:h-dvh desktop:has-[[data-split=desktop]]:h-dvh";
const splitMain =
  "tablet:has-[[data-split=tablet]]:min-h-0 tablet:has-[[data-split=tablet]]:p-0 desktop:has-[[data-split=desktop]]:min-h-0 desktop:has-[[data-split=desktop]]:p-0";
const splitPage =
  "tablet:has-[[data-split=tablet]]:h-full desktop:has-[[data-split=desktop]]:h-full";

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
  // An open capture box stays where it is until it closes: turning a phone would otherwise
  // put an empty one in its place, and lose what was typed and chosen.
  const captureOpen = useAppStore((s) => s.captureOpen);
  const [openedWide, setOpenedWide] = React.useState(tabletUp);
  if (!captureOpen && openedWide !== tabletUp) setOpenedWide(tabletUp);
  const captureWide = captureOpen ? openedWide : tabletUp;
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
      go: (href) => leavePage(() => router.push(href), href),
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
    <div className={cn("flex min-h-dvh bg-bg", splitShell)}>
      <a
        href="#main"
        className="sr-only z-60 rounded-md bg-surface px-4 py-2 font-semibold text-ink shadow-float focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to content
      </a>
      <TopLoader />
      <Sidebar expandedOnDesktop={desktopUp} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar showCapture={captureWide} />
        <MobileAppBar />
        <PageBanners />
        <main
          id="main"
          ref={mainRef}
          tabIndex={-1}
          className={cn(
            "flex-1 px-3 pb-[calc(88px+env(safe-area-inset-bottom))] pt-5 outline-none tablet:px-6 tablet:pb-12 desktop:px-8 desktop:pt-8",
            splitMain,
          )}
        >
          <div
            key={pathname}
            className={cn("animate-[plos-fade-in_300ms_var(--ease-enter)]", splitPage)}
          >
            {children}
          </div>
        </main>
      </div>
      {!tabletUp || !captureWide ? <MobileTabBar holdsCapture={!captureWide} /> : null}
      {paletteUsed ? <CommandPalette /> : null}
    </div>
  );
}

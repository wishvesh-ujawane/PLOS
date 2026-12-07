"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/menu";
import { useAppStore } from "@/store/useAppStore";
import { CaptureForm } from "./CaptureForm";
import { parentFor, titleFor } from "./nav";

/**
 * Top bar (DESIGN §7.2, tablet and up): 56 px, sticky. Section title on the
 * left (pages keep their own h1 until rebuilt); search/palette trigger and
 * Capture on the right. Approvals joins in Phase 10.
 */
export function TopBar({ showCapture }: { showCapture: boolean }) {
  const pathname = usePathname();
  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen);
  const captureOpen = useAppStore((s) => s.captureOpen);
  const setCaptureOpen = useAppStore((s) => s.setCaptureOpen);

  return (
    <header className="sticky top-0 z-10 hidden h-14 shrink-0 items-center gap-3 border-b border-line bg-bg/95 px-4 backdrop-blur-sm tablet:flex desktop:px-6">
      <p className="min-w-0 flex-1 truncate text-heading font-semibold text-ink">
        {titleFor(pathname)}
      </p>
      <Button
        variant="secondary"
        onClick={() => setPaletteOpen(true)}
        className="w-56 justify-start font-normal text-ink-muted desktop:w-64"
        aria-keyshortcuts="Control+K Meta+K"
      >
        <Search aria-hidden="true" />
        <span className="flex-1 text-left">Search or jump…</span>
        <kbd className="rounded-sm border border-line px-1.5 text-eyebrow text-ink-muted">
          Ctrl K
        </kbd>
      </Button>
      {showCapture ? (
        <Popover open={captureOpen} onOpenChange={setCaptureOpen}>
          <PopoverTrigger asChild>
            <Button variant="secondary" aria-keyshortcuts="C">
              <Plus aria-hidden="true" />
              Capture
            </Button>
          </PopoverTrigger>
          <PopoverContent aria-label="Capture" className="w-[360px]">
            <CaptureForm onDone={() => setCaptureOpen(false)} />
          </PopoverContent>
        </Popover>
      ) : null}
    </header>
  );
}

/** Mobile app bar (DESIGN §7.3): 48 px, back arrow on detail pages, title cut off with "…". */
export function MobileAppBar() {
  const pathname = usePathname();
  const parent = parentFor(pathname);
  return (
    <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-1 border-b border-line bg-bg/95 px-1 pt-[env(safe-area-inset-top)] backdrop-blur-sm tablet:hidden">
      {parent ? (
        <Link
          href={parent.href}
          aria-label={`Back to ${parent.label}`}
          className="grid size-11 place-items-center rounded-md text-ink hover:bg-surface-sunken"
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
        </Link>
      ) : (
        <span className="w-2" />
      )}
      <p className="min-w-0 flex-1 truncate text-subheading font-semibold text-ink">
        {titleFor(pathname)}
      </p>
    </header>
  );
}

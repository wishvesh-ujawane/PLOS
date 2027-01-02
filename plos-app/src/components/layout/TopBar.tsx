"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight, LayoutGrid, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DiscardDialog } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/menu";
import { useDiscardGuard } from "@/components/ui/use-unsaved-guard";
import { useAppStore } from "@/store/useAppStore";
import { BrandMark } from "./BrandMark";
import { CaptureForm } from "./CaptureForm";
import { parentFor, titleFor } from "./nav";
import { useNavGroups } from "./use-nav-groups";

/**
 * Top bar (DESIGN §7.2, tablet and up): 64 px, sticky. "Workspace › section"
 * on the left; the search/palette field and the primary Capture on the right.
 */
export function TopBar({ showCapture }: { showCapture: boolean }) {
  const pathname = usePathname();
  const groups = useNavGroups();
  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen);
  const captureOpen = useAppStore((s) => s.captureOpen);
  const setCaptureOpen = useAppStore((s) => s.setCaptureOpen);
  // A stray click outside must not throw away what was typed, pasted or chosen.
  const [held, setHeld] = React.useState({ dirty: false, files: false });
  // Closing with a file that isn't uploaded yet asks first, as do Back and links.
  const guard = useDiscardGuard({
    open: captureOpen,
    dirty: held.files,
    onOpenChange: (open) => {
      setHeld({ dirty: false, files: false });
      setCaptureOpen(open);
    },
  });

  return (
    <header className="sticky top-0 z-10 hidden h-16 shrink-0 items-center gap-3 border-b border-line bg-bg/85 px-4 backdrop-blur-md tablet:flex desktop:px-8">
      <p className="flex min-w-0 flex-1 items-center gap-2 text-body text-ink-muted">
        <LayoutGrid aria-hidden="true" className="size-4 shrink-0" />
        <span>Workspace</span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
        <span
          key={pathname}
          className="truncate font-semibold text-ink animate-[plos-fade-in_300ms_var(--ease-enter)]"
        >
          {titleFor(pathname, groups)}
        </span>
      </p>
      <Button
        variant="secondary"
        onClick={() => setPaletteOpen(true)}
        className="w-56 justify-start bg-transparent font-normal text-ink-muted desktop:w-72"
        aria-keyshortcuts="Control+K Meta+K"
      >
        <Search aria-hidden="true" />
        <span className="flex-1 text-left">Search or jump…</span>
        <kbd className="rounded-sm bg-surface-sunken px-1.5 py-0.5 text-eyebrow text-ink-muted">
          Ctrl K
        </kbd>
      </Button>
      {showCapture ? (
        <Popover open={captureOpen} onOpenChange={guard.requestChange}>
          <PopoverTrigger asChild>
            <Button aria-keyshortcuts="C">
              <Plus aria-hidden="true" />
              Capture
            </Button>
          </PopoverTrigger>
          <PopoverContent
            aria-label="Capture"
            className="max-h-[var(--radix-popover-content-available-height)] w-[360px] overflow-y-auto"
            onInteractOutside={(e) => {
              if (held.dirty) e.preventDefault();
            }}
          >
            <CaptureForm
              onDone={() => setCaptureOpen(false)}
              onDirtyChange={(dirty, files) => setHeld({ dirty, files })}
            />
          </PopoverContent>
        </Popover>
      ) : null}
      <DiscardDialog
        open={guard.question.open}
        onOpenChange={(open) => !open && guard.question.keep()}
        onDiscard={guard.question.discard}
      />
    </header>
  );
}

/**
 * Mobile app bar (DESIGN §7.3): 56 px; the PLOS mark (or a back arrow on
 * detail pages), the title cut off with "…", and search.
 */
export function MobileAppBar() {
  const pathname = usePathname();
  const groups = useNavGroups();
  const parent = parentFor(pathname);
  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen);
  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-bg/85 px-2 pt-[env(safe-area-inset-top)] backdrop-blur-md tablet:hidden">
      {parent ? (
        <Link
          href={parent.href}
          aria-label={`Back to ${parent.label}`}
          className="grid size-11 place-items-center rounded-md text-ink hover:bg-surface-sunken"
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
        </Link>
      ) : (
        <Link href="/board" aria-label="PLOS Board" className="group/brand px-1">
          <BrandMark className="size-8" />
        </Link>
      )}
      <p className="min-w-0 flex-1 truncate text-subheading font-semibold text-ink">
        {titleFor(pathname, groups)}
      </p>
      <Button
        variant="secondary"
        size="icon"
        aria-label="Search or jump"
        onClick={() => setPaletteOpen(true)}
      >
        <Search aria-hidden="true" />
      </Button>
    </header>
  );
}

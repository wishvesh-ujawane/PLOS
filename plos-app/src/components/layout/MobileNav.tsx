"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CheckSquare, Menu as MenuIcon, MessageSquare, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet } from "@/components/ui/sheet";
import { useAppStore } from "@/store/useAppStore";
import { CaptureForm } from "./CaptureForm";
import { CountBadge } from "@/components/ui/badge";
import { useApprovalCount } from "@/features/approvals/use-approvals";
import { BOARD, PILLARS_GROUP, SETTINGS, hiddenSuffix, isActive, type NavItem } from "./nav";
import { useNavGroups } from "./use-nav-groups";

/**
 * Mobile navigation (DESIGN §7.3): bottom tab bar Board · Today · Capture ·
 * Chat · More (56 px + safe area). Capture is the centre `accent` circle; More
 * opens a sheet with every destination, the pillars in two columns. The bar hides while the on-screen
 * keyboard is open.
 */
function useKeyboardOpen(): boolean {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => setOpen(viewport.height < window.innerHeight * 0.75);
    viewport.addEventListener("resize", update);
    return () => viewport.removeEventListener("resize", update);
  }, []);
  return open;
}

const TODAY: NavItem = { href: "/tasks", label: "Today", icon: CheckSquare };
const CHAT: NavItem = { href: "/chat", label: "Chat", icon: MessageSquare };

function TabLink({ item }: { item: NavItem }) {
  const pathname = usePathname();
  const active = isActive(item, pathname);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "m-1 flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-md text-eyebrow font-semibold transition-colors duration-200",
        active ? "bg-accent-soft text-accent" : "text-ink-muted",
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn("size-5", active && "animate-[plos-check-pop_360ms_var(--ease-spring)]")}
      />
      {item.label}
    </Link>
  );
}

/** `holdsCapture`: whether the capture sheet is this bar's, or the top bar's popover. */
export function MobileTabBar({ holdsCapture }: { holdsCapture: boolean }) {
  const keyboardOpen = useKeyboardOpen();
  const captureOpen = useAppStore((s) => s.captureOpen);
  const setCaptureOpen = useAppStore((s) => s.setCaptureOpen);
  const moreOpen = useAppStore((s) => s.moreOpen);
  const setMoreOpen = useAppStore((s) => s.setMoreOpen);
  const pathname = usePathname();
  const groups = useNavGroups();
  const [captureDirty, setCaptureDirty] = React.useState(false);

  React.useEffect(() => {
    setMoreOpen(false);
  }, [pathname, setMoreOpen]);

  return (
    <>
      <nav
        aria-label="Main navigation"
        className={cn(
          "fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface-nav/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md tablet:hidden",
          keyboardOpen && "hidden",
        )}
      >
        <ul className="flex items-stretch">
          <li className="flex flex-1">
            <TabLink item={BOARD} />
          </li>
          <li className="flex flex-1">
            <TabLink item={TODAY} />
          </li>
          <li className="flex flex-1 items-center justify-center">
            <button
              type="button"
              onClick={() => setCaptureOpen(true)}
              aria-label="Capture"
              className="z-20 grid size-12 place-items-center rounded-full bg-accent text-on-accent shadow-[0_6px_20px_-6px_var(--accent)] transition-transform duration-200 active:scale-90"
            >
              <Plus aria-hidden="true" className="size-6" />
            </button>
          </li>
          <li className="flex flex-1">
            <TabLink item={CHAT} />
          </li>
          <li className="flex flex-1">
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-haspopup="dialog"
              className="m-1 flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-md text-eyebrow font-semibold text-ink-muted"
            >
              <MenuIcon aria-hidden="true" className="size-5" />
              More
            </button>
          </li>
        </ul>
      </nav>
      <Sheet open={moreOpen} onOpenChange={setMoreOpen} title="More">
        <nav aria-label="All destinations" className="space-y-4">
          {groups.map((group, index) => (
            <div key={group.label ?? "home"}>
              {group.label ? (
                <p
                  id={`more-group-${index}`}
                  className="mb-1 text-eyebrow font-semibold uppercase text-ink-muted"
                >
                  {group.label}
                </p>
              ) : null}
              <ul
                aria-labelledby={group.label ? `more-group-${index}` : undefined}
                className={
                  group.label === PILLARS_GROUP
                    ? "grid grid-flow-col grid-cols-2 grid-rows-4 gap-x-2"
                    : undefined
                }
              >
                {group.items.map((item) => (
                  <MoreLink key={item.href} item={item} />
                ))}
              </ul>
            </div>
          ))}
          <ul className="border-t border-line pt-2">
            <MoreLink item={SETTINGS} />
          </ul>
        </nav>
      </Sheet>
      <Sheet
        open={captureOpen && holdsCapture}
        onOpenChange={(open) => {
          // A closed box keeps no text, so it has nothing left to ask about.
          setCaptureDirty(false);
          setCaptureOpen(open);
        }}
        title="Capture"
        dirty={captureDirty}
      >
        <CaptureForm onDone={() => setCaptureOpen(false)} onDirtyChange={setCaptureDirty} />
      </Sheet>
    </>
  );
}

function MoreBadge() {
  return <CountBadge count={useApprovalCount()} label="waiting" />;
}

function MoreLink({ item }: { item: NavItem }) {
  const pathname = usePathname();
  const active = isActive(item, pathname);
  const Icon = item.icon;
  return (
    <li>
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex min-h-11 items-center gap-3 rounded-md px-2 text-body",
          active ? "bg-accent-soft font-semibold text-accent" : "text-ink hover:bg-surface-sunken",
        )}
      >
        <Icon aria-hidden="true" className="size-5 shrink-0" />
        <span className="min-w-0 flex-1 truncate">
          {item.label}
          <span className="sr-only">{hiddenSuffix(item)}</span>
        </span>
        {item.badge === "approvals" ? <MoreBadge /> : null}
      </Link>
    </li>
  );
}

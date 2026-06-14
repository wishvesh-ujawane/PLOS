"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import {
  LayoutDashboard,
  FolderKanban,
  CheckSquare,
  Repeat,
  Target,
  GraduationCap,
  BookText,
  ClipboardCheck,
  HeartPulse,
  Wallet,
  Users,
  Lightbulb,
  MessageSquare,
  Settings,
  CalendarDays,
  Bookmark,
  X,
} from "lucide-react";

type Item = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  accent?: string;
};
type Group = { label: string; items: Item[] };

const groups: Group[] = [
  {
    label: "Overview",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/planning", label: "Daily Planning", icon: CalendarDays },
      { href: "/chat", label: "PLOS Chat", icon: MessageSquare },
      { href: "/backlog", label: "Backlog", icon: Bookmark },
    ],
  },
  {
    label: "Do",
    items: [
      { href: "/projects", label: "Projects", icon: FolderKanban, accent: "bg-plos-work" },
      { href: "/tasks", label: "Tasks", icon: CheckSquare, accent: "bg-plos-work" },
      { href: "/ideas", label: "Ideas", icon: Lightbulb, accent: "bg-plos-ideas" },
    ],
  },
  {
    label: "Grow",
    items: [
      { href: "/goals", label: "Goals", icon: Target, accent: "bg-plos-career" },
      { href: "/habits", label: "Habits", icon: Repeat, accent: "bg-plos-personal" },
      { href: "/learning", label: "Learning", icon: GraduationCap, accent: "bg-plos-learning" },
    ],
  },
  {
    label: "Life",
    items: [
      { href: "/health", label: "Health", icon: HeartPulse, accent: "bg-plos-health" },
      { href: "/finance", label: "Finance", icon: Wallet, accent: "bg-plos-finance" },
      { href: "/relations", label: "Relations", icon: Users, accent: "bg-plos-relations" },
    ],
  },
  {
    label: "Reflect",
    items: [
      { href: "/journal", label: "Journal", icon: BookText },
      { href: "/reviews/weekly", label: "Reviews", icon: ClipboardCheck },
    ],
  },
];

/**
 * Shared nav body used by both the desktop sidebar and the mobile drawer.
 * `onNavigate` lets the drawer close itself when the user picks a route.
 */
function NavBody({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <>
      <Link
        href="/dashboard"
        onClick={onNavigate}
        className="mb-5 flex items-center gap-2 px-2 text-sm font-semibold tracking-wide"
      >
        <span className="grid h-7 w-7 place-items-center rounded-md bg-primary text-primary-foreground text-xs">
          P
        </span>
        <span>PLOS</span>
        <span className="ml-auto text-[10px] uppercase tracking-wider text-muted-foreground">
          Life&nbsp;OS
        </span>
      </Link>
      <nav className="flex-1 space-y-4 overflow-y-auto">
        {groups.map((g) => (
          <div key={g.label}>
            <p className="px-2 mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground/70">
              {g.label}
            </p>
            <ul className="space-y-0.5">
              {g.items.map((it) => {
                const active = pathname === it.href || pathname.startsWith(it.href + "/");
                const Icon = it.icon;
                return (
                  <li key={it.href}>
                    <Link
                      href={it.href}
                      onClick={onNavigate}
                      className={cn(
                        "group flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors",
                        active
                          ? "bg-accent text-accent-foreground"
                          : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="flex-1 truncate">{it.label}</span>
                      {it.accent ? (
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full transition-opacity",
                            it.accent,
                            active ? "opacity-100" : "opacity-50 group-hover:opacity-80",
                          )}
                        />
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="mt-2 border-t pt-3">
        <Link
          href="/settings"
          onClick={onNavigate}
          className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent/60 hover:text-foreground"
        >
          <Settings className="h-4 w-4" />
          Settings
        </Link>
      </div>
    </>
  );
}

export function Sidebar() {
  return (
    <aside className="hidden md:flex w-60 shrink-0 flex-col border-r bg-card/40 px-3 py-4">
      <NavBody />
    </aside>
  );
}

/**
 * Mobile slide-in drawer. Hidden on md+. Closes on backdrop click, Esc, or route select.
 * Also auto-closes whenever the route changes (defensive — handles browser back/forward).
 */
export function MobileSidebar() {
  const open = useAppStore((s) => s.mobileNavOpen);
  const setOpen = useAppStore((s) => s.setMobileNavOpen);
  const pathname = usePathname();

  // Close on route change.
  useEffect(() => {
    if (open) setOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Close on Escape + lock body scroll while open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen]);

  return (
    <div
      className={cn(
        "md:hidden fixed inset-0 z-50 transition-opacity",
        open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
      )}
      aria-hidden={!open}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60"
        onClick={() => setOpen(false)}
      />
      {/* Panel */}
      <aside
        role="dialog"
        aria-label="Navigation"
        className={cn(
          "absolute inset-y-0 left-0 flex w-[min(17rem,85vw)] flex-col border-r bg-card px-3 py-4 shadow-xl transition-transform",
          "pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+0.75rem)]",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
        <NavBody onNavigate={() => setOpen(false)} />
      </aside>
    </div>
  );
}

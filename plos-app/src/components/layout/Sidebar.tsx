"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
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

export function Sidebar() {
  const pathname = usePathname();
  return (
    <aside className="hidden md:flex w-60 shrink-0 flex-col border-r bg-card/40 px-3 py-4">
      <Link
        href="/dashboard"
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
          className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent/60 hover:text-foreground"
        >
          <Settings className="h-4 w-4" />
          Settings
        </Link>
      </div>
    </aside>
  );
}

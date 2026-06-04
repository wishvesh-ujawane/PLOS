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
} from "lucide-react";

type Item = { href: string; label: string; icon: React.ComponentType<{ className?: string }> };
type Group = { label: string; items: Item[] };

const groups: Group[] = [
  { label: "Today", items: [{ href: "/dashboard", label: "Dashboard", icon: LayoutDashboard }] },
  {
    label: "Do",
    items: [
      { href: "/projects", label: "Projects", icon: FolderKanban },
      { href: "/tasks", label: "Tasks", icon: CheckSquare },
    ],
  },
  {
    label: "Build",
    items: [
      { href: "/habits", label: "Habits", icon: Repeat },
      { href: "/goals", label: "Goals", icon: Target },
      { href: "/learning", label: "Learning", icon: GraduationCap },
    ],
  },
  {
    label: "Reflect",
    items: [
      { href: "/journal", label: "Journal", icon: BookText },
      { href: "/reviews/weekly", label: "Reviews", icon: ClipboardCheck },
    ],
  },
  {
    label: "Live",
    items: [
      { href: "/health", label: "Health", icon: HeartPulse },
      { href: "/finance", label: "Finance", icon: Wallet },
      { href: "/relations", label: "Relations", icon: Users },
      { href: "/ideas", label: "Ideas", icon: Lightbulb },
    ],
  },
  { label: "Think", items: [{ href: "/chat", label: "PLOS Chat", icon: MessageSquare }] },
];

export function Sidebar() {
  const pathname = usePathname();
  return (
    <aside className="hidden md:flex w-56 shrink-0 flex-col border-r bg-card/30 px-3 py-4">
      <Link href="/dashboard" className="px-2 mb-4 text-sm font-semibold tracking-wide">
        PLOS
      </Link>
      <nav className="flex-1 space-y-4 overflow-y-auto">
        {groups.map((g) => (
          <div key={g.label}>
            <p className="px-2 mb-1 text-[10px] uppercase tracking-wider text-muted-foreground">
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
                        "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors",
                        active
                          ? "bg-accent text-accent-foreground"
                          : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      {it.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <Link
        href="/settings"
        className="mt-2 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent/60 hover:text-foreground"
      >
        <Settings className="h-4 w-4" />
        Settings
      </Link>
    </aside>
  );
}

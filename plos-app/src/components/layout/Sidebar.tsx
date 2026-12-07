"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { CountBadge, PillarDot } from "@/components/ui/badge";
import { useApprovalCount } from "@/features/approvals/use-approvals";
import { Tooltip } from "@/components/ui/tooltip";
import { useAppStore } from "@/store/useAppStore";
import { BOARD, SETTINGS, isActive, visibleGroups, type NavItem } from "./nav";

/**
 * Sidebar (DESIGN §7.2): 240 px on desktop, a 64 px icon rail on tablet or
 * when collapsed (remembered). Groups have eyebrow labels; the active item has
 * `accent-soft`, `accent` text and a 3 px left rule. Hidden on mobile.
 */
function NavBadge({ item }: { item: NavItem }) {
  const count = useApprovalCount();
  return item.badge === "approvals" ? <CountBadge count={count} label="waiting" /> : null;
}

function NavLink({ item, expanded }: { item: NavItem; expanded: boolean }) {
  const pathname = usePathname();
  const active = isActive(item, pathname);
  const Icon = item.icon;
  return (
    <Tooltip content={item.label} side="right">
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        aria-label={expanded ? undefined : item.label}
        className={cn(
          "relative flex min-h-10 items-center gap-3 rounded-md px-3 text-body",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          active
            ? "bg-accent-soft font-semibold text-accent before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-accent"
            : "text-ink-muted hover:bg-surface-sunken hover:text-ink",
          !expanded && "justify-center px-0",
        )}
      >
        <Icon aria-hidden="true" className="size-5 shrink-0" />
        {expanded ? <span className="flex-1 truncate">{item.label}</span> : null}
        {expanded && item.pillar ? <PillarDot pillar={item.pillar} /> : null}
        {item.badge ? (
          <span className={expanded ? undefined : "absolute right-1 top-0.5"}>
            <NavBadge item={item} />
          </span>
        ) : null}
      </Link>
    </Tooltip>
  );
}

export function Sidebar({ expandedOnDesktop }: { expandedOnDesktop: boolean }) {
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const setCollapsed = useAppStore((s) => s.setSidebarCollapsed);
  const expanded = expandedOnDesktop && !collapsed;
  const groups = visibleGroups();

  return (
    <aside
      aria-label="Main"
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-surface tablet:flex",
        expanded ? "w-60" : "w-16",
      )}
    >
      <Link
        href={BOARD.href}
        className={cn(
          "flex h-14 shrink-0 items-center gap-2 border-b border-line px-4 font-semibold tracking-wide text-ink",
          !expanded && "justify-center px-0",
        )}
      >
        <span
          aria-hidden="true"
          className="grid size-8 place-items-center rounded-md bg-accent text-small text-on-accent"
        >
          P
        </span>
        {expanded ? <span>PLOS</span> : <span className="sr-only">PLOS Board</span>}
      </Link>
      <nav aria-label="Main navigation" className="flex-1 space-y-4 overflow-y-auto px-2 py-3">
        {groups.map((group, index) => {
          const labelId = `nav-group-${index}`;
          return (
            <div key={group.label ?? "home"}>
              {group.label ? (
                <p
                  id={labelId}
                  className={cn(
                    "mb-1 px-3 text-eyebrow font-semibold uppercase text-ink-muted",
                    !expanded && "sr-only",
                  )}
                >
                  {group.label}
                </p>
              ) : null}
              <ul aria-labelledby={group.label ? labelId : undefined} className="space-y-0.5">
                {group.items.map((item) => (
                  <li key={item.href}>
                    <NavLink item={item} expanded={expanded} />
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="space-y-0.5 border-t border-line px-2 py-2">
        <NavLink item={SETTINGS} expanded={expanded} />
        {expandedOnDesktop ? (
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={cn(
              "flex min-h-10 w-full items-center gap-3 rounded-md px-3 text-body text-ink-muted hover:bg-surface-sunken hover:text-ink",
              !expanded && "justify-center px-0",
            )}
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden="true" className="size-5" />
            ) : (
              <PanelLeftClose aria-hidden="true" className="size-5" />
            )}
            {expanded ? <span>Collapse</span> : null}
          </button>
        ) : null}
      </div>
    </aside>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { BrandMark } from "./BrandMark";
import { cn } from "@/lib/utils";
import { CountBadge, PillarDot } from "@/components/ui/badge";
import { useApprovalCount } from "@/features/approvals/use-approvals";
import { Tooltip } from "@/components/ui/tooltip";
import { useAppStore } from "@/store/useAppStore";
import {
  BOARD,
  PILLARS_GROUP,
  SETTINGS,
  hiddenSuffix,
  isActive,
  type NavGroup,
  type NavItem,
} from "./nav";
import { useNavGroups } from "./use-nav-groups";

/**
 * Sidebar (DESIGN §7.2): 240 px on desktop, a 64 px icon rail on tablet or
 * when collapsed (remembered). Groups have spaced eyebrow labels; the active
 * item is an `accent-soft` pill with `accent` text. The Pillars group folds away
 * (remembered). The list scrolls when it is taller than the screen. Hidden on mobile.
 */
function NavBadge({ item }: { item: NavItem }) {
  const count = useApprovalCount();
  return item.badge === "approvals" ? <CountBadge count={count} label="waiting" /> : null;
}

function NavLink({
  item,
  expanded,
  compact = false,
}: {
  item: NavItem;
  expanded: boolean;
  compact?: boolean;
}) {
  const pathname = usePathname();
  const active = isActive(item, pathname);
  const Icon = item.icon;
  const name = item.fullLabel ?? item.label;
  return (
    <Tooltip content={name} side="right">
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group/nav relative flex items-center gap-3 rounded-md px-3 text-body transition-colors duration-200",
          compact && expanded ? "min-h-8" : "min-h-10",
          "pointer-coarse:min-h-11",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          active
            ? "bg-accent-soft font-semibold text-accent"
            : "text-ink-muted hover:bg-surface-sunken hover:text-ink",
          !expanded && "justify-center px-0",
        )}
      >
        <Icon
          aria-hidden="true"
          className={cn(
            "shrink-0 transition-transform duration-200",
            compact && expanded ? "mx-0.5 size-4" : "size-5",
            !active && "group-hover/nav:scale-110",
          )}
        />
        {expanded ? (
          <span className="flex-1 truncate">
            {item.label}
            <span className="sr-only">{hiddenSuffix(item)}</span>
          </span>
        ) : (
          <span className="sr-only">{name}</span>
        )}
        {item.pillar ? (
          <PillarDot
            pillar={item.pillar}
            className={cn(!expanded && "absolute right-1.5 top-1.5")}
          />
        ) : null}
        {item.badge ? (
          <span className={expanded ? undefined : "absolute right-1 top-0.5"}>
            <NavBadge item={item} />
          </span>
        ) : null}
      </Link>
    </Tooltip>
  );
}

/** The Pillars group: its heading is a button that folds the list, except the page you are on. */
function PillarSection({
  group,
  labelId,
  expanded,
}: {
  group: NavGroup;
  labelId: string;
  expanded: boolean;
}) {
  const pathname = usePathname();
  const collapsed = useAppStore((s) => s.pillarsCollapsed);
  const setCollapsed = useAppStore((s) => s.setPillarsCollapsed);
  const items = collapsed ? group.items.filter((i) => isActive(i, pathname)) : group.items;
  const listId = `${labelId}-list`;
  const toggle = (
    <button
      type="button"
      id={labelId}
      onClick={() => setCollapsed(!collapsed)}
      aria-expanded={!collapsed}
      aria-controls={listId}
      aria-label={expanded ? undefined : PILLARS_GROUP}
      className={cn(
        "mb-1 flex min-h-8 w-full items-center gap-3 rounded-md px-3 text-eyebrow pointer-coarse:min-h-11 font-semibold uppercase tracking-[0.14em] text-ink-muted transition-colors duration-200 hover:bg-surface-sunken hover:text-ink",
        !expanded && "justify-center px-0",
      )}
    >
      {expanded ? <span className="flex-1 text-left">{PILLARS_GROUP}</span> : null}
      <ChevronDown
        aria-hidden="true"
        className={cn(
          "size-4 shrink-0 transition-transform duration-200",
          collapsed && "-rotate-90",
        )}
      />
    </button>
  );
  return (
    <div>
      {expanded ? (
        toggle
      ) : (
        <Tooltip content={PILLARS_GROUP} side="right">
          {toggle}
        </Tooltip>
      )}
      <ul id={listId} aria-labelledby={labelId} className="space-y-0.5">
        {items.map((item) => (
          <li key={item.href}>
            <NavLink item={item} expanded={expanded} compact />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Sidebar({ expandedOnDesktop }: { expandedOnDesktop: boolean }) {
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const setCollapsed = useAppStore((s) => s.setSidebarCollapsed);
  const expanded = expandedOnDesktop && !collapsed;
  const groups = useNavGroups();

  return (
    <aside
      aria-label="Main"
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-surface-nav transition-[width] duration-300 ease-[var(--ease-standard)] tablet:flex",
        expanded ? "w-60" : "w-16",
      )}
    >
      <Link
        href={BOARD.href}
        className={cn(
          "group/brand mx-2 flex shrink-0 items-center gap-3 border-b border-line px-2 py-4 text-ink",
          !expanded && "justify-center px-0",
        )}
      >
        <BrandMark />
        {expanded ? (
          <span className="min-w-0">
            <span className="block text-heading font-semibold tracking-wide">PLOS</span>
            <span className="block text-small text-ink-muted">Personal Life OS</span>
          </span>
        ) : (
          <span className="sr-only">PLOS Board</span>
        )}
      </Link>
      {/* `relative`: the hidden labels scroll with the list instead of making the page taller. */}
      <nav
        aria-label="Main navigation"
        className="relative flex-1 space-y-4 overflow-y-auto px-2 py-3"
      >
        {groups.map((group, index) => {
          const labelId = `nav-group-${index}`;
          if (group.label === PILLARS_GROUP) {
            return (
              <PillarSection
                key={group.label}
                group={group}
                labelId={labelId}
                expanded={expanded}
              />
            );
          }
          return (
            <div key={group.label ?? "home"}>
              {group.label ? (
                <p
                  id={labelId}
                  className={cn(
                    "mb-1 px-3 text-eyebrow font-semibold uppercase tracking-[0.14em] text-ink-muted",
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
              "flex min-h-10 w-full items-center gap-3 rounded-md px-3 text-body text-ink-muted pointer-coarse:min-h-11 hover:bg-surface-sunken hover:text-ink",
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

"use client";

import * as React from "react";
import Link from "next/link";
import * as RadixTabs from "@radix-ui/react-tabs";
import { cn } from "@/lib/utils";

/**
 * Tabs (DESIGN §7.6). Page-level tabs have their own URL, so `TabLinks` renders
 * links with `aria-current`; `Tabs` (Radix) is for in-page panels. Both use the
 * underline style and scroll horizontally on mobile with the active tab in view.
 */
const listClass =
  "flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";
const tabClass =
  "relative inline-flex min-h-11 shrink-0 items-center gap-1.5 px-3 text-body font-semibold text-ink-muted hover:text-ink tablet:min-h-10";
const activeClass =
  "text-ink after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-accent";

export function TabLinks({
  tabs,
  activeHref,
  label,
  className,
}: {
  tabs: Array<{ href: string; label: string; count?: number }>;
  activeHref: string;
  /** Accessible name for the navigation, e.g. "Finance sections". */
  label: string;
  className?: string;
}) {
  const activeRef = React.useRef<HTMLAnchorElement>(null);
  React.useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeHref]);
  return (
    <nav aria-label={label}>
      <ul className={cn(listClass, className)}>
        {tabs.map((tab) => {
          const active = tab.href === activeHref;
          return (
            <li key={tab.href}>
              <Link
                ref={active ? activeRef : undefined}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(tabClass, active && activeClass)}
              >
                {tab.label}
                {tab.count !== undefined ? (
                  <span className="text-small font-normal tabular text-ink-muted">{tab.count}</span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export const Tabs = RadixTabs.Root;
export const TabsContent = RadixTabs.Content;

export function TabsList({ className, ...props }: React.ComponentProps<typeof RadixTabs.List>) {
  return <RadixTabs.List className={cn(listClass, className)} {...props} />;
}

export function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof RadixTabs.Trigger>) {
  return (
    <RadixTabs.Trigger
      className={cn(
        tabClass,
        "data-[state=active]:text-ink data-[state=active]:after:absolute data-[state=active]:after:inset-x-2 data-[state=active]:after:bottom-0 data-[state=active]:after:h-0.5 data-[state=active]:after:rounded-full data-[state=active]:after:bg-accent",
        className,
      )}
      {...props}
    />
  );
}

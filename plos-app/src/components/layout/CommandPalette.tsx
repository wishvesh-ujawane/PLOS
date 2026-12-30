"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { Keyboard, Plus, Search } from "lucide-react";
import { SearchResults } from "@/features/search/SearchResults";
import { useSearch } from "@/features/search/use-search";
import { useAppStore } from "@/store/useAppStore";
import { pillarGroupLabel } from "@/lib/pillar-groups";
import { leavePage } from "./leave-guard";
import { allDestinations } from "./nav";
import { SHORTCUT_HELP } from "./shortcuts";
import { useNavGroups } from "./use-nav-groups";

/**
 * Command palette (DESIGN §7.4): Ctrl/⌘ K or the top-bar search. Sections:
 * Go to · Pillars · Create · Help · Search results ("?" lists shortcuts). Fully
 * keyboard operable.
 */
const itemClass =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-3 text-body text-ink data-[selected=true]:bg-surface-sunken tablet:min-h-10";
const groupClass =
  "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-eyebrow [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:text-ink-muted";

export function CommandPalette() {
  const open = useAppStore((s) => s.paletteOpen);
  const setOpen = useAppStore((s) => s.setPaletteOpen);
  const setCaptureOpen = useAppStore((s) => s.setCaptureOpen);
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const showHelp = search.trim() === "?";
  const destinations = allDestinations(useNavGroups());
  const { results, searching, failed } = useSearch(search);

  const close = () => {
    setOpen(false);
    setSearch("");
  };
  const go = (href: string) => {
    close();
    leavePage(() => router.push(href));
  };

  return (
    <Command.Dialog
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
      label="Command palette"
      shouldFilter={!showHelp}
      overlayClassName="fixed inset-0 z-60 bg-overlay"
      contentClassName="fixed inset-x-3 top-[12vh] z-60 mx-auto max-w-[560px] overflow-hidden rounded-lg border border-line bg-surface text-ink shadow-float animate-[plos-pop-in_200ms_var(--ease-enter)]"
    >
      <div className="flex items-center gap-2 border-b border-line px-3">
        <Search aria-hidden="true" className="size-5 text-ink-muted" />
        <Command.Input
          value={search}
          onValueChange={setSearch}
          placeholder="Search or jump… (type ? for shortcuts)"
          className="h-12 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-ink-muted"
        />
      </div>
      <Command.List className="max-h-[60vh] overflow-y-auto p-1">
        {showHelp ? (
          <Command.Group heading="Keyboard shortcuts" className={groupClass}>
            {SHORTCUT_HELP.map((s) => (
              <Command.Item key={s.keys} value={s.keys} className={itemClass} onSelect={() => {}}>
                <kbd className="min-w-24 rounded-sm border border-line px-1.5 text-small text-ink-muted">
                  {s.keys}
                </kbd>
                {s.action}
              </Command.Item>
            ))}
          </Command.Group>
        ) : (
          <>
            {searching || failed ? null : (
              <Command.Empty className="px-3 py-6 text-body text-ink-muted">
                No matches.
              </Command.Empty>
            )}
            <Command.Group heading="Go to" className={groupClass}>
              {destinations
                .filter((item) => !item.pillar)
                .map((item) => {
                  const Icon = item.icon;
                  return (
                    <Command.Item
                      key={item.href}
                      value={`Go to ${item.label}`}
                      onSelect={() => go(item.href)}
                      className={itemClass}
                    >
                      <Icon aria-hidden="true" className="size-4 text-ink-muted" />
                      {item.label}
                    </Command.Item>
                  );
                })}
            </Command.Group>
            <Command.Group heading="Pillars" className={groupClass}>
              {destinations.map((item) => {
                if (!item.pillar) return null;
                const Icon = item.icon;
                const group = pillarGroupLabel(item.pillar);
                return (
                  <Command.Item
                    key={item.href}
                    value={`Go to ${item.fullLabel ?? item.label}`}
                    keywords={[group]}
                    onSelect={() => go(item.href)}
                    className={itemClass}
                  >
                    <Icon aria-hidden="true" className="size-4 text-ink-muted" />
                    <span className="flex-1">{item.label}</span>
                    {group === item.label ? null : (
                      <span className="text-small text-ink-muted">{group}</span>
                    )}
                  </Command.Item>
                );
              })}
            </Command.Group>
            <Command.Group heading="Create" className={groupClass}>
              <Command.Item
                value="Capture"
                onSelect={() => {
                  close();
                  setCaptureOpen(true);
                }}
                className={itemClass}
              >
                <Plus aria-hidden="true" className="size-4 text-ink-muted" />
                Capture
              </Command.Item>
            </Command.Group>
            <Command.Group heading="Help" className={groupClass}>
              <Command.Item
                value="Keyboard shortcuts"
                onSelect={() => setSearch("?")}
                className={itemClass}
              >
                <Keyboard aria-hidden="true" className="size-4 text-ink-muted" />
                Keyboard shortcuts
              </Command.Item>
            </Command.Group>
            <SearchResults
              results={results}
              keyword={search}
              className={groupClass}
              itemClassName={itemClass}
              onOpen={go}
            />
            {searching || failed ? (
              <p role="status" className="px-3 py-3 text-small text-ink-muted">
                {failed ? "Couldn't search your records. Try again." : "Searching your records…"}
              </p>
            ) : null}
          </>
        )}
      </Command.List>
    </Command.Dialog>
  );
}

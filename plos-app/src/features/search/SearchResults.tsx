"use client";

import * as React from "react";
import { Command, defaultFilter } from "cmdk";
import {
  BookOpen,
  Brain,
  Briefcase,
  CalendarHeart,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Crosshair,
  File,
  Flag,
  FolderKanban,
  GraduationCap,
  Inbox,
  Library,
  MessageSquare,
  Paperclip,
  Pill,
  Repeat,
  Sparkles,
  Stethoscope,
  Target,
  User,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { StatusChip } from "@/components/ui/badge";
import { PILLARS } from "@/lib/pillars";
import type { SearchResult } from "@/lib/validations/search";
import { groupResults, SHOWN_PER_KIND, type ResultGroup } from "./group-results";

export const KIND_ICONS: Record<string, LucideIcon> = {
  task: CheckSquare,
  project: FolderKanban,
  goal: Target,
  habit: Repeat,
  inbox: Inbox,
  note: Library,
  file: Paperclip,
  journal: BookOpen,
  person: User,
  key_date: CalendarHeart,
  business: Briefcase,
  learning: GraduationCap,
  review: ClipboardCheck,
  vision: Sparkles,
  focus: Crosshair,
  life_event: Flag,
  memory: Brain,
  medicine: Pill,
  checkup: Stethoscope,
  transaction: Wallet,
  chat: MessageSquare,
};

const RESULT = "result-";

/**
 * The palette's filter. The server has already matched the results, so they all
 * score the same and keep its order; everything else is matched as usual.
 */
export function paletteFilter(value: string, search: string, keywords?: string[]): number {
  return value.startsWith(RESULT) ? 1 : defaultFilter(value, search, keywords);
}

/** How a row and a heading look, in the command palette and the link picker. */
export const resultItemClass =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-3 text-body text-ink data-[selected=true]:bg-surface-sunken tablet:min-h-10";
export const resultGroupClass =
  "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-eyebrow [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:text-ink-muted";

interface Props {
  results: SearchResult[];
  className: string;
  itemClassName: string;
  onOpen: (result: SearchResult) => void;
}

/** The search results of the command palette, grouped by kind (DESIGN §7.4). */
export function SearchResults({ keyword, ...props }: Props & { keyword: string }) {
  const groups = groupResults(props.results);
  if (groups.length === 0) return null;
  // A new search, or a new kind, starts closed and in the server's order.
  return (
    <Groups key={`${keyword} ${groups.map((g) => g.type).join()}`} groups={groups} {...props} />
  );
}

function Groups({
  groups,
  className,
  itemClassName,
  onOpen,
}: Omit<Props, "results"> & { groups: ResultGroup[] }) {
  const [opened, setOpened] = React.useState<ReadonlySet<string>>(new Set());
  const toggle = (type: string) =>
    setOpened((current) => {
      const next = new Set(current);
      if (!next.delete(type)) next.add(type);
      return next;
    });

  return groups.map(({ type, heading, results }) => {
    const all = opened.has(type);
    const Icon = KIND_ICONS[type] ?? File;
    return (
      <Command.Group key={type} heading={heading} className={className}>
        {(all ? results : results.slice(0, SHOWN_PER_KIND)).map((result) => {
          const pillar = result.pillarKey ? PILLARS[result.pillarKey] : null;
          return (
            <Command.Item
              key={result.id}
              value={`${RESULT}${type}-${result.id}`}
              onSelect={() => onOpen(result)}
              className={itemClassName}
            >
              <Icon aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
              <span className="min-w-0 flex-1 py-1">
                <span className="block truncate">{result.title}</span>
                {result.excerpt ? (
                  <span className="block truncate text-small text-ink-muted">{result.excerpt}</span>
                ) : null}
              </span>
              {result.mark ? <StatusChip className="shrink-0">{result.mark}</StatusChip> : null}
              {pillar ? (
                <span
                  role="img"
                  aria-label={`${pillar.name} pillar`}
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: pillar.color }}
                />
              ) : null}
            </Command.Item>
          );
        })}
        {results.length > SHOWN_PER_KIND ? (
          <Command.Item
            value={`${RESULT}more-${type}`}
            onSelect={() => toggle(type)}
            className={itemClassName}
          >
            {all ? (
              <ChevronUp aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
            ) : (
              <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
            )}
            <span className="text-small text-ink-muted">
              {all ? "Show fewer" : `Show all ${results.length}`}
              <span className="sr-only"> in {heading}</span>
            </span>
          </Command.Item>
        ) : null}
      </Command.Group>
    );
  });
}

"use client";

import { Command } from "cmdk";
import {
  BookOpen,
  Brain,
  Briefcase,
  CheckSquare,
  FolderKanban,
  Inbox,
  Library,
  Target,
  User,
  type LucideIcon,
} from "lucide-react";
import { PILLARS } from "@/lib/pillars";
import type { SearchResult, SearchType } from "@/lib/validations/search";

const KINDS: Record<SearchType, { label: string; icon: LucideIcon }> = {
  task: { label: "Task", icon: CheckSquare },
  project: { label: "Project", icon: FolderKanban },
  goal: { label: "Goal", icon: Target },
  person: { label: "Person", icon: User },
  business: { label: "Business", icon: Briefcase },
  memory: { label: "Memory", icon: Brain },
  journal: { label: "Journal", icon: BookOpen },
  inbox: { label: "Inbox", icon: Inbox },
  note: { label: "Library", icon: Library },
};

/** The "Search results" section of the command palette (DESIGN §7.4). */
export function SearchResults({
  results,
  keyword,
  className,
  itemClassName,
  onOpen,
}: {
  results: SearchResult[];
  /** What is typed: the server already matched, so the palette must not filter again. */
  keyword: string;
  className: string;
  itemClassName: string;
  onOpen: (href: string) => void;
}) {
  if (results.length === 0) return null;
  return (
    <Command.Group heading="Search results" className={className}>
      {results.map((result) => {
        const { label, icon: Icon } = KINDS[result.type];
        const pillar = result.pillarKey ? PILLARS[result.pillarKey] : null;
        return (
          <Command.Item
            key={`${result.type}-${result.id}`}
            value={`result-${result.type}-${result.id}`}
            keywords={[keyword]}
            onSelect={() => onOpen(result.href)}
            className={itemClassName}
          >
            <Icon aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
            <span className="min-w-0 flex-1 py-1">
              <span className="block truncate">{result.title}</span>
              {result.excerpt ? (
                <span className="block truncate text-small text-ink-muted">{result.excerpt}</span>
              ) : null}
            </span>
            {pillar ? (
              <span
                role="img"
                aria-label={`${pillar.name} pillar`}
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: pillar.color }}
              />
            ) : null}
            <span className="shrink-0 text-small text-ink-muted">{label}</span>
          </Command.Item>
        );
      })}
    </Command.Group>
  );
}

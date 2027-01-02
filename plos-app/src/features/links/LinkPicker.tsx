"use client";

import * as React from "react";
import { Command } from "cmdk";
import { Search } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { resultGroupClass, resultItemClass, SearchResults } from "@/features/search/SearchResults";
import { useSearch } from "@/features/search/use-search";
import { isLinkType, type RelatedItem } from "@/lib/validations/link";
import { SEARCH_MIN_LENGTH, type SearchResult } from "@/lib/validations/search";
import { useLinkActions, type LinkEnd } from "./use-links";

/** "Link something" (DESIGN §8.33): universal search, limited to what can still be linked. */
export function LinkPicker({
  open,
  onOpenChange,
  item,
  linked,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: LinkEnd;
  linked: RelatedItem[];
}) {
  const actions = useLinkActions(item);
  const [text, setText] = React.useState("");
  const { results, partial, searching, failed } = useSearch(text);

  const taken = new Set([
    `${item.type}:${item.id}`,
    ...linked.map((other) => `${other.type}:${other.itemId}`),
  ]);
  const offered = results.filter((r) => isLinkType(r.type) && !taken.has(`${r.type}:${r.id}`));

  const change = (next: boolean) => {
    if (!next) setText("");
    onOpenChange(next);
  };
  // Like other saves: a request that never answers is given up, so the dialog opens up again.
  const { fields, saving, save } = useDialogSave({
    open,
    onClose: () => change(false),
    refresh: actions.refresh,
  });
  const error = fields._root ?? Object.values(fields)[0];

  function link(result: SearchResult) {
    void save((limit) => actions.add(result.type, result.id, limit), {
      name: result.title,
      message: "Linked",
      otherwise: "Couldn't link it. Try again.",
    });
  }

  const status = failed
    ? "Couldn't search your records. Try again."
    : text.trim().length < SEARCH_MIN_LENGTH
      ? "Type at least 2 letters to search."
      : searching
        ? "Searching your records…"
        : offered.length === 0
          ? "Nothing to link matches that."
          : partial
            ? "Some results are missing."
            : "";

  return (
    <Dialog
      open={open}
      onOpenChange={change}
      busy={saving}
      title="Link something"
      description="A task, project, goal, person, business, Library item, journal day or Inbox item."
    >
      <div className="space-y-2">
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <Command label="Search for something to link" shouldFilter={false}>
          <div className="flex items-center gap-2 rounded-md border border-line-strong px-3 focus-within:outline-2 focus-within:outline-accent">
            <Search aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
            <Command.Input
              value={text}
              onValueChange={setText}
              placeholder="Search your records…"
              className="h-11 min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-ink-muted"
            />
          </div>
          <Command.List className="min-h-32">
            <SearchResults
              results={offered}
              keyword={text}
              className={resultGroupClass}
              itemClassName={resultItemClass}
              onOpen={link}
            />
          </Command.List>
        </Command>
        <p role="status" className="px-3 text-small text-ink-muted">
          {status}
        </p>
      </div>
    </Dialog>
  );
}

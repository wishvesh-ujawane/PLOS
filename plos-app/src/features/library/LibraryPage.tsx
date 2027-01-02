"use client";

import * as React from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { SplitRow, SplitView } from "@/components/layout/SplitView";
import { useSplitSelection } from "@/components/layout/use-split-selection";
import { useToday } from "@/components/layout/use-today";
import { StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ListRow } from "@/components/ui/list-row";
import { EmptyState } from "@/components/ui/states";
import { FileCount } from "@/features/attachments/FileCount";
import { formatDay, todayIst } from "@/lib/dates";
import { siteName } from "@/lib/links";
import { NOTE_KIND_LABELS, reviewDue, type NoteKind } from "@/lib/notes";
import { plainPreview } from "@/lib/note-format";
import { apiFetch } from "@/lib/query";
import { NoteDetail } from "./NoteDetail";
import { NoteFormDialog } from "./NoteFormDialog";
import { NOTES_KEY, useNote, type Note } from "./use-notes";

type View = "ALL" | NoteKind;
const VIEWS: Array<{ value: View; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "NOTE", label: "Notes" },
  { value: "DECISION", label: "Decisions" },
  { value: "RESOURCE", label: "Resources" },
];

/**
 * Library (PRD FR-LIB-01..05, DESIGN §14.9a): notes, decisions and resources. The open
 * item is beside the list from 700 px, in a sheet on a phone (§8.30).
 */
export function LibraryPage() {
  const today = useToday();
  const selection = useSplitSelection();
  const openId = selection.id;
  const openNote = useNote(openId);
  const [view, setView] = React.useState<View>("ALL");
  const [typed, setTyped] = React.useState("");
  const q = React.useDeferredValue(typed.trim());
  const [creating, setCreating] = React.useState(false);

  const list = useInfiniteQuery({
    queryKey: [...NOTES_KEY, "list", { view, q }],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams();
      if (view !== "ALL") params.set("kind", view);
      if (q.length >= 2) params.set("q", q);
      if (pageParam) params.set("cursor", pageParam);
      return apiFetch<{ items: Note[]; nextCursor: string | null }>(`/api/notes?${params}`);
    },
    initialPageParam: "",
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  // The open item can be hidden by the filter, so it is looked up on its own.
  const listed = list.data?.pages.flatMap((p) => p.items).find((n) => n.id === openId);
  const title =
    openNote.data?.title ?? listed?.title ?? (openNote.isError ? "Library item" : undefined);

  const page = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 animate-rise space-y-2">
          <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">
            Reflect
          </p>
          <h1 className="text-page font-semibold desktop:text-hero">Library</h1>
          <p className="text-body text-ink-muted">Notes, decisions and things worth keeping.</p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden="true" />
          New item
        </Button>
      </div>

      <SegmentedControl
        label="Show"
        // Four choices don't fit one line in the narrow list.
        className="[&>div]:flex-wrap"
        options={VIEWS}
        value={view}
        onChange={setView}
      />
      <Input
        type="search"
        aria-label="Search the Library"
        placeholder="Search the Library"
        value={typed}
        maxLength={100}
        onChange={(e) => setTyped(e.target.value)}
      />

      <QueryRegion
        query={list}
        loadingLabel="Loading the Library"
        isEmpty={(data) => data.pages.every((p) => p.items.length === 0)}
        empty={
          q.length >= 2 || view !== "ALL" ? (
            <p className="text-body text-ink-muted">Nothing found.</p>
          ) : (
            <EmptyState
              title="Your Library is empty."
              description="Keep a note, record a decision and why you made it, or save a link."
              action={<Button onClick={() => setCreating(true)}>New item</Button>}
            />
          )
        }
      >
        {(data) => (
          <div className="space-y-3">
            <ul aria-label="Library items" data-split-rows className="split-rows">
              {data.pages
                .flatMap((p) => p.items)
                .map((n) => (
                  <ListRow
                    key={n.id}
                    // A link saved alone is named after its site, which can be one long word.
                    title={<span className="wrap-anywhere">{n.title}</span>}
                    onOpen={() => selection.open(n.id)}
                    secondary={
                      <>
                        <span>{NOTE_KIND_LABELS[n.kind]}</span>
                        {n.kind === "RESOURCE" && n.url ? (
                          <span className="min-w-0 wrap-anywhere">{siteName(n.url)}</span>
                        ) : null}
                        <FileCount count={n.attachmentCount} />
                        <span>Changed {formatDay(todayIst(new Date(n.updatedAt)), { today })}</span>
                        {n.body ? (
                          <span className="line-clamp-1 w-full">{plainPreview(n.body)}</span>
                        ) : null}
                      </>
                    }
                    meta={
                      reviewDue(n.reviewOn, today) ? (
                        <StatusChip tone="attention">Review due</StatusChip>
                      ) : null
                    }
                    actions={<SplitRow id={n.id} current={n.id === selection.current} />}
                  />
                ))}
            </ul>
            {list.hasNextPage ? (
              <Button
                variant="secondary"
                loading={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                Load more
              </Button>
            ) : null}
          </div>
        )}
      </QueryRegion>
    </div>
  );

  return (
    <>
      <SplitView
        selection={selection}
        phone="sheet"
        listLabel="Library list"
        list={page}
        title={title}
        nothing={{ title: "No item selected.", description: "Pick one to read it here." }}
      >
        {openId ? (
          <NoteDetail
            key={openId}
            id={openId}
            onDeleted={() => selection.leave(openId)}
            onDirtyChange={selection.setDirty}
          />
        ) : null}
      </SplitView>
      <NoteFormDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}

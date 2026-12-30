"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { ITEM_PARAM, withItem } from "@/components/layout/split-selection";
import { useToday } from "@/components/layout/use-today";
import { StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ListRow } from "@/components/ui/list-row";
import { Notice } from "@/components/ui/notice";
import { EmptyState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { formatDay, todayIst } from "@/lib/dates";
import { NOTE_KIND_LABELS, reviewDue, type NoteKind } from "@/lib/notes";
import { plainPreview } from "@/lib/note-format";
import { ApiError, apiFetch, refreshAfter } from "@/lib/query";
import { NoteFormDialog } from "./NoteFormDialog";
import { NOTES_KEY, type Note } from "./use-notes";

type View = "ALL" | NoteKind;
const VIEWS: Array<{ value: View; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "NOTE", label: "Notes" },
  { value: "DECISION", label: "Decisions" },
  { value: "RESOURCE", label: "Resources" },
];

/** Puts the open item in the address (`?item=`), so search results can link to it. */
function setItem(id: string | null) {
  const { pathname, search } = window.location;
  const next = withItem(search, id);
  if (next !== search) window.history.pushState(null, "", `${pathname}${next}`);
}

/** Library (PRD FR-LIB-01..05, DESIGN §14.9a): notes, decisions and resources. */
export function LibraryPage() {
  const client = useQueryClient();
  const today = useToday();
  const openId = useSearchParams().get(ITEM_PARAM);
  const [view, setView] = React.useState<View>("ALL");
  const [typed, setTyped] = React.useState("");
  const q = React.useDeferredValue(typed.trim());
  const [creating, setCreating] = React.useState(false);
  const [deleting, setDeleting] = React.useState<Note | null>(null);
  const [error, setError] = React.useState<string | null>(null);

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
  // The list carries the start of each text; the editor needs all of it.
  const full = useQuery({
    queryKey: [...NOTES_KEY, "item", openId],
    enabled: openId !== null,
    queryFn: () => apiFetch<Note>(`/api/notes/${openId}`),
    gcTime: 0,
  });

  async function remove(note: Note) {
    setError(null);
    try {
      await apiFetch(`/api/notes/${note.id}`, { method: "DELETE" });
      setItem(null);
      notify("Deleted");
      await refreshAfter(client, "notes");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't delete. Try again.");
    }
  }

  return (
    <div className="mx-auto max-w-[720px] space-y-4">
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

      <SegmentedControl label="Show" options={VIEWS} value={view} onChange={setView} />
      <Input
        type="search"
        aria-label="Search the Library"
        placeholder="Search the Library"
        value={typed}
        maxLength={100}
        onChange={(e) => setTyped(e.target.value)}
      />

      {error ? <Notice tone="danger">{error}</Notice> : null}
      {openId !== null && full.isError ? (
        <Notice tone="danger">Couldn&apos;t open that item. It may have been deleted.</Notice>
      ) : null}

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
            <ul aria-label="Library items">
              {data.pages
                .flatMap((p) => p.items)
                .map((n) => (
                  <ListRow
                    key={n.id}
                    title={n.title}
                    onOpen={() => setItem(n.id)}
                    secondary={
                      <>
                        <span>{NOTE_KIND_LABELS[n.kind]}</span>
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

      <NoteFormDialog open={creating} onOpenChange={setCreating} />
      <NoteFormDialog
        open={openId !== null && full.data !== undefined}
        onOpenChange={(open) => !open && setItem(null)}
        note={full.data}
        onDelete={setDeleting}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete '${deleting?.title ?? ""}'?`}
        description="This can't be undone."
        confirmLabel="Delete"
        onConfirm={() => {
          const n = deleting;
          setDeleting(null);
          if (n) void remove(n);
        }}
      />
    </div>
  );
}

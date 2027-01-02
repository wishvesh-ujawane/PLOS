"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, MoreHorizontal, Trash2 } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { NoteFormDialog, type NoteSource } from "@/features/library/NoteFormDialog";
import { ImportNotes } from "@/components/layout/ImportNotes";
import { SplitRow, SplitView } from "@/components/layout/SplitView";
import { submitOnEnter } from "@/components/layout/submit-on-enter";
import { useDictation } from "@/components/layout/use-dictation";
import { VoiceInput } from "@/components/layout/VoiceInput";
import { useSplitSelection } from "@/components/layout/use-split-selection";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { ListRow } from "@/components/ui/list-row";
import { NoteBody } from "@/components/ui/NoteBody";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { useIdempotencyKeys } from "@/components/ui/use-dialog-save";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { notify } from "@/components/ui/toast";
import { FileCount } from "@/features/attachments/FileCount";
import { useFilesEnabled } from "@/features/attachments/files-enabled";
import { ItemFiles } from "@/features/attachments/ItemFiles";
import type { Attachment } from "@/features/attachments/upload";
import { relativeDayInText, todayIst } from "@/lib/dates";
import { appendSpoken } from "@/lib/dictation";
import { findLink } from "@/lib/links";
import { ApiError, apiFetch, apiFetchList, refreshAfter } from "@/lib/query";
import { plainPreview } from "@/lib/note-format";
import { cn } from "@/lib/utils";
import { INBOX_PREVIEW_LENGTH } from "@/lib/validations/inbox";
import { SortSuggestions } from "./SortSuggestions";

interface InboxItem {
  id: string;
  content: string;
  /** `content` is only the start: a long note. */
  truncated: boolean;
  state: "NEW" | "PARKED" | "CONVERTED";
  createdAt: string;
  attachmentCount: number;
  /** In `GET /api/inbox/:id` only. */
  attachments?: Attachment[];
}

type View = "NEW" | "PARKED";
type Sorting = "TASK" | "PROJECT" | "PARK" | "DELETE";
export const INBOX_KEY = ["inbox"] as const;

/**
 * Inbox (PRD FR-INB-01..02, DESIGN §14.3): capture, then sort into a task, a project, Parked
 * or delete. From 700 px the open item is beside the list with these actions (§8.30), and
 * the next one opens after each; on a phone they are in the row.
 */
export function InboxPage() {
  const client = useQueryClient();
  const selection = useSplitSelection();
  // A link can open the Parked list (after an import).
  const asked = useSearchParams().get("view") === "PARKED" ? "PARKED" : "NEW";
  const [view, setView] = React.useState<View>(asked);
  const [text, setText] = React.useState("");
  const [captureError, setCaptureError] = React.useState<string | undefined>();
  const [saving, setSaving] = React.useState(false);
  const captureKey = useIdempotencyKeys();
  const [deleting, setDeleting] = React.useState<InboxItem | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  // What is being done to which item: its other actions wait until it has left the list.
  const [sorting, setSorting] = React.useState<ReadonlyMap<string, Sorting>>(new Map());
  const today = todayIst();
  useUnsavedGuard(text.trim() !== "");

  const list = useInfiniteQuery({
    queryKey: [...INBOX_KEY, "list", view],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const qs = new URLSearchParams({ state: view });
      if (pageParam) qs.set("cursor", pageParam);
      const { data, meta } = await apiFetchList<InboxItem[]>(`/api/inbox?${qs}`);
      return {
        items: data,
        nextCursor: typeof meta.nextCursor === "string" ? meta.nextCursor : null,
      };
    },
    getNextPageParam: (last) => last.nextCursor,
  });

  const refresh = () => refreshAfter(client, "inbox");

  /** Every action takes the item out of this list. */
  async function run(
    item: InboxItem,
    kind: Sorting,
    action: () => Promise<unknown>,
    message: string,
  ) {
    setError(null);
    const next = selection.peek(item.id);
    setSorting((cur) => new Map(cur).set(item.id, kind));
    try {
      await action();
      notify(message);
      selection.advance(item.id, next);
      await refresh();
      selection.moved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
    } finally {
      setSorting((cur) => {
        const left = new Map(cur);
        left.delete(item.id);
        return left;
      });
    }
  }

  const voice = useDictation((words) => {
    setText((cur) => appendSpoken(cur, words));
    setCaptureError(undefined);
  });

  async function capture() {
    // Words still being heard would be left behind; Enter still submits while saving.
    if (voice.listening || saving) return;
    if (!text.trim()) {
      setCaptureError("Write something to capture.");
      return;
    }
    const sent = text;
    setSaving(true);
    setCaptureError(undefined);
    try {
      const body = { content: sent };
      await apiFetch("/api/inbox", { method: "POST", body, idempotencyKey: captureKey(body) });
      captureKey.reset();
      // Keep anything typed while this capture was saving.
      setText((cur) => (cur === sent ? "" : cur));
      await refresh();
    } catch (err) {
      setCaptureError(err instanceof ApiError ? err.message : "Couldn't capture. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const title = (item: InboxItem) => item.content.replace(/\s+/g, " ").trim().slice(0, 200);
  const filesEnabled = useFilesEnabled();
  const [filesPending, setFilesPending] = React.useState(false);
  const { setDirty } = selection;
  // Choosing another item or leaving asks first while a file isn't uploaded yet.
  const onFilesPending = React.useCallback(
    (pending: boolean) => {
      setFilesPending(pending);
      setDirty(pending);
    },
    [setDirty],
  );
  const reasonId = React.useId();
  const [filing, setFiling] = React.useState<NoteSource | null>(null);
  // Noted before it is filed: the dialog can stay open for the upload of more files.
  const nextAfterFiling = React.useRef<string | null>(null);
  /** A long note's row has only its start, so all of it is fetched first. */
  async function toLibrary(item: InboxItem) {
    setError(null);
    try {
      const { content } = item.truncated
        ? await apiFetch<InboxItem>(`/api/inbox/${item.id}`)
        : item;
      nextAfterFiling.current = selection.peek(item.id);
      setFiling({ id: item.id, content });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't open it. Try again.");
    }
  }
  const convert = (item: InboxItem, to: "TASK" | "PROJECT") =>
    run(
      item,
      to,
      () =>
        apiFetch(`/api/inbox/${item.id}/convert`, {
          method: "POST",
          body: { to, fields: { title: title(item) } },
        }),
      to === "TASK" ? "Turned into a task" : "Turned into a project idea",
    );
  const park = (item: InboxItem) =>
    run(
      item,
      "PARK",
      () =>
        apiFetch(`/api/inbox/${item.id}`, {
          method: "PATCH",
          body: { state: item.state === "NEW" ? "PARKED" : "NEW" },
        }),
      item.state === "NEW" ? "Parked" : "Moved back to New",
    );
  const parkLabel = view === "NEW" ? "Park" : "Move back to New";
  const captured = (item: InboxItem) =>
    `Captured ${relativeDayInText(todayIst(new Date(item.createdAt)), today)}`;

  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const listed = items.find((item) => item.id === selection.id);
  // All of a long note, an item's files, or an item a link points to that this list doesn't show.
  const full = useQuery({
    queryKey: [...INBOX_KEY, "item", selection.id],
    enabled:
      selection.id !== null &&
      list.data !== undefined &&
      (listed?.truncated !== false || listed.attachmentCount > 0),
    queryFn: () => apiFetch<InboxItem>(`/api/inbox/${selection.id}`),
  });
  const fetched = full.data?.state === "CONVERTED" ? undefined : full.data;
  const open = listed ?? fetched;
  // The link is read from the text on screen: a long note's row has only its start.
  const link = findLink((listed?.truncated ? full.data?.content : open?.content) ?? "");
  const long = open !== undefined && (open.truncated || open.content.length > INBOX_PREVIEW_LENGTH);
  const now = open && sorting.get(open.id);
  // Sorting the item while a file is still going up would leave the file behind.
  const blocked = now !== undefined || filesPending;
  const busy = (kind: Sorting) => ({ loading: now === kind, disabled: blocked });
  const hasFiles = (open?.attachmentCount ?? 0) > 0;
  const noTask = {
    disabled: blocked || hasFiles,
    "aria-describedby": hasFiles ? reasonId : undefined,
  };

  const page = (
    <div className="space-y-4">
      <div className="min-w-0 animate-rise space-y-2">
        <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">Do</p>
        <h1 className="text-page font-semibold desktop:text-hero">Inbox</h1>
        <p className="text-body text-ink-muted">Capture now, sort later.</p>
      </div>

      <form
        noValidate
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void capture();
        }}
      >
        <div className="flex-1">
          <Textarea
            rows={1}
            aria-label="Capture a thought"
            aria-invalid={captureError ? true : undefined}
            placeholder="Capture anything"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={submitOnEnter}
          />
          {captureError ? (
            <p role="alert" className="mt-1 text-small text-danger">
              {captureError}
            </p>
          ) : null}
        </div>
        <Button type="submit" loading={saving} disabled={voice.listening}>
          Capture
        </Button>
      </form>

      <VoiceInput voice={voice} />
      <ImportNotes />

      <SegmentedControl
        label="Inbox list"
        value={view}
        onChange={(next) => {
          selection.close();
          setView(next);
        }}
        options={[
          { value: "NEW", label: "New" },
          { value: "PARKED", label: "Parked" },
        ]}
      />

      {error ? <Notice tone="danger">{error}</Notice> : null}

      <QueryRegion
        query={list}
        loadingLabel="Loading inbox"
        isEmpty={(data) => data.pages.every((p) => p.items.length === 0)}
        empty={
          <EmptyState
            title={view === "NEW" ? "Inbox zero." : "Nothing parked."}
            description={
              view === "NEW"
                ? "Capture anything here, then sort it later."
                : "Park ideas you want to keep but not act on yet."
            }
          />
        }
      >
        {() => (
          <div className="space-y-3">
            <ul
              aria-label={view === "NEW" ? "New items" : "Parked items"}
              data-split-rows
              className="split-rows"
            >
              {items.map((item) => (
                <ListRow
                  key={item.id}
                  // A long address has nowhere else to break on a narrow screen.
                  title={
                    <span className="wrap-anywhere">
                      {plainPreview(item.content)}
                      {item.truncated ? "…" : ""}
                    </span>
                  }
                  secondary={
                    <>
                      <span>{captured(item)}</span>
                      <FileCount count={item.attachmentCount} />
                    </>
                  }
                  // On a phone only what the row can't do opens: reading all of a long
                  // note, "Open link" and its files.
                  onOpen={
                    selection.wide ||
                    item.truncated ||
                    item.attachmentCount > 0 ||
                    findLink(item.content)
                      ? () => selection.open(item.id)
                      : undefined
                  }
                  actions={
                    selection.wide ? (
                      <SplitRow id={item.id} current={item.id === selection.current} />
                    ) : (
                      <>
                        {item.truncated || item.attachmentCount > 0 ? null : (
                          <Button
                            variant="secondary"
                            size="sm"
                            loading={sorting.get(item.id) === "TASK"}
                            disabled={sorting.has(item.id)}
                            onClick={() => void convert(item, "TASK")}
                          >
                            To task
                          </Button>
                        )}
                        <Menu>
                          <MenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`More for '${title(item)}'`}
                              loading={sorting.has(item.id) && sorting.get(item.id) !== "TASK"}
                              disabled={sorting.has(item.id)}
                            >
                              <MoreHorizontal aria-hidden="true" />
                            </Button>
                          </MenuTrigger>
                          <MenuContent>
                            {item.truncated || item.attachmentCount > 0 ? null : (
                              <MenuItem onSelect={() => void convert(item, "PROJECT")}>
                                To project idea
                              </MenuItem>
                            )}
                            <MenuItem onSelect={() => void toLibrary(item)}>To Library</MenuItem>
                            {filesEnabled && item.attachmentCount === 0 ? (
                              <MenuItem onSelect={() => selection.open(item.id)}>
                                Add a file
                              </MenuItem>
                            ) : null}
                            <MenuItem onSelect={() => void park(item)}>{parkLabel}</MenuItem>
                            <MenuSeparator />
                            <MenuItem destructive onSelect={() => setDeleting(item)}>
                              Delete
                            </MenuItem>
                          </MenuContent>
                        </Menu>
                      </>
                    )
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
    </div>
  );

  return (
    <>
      <SplitView
        selection={selection}
        phone="sheet"
        listLabel="Inbox list"
        list={page}
        title={open ? captured(open) : list.data ? "Inbox item" : undefined}
        nothing={{ title: "No item selected.", description: "Pick one to read and sort it here." }}
      >
        {open ? (
          <div className="space-y-6">
            <div className="flex flex-wrap gap-2">
              {long ? (
                <p className="w-full text-small text-ink-muted">
                  A long note can&apos;t be turned into one task or project.
                </p>
              ) : (
                <>
                  <Button {...busy("TASK")} {...noTask} onClick={() => void convert(open, "TASK")}>
                    To task
                  </Button>
                  <Button
                    variant="secondary"
                    {...busy("PROJECT")}
                    {...noTask}
                    onClick={() => void convert(open, "PROJECT")}
                  >
                    To project idea
                  </Button>
                </>
              )}
              <Button variant="secondary" disabled={blocked} onClick={() => void toLibrary(open)}>
                To Library
              </Button>
              <Button variant="ghost" {...busy("PARK")} onClick={() => void park(open)}>
                {open.state === "NEW" ? "Park" : "Move back to New"}
              </Button>
              <Button
                variant="destructive-ghost"
                {...busy("DELETE")}
                onClick={() => setDeleting(open)}
              >
                <Trash2 aria-hidden="true" />
                Delete item
              </Button>
              {hasFiles && !long ? (
                <p id={reasonId} className="w-full text-small text-ink-muted">
                  This item has files. Move it to the Library to keep them.
                </p>
              ) : null}
            </div>
            <SortSuggestions key={open.id} itemId={open.id} />
            {filesEnabled || hasFiles ? (
              <div className="space-y-2">
                {hasFiles && !full.data?.attachments ? (
                  full.isError ? (
                    <ErrorState
                      message="Couldn't load the files. Your data is safe. Try again."
                      onRetry={() => void full.refetch()}
                    />
                  ) : (
                    <SkeletonRegion label="Loading files" lines={2} />
                  )
                ) : null}
                <ItemFiles
                  key={open.id}
                  parent={{ inboxItemId: open.id }}
                  files={(hasFiles && full.data?.attachments) || []}
                  onBusyChange={onFilesPending}
                />
              </div>
            ) : null}
            <div className="space-y-3 border-t border-line pt-4">
              {link ? (
                <p>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    // A long site name wraps and is never cut short: its end says whose it is.
                    className={cn(
                      buttonVariants({ variant: "secondary" }),
                      "h-auto min-h-11 max-w-full whitespace-normal py-2 tablet:h-auto tablet:min-h-10",
                    )}
                  >
                    <ExternalLink aria-hidden="true" />
                    <span className="shrink-0">Open link</span>
                    <span aria-hidden="true">·</span>
                    <span className="min-w-0 wrap-anywhere font-normal">{link.site}</span>
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                </p>
              ) : null}
              {listed?.truncated ? (
                <QueryRegion query={full} loadingLabel="Loading note">
                  {(item) => <NoteBody key={item.id} text={item.content} />}
                </QueryRegion>
              ) : (
                <NoteBody key={`note-${open.id}`} text={open.content} />
              )}
            </div>
          </div>
        ) : full.data?.state === "CONVERTED" ? (
          // Reached from what it became (Related items): read only.
          <div className="space-y-3">
            <p className="text-small text-ink-muted">
              You&apos;ve sorted this item. It&apos;s kept here as it was.
            </p>
            <NoteBody key={full.data.id} text={full.data.content} />
          </div>
        ) : list.data ? (
          <EmptyState
            title="This item isn't in this list."
            description="It may have been sorted already, or it's in the other list."
          />
        ) : null}
      </SplitView>

      <NoteFormDialog
        open={filing !== null}
        onOpenChange={(next) => !next && setFiling(null)}
        onSaved={() => {
          // Like the other actions: the item has left the list, so the next one opens.
          if (filing) selection.advance(filing.id, nextAfterFiling.current);
        }}
        source={filing}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this item?"
        description="This can't be undone."
        confirmLabel="Delete"
        onConfirm={() => {
          const item = deleting;
          setDeleting(null);
          if (item)
            void run(
              item,
              "DELETE",
              () => apiFetch(`/api/inbox/${item.id}`, { method: "DELETE" }),
              "Deleted",
            );
        }}
      />
    </>
  );
}

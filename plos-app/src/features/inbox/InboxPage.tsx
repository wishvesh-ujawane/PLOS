"use client";

import * as React from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ListRow } from "@/components/ui/list-row";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { EmptyState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { formatRelativeDay, todayIst } from "@/lib/dates";
import { ApiError, apiFetch, apiFetchList, newIdempotencyKey } from "@/lib/query";

interface InboxItem {
  id: string;
  content: string;
  state: "NEW" | "PARKED" | "CONVERTED";
  createdAt: string;
}

type View = "NEW" | "PARKED";
export const INBOX_KEY = ["inbox"] as const;

/** Inbox (PRD FR-INB-01..02, DESIGN §14.3): capture, then sort into a task, a project, Parked or delete. */
export function InboxPage() {
  const client = useQueryClient();
  const [view, setView] = React.useState<View>("NEW");
  const [text, setText] = React.useState("");
  const [captureError, setCaptureError] = React.useState<string | undefined>();
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState<InboxItem | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [converting, setConverting] = React.useState<string | null>(null);
  const today = todayIst();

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

  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: INBOX_KEY }),
      client.invalidateQueries({ queryKey: ["tasks"] }),
      client.invalidateQueries({ queryKey: ["projects"] }),
    ]);

  async function run(action: () => Promise<unknown>, message: string, id?: string) {
    setError(null);
    if (id) setConverting(id);
    try {
      await action();
      notify(message);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
    } finally {
      if (id) setConverting(null);
    }
  }

  async function capture() {
    if (!text.trim()) {
      setCaptureError("Write something to capture.");
      return;
    }
    const sent = text;
    setSaving(true);
    setCaptureError(undefined);
    try {
      await apiFetch("/api/inbox", {
        method: "POST",
        body: { content: sent },
        idempotencyKey: newIdempotencyKey(),
      });
      // Keep anything typed while this capture was saving.
      setText((cur) => (cur === sent ? "" : cur));
      await refresh();
    } catch (err) {
      setCaptureError(err instanceof ApiError ? err.message : "Couldn't capture. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const title = (item: InboxItem) => item.content.slice(0, 200);
  const convert = (item: InboxItem, to: "TASK" | "PROJECT") =>
    run(
      () =>
        apiFetch(`/api/inbox/${item.id}/convert`, {
          method: "POST",
          body: { to, fields: { title: title(item) } },
        }),
      to === "TASK" ? "Turned into a task" : "Turned into a project idea",
      item.id,
    );

  return (
    <div className="mx-auto max-w-[720px] space-y-4">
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
          <Input
            aria-label="Capture a thought"
            aria-invalid={captureError ? true : undefined}
            placeholder="Capture a thought, task or idea"
            value={text}
            maxLength={500}
            onChange={(e) => setText(e.target.value)}
          />
          {captureError ? (
            <p role="alert" className="mt-1 text-small text-danger">
              {captureError}
            </p>
          ) : null}
        </div>
        <Button type="submit" loading={saving}>
          Capture
        </Button>
      </form>

      <SegmentedControl
        label="Inbox list"
        value={view}
        onChange={setView}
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
        {(data) => (
          <div className="space-y-3">
            <ul aria-label={view === "NEW" ? "New items" : "Parked items"}>
              {data.pages
                .flatMap((p) => p.items)
                .map((item) => (
                  <ListRow
                    key={item.id}
                    title={item.content}
                    secondary={
                      <span>
                        Captured{" "}
                        {formatRelativeDay(todayIst(new Date(item.createdAt)), today).toLowerCase()}
                      </span>
                    }
                    actions={
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={converting === item.id}
                          onClick={() => void convert(item, "TASK")}
                        >
                          To task
                        </Button>
                        <Menu>
                          <MenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`More for '${title(item)}'`}
                            >
                              <MoreHorizontal aria-hidden="true" />
                            </Button>
                          </MenuTrigger>
                          <MenuContent>
                            <MenuItem onSelect={() => void convert(item, "PROJECT")}>
                              To project idea
                            </MenuItem>
                            <MenuItem
                              onSelect={() =>
                                void run(
                                  () =>
                                    apiFetch(`/api/inbox/${item.id}`, {
                                      method: "PATCH",
                                      body: { state: view === "NEW" ? "PARKED" : "NEW" },
                                    }),
                                  view === "NEW" ? "Parked" : "Moved back to New",
                                )
                              }
                            >
                              {view === "NEW" ? "Park" : "Move back to New"}
                            </MenuItem>
                            <MenuSeparator />
                            <MenuItem destructive onSelect={() => setDeleting(item)}>
                              Delete
                            </MenuItem>
                          </MenuContent>
                        </Menu>
                      </>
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
            void run(() => apiFetch(`/api/inbox/${item.id}`, { method: "DELETE" }), "Deleted");
        }}
      />
    </div>
  );
}

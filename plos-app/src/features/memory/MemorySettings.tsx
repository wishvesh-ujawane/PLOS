"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Pin, Plus, Lock, User } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { SettingsGroup, SettingsRow } from "@/components/ui/settings-row";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { FilterChip, PillarChip, StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Field, Switch } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { ListRow } from "@/components/ui/list-row";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { EmptyState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { formatDay, todayIst } from "@/lib/dates";
import { isPillarKey } from "@/lib/pillars";
import { ApiError, apiFetch, queryKeys } from "@/lib/query";
import { sourceLabel } from "@/features/approvals/use-approvals";
import { usePillarOptions } from "@/features/tasks/use-tasks";
import { MemoryEditDialog } from "./MemoryEditDialog";
import {
  KIND_LABELS,
  isMemoryKind,
  useMemories,
  useMemoryMutations,
  type Memory,
  type MemoryFilters,
} from "./use-memory";

const STATUS_FILTERS: Array<{ value: Memory["status"] | undefined; label: string }> = [
  { value: undefined, label: "All" },
  { value: "ACTIVE", label: "Active" },
  { value: "PENDING", label: "Waiting for you" },
  { value: "REJECTED", label: "Never remember" },
];

/**
 * Settings → Memory (PRD §7.17, DESIGN §14.13): what PLOS remembers, where each
 * memory came from, and Pin / Edit / Delete / "Never remember this". Also the
 * "Let AI learn from journal" switch (FR-AIM-02).
 */
export function MemorySettings() {
  const [q, setQ] = React.useState("");
  const query = React.useDeferredValue(q.trim());
  const [status, setStatus] = React.useState<Memory["status"] | undefined>();
  const [kind, setKind] = React.useState<Memory["kind"] | undefined>();
  const [pillarId, setPillarId] = React.useState("");
  const filters: MemoryFilters = {
    ...(query ? { q: query } : {}),
    ...(status ? { status } : {}),
    ...(kind ? { kind } : {}),
    ...(pillarId ? { pillarId } : {}),
  };
  const list = useMemories(filters);
  const pillars = usePillarOptions();
  const { update, remove, decide } = useMemoryMutations();
  const [editing, setEditing] = React.useState<Memory | "new" | null>(null);
  const [deleting, setDeleting] = React.useState<Memory | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setError(null);
    try {
      await fn();
      notify(done);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
    }
  };

  return (
    <div className="mx-auto max-w-[1280px] space-y-6">
      <PageHeader
        back={{ href: "/settings", label: "All settings" }}
        title="Memory"
        description="Review and manage what PLOS remembers about you. Health, money and family details wait for your approval before they're used."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" />
            Add a memory
          </Button>
        }
      />

      <div className="grid items-start gap-6 desktop:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <JournalLearning />

          <div className="space-y-3">
            <Field label="Search memories">
              {(p) => (
                <Input {...p} type="search" value={q} onChange={(e) => setQ(e.target.value)} />
              )}
            </Field>
            <div className="flex flex-wrap gap-2" aria-label="Filter by status">
              {STATUS_FILTERS.map((f) => (
                <FilterChip
                  key={f.label}
                  selected={status === f.value}
                  onClick={() => setStatus(f.value)}
                >
                  {f.label}
                </FilterChip>
              ))}
            </div>
            <div className="flex flex-wrap gap-3">
              <Field label="Kind">
                {(p) => (
                  <Select
                    {...p}
                    value={kind ?? ""}
                    onChange={(e) =>
                      setKind(isMemoryKind(e.target.value) ? e.target.value : undefined)
                    }
                  >
                    <option value="">Any kind</option>
                    {Object.entries(KIND_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Pillar">
                {(p) => (
                  <Select {...p} value={pillarId} onChange={(e) => setPillarId(e.target.value)}>
                    <option value="">Any pillar</option>
                    {(pillars.data ?? []).map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
          </div>

          {error ? <Notice tone="danger">{error}</Notice> : null}

          <QueryRegion
            query={list}
            loadingLabel="Loading memories"
            isEmpty={(data) => data.pages.every((p) => p.items.length === 0)}
            empty={
              <EmptyState
                title={
                  query || status || kind || pillarId
                    ? "No memories match."
                    : "Nothing remembered yet."
                }
                description="PLOS learns from your chats and reviews, or add something yourself."
              />
            }
          >
            {(data) => (
              <div className="space-y-3">
                <ul
                  className="divide-y divide-line rounded-md border border-line bg-surface"
                  aria-label="Memories"
                >
                  {data.pages
                    .flatMap((p) => p.items)
                    .map((m) => (
                      <li key={m.id}>
                        <MemoryRow
                          memory={m}
                          onEdit={() => setEditing(m)}
                          onDelete={() => setDeleting(m)}
                          onDeleteVersion={(id) =>
                            void run(() => remove.mutateAsync(id), "Earlier version deleted")
                          }
                          busy={remove.isPending}
                          onPin={() =>
                            void run(
                              () => update.mutateAsync({ id: m.id, input: { pinned: !m.pinned } }),
                              m.pinned ? "Unpinned" : "Pinned",
                            )
                          }
                          onDecide={(decision) =>
                            void run(
                              () => decide.mutateAsync({ id: m.id, decision }),
                              decision === "approve" ? "Remembered" : "PLOS won't remember this",
                            )
                          }
                        />
                      </li>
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
        <div className="space-y-6">
          <Card variant="hero" className="space-y-2 p-5">
            <p className="flex items-center gap-2 text-subheading font-semibold text-accent">
              <Lock aria-hidden="true" className="size-4" />
              You&apos;re in control
            </p>
            <p className="text-body text-ink-muted">
              Health, money and family details wait for your approval before PLOS uses them.
            </p>
          </Card>
          <SettingsGroup title="Related settings">
            <SettingsRow
              icon={User}
              title="About me"
              description="Review your profile and notes."
              href="/profile"
            />
          </SettingsGroup>
        </div>
      </div>

      {editing !== null ? (
        <MemoryEditDialog
          key={editing === "new" ? "new" : editing.id}
          memory={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          pillars={pillars.data ?? []}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this memory?"
        description={`PLOS forgets it${deleting?.history?.length ? ", with its earlier versions" : ""}. It may learn it again later; use “Never remember this” to stop that.`}
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={() => {
          if (!deleting) return;
          void run(() => remove.mutateAsync(deleting.id), "Memory deleted").then(() =>
            setDeleting(null),
          );
        }}
      />
    </div>
  );
}

function MemoryRow({
  memory: m,
  onEdit,
  onDelete,
  onDeleteVersion,
  busy,
  onPin,
  onDecide,
}: {
  memory: Memory;
  onEdit: () => void;
  onDelete: () => void;
  onDeleteVersion: (id: string) => void;
  busy: boolean;
  onPin: () => void;
  onDecide: (decision: "approve" | "reject") => void;
}) {
  const from = `From ${sourceLabel(m.source.type).toLowerCase()} · ${formatDay(todayIst(new Date(m.createdAt)), { today: todayIst() })}`;
  return (
    <>
      <ListRow
        title={m.content}
        muted={m.status === "REJECTED"}
        secondary={
          m.source.link ? (
            <Link href={m.source.link} className="hover:underline">
              {from}
            </Link>
          ) : (
            from
          )
        }
        meta={
          <span className="flex flex-wrap items-center gap-1.5">
            {m.pinned ? (
              <StatusChip>
                <Pin aria-hidden="true" className="size-3" />
                Pinned
              </StatusChip>
            ) : null}
            <StatusChip>{KIND_LABELS[m.kind]}</StatusChip>
            {m.pillarKey && isPillarKey(m.pillarKey) ? <PillarChip pillar={m.pillarKey} /> : null}
            {m.status === "PENDING" ? (
              <StatusChip tone="attention">Waiting for you</StatusChip>
            ) : null}
            {m.status === "REJECTED" ? <StatusChip>Never remember</StatusChip> : null}
          </span>
        }
        actions={
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`More for '${m.content}'`}>
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </MenuTrigger>
            <MenuContent>
              {m.status === "PENDING" ? (
                <>
                  <MenuItem onSelect={() => onDecide("approve")}>Remember this</MenuItem>
                  <MenuItem onSelect={() => onDecide("reject")}>Never remember this</MenuItem>
                  <MenuSeparator />
                </>
              ) : null}
              {m.status === "ACTIVE" ? (
                <>
                  <MenuItem onSelect={onPin}>{m.pinned ? "Unpin" : "Pin"}</MenuItem>
                  <MenuItem onSelect={onEdit}>Edit</MenuItem>
                  <MenuItem onSelect={() => onDecide("reject")}>Never remember this</MenuItem>
                  <MenuSeparator />
                </>
              ) : null}
              <MenuItem onSelect={onDelete}>
                {m.status === "REJECTED" ? "Remove from this list" : "Delete"}
              </MenuItem>
            </MenuContent>
          </Menu>
        }
      />
      {m.replaces ? (
        <p className="px-4 pb-3 text-small text-ink-muted">Would replace: “{m.replaces.content}”</p>
      ) : null}
      {m.history?.length ? (
        <details className="px-4 pb-3 text-small text-ink-muted">
          <summary className="cursor-pointer font-semibold">
            {m.history.length === 1 ? "Earlier version" : `Earlier versions (${m.history.length})`}
          </summary>
          <ul className="mt-1 space-y-1">
            {m.history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 flex-1">
                  {h.content} · until{" "}
                  {formatDay(todayIst(new Date(h.replacedAt)), { today: todayIst() })}
                </span>
                <Button
                  size="sm"
                  variant="destructive-ghost"
                  disabled={busy}
                  aria-label={`Delete the earlier version '${h.content}'`}
                  onClick={() => onDeleteVersion(h.id)}
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}

/** "Let AI learn from journal" (FR-AIM-02, API §7.2 `aiLearnFromJournal`). */
function JournalLearning() {
  const client = useQueryClient();
  const me = useQuery({
    queryKey: queryKeys.me(),
    queryFn: () => apiFetch<{ user: { aiLearnFromJournal: boolean } }>("/api/me"),
  });
  const save = useMutation({
    mutationFn: (on: boolean) =>
      apiFetch("/api/me", { method: "PATCH", body: { aiLearnFromJournal: on } }),
    onSuccess: async (_data, on) => {
      notify(on ? "PLOS will learn from your journal" : "PLOS won't read your journal");
      await client.invalidateQueries({ queryKey: queryKeys.me() });
    },
  });
  return (
    <Card as="section" aria-labelledby="learning">
      <CardHeader>
        <CardTitle as="h2" id="learning">
          Learning
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <Switch
          label="Let AI learn from journal"
          description="When on, saved journal entries are read to learn about you, and chat can search them. Off by default."
          checked={me.data?.user.aiLearnFromJournal ?? false}
          onChange={(on) => save.mutate(on)}
        />
        {save.isError ? <Notice tone="danger">Couldn&apos;t save. Try again.</Notice> : null}
      </CardContent>
    </Card>
  );
}

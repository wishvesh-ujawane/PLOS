"use client";

import * as React from "react";
import { Plus, Lock, User } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { useSplitSelection } from "@/components/layout/use-split-selection";
import { SettingsGroup, SettingsRow } from "@/components/ui/settings-row";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { FilterChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { EmptyState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { QUOTED_IN_CHAT } from "@/lib/chat";
import { ApiError } from "@/lib/query";
import { usePillarOptions } from "@/features/tasks/use-tasks";
import { JournalLearning } from "./JournalLearning";
import { MemoryDetailSheet } from "./MemoryDetailSheet";
import { MemoryEditDialog } from "./MemoryEditDialog";
import { MemoryRow } from "./MemoryRow";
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
 * memory came from, and Pin / Edit / Delete / "Never remember this". One memory
 * opens at `?item=`. Also the "Let AI learn from journal" switch (FR-AIM-02).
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
  const { update, remove, decide, confirm } = useMemoryMutations();
  const opened = useSplitSelection();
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
  const stillTrue = (id: string) => void run(() => confirm.mutateAsync(id), "Marked as still true");
  const deleteVersion = (id: string) =>
    void run(() => remove.mutateAsync(id), "Earlier version deleted");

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
                          onOpen={() => {
                            setError(null);
                            opened.open(m.id);
                          }}
                          onStillTrue={() => stillTrue(m.id)}
                          onEdit={() => setEditing(m)}
                          onDelete={() => setDeleting(m)}
                          onDeleteVersion={deleteVersion}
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

      <MemoryDetailSheet
        id={opened.id}
        onClose={() => {
          setError(null);
          opened.close();
        }}
        onStillTrue={stillTrue}
        confirming={confirm.isPending}
        onDeleteVersion={deleteVersion}
        busy={remove.isPending}
        error={error}
      />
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
        description={`PLOS forgets it${deleting?.history?.length ? ", with its earlier versions" : ""}. It could learn it again from somewhere else; “Never remember this” stops that. ${QUOTED_IN_CHAT}`}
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

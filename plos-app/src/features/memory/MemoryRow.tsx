"use client";

import Link from "next/link";
import { MoreHorizontal, Pin } from "lucide-react";
import { PillarChip, StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ListRow } from "@/components/ui/list-row";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { sourceLabel } from "@/features/approvals/use-approvals";
import { formatDay, todayIst } from "@/lib/dates";
import { isPillarKey } from "@/lib/pillars";
import { EarlierVersions } from "./EarlierVersions";
import { KIND_LABELS, usageLine, type Memory } from "./use-memory";

/** "From chat message · 12 Dec", linked to where it came from (FR-MEM-03). */
export function MemorySource({ memory: m }: { memory: Memory }) {
  const from = `From ${sourceLabel(m.source.type).toLowerCase()} · ${formatDay(todayIst(new Date(m.createdAt)), { today: todayIst() })}`;
  return m.source.link ? (
    <Link href={m.source.link} className="hover:underline">
      {from}
    </Link>
  ) : (
    <span>{from}</span>
  );
}

export function MemoryChips({ memory: m }: { memory: Memory }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {m.pinned ? (
        <StatusChip>
          <Pin aria-hidden="true" className="size-3" />
          Pinned
        </StatusChip>
      ) : null}
      <StatusChip>{KIND_LABELS[m.kind]}</StatusChip>
      {m.pillarKey && isPillarKey(m.pillarKey) ? <PillarChip pillar={m.pillarKey} /> : null}
      {m.status === "PENDING" ? <StatusChip tone="attention">Waiting for you</StatusChip> : null}
      {m.status === "REJECTED" ? <StatusChip>Never remember</StatusChip> : null}
    </span>
  );
}

export function MemoryRow({
  memory: m,
  onOpen,
  onStillTrue,
  onEdit,
  onDelete,
  onDeleteVersion,
  busy,
  onPin,
  onDecide,
}: {
  memory: Memory;
  onOpen: () => void;
  onStillTrue: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onDeleteVersion: (id: string) => void;
  busy: boolean;
  onPin: () => void;
  onDecide: (decision: "approve" | "reject") => void;
}) {
  return (
    <>
      <ListRow
        title={m.content}
        muted={m.status === "REJECTED"}
        secondary={<MemorySource memory={m} />}
        meta={<MemoryChips memory={m} />}
        actions={
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`More for '${m.content}'`}>
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </MenuTrigger>
            <MenuContent>
              <MenuItem onSelect={onOpen}>Details</MenuItem>
              <MenuSeparator />
              {m.status === "PENDING" ? (
                <>
                  <MenuItem onSelect={() => onDecide("approve")}>Remember this</MenuItem>
                  <MenuItem onSelect={() => onDecide("reject")}>Never remember this</MenuItem>
                  <MenuSeparator />
                </>
              ) : null}
              {m.status === "ACTIVE" ? (
                <>
                  <MenuItem onSelect={onStillTrue}>Still true</MenuItem>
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
      {m.useCount ? (
        <div className="px-4 pb-1">
          <button
            type="button"
            onClick={onOpen}
            aria-label={`${usageLine(m, todayIst())}, details of '${m.content}'`}
            className="inline-flex min-h-11 items-center rounded-sm text-left text-small text-ink-muted underline-offset-2 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-accent tablet:min-h-8"
          >
            {usageLine(m, todayIst())}
          </button>
        </div>
      ) : null}
      {m.history?.length ? (
        <details className="px-4 pb-3 text-small text-ink-muted">
          <summary className="cursor-pointer font-semibold">
            {m.history.length === 1 ? "Earlier version" : `Earlier versions (${m.history.length})`}
          </summary>
          <div className="mt-1">
            <EarlierVersions versions={m.history} busy={busy} onDelete={onDeleteVersion} />
          </div>
        </details>
      ) : null}
    </>
  );
}

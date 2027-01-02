"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { formatDay, todayIst } from "@/lib/dates";
import { ApiError } from "@/lib/query";
import { TABLET_UP, useMediaQuery } from "@/lib/use-media-query";
import { EarlierVersions } from "./EarlierVersions";
import { MemoryChips, MemorySource } from "./MemoryRow";
import { usageLine, useMemory, type MemoryDetail } from "./use-memory";

/**
 * One memory opened (FR-MEM-04, DESIGN §14.13): its past, when and where it was
 * used, and "Still true". A side panel from 700 px, a sheet on a phone.
 */
export function MemoryDetailSheet({
  id,
  onClose,
  onStillTrue,
  confirming,
  onDeleteVersion,
  busy,
  error,
}: {
  id: string | null;
  onClose: () => void;
  onStillTrue: (id: string) => void;
  confirming: boolean;
  onDeleteVersion: (id: string) => void;
  busy: boolean;
  /** Why the last change from here didn't work; the page's own notice is behind the sheet. */
  error: string | null;
}) {
  const wide = useMediaQuery(TABLET_UP);
  const memory = useMemory(id);
  const m = memory.data;
  return (
    <Sheet
      open={id !== null}
      onOpenChange={(open) => !open && onClose()}
      title="Memory"
      side={wide ? "right" : "bottom"}
      footer={
        m?.status === "ACTIVE" ? (
          <Button loading={confirming} onClick={() => onStillTrue(m.id)}>
            Still true
          </Button>
        ) : undefined
      }
    >
      {error ? (
        <Notice tone="danger" className="mb-4">
          {error}
        </Notice>
      ) : null}
      {m ? (
        <Detail memory={m} busy={busy} onDeleteVersion={onDeleteVersion} />
      ) : memory.error instanceof ApiError && memory.error.status === 404 ? (
        <Notice tone="danger">This memory doesn&apos;t exist or was deleted.</Notice>
      ) : memory.isError ? (
        <ErrorState
          message="Couldn't load this memory. Your data is safe. Try again."
          onRetry={() => void memory.refetch()}
        />
      ) : (
        <SkeletonRegion label="Loading memory" lines={5} />
      )}
    </Sheet>
  );
}

function Detail({
  memory: m,
  busy,
  onDeleteVersion,
}: {
  memory: MemoryDetail;
  busy: boolean;
  onDeleteVersion: (id: string) => void;
}) {
  const today = todayIst();
  const day = (iso: string) => formatDay(todayIst(new Date(iso)), { today });
  return (
    <div className="space-y-4">
      <p className="whitespace-pre-wrap break-words text-body">{m.content}</p>
      <MemoryChips memory={m} />
      <div className="space-y-1 text-small text-ink-muted">
        <p>
          <MemorySource memory={m} />
        </p>
        <p>{usageLine(m, today)}</p>
        {m.checkedAt ? <p>Last checked {day(m.checkedAt)}</p> : null}
        {m.status === "ACTIVE" && m.expiresAt ? (
          <p>Forgotten on {day(m.expiresAt)} unless it&apos;s still true.</p>
        ) : null}
      </div>
      <Section title="Chats that used it">
        {m.chats.length === 0 ? (
          <p className="text-small text-ink-muted">No chat reply has used it yet.</p>
        ) : (
          <ul aria-label="Chats that used it" className="divide-y divide-line">
            {m.chats.map((chat) => (
              <li key={chat.id}>
                <Link
                  href={`/chat?s=${chat.id}`}
                  className="flex min-h-11 items-center justify-between gap-3 py-2 text-body hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <span className="min-w-0 break-words">{chat.title}</span>
                  <span className="shrink-0 text-small text-ink-muted">{day(chat.usedAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>
      {m.history?.length ? (
        <Section title="Earlier versions">
          <div className="text-small text-ink-muted">
            <EarlierVersions versions={m.history} busy={busy} onDelete={onDeleteVersion} />
          </div>
        </Section>
      ) : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1 border-t border-line pt-4">
      <h3 className="text-small font-semibold text-ink-muted">{title}</h3>
      {children}
    </section>
  );
}

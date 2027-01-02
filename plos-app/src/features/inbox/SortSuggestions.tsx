"use client";

import * as React from "react";
import Link from "next/link";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import {
  acceptSuggestions,
  sortInParts,
  splitForReview,
  splitNote,
  type SortRun,
} from "@/lib/inbox-sort";
import { ApiError, apiFetch, refreshAfter } from "@/lib/query";
import type { SortResult, Suggestion } from "@/lib/validations/inbox";

const FIRST_PART = { part: 1, parts: null, more: false };

const LABELS: Record<string, string> = {
  "task.create": "Task",
  "idea.create": "Idea",
  "person.create": "Person",
  "note.create": "Note",
  "memory.create": "Memory",
};

const label = (s: Suggestion) =>
  s.noteKind === "DECISION" ? "Decision" : (LABELS[s.type] ?? "Suggestion");

function SuggestionList({ items }: { items: Suggestion[] }) {
  return (
    <ul>
      {items.map((s) => (
        <li key={s.id} className="flex gap-4 border-t border-line py-2 text-body first:border-t-0">
          <span className="w-20 shrink-0 text-ink-muted">{label(s)}</span>
          <span className="min-w-0 flex-1 break-words">{s.title}</span>
        </li>
      ))}
    </ul>
  );
}

function ApprovalsLink({ children }: { children: React.ReactNode }) {
  return (
    <Link
      href="/approvals"
      className="inline-flex min-h-11 items-center text-body text-accent underline tablet:min-h-8"
    >
      {children}
    </Link>
  );
}

/**
 * "Sort with AI" on an inbox note (V2 §9.1): accept what is safe to accept unread, and decide
 * the rest singly in Approvals (FR-INB-06). A long note is sorted part by part.
 */
export function SortSuggestions({ itemId }: { itemId: string }) {
  const client = useQueryClient();
  const key = ["inbox", "suggestions", itemId] as const;
  // Kept in the cache, so a sort carries on, and still shows, after opening something else.
  const runKey = ["inbox-sort", itemId] as const;
  const url = `/api/inbox/${itemId}/sort`;
  const [accepting, setAccepting] = React.useState(false);
  const [unaccepted, setUnaccepted] = React.useState(0);
  const query = useQuery({ queryKey: key, queryFn: () => apiFetch<Suggestion[]>(url) });
  const { data: run } = useQuery<SortRun>({
    queryKey: runKey,
    queryFn: skipToken,
    gcTime: Infinity,
  });
  const waiting = query.data ?? [];
  const { ready, review } = splitForReview(waiting);
  const sorting = run?.state === "SORTING";
  const busy = sorting || accepting;

  async function sort(from: Parameters<typeof sortInParts>[0] = FIRST_PART) {
    setUnaccepted(0);
    // The page has loaded a long note in full, so even part 1 can say how many there are.
    const note = client.getQueryData<{ content: string }>(["inbox", "item", itemId]);
    await sortInParts(
      { ...from, parts: from.parts ?? (note ? splitNote(note.content).length : null) },
      (part) => apiFetch<SortResult>(url, { method: "POST", body: { part } }),
      (found) => client.setQueryData(key, found),
      (next) => client.setQueryData(runKey, next),
    );
    await refreshAfter(client, "approvals");
  }

  async function accept() {
    setAccepting(true);
    setUnaccepted(0);
    try {
      const { accepted, failed } = await acceptSuggestions(ready, {
        actions: async (ids) => {
          const { results } = await apiFetch<{ results: Array<{ ok: boolean }> }>(
            "/api/ai-actions/bulk",
            { method: "POST", body: { ids, decision: "APPROVE" } },
          );
          return results;
        },
        memory: (id) => apiFetch(`/api/memories/${id}/approve`, { method: "POST" }),
      });
      if (accepted > 0) notify(`Accepted ${accepted}`);
      setUnaccepted(failed);
    } finally {
      await refreshAfter(client, "approvals");
      await client.invalidateQueries({ queryKey: key });
      setAccepting(false);
    }
  }

  return (
    <section aria-label="AI suggestions" className="space-y-3 border-t border-line pt-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" loading={sorting} disabled={busy} onClick={() => void sort()}>
          <Sparkles aria-hidden="true" />
          Sort with AI
        </Button>
        <span role="status" className="text-small text-ink-muted">
          {run?.state === "SORTING" && run.parts !== null && run.parts > 1
            ? `Sorting part ${run.part} of ${run.parts}…`
            : null}
        </span>
      </div>
      {run?.state === "STOPPED" ? (
        <div className="space-y-2">
          <Notice tone="danger">
            {run.error instanceof ApiError ? run.error.message : "Couldn't sort. Try again."}
          </Notice>
          {run.part > 1 ? (
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => void sort(run)}>
              Continue from part {run.part}
            </Button>
          ) : null}
        </div>
      ) : null}
      {run?.state === "DONE" && run.found === 0 ? <Notice>Nothing new to suggest.</Notice> : null}
      {run && run.state !== "SORTING" && run.more ? (
        <Notice>There may be more in this note. Decide these, then sort again.</Notice>
      ) : null}
      {unaccepted > 0 ? (
        <Notice tone="danger">
          {unaccepted} couldn&apos;t be accepted.{" "}
          {unaccepted === 1 ? "It's listed below." : "They're listed below."}
        </Notice>
      ) : null}
      <QueryRegion query={query} loadingLabel="Loading suggestions">
        {() =>
          waiting.length > 0 ? (
            <div className="space-y-3">
              <h3 className="text-subheading font-semibold">Suggestions</h3>
              {ready.length > 0 ? (
                <>
                  <SuggestionList items={ready} />
                  <div className="flex flex-wrap items-center gap-3">
                    <Button loading={accepting} disabled={busy} onClick={() => void accept()}>
                      Accept {ready.length}
                    </Button>
                    {review.length === 0 ? (
                      <ApprovalsLink>Edit or reject in Approvals</ApprovalsLink>
                    ) : null}
                  </div>
                </>
              ) : null}
              {review.length > 0 ? (
                <div className="space-y-2">
                  <h4 className="text-body font-semibold">Needs your review</h4>
                  <SuggestionList items={review} />
                  <ApprovalsLink>Review in Approvals</ApprovalsLink>
                </div>
              ) : null}
            </div>
          ) : null
        }
      </QueryRegion>
    </section>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import { acceptSuggestions, splitForReview } from "@/lib/inbox-sort";
import { ApiError, apiFetch, refreshAfter } from "@/lib/query";
import type { Suggestion } from "@/lib/validations/inbox";

const LABELS: Record<string, string> = {
  "task.create": "Task",
  "idea.create": "Idea",
  "person.create": "Person",
  "memory.create": "Memory",
};

function SuggestionList({ items }: { items: Suggestion[] }) {
  return (
    <ul>
      {items.map((s) => (
        <li key={s.id} className="flex gap-4 border-t border-line py-2 text-body first:border-t-0">
          <span className="w-20 shrink-0 text-ink-muted">{LABELS[s.type] ?? "Suggestion"}</span>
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
 * the rest singly in Approvals (FR-INB-06).
 */
export function SortSuggestions({ itemId }: { itemId: string }) {
  const client = useQueryClient();
  const key = ["inbox", "suggestions", itemId] as const;
  const url = `/api/inbox/${itemId}/sort`;
  const [busy, setBusy] = React.useState<"SORT" | "ACCEPT" | null>(null);
  const [message, setMessage] = React.useState<{ tone: "danger" | "neutral"; text: string }>();
  const query = useQuery({ queryKey: key, queryFn: () => apiFetch<Suggestion[]>(url) });
  const waiting = query.data ?? [];
  const { ready, review } = splitForReview(waiting);

  async function sort() {
    setBusy("SORT");
    setMessage(undefined);
    try {
      const found = await apiFetch<Suggestion[]>(url, { method: "POST" });
      client.setQueryData(key, found);
      if (found.length === 0) setMessage({ tone: "neutral", text: "Nothing new to suggest." });
      await refreshAfter(client, "approvals");
    } catch (err) {
      setMessage({
        tone: "danger",
        text: err instanceof ApiError ? err.message : "Couldn't sort. Try again.",
      });
    } finally {
      setBusy(null);
    }
  }

  async function accept() {
    setBusy("ACCEPT");
    setMessage(undefined);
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
      if (failed > 0) {
        setMessage({
          tone: "danger",
          text: `${failed} couldn't be accepted. ${failed === 1 ? "It's" : "They're"} listed below.`,
        });
      }
    } finally {
      await refreshAfter(client, "approvals");
      await client.invalidateQueries({ queryKey: key });
      setBusy(null);
    }
  }

  return (
    <section aria-label="AI suggestions" className="space-y-3 border-t border-line pt-4">
      <Button
        variant="secondary"
        loading={busy === "SORT"}
        disabled={busy !== null}
        onClick={() => void sort()}
      >
        <Sparkles aria-hidden="true" />
        Sort with AI
      </Button>
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <QueryRegion query={query} loadingLabel="Loading suggestions">
        {() =>
          waiting.length > 0 ? (
            <div className="space-y-3">
              <h3 className="text-subheading font-semibold">Suggestions</h3>
              {ready.length > 0 ? (
                <>
                  <SuggestionList items={ready} />
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      loading={busy === "ACCEPT"}
                      disabled={busy !== null}
                      onClick={() => void accept()}
                    >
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

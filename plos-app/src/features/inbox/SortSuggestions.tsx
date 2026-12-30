"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import { ApiError, apiFetch, refreshAfter } from "@/lib/query";
import type { Suggestion } from "@/lib/validations/inbox";

const LABELS: Record<string, string> = {
  "task.create": "Task",
  "idea.create": "Idea",
  "person.create": "Person",
  "memory.create": "Memory",
};

/** "Sort with AI" on an inbox note (V2 §9.1): accept everything, or decide singly in Approvals. */
export function SortSuggestions({ itemId }: { itemId: string }) {
  const client = useQueryClient();
  const key = ["inbox", "suggestions", itemId] as const;
  const url = `/api/inbox/${itemId}/sort`;
  const [busy, setBusy] = React.useState<"SORT" | "ACCEPT" | null>(null);
  const [message, setMessage] = React.useState<{ tone: "danger" | "neutral"; text: string }>();
  const query = useQuery({ queryKey: key, queryFn: () => apiFetch<Suggestion[]>(url) });
  const waiting = query.data ?? [];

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

  async function acceptAll() {
    setBusy("ACCEPT");
    setMessage(undefined);
    try {
      const ids = waiting.filter((s) => s.kind === "ACTION").map((s) => s.id);
      let failed = 0;
      if (ids.length > 0) {
        const { results } = await apiFetch<{ results: Array<{ ok: boolean }> }>(
          "/api/ai-actions/bulk",
          { method: "POST", body: { ids, decision: "APPROVE" } },
        );
        failed += results.filter((r) => !r.ok).length;
      }
      // Memories have no bulk endpoint (API §7.16).
      for (const memory of waiting.filter((s) => s.kind === "MEMORY")) {
        await apiFetch(`/api/memories/${memory.id}/approve`, { method: "POST" }).catch(() => {
          failed += 1;
        });
      }
      notify(`Accepted ${waiting.length - failed}`);
      if (failed > 0) {
        setMessage({
          tone: "danger",
          text: `${failed} couldn't be accepted. They're listed below.`,
        });
      }
    } catch (err) {
      setMessage({
        tone: "danger",
        text: err instanceof ApiError ? err.message : "Couldn't accept. Try again.",
      });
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
              <ul>
                {waiting.map((s) => (
                  <li
                    key={s.id}
                    className="flex gap-4 border-t border-line py-2 text-body first:border-t-0"
                  >
                    <span className="w-20 shrink-0 text-ink-muted">
                      {LABELS[s.type] ?? "Suggestion"}
                    </span>
                    <span className="min-w-0 flex-1 break-words">{s.title}</span>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  loading={busy === "ACCEPT"}
                  disabled={busy !== null}
                  onClick={() => void acceptAll()}
                >
                  Accept all
                </Button>
                <Link href="/approvals" className="text-body text-accent underline">
                  Edit or reject in Approvals
                </Link>
              </div>
            </div>
          ) : null
        }
      </QueryRegion>
    </section>
  );
}

"use client";

import * as React from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { relativeDayInText, todayIst } from "@/lib/dates";
import { apiFetch, apiFetchList, idempotencyKeys } from "@/lib/query";
import type { MemoryCreateInput, MemoryUpdateInput } from "@/lib/validations/memory";
import { APPROVALS_KEY } from "@/features/approvals/use-approvals";
import { CHAT_KEY } from "@/features/chat/use-chat";

export interface Memory {
  id: string;
  kind: "FACT" | "PREFERENCE" | "CONTEXT" | "GOAL";
  pillarId: string | null;
  pillarKey: string | null;
  content: string;
  salience: number;
  sensitivity: "NORMAL" | "PERSONAL" | "SENSITIVE";
  status: "ACTIVE" | "PENDING" | "REJECTED";
  source: { type: string; id: string | null; link: string | null };
  pinned: boolean;
  expiresAt: string | null;
  lastUsedAt: string | null;
  /** Optional, like the two below: the phone's copy of this shape doesn't read them. */
  useCount?: number;
  checkedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  /** A waiting change to a memory: what it would replace. */
  replaces?: { id: string; content: string } | null;
  /** Earlier versions, newest first. */
  history?: Array<{ id: string; content: string; replacedAt: string }>;
}

/** One memory opened, with the last chats that used it (API §7.16). */
export type MemoryDetail = Memory & {
  chats: Array<{ id: string; title: string; usedAt: string }>;
};

export interface MemoryFilters {
  q?: string;
  status?: Memory["status"];
  kind?: Memory["kind"];
  pillarId?: string;
  sourceType?: string;
}

export const MEMORIES_KEY = ["memories"] as const;

export const KIND_LABELS: Record<Memory["kind"], string> = {
  FACT: "Fact",
  PREFERENCE: "Preference",
  CONTEXT: "Context",
  GOAL: "Goal",
};

export function isMemoryKind(value: string): value is Memory["kind"] {
  return value in KIND_LABELS;
}

/** How often and when a memory was last given to the AI (FR-MEM-04). */
export function usageLine(m: Pick<Memory, "useCount" | "lastUsedAt">, today: string): string {
  if (!m.useCount || !m.lastUsedAt) return "Not used yet";
  const times = m.useCount === 1 ? "once" : `${m.useCount} times`;
  return `Used ${times} · last ${relativeDayInText(todayIst(new Date(m.lastUsedAt)), today)}`;
}

export function useMemory(id: string | null) {
  return useQuery({
    queryKey: [...MEMORIES_KEY, "detail", id],
    enabled: id !== null,
    queryFn: () => apiFetch<MemoryDetail>(`/api/memories/${id}`),
  });
}

export function useMemories(filters: MemoryFilters) {
  return useInfiniteQuery({
    queryKey: [...MEMORIES_KEY, "list", filters],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const qs = new URLSearchParams();
      for (const [key, value] of Object.entries(filters)) if (value) qs.set(key, value);
      if (pageParam) qs.set("cursor", pageParam);
      const { data, meta } = await apiFetchList<Memory[]>(`/api/memories?${qs}`);
      return {
        items: data,
        nextCursor: typeof meta.nextCursor === "string" ? meta.nextCursor : null,
      };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

/** All memory changes refresh the list, the Approvals count and what chat replies show. */
export function useMemoryMutations() {
  const client = useQueryClient();
  const [keyFor] = React.useState(() => idempotencyKeys());
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: MEMORIES_KEY });
    await client.invalidateQueries({ queryKey: APPROVALS_KEY });
    await client.invalidateQueries({ queryKey: CHAT_KEY });
  };
  return {
    confirm: useMutation({
      mutationFn: (id: string) =>
        apiFetch<Memory>(`/api/memories/${id}/confirm`, { method: "POST" }),
      onSuccess: refresh,
    }),
    create: useMutation({
      mutationFn: (input: MemoryCreateInput) =>
        apiFetch<Memory>("/api/memories", {
          method: "POST",
          body: input,
          idempotencyKey: keyFor(input),
        }),
      onSuccess: () => {
        keyFor.reset();
        return refresh();
      },
    }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: MemoryUpdateInput }) =>
        apiFetch<Memory>(`/api/memories/${id}`, { method: "PATCH", body: input }),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => apiFetch<null>(`/api/memories/${id}`, { method: "DELETE" }),
      onSuccess: refresh,
    }),
    decide: useMutation({
      mutationFn: ({ id, decision }: { id: string; decision: "approve" | "reject" }) =>
        apiFetch<Memory>(`/api/memories/${id}/${decision}`, { method: "POST" }),
      onSuccess: refresh,
    }),
  };
}

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type {
  MemoryCreateRequest,
  MemoryUpdateRequest,
} from "@/lib/validations/memory";

export type AiMemoryKind = "FACT" | "PREFERENCE" | "CONTEXT" | "GOAL";
export type AiMemorySource = "CHAT" | "SYSTEM" | "MANUAL";

export interface AiMemory {
  id: string;
  kind: AiMemoryKind;
  content: string;
  salience: number;
  source: AiMemorySource;
  sourceSessionId: string | null;
  pinned: boolean;
  expiresAt: string | null;
  lastUsedAt: string | null;
  useCount: number;
  createdAt: string;
  updatedAt: string;
}

export function useMemories(opts: { kind?: AiMemoryKind; q?: string } = {}) {
  const qp = new URLSearchParams();
  if (opts.kind) qp.set("kind", opts.kind);
  if (opts.q) qp.set("q", opts.q);
  const qs = qp.toString();
  return useQuery({
    queryKey: ["ai-memory", opts],
    queryFn: () =>
      api<{ memories: AiMemory[] }>(`/api/ai/memory${qs ? `?${qs}` : ""}`).then(
        (r) => r.memories,
      ),
  });
}

export function useCreateMemory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: MemoryCreateRequest) =>
      api<{ memory: AiMemory }>("/api/ai/memory", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-memory"] }),
  });
}

export function useUpdateMemory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: { id: string } & MemoryUpdateRequest) =>
      api<{ memory: AiMemory }>(`/api/ai/memory/${id}`, {
        method: "PATCH",
        body: patch,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-memory"] }),
  });
}

export function useDeleteMemory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<{ ok: true }>(`/api/ai/memory/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-memory"] }),
  });
}

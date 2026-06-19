"use client";

/**
 * Per-user AI provider preference (ADL #34, 2026-06-19).
 * `null` aiProvider = use server default chain.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";

export type AiProviderId = "ollama" | "gemini" | "openai" | "anthropic" | "groq";

export interface AiProviderState {
  aiProvider: AiProviderId | null;
  available: Record<AiProviderId, boolean>;
}

const KEY = ["ai-provider"] as const;

export function useAiProvider() {
  return useQuery({
    queryKey: KEY,
    queryFn: () => api<AiProviderState>("/api/user/ai-provider"),
    staleTime: 60_000,
  });
}

export function useUpdateAiProvider() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (aiProvider: AiProviderId | null) =>
      api<{ ok: true; aiProvider: AiProviderId | null }>(
        "/api/user/ai-provider",
        { method: "PATCH", body: { aiProvider } },
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

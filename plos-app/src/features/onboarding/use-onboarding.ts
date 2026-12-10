"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, queryKeys } from "@/lib/query";
import type { RoutineInput, RoutineSuggestion } from "@/lib/validations/onboarding";

/** Onboarding wizard data (PRD FR-ONB-01..03; API §7.2, §7.11, §7.19). */
export interface LifeBoardPreview {
  id: string;
  counts: {
    pillars: number;
    focus: number;
    journalDays: number;
    visions: number;
    projects: number;
    inbox: number;
    reviews: number;
  };
  notices: string[];
}

export interface LifeBoardResult {
  created: LifeBoardPreview["counts"];
}

export interface ProfileResult {
  proposals: Array<{ id: string; kind: "ACTION" | "MEMORY"; type: string; title: string }>;
  routine: RoutineSuggestion | null;
  aiStatus: "OK";
}

export interface Me {
  user: {
    firstName: string | null;
    quietStartMin: number;
    quietEndMin: number;
    onboardedAt: string | null;
  };
}

export const ME_KEY = queryKeys.me();

export function useMe() {
  return useQuery({ queryKey: ME_KEY, queryFn: () => apiFetch<Me>("/api/me") });
}

/**
 * Vision photos aren't imported (owner decision 10 Dec 2026), so they're
 * replaced by a marker before upload: a backup with photos stays well under
 * the 1 MB limit, and the preview can still say how many were left out.
 */
async function withoutPhotos(file: File): Promise<File> {
  const text = await file.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return file;
  }
  const visions = (data as { visions?: unknown }).visions;
  if (!Array.isArray(visions)) return file;
  const slim = {
    ...(data as Record<string, unknown>),
    visions: visions.map((v: unknown) =>
      v && typeof v === "object" && typeof (v as { img?: unknown }).img === "string"
        ? { ...v, img: (v as { img: string }).img.startsWith("data:image/") ? "data:image/" : "" }
        : v,
    ),
  };
  return new File([JSON.stringify(slim)], file.name, { type: "application/json" });
}

export function useLifeBoardUpload() {
  return useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.set("file", await withoutPhotos(file));
      return apiFetch<LifeBoardPreview>("/api/imports/lifeboard", { method: "POST", body: form });
    },
  });
}

export function useLifeBoardConfirm() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<LifeBoardResult>(`/api/imports/${id}/confirm`, { method: "POST" }),
    onSuccess: () => client.invalidateQueries(),
  });
}

export function discardImport(id: string) {
  return apiFetch(`/api/imports/${id}`, { method: "DELETE" }).catch(() => null);
}

export function useProfileImport() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (markdown: string) =>
      apiFetch<ProfileResult>("/api/onboarding/profile", { method: "POST", body: { markdown } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["approvals"] }),
  });
}

export function useSaveRoutine() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (routine: RoutineInput) =>
      apiFetch<Me>("/api/onboarding/routine", { method: "POST", body: routine }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ME_KEY }),
        client.invalidateQueries({ queryKey: ["planning"] }),
      ]),
  });
}

/** Renames pillars one by one (PATCH /api/pillars/:id). */
export function useRenamePillars() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (changes: Array<{ id: string; name: string }>) => {
      for (const c of changes) {
        await apiFetch(`/api/pillars/${c.id}`, { method: "PATCH", body: { name: c.name } });
      }
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["pillars"] }),
  });
}

/** Saves the pillar order (POST /api/pillars/reorder, all 8 ids). */
export function useReorderPillars() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) =>
      apiFetch("/api/pillars/reorder", { method: "POST", body: { ids } }),
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ["pillars"] }),
        client.invalidateQueries({ queryKey: ["board"] }),
      ]),
  });
}

export function useCompleteOnboarding() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<Me>("/api/onboarding/complete", { method: "POST" }),
    onSuccess: () => client.invalidateQueries({ queryKey: ME_KEY }),
  });
}

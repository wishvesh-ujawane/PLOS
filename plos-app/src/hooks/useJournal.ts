"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type { JournalUpsertInput } from "@/lib/validations/journal";

export interface JournalEntry {
  id: string;
  date: string;
  mood: string | null;
  contentText: string;
  contentJson?: unknown;
  updatedAt: string;
}

export function useJournalDay(date: string) {
  return useQuery({
    queryKey: ["journal", "day", date],
    queryFn: () => api<JournalEntry | null>(`/api/journal?date=${date}`),
    enabled: !!date,
  });
}

export function useJournalList(q?: string) {
  return useQuery({
    queryKey: ["journal", "list", q ?? ""],
    queryFn: () => api<JournalEntry[]>(`/api/journal${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  });
}

export function useUpsertJournal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: JournalUpsertInput) =>
      api<JournalEntry>("/api/journal", { method: "PUT", body: input }),
    onSuccess: (entry) => {
      qc.invalidateQueries({ queryKey: ["journal"] });
      if (entry?.date) {
        const day = typeof entry.date === "string" ? entry.date.slice(0, 10) : "";
        if (day) qc.invalidateQueries({ queryKey: ["journal", "day", day] });
      }
    },
  });
}

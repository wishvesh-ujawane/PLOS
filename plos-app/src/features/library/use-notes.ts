"use client";

import { useQuery } from "@tanstack/react-query";
import type { Attachment } from "@/features/attachments/upload";
import type { NoteKind } from "@/lib/notes";
import { apiFetch } from "@/lib/query";

/** Mirrors `NoteDto` (src/server/notes/service.ts, API §7.6b). */
export interface Note {
  id: string;
  kind: NoteKind;
  title: string;
  body: string;
  truncated: boolean;
  url: string | null;
  pillarId: string | null;
  options: string | null;
  reasoning: string | null;
  expected: string | null;
  reviewOn: string | null;
  outcome: string | null;
  reviewedAt: string | null;
  useWithAi: boolean;
  updatedAt: string;
  attachmentCount: number;
  /** In `GET /api/notes/:id` only. */
  attachments?: Attachment[];
}

export const NOTES_KEY = ["notes"] as const;

/** One item with all of its text; lists carry only the start of it. */
export function useNote(id: string | null) {
  return useQuery({
    queryKey: [...NOTES_KEY, "item", id],
    enabled: id !== null,
    queryFn: () => apiFetch<Note>(`/api/notes/${id}`),
    gcTime: 0,
  });
}

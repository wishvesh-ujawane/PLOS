"use client";

import type { NoteKind } from "@/lib/notes";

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
  useWithAi: boolean;
  updatedAt: string;
}

export const NOTES_KEY = ["notes"] as const;

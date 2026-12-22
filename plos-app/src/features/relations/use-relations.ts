"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, refreshAfter } from "@/lib/query";

/** Mirrors the DTOs in src/server/relations/service.ts (API §7.14). */
export interface Person {
  id: string;
  name: string;
  relationship: string | null;
  city: string | null;
  notes: string | null;
  contactEveryDays: number | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  lastContactOn: string | null;
  dueToReachOut: boolean;
}

export interface ContactLog {
  id: string;
  personId: string;
  contactedOn: string;
  note: string | null;
  createdAt: string;
}

export interface KeyDate {
  id: string;
  personId: string | null;
  title: string;
  date: string;
  repeatsYearly: boolean;
  leadDays: number[];
  createdAt: string;
  updatedAt: string;
  nextOccurrence: string | null;
}

export interface PersonDetail extends Person {
  keyDates: KeyDate[];
  contacts: ContactLog[];
}

export interface UpcomingKeyDate {
  keyDate: KeyDate;
  nextOccurrence: string;
  daysAway: number;
}

export const PEOPLE_KEY = ["people"] as const;
export const KEY_DATES_KEY = ["key-dates"] as const;

export function usePeople(archived = false, enabled = true) {
  return useQuery({
    enabled,
    queryKey: [...PEOPLE_KEY, "list", { archived }],
    queryFn: () => apiFetch<Person[]>(`/api/people${archived ? "?archived=true" : ""}`),
  });
}

export function usePerson(id: string | null) {
  return useQuery({
    enabled: id !== null,
    queryKey: [...PEOPLE_KEY, "detail", id],
    queryFn: () => apiFetch<PersonDetail>(`/api/people/${id}`),
  });
}

export function useUpcomingKeyDates(days: 14 | 30 = 30) {
  return useQuery({
    queryKey: [...KEY_DATES_KEY, "upcoming", days],
    queryFn: () => apiFetch<UpcomingKeyDate[]>(`/api/key-dates/upcoming?days=${days}`),
  });
}

export function useRefreshRelations() {
  const client = useQueryClient();
  return () => refreshAfter(client, "relations");
}

export const LEAD_DAY_OPTIONS = [30, 14, 7, 3, 1] as const;

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/query";
import type { Channel, NotificationType } from "@/lib/notifications";

/** Settings → Notifications data (API §7.2 quiet hours, §7.17). */
export interface Pref {
  type: NotificationType;
  channel: Channel;
  enabled: boolean;
  timeMin: number | null;
}

export interface Device {
  id: string;
  kind: "WEB_PUSH" | "FCM";
  deviceLabel: string;
  active: boolean;
  failureCount: number;
  lastSuccessAt: string | null;
  /** The Android app: when it was last opened or synced. */
  lastSeenAt?: string | null;
}

const PREFS_KEY = ["notifications", "prefs"] as const;
const DEVICES_KEY = ["notifications", "devices"] as const;

export function usePrefs() {
  return useQuery({
    queryKey: PREFS_KEY,
    queryFn: () => apiFetch<Pref[]>("/api/notifications/prefs"),
  });
}

export function useSavePrefs() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (prefs: Pref[]) =>
      apiFetch<Pref[]>("/api/notifications/prefs", { method: "PUT", body: { prefs } }),
    onSuccess: (data) => client.setQueryData(PREFS_KEY, data),
  });
}

export function useQuietHours() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch<{ user: { quietStartMin: number; quietEndMin: number } }>("/api/me"),
  });
}

export function useSaveQuietHours() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (q: { quietStartMin: number; quietEndMin: number }) =>
      apiFetch("/api/me", { method: "PATCH", body: q }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["me"] }),
  });
}

export function useDevices() {
  return useQuery({
    queryKey: DEVICES_KEY,
    queryFn: () => apiFetch<Device[]>("/api/push/subscriptions"),
  });
}

export function useRegisterDevice() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      endpoint: string;
      keys: { p256dh: string; auth: string };
      deviceLabel: string;
    }) => apiFetch<{ id: string }>("/api/push/subscriptions", { method: "POST", body }),
    onSuccess: () => client.invalidateQueries({ queryKey: DEVICES_KEY }),
  });
}

export function useRemoveDevice() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/api/push/subscriptions/${id}`, { method: "DELETE" }),
    onSuccess: () => client.invalidateQueries({ queryKey: DEVICES_KEY }),
  });
}

export function useSendTest() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { channel: Channel; subscriptionId?: string }) =>
      apiFetch<{ status: "SENT" | "FAILED" | "SKIPPED" }>("/api/notifications/test", {
        method: "POST",
        body,
      }),
    onSettled: () => client.invalidateQueries({ queryKey: DEVICES_KEY }),
  });
}

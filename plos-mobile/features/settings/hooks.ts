import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { ApiError } from "~/lib/api/client";
import { useApi, useSyncStatus } from "~/lib/sync/provider";
import {
  aiModelSchema,
  aiUsageSchema,
  deviceListSchema,
  diagnosticsSchema,
  meSchema,
  metricsSchema,
  pillarListSchema,
  prefListSchema,
  routineSuggestionsSchema,
  tokenListSchema,
  type Pref,
} from "./schemas";

export type { Device, Me, Pref } from "./schemas";

/**
 * Settings (API §7.2, §7.17–§7.19). Changes to settings are online-only (PRD
 * FR-MOB-06); saved values still show offline.
 */
export const ME_KEY = ["me"] as const;

function useGet<T>(key: readonly unknown[], path: string, schema: z.ZodType<T>) {
  const api = useApi();
  return useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => (await api.request(path, { schema, signal })).data,
  });
}

export const useMe = () => useGet(ME_KEY, "/api/me", meSchema);
export const usePrefs = () =>
  useGet(["notifications", "prefs"], "/api/notifications/prefs", prefListSchema);
export const useDevices = () =>
  useGet(["notifications", "devices"], "/api/push/subscriptions", deviceListSchema);
export const useAiModel = () => useGet(["ai", "model"], "/api/ai/model", aiModelSchema);
export const useTokens = () => useGet(["tokens"], "/api/tokens", tokenListSchema);
export const useDiagnostics = () => useGet(["diagnostics"], "/api/diagnostics", diagnosticsSchema);
export const usePillars = () => useGet(["pillars", "settings"], "/api/pillars", pillarListSchema);
export const useAiUsage = (month: string) =>
  useGet(["ai", "usage", month], `/api/ai-usage?month=${month}`, aiUsageSchema);
export const useMetrics = () => useGet(["success-metrics"], "/api/metrics", metricsSchema);

/** Every settings change, each refreshing what it touches. */
export function useSettingsChanges() {
  const api = useApi();
  const client = useQueryClient();
  const send = <T>(
    method: "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
  ) =>
    api
      .request(path, { method, ...(body !== undefined ? { body } : {}), schema })
      .then((r) => r.data);
  const refresh =
    (...keys: string[]) =>
    () =>
      Promise.all(keys.map((k) => client.invalidateQueries({ queryKey: [k] })));
  return {
    me: useMutation({
      mutationFn: (body: Record<string, unknown>) => send("PATCH", "/api/me", body, meSchema),
      onSettled: refresh("me", "planning", "board"),
    }),
    suggestRoutine: useMutation({
      mutationFn: () =>
        send("POST", "/api/planning/templates/suggest", undefined, routineSuggestionsSchema),
      onSettled: refresh("approvals"),
    }),
    prefs: useMutation({
      mutationFn: (prefs: Pref[]) =>
        send("PUT", "/api/notifications/prefs", { prefs }, prefListSchema),
      onSettled: refresh("notifications"),
    }),
    removeDevice: useMutation({
      mutationFn: (id: string) =>
        send("DELETE", `/api/push/subscriptions/${id}`, undefined, z.unknown()),
      onSettled: refresh("notifications"),
    }),
    test: useMutation({
      mutationFn: (body: { channel: "PUSH" | "EMAIL"; subscriptionId?: string }) =>
        send(
          "POST",
          "/api/notifications/test",
          body,
          z.object({ status: z.enum(["SENT", "FAILED", "SKIPPED"]) }).passthrough(),
        ),
      onSettled: refresh("notifications"),
    }),
    aiModel: useMutation({
      mutationFn: (model: string | null) => send("PUT", "/api/ai/model", { model }, aiModelSchema),
      onSettled: refresh("ai"),
    }),
    renamePillar: useMutation({
      mutationFn: ({ id, name }: { id: string; name: string }) =>
        send("PATCH", `/api/pillars/${id}`, { name }, z.unknown()),
      onSettled: refresh("pillars", "board"),
    }),
    reorderPillars: useMutation({
      mutationFn: (ids: string[]) => send("POST", "/api/pillars/reorder", { ids }, z.unknown()),
      onSettled: refresh("pillars", "board"),
    }),
    createToken: useMutation({
      mutationFn: (body: { name: string; scopes: ["IMPORT_PLANNER"]; allowedOrigin: string }) =>
        send("POST", "/api/tokens", body, z.object({ secret: z.string() }).passthrough()),
      onSettled: refresh("tokens"),
    }),
    revokeToken: useMutation({
      mutationFn: (id: string) => send("POST", `/api/tokens/${id}/revoke`, undefined, z.unknown()),
      onSettled: refresh("tokens"),
    }),
    deleteAccount: useMutation({
      mutationFn: (password: string) =>
        send("POST", "/api/account/delete", { password, confirmation: "DELETE" }, z.unknown()),
    }),
  };
}

export const errorText = (err: unknown) =>
  err instanceof ApiError ? err.message : "Couldn't save. Try again.";

/** A section's frame: offline, its saves are switched off with the reason (PRD FR-MOB-06). */
export function useOnline(): { online: boolean; hint: string | undefined } {
  const { online } = useSyncStatus();
  return { online, hint: online ? undefined : "Needs a connection" };
}

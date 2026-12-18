import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { useApi } from "~/lib/sync/provider";
import { boardSchema } from "./schemas";

export const BOARD_KEY = ["board"] as const;

/** The Board for one day (GET /api/board): one request for the whole screen. */
export function useBoard(date: string) {
  const api = useApi();
  return useQuery({
    queryKey: [...BOARD_KEY, date],
    queryFn: async ({ signal }) =>
      (await api.request(`/api/board?date=${date}`, { schema: boardSchema, signal })).data,
  });
}

/**
 * The Board's online-only changes (PRD FR-MOB-06): dismissing or acting on a
 * nudge, and ranking feedback (snooze, not relevant). Each refreshes the Board.
 */
export function useBoardActions() {
  const api = useApi();
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: BOARD_KEY });
  const post = (path: string, body?: unknown) =>
    api.request(path, { method: "POST", ...(body ? { body } : {}), schema: z.unknown() });

  const dismiss = useMutation({
    mutationFn: (nudgeId: string) => post(`/api/nudges/${nudgeId}/dismiss`),
    onSettled: refresh,
  });
  const act = useMutation({
    mutationFn: (nudgeId: string) => post(`/api/nudges/${nudgeId}/act`),
  });
  const feedback = useMutation({
    mutationFn: (input: {
      candidateKey: string;
      kind: "SNOOZE" | "NOT_RELEVANT";
      untilDate?: string;
    }) => post("/api/ranking/feedback", input),
    onSettled: refresh,
  });
  return { dismiss, act, feedback };
}

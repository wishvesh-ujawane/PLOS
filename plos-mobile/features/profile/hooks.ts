import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { useCreateRequest } from "~/features/shared/use-create-request";
import { useSaveEdit, type EditOutcome } from "~/features/shared/use-save-edit";
import { useApi } from "~/lib/sync/provider";
import {
  lifeEventSchema,
  profileSchema,
  profileSectionSchema,
  refreshSchema,
  revisionListSchema,
  type LifeEvent,
} from "./schemas";

export const PROFILE_KEY = ["profile"] as const;

/** About me (PRD §7.21, API §7.3). Online-only (PRD FR-MOB-06); the last copy still shows offline. */
export function useProfile() {
  const api = useApi();
  return useQuery({
    queryKey: PROFILE_KEY,
    queryFn: async ({ signal }) =>
      (await api.request("/api/profile", { schema: profileSchema, signal })).data,
  });
}

export function useRevisions(sectionId: string) {
  const api = useApi();
  return useQuery({
    queryKey: [...PROFILE_KEY, "revisions", sectionId],
    queryFn: async ({ signal }) =>
      (
        await api.request(`/api/profile/sections/${sectionId}/revisions`, {
          schema: revisionListSchema,
          signal,
        })
      ).data,
  });
}

export type LifeEventInput = Omit<LifeEvent, "id" | "updatedAt">;

export function useProfileChanges() {
  const api = useApi();
  const create = useCreateRequest();
  const saveEdit = useSaveEdit();
  const client = useQueryClient();
  const onSettled = () => client.invalidateQueries({ queryKey: PROFILE_KEY });
  return {
    reload: onSettled,
    saveSection: useMutation({
      mutationFn: async ({
        id,
        ...body
      }: {
        id: string;
        summary?: string | null;
        ownerNotes?: string | null;
        expectedVersion: number;
      }) =>
        (
          await api.request(`/api/profile/sections/${id}`, {
            method: "PATCH",
            body,
            schema: profileSectionSchema,
          })
        ).data,
      // Only a save that worked refreshes: after a 409 the typed text stays until the owner reloads.
      onSuccess: onSettled,
    }),
    restore: useMutation({
      mutationFn: async ({ sectionId, revisionId }: { sectionId: string; revisionId: string }) =>
        (
          await api.request(`/api/profile/sections/${sectionId}/revisions/${revisionId}/restore`, {
            method: "POST",
            schema: profileSectionSchema,
          })
        ).data,
      onSettled,
    }),
    refresh: useMutation({
      mutationFn: async () =>
        (await api.request("/api/profile/refresh", { method: "POST", schema: refreshSchema })).data,
      onSettled,
    }),
    /** `from`: the event as the form showed it, or null to add one. */
    saveEvent: useMutation({
      mutationFn: async ({
        from,
        input,
      }: {
        from: LifeEvent | null;
        input: Partial<LifeEventInput>;
      }): Promise<EditOutcome> => {
        if (from) return saveEdit(`/api/life-events/${from.id}`, from, input);
        await create("/api/life-events", input, lifeEventSchema);
        return "saved";
      },
      // Not waited for: a form is done when the server has answered.
      onSettled: () => void onSettled(),
    }),
    removeEvent: useMutation({
      mutationFn: async (id: string) =>
        (await api.request(`/api/life-events/${id}`, { method: "DELETE", schema: z.unknown() }))
          .data,
      onSettled,
    }),
  };
}

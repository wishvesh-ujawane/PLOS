import type { RoutineInput } from "@/lib/validations/onboarding";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { File, Paths } from "expo-file-system";
import { z } from "zod";
import { APPROVALS_KEY } from "~/features/approvals/hooks";
import { ME_KEY } from "~/features/settings/hooks";
import { useApi } from "~/lib/sync/provider";
import { withoutPhotos } from "./lifeboard";
import { lifeBoardPreviewSchema, lifeBoardResultSchema, profileResultSchema } from "./schemas";

/** The setup wizard's server calls (PRD FR-ONB-01..03, API §7.11, §7.19). All need a connection. */
export function useOnboardingChanges() {
  const api = useApi();
  const client = useQueryClient();
  return {
    uploadLifeBoard: useMutation({
      mutationFn: async (picked: { uri: string; name: string }) => {
        // Photos are taken out on the phone, so the upload is a slimmer copy in the cache.
        const slim = new File(Paths.cache, `plos-lifeboard-${Date.now()}.json`);
        slim.write(withoutPhotos(await new File(picked.uri).text()));
        try {
          const form = new FormData();
          // React Native's FormData takes a file by its uri; the web's File type doesn't describe it.
          form.append("file", {
            uri: slim.uri,
            name: picked.name,
            type: "application/json",
          } as unknown as Blob);
          return (
            await api.request("/api/imports/lifeboard", {
              method: "POST",
              form,
              schema: lifeBoardPreviewSchema,
            })
          ).data;
        } finally {
          if (slim.exists) slim.delete();
        }
      },
    }),
    confirmLifeBoard: useMutation({
      mutationFn: async (id: string) =>
        (
          await api.request(`/api/imports/${id}/confirm`, {
            method: "POST",
            schema: lifeBoardResultSchema,
          })
        ).data,
      // A backup touches most modules.
      onSuccess: () => client.invalidateQueries(),
    }),
    discardImport: useMutation({
      mutationFn: async (id: string) =>
        (await api.request(`/api/imports/${id}`, { method: "DELETE", schema: z.unknown() })).data,
    }),
    readProfile: useMutation({
      mutationFn: async (markdown: string) =>
        (
          await api.request("/api/onboarding/profile", {
            method: "POST",
            body: { markdown },
            schema: profileResultSchema,
          })
        ).data,
      onSuccess: () => client.invalidateQueries({ queryKey: APPROVALS_KEY }),
    }),
    saveRoutine: useMutation({
      mutationFn: async (routine: RoutineInput) =>
        (
          await api.request("/api/onboarding/routine", {
            method: "POST",
            body: routine,
            schema: z.unknown(),
          })
        ).data,
      onSuccess: () =>
        Promise.all([
          client.invalidateQueries({ queryKey: ME_KEY }),
          client.invalidateQueries({ queryKey: ["planning"] }),
        ]),
    }),
    complete: useMutation({
      mutationFn: async () =>
        (await api.request("/api/onboarding/complete", { method: "POST", schema: z.unknown() }))
          .data,
      onSuccess: () =>
        Promise.all([
          client.invalidateQueries({ queryKey: ME_KEY }),
          client.invalidateQueries({ queryKey: ["board"] }),
        ]),
    }),
  };
}

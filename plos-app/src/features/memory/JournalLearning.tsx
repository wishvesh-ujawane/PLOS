"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import { apiFetch, queryKeys } from "@/lib/query";

/** "Let AI learn from journal" (FR-AIM-02, API §7.2 `aiLearnFromJournal`). */
export function JournalLearning() {
  const client = useQueryClient();
  const me = useQuery({
    queryKey: queryKeys.me(),
    queryFn: () => apiFetch<{ user: { aiLearnFromJournal: boolean } }>("/api/me"),
  });
  const save = useMutation({
    mutationFn: (on: boolean) =>
      apiFetch("/api/me", { method: "PATCH", body: { aiLearnFromJournal: on } }),
    onSuccess: async (_data, on) => {
      notify(on ? "PLOS will learn from your journal" : "PLOS won't read your journal");
      await client.invalidateQueries({ queryKey: queryKeys.me() });
    },
  });
  return (
    <Card as="section" aria-labelledby="learning">
      <CardHeader>
        <CardTitle as="h2" id="learning">
          Learning
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <Switch
          label="Let AI learn from journal"
          description="When on, saved journal entries are read to learn about you, and chat can search them. Off by default."
          checked={me.data?.user.aiLearnFromJournal ?? false}
          onChange={(on) => save.mutate(on)}
        />
        {save.isError ? <Notice tone="danger">Couldn&apos;t save. Try again.</Notice> : null}
      </CardContent>
    </Card>
  );
}

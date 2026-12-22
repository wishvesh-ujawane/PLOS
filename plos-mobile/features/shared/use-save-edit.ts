import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useLayoutEffect, useState } from "react";
import { z } from "zod";
import { editBase, loadItem, sendEdit } from "~/lib/sync/edit";
import { useApi } from "~/lib/sync/provider";
import { showItem } from "~/lib/sync/saved-item";
import { createSaveGate } from "./save-gate";

/**
 * Saving a form that closes when it worked (save-gate.ts). `openKey` names what is
 * open, as for `useEdits`; null when closed. Give `pending` to the sheet's `busy` and
 * the Save button's `loading`: the fields and closing wait for the answer.
 */
export function useSaving(openKey: string | null) {
  const [pending, setPending] = useState(false);
  const [gate] = useState(() =>
    createSaveGate({
      onPending: setPending,
      setTimer: (run, ms) => {
        const timer = setTimeout(run, ms);
        return () => clearTimeout(timer);
      },
    }),
  );
  useLayoutEffect(() => () => gate.opened(), [gate, openKey]);
  return { pending, run: gate.run };
}

/**
 * `clash`: nothing was saved, because a field edited here was also changed on
 * another device. The form then shows the newer version and asks (`EditClashes`).
 */
export type EditOutcome = "saved" | "clash";

/** Saves an edit form online, never over a newer value of the same field (lib/sync/edit.ts). */
export function useSaveEdit() {
  const api = useApi();
  const client = useQueryClient();
  return useCallback(
    async (path: string, from: object, patch: object): Promise<EditOutcome> => {
      const result = await sendEdit({
        patch: { ...patch },
        base: editBase(from, patch),
        send: async (body) =>
          (await api.request(path, { method: "PATCH", body, schema: z.unknown() })).data,
        load: () => loadItem(api, path),
      });
      await showItem(client, result.status === "clash" ? result.current : result.data);
      return result.status;
    },
    [api, client],
  );
}

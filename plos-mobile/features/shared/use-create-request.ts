import { randomUUID } from "expo-crypto";
import { useCallback, useState } from "react";
import type { z } from "zod";
import type { ApiResult } from "~/lib/api/client";
import { useApi } from "~/lib/sync/provider";
import { createRequestKeys } from "./request-keys";

/** POSTs a new item with an Idempotency-Key that stays the same while one form is retried. */
export function useCreateRequest() {
  const api = useApi();
  const [keys] = useState(() => createRequestKeys(randomUUID));
  return useCallback(
    <T>(path: string, body: unknown, schema: z.ZodType<T>): Promise<ApiResult<T>> =>
      keys.send(path, body, (idempotencyKey) =>
        api.request(path, {
          method: "POST",
          ...(body !== undefined ? { body } : {}),
          schema,
          idempotencyKey,
        }),
      ),
    [api, keys],
  );
}

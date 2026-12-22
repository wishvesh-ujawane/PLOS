/**
 * Idempotency keys for items created online (API §3.6). When the answer to a
 * create is lost, trying the same form again re-sends the same key, so the
 * server returns the first item instead of making a second. Changed details,
 * or a create that worked, get a new key. Pure: the random source is passed in.
 */
export interface RequestKeys {
  send<T>(path: string, body: unknown, run: (key: string) => Promise<T>): Promise<T>;
}

export function createRequestKeys(uuid: () => string): RequestKeys {
  const unfinished = new Map<string, { body: string; key: string }>();
  return {
    async send(path, body, run) {
      const text = JSON.stringify(body ?? null);
      const before = unfinished.get(path);
      const key = before?.body === text ? before.key : uuid();
      unfinished.set(path, { body: text, key });
      const result = await run(key);
      if (unfinished.get(path)?.key === key) unfinished.delete(path);
      return result;
    },
  };
}

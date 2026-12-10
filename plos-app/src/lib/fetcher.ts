/** Tiny JSON fetcher that throws on non-2xx. */
export async function api<T = unknown>(
  url: string,
  init?: Omit<RequestInit, "body"> & { body?: unknown },
): Promise<T> {
  const { body, headers, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(headers ?? {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      // v1 routes answer `{ error: string }`; v2 routes use the envelope `{ error: { message } }`.
      const data = (await res.json()) as { error?: string | { message?: string } };
      if (typeof data?.error === "string") msg = data.error;
      else if (data?.error?.message) msg = data.error.message;
    } catch {}
    throw new Error(msg);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

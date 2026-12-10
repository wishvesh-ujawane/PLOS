import { MutationCache, QueryCache, QueryClient, type QueryKey } from "@tanstack/react-query";

/**
 * Client data conventions (IMPLEMENTATION-PLAN 4.6, API §3, §13.3).
 *
 * Query keys: `[resource, ...scope]`, e.g. `["tasks", "list", { view }]`,
 * `["tasks", "detail", id]`, `["me"]`. Invalidate by the resource prefix.
 * Client-safe: no server imports.
 */
export const queryKeys = {
  me: () => ["me"] as const,
  list: (resource: string, params?: Record<string, unknown>) =>
    (params ? [resource, "list", params] : [resource, "list"]) as QueryKey,
  detail: (resource: string, id: string) => [resource, "detail", id] as QueryKey,
  // Keys a server page also prefetches (src/server/prefetch.tsx), so both sides must agree.
  board: (date: string) => ["board", date] as const,
  approvals: (limit: number) => ["approvals", "list", limit] as const,
  focus: () => ["focus"] as const,
  visions: () => ["visions"] as const,
  pillars: () => ["pillars", "list"] as const,
  taskList: (view: string, filters: object = {}) => ["tasks", "list", view, filters] as const,
  planningDay: (date: string) => ["planning", "day", date] as const,
  planningStart: (date: string) => ["planning", "start", date] as const,
};

/** An API failure with the server's error code (API §5). Never raw server text. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId?: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** Network failure: no response at all. */
  static network(): ApiError {
    return new ApiError(0, "NETWORK", "You're offline or PLOS can't be reached. Try again.");
  }
}

const RETRY_DELAYS_MS = [500, 2000];

/** GETs retry on network errors and 5xx only, never 4xx (API §13.3). */
export function isRetryable(error: unknown): boolean {
  if (error instanceof ApiError) return error.status === 0 || error.status >= 500;
  return false;
}

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  return failureCount < RETRY_DELAYS_MS.length && isRetryable(error);
}

export function retryDelay(attemptIndex: number): number {
  return RETRY_DELAYS_MS[Math.min(attemptIndex, RETRY_DELAYS_MS.length - 1)]!;
}

/** A new `Idempotency-Key` for one user action; reuse it when the user retries. */
export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

export interface ApiFetchOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** For creates (API §3.6): the same key for the first attempt and manual retries. */
  idempotencyKey?: string;
  signal?: AbortSignal;
}

/**
 * Fetches JSON and unwraps the API envelope (`{ ok, data }`). v1 routes still
 * answer with bare JSON or `{ error: string }`; both are handled until every
 * module is rebuilt. Throws `ApiError`.
 */
export async function apiFetch<T>(url: string, options: ApiFetchOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  // File uploads (FormData) set their own multipart Content-Type with the boundary.
  const isForm = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (options.body !== undefined && !isForm) headers["Content-Type"] = "application/json";
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;

  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method ?? "GET",
      headers,
      body:
        options.body === undefined
          ? undefined
          : isForm
            ? (options.body as FormData)
            : JSON.stringify(options.body),
      credentials: "same-origin",
      signal: options.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw ApiError.network();
  }

  const requestId = res.headers.get("x-request-id") ?? undefined;
  const json: unknown = res.status === 204 ? null : await res.json().catch(() => null);
  const envelope = json as
    | { ok: true; data: T }
    | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } }
    | { error?: string }
    | null;

  if (res.ok) {
    if (envelope && typeof envelope === "object" && "ok" in envelope && envelope.ok === true) {
      return envelope.data;
    }
    return json as T;
  }

  if (envelope && typeof envelope === "object" && "ok" in envelope && envelope.ok === false) {
    const { code, message, fields } = envelope.error;
    throw new ApiError(res.status, code, message, requestId, fields);
  }
  const fallbackCode =
    res.status === 401 ? "UNAUTHENTICATED" : res.status >= 500 ? "INTERNAL" : "ERROR";
  const message =
    res.status >= 500 || !envelope || typeof (envelope as { error?: unknown }).error !== "string"
      ? "Something went wrong. Your data is safe. Try again."
      : (envelope as { error: string }).error;
  throw new ApiError(res.status, fallbackCode, message, requestId);
}

/** Like `apiFetch`, but keeps the list `meta` (`nextCursor`, `total`) from the envelope. */
export async function apiFetchList<T>(
  url: string,
  options: Omit<ApiFetchOptions, "method" | "body"> = {},
): Promise<{ data: T; meta: Record<string, unknown> }> {
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    credentials: "same-origin",
    signal: options.signal,
  }).catch((err: unknown) => {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw ApiError.network();
  });
  const json = (await res.json().catch(() => null)) as
    | { ok: true; data: T; meta?: Record<string, unknown> }
    | { ok: false; error: { code: string; message: string } }
    | null;
  if (res.ok && json && json.ok) return { data: json.data, meta: json.meta ?? {} };
  if (json && !json.ok) {
    throw new ApiError(
      res.status,
      json.error.code,
      json.error.message,
      res.headers.get("x-request-id") ?? undefined,
    );
  }
  throw new ApiError(
    res.status,
    res.status === 401 ? "UNAUTHENTICATED" : "INTERNAL",
    "Something went wrong. Your data is safe. Try again.",
  );
}

export interface SseEvent {
  event: string;
  data: unknown;
}

/**
 * Pure: splits buffered server-sent-events text into complete events and the
 * unfinished rest. Each event is `event: <name>` + `data: <json>` lines.
 */
export function parseSse(buffer: string): { events: SseEvent[]; rest: string } {
  const blocks = buffer.replace(/\r\n/g, "\n").split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: SseEvent[] = [];
  for (const block of blocks) {
    let event = "message";
    const data: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (data.length === 0) continue;
    try {
      events.push({ event, data: JSON.parse(data.join("\n")) });
    } catch {
      events.push({ event, data: null });
    }
  }
  return { events, rest };
}

/**
 * POSTs JSON and reads a streamed (SSE) reply, calling `onEvent` for each event
 * (chat, API §7.15). Errors before the stream starts (401, 404, 422, 429)
 * throw `ApiError` like `apiFetch`.
 */
export async function apiStream(
  url: string,
  options: { body?: unknown; signal?: AbortSignal },
  onEvent: (event: SseEvent) => void,
): Promise<void> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { Accept: "text/event-stream", "Content-Type": "application/json" },
      body: JSON.stringify(options.body ?? {}),
      credentials: "same-origin",
      signal: options.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw ApiError.network();
  }
  if (!res.ok || !res.body) {
    const json = (await res.json().catch(() => null)) as {
      ok: false;
      error?: { code: string; message: string; fields?: Record<string, string> };
    } | null;
    throw new ApiError(
      res.status,
      json?.error?.code ?? (res.status === 401 ? "UNAUTHENTICATED" : "INTERNAL"),
      json?.error?.message ?? "Something went wrong. Your data is safe. Try again.",
      res.headers.get("x-request-id") ?? undefined,
      json?.error?.fields,
    );
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parsed = parseSse(buffer);
    buffer = parsed.rest;
    parsed.events.forEach(onEvent);
  }
  parseSse(`${buffer}\n\n`).events.forEach(onEvent);
}

/**
 * The app's QueryClient: API §13.3 retry policy (GET: 2 retries at 0.5 s and
 * 2 s on network/5xx; mutations never retry), 30 s freshness, and a single
 * place to react to an ended session.
 */
export function createQueryClient(onUnauthenticated: () => void = () => {}): QueryClient {
  const handle = (error: unknown) => {
    if (error instanceof ApiError && error.status === 401) onUnauthenticated();
  };
  return new QueryClient({
    queryCache: new QueryCache({ onError: handle }),
    mutationCache: new MutationCache({ onError: handle }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        retry: shouldRetryQuery,
        retryDelay,
      },
      mutations: { retry: false },
    },
  });
}

/**
 * Instant update with rollback (DESIGN §11.1): apply the change to the cache
 * immediately, restore the snapshot if the server fails, then refetch.
 * Spread the result into `useMutation({ mutationFn, ...instantUpdate(...) })`.
 */
export function instantUpdate<TData, TVars>(
  client: QueryClient,
  queryKey: QueryKey,
  apply: (current: TData | undefined, vars: TVars) => TData | undefined,
  onRolledBack?: (error: unknown) => void,
) {
  return {
    onMutate: async (vars: TVars) => {
      await client.cancelQueries({ queryKey });
      const previous = client.getQueryData<TData>(queryKey);
      client.setQueryData<TData | undefined>(queryKey, (current) => apply(current, vars));
      return { previous };
    },
    onError: (
      error: unknown,
      _vars: TVars,
      context: { previous: TData | undefined } | undefined,
    ) => {
      client.setQueryData(queryKey, context?.previous);
      onRolledBack?.(error);
    },
    onSettled: () => client.invalidateQueries({ queryKey }),
  };
}

/** Skeleton timing (DESIGN §10.1): show after 150 ms; once shown keep ≥300 ms. */
export const LOADING_DELAY_MS = 150;
export const LOADING_MIN_MS = 300;

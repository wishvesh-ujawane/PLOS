import {
  focusManager,
  MutationCache,
  QueryCache,
  QueryClient,
  type QueryKey,
} from "@tanstack/react-query";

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

/**
 * What each kind of change can alter on screen, as query-key prefixes. The one
 * place that knows it: module hooks call `refreshAfter` instead of listing keys.
 * Only queries on screen refetch at once; the rest are refetched when next opened.
 */
export const REFRESHES = {
  // "people": their page lists the tasks promised to them, so a task change anywhere shows there.
  tasks: ["tasks", "board", "planning", "projects", "businesses", "pillars", "people", "links"],
  planning: ["planning", "board", "tasks", "projects", "businesses", "pillars", "people", "links"],
  habits: ["habits", "board", "planning", "goals", "pillars"],
  goals: ["goals", "board", "tasks", "pillars", "links"],
  projects: ["projects", "board", "tasks", "planning", "businesses", "pillars", "people", "links"],
  inbox: ["inbox", "board", "tasks", "planning", "projects", "pillars", "links"],
  relations: ["people", "key-dates", "board", "tasks", "pillars", "links"],
  learning: ["learning", "board", "pillars"],
  // Adding one from the Inbox also changes the Inbox and what counts as waiting there.
  notes: ["notes", "inbox", "board", "pillars", "links"],
  health: ["health", "board", "goals", "journal", "pillars"],
  businesses: ["businesses", "board", "goals", "projects", "tasks", "pillars"],
  dailyEntry: ["board", "journal", "planning"],
  focus: ["focus", "board"],
  visions: ["visions", "board"],
  pillars: ["pillars", "board", "profile", "reviews"],
  profile: ["profile"],
  reviews: ["reviews", "board", "pillars", "approvals"],
  // An approved proposal, or something the chat did, can create any of these
  // (src/server/ai/actions/registry.ts).
  approvals: [
    "approvals",
    "board",
    "tasks",
    "goals",
    "habits",
    "planning",
    "inbox",
    "notes",
    "links",
    "projects",
    "businesses",
    "health",
    "people",
    "key-dates",
    "memories",
    "pillars",
    "reviews",
  ],
} as const satisfies Record<string, readonly string[]>;

export type DataChange = keyof typeof REFRESHES;

/** Refreshes everything a change can affect; resolves when what's on screen is up to date. */
export async function refreshAfter(client: QueryClient, change: DataChange): Promise<void> {
  await Promise.all(REFRESHES[change].map((key) => client.invalidateQueries({ queryKey: [key] })));
}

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

/**
 * Whether the server has said the session ended (a 401 from any request). Every
 * request reports here, so a write shows the "Sign in again" banner too; the first
 * request that works after signing in clears it.
 */
let sessionEnded = false;
const sessionListeners = new Set<() => void>();

export const isSessionEnded = () => sessionEnded;

export function subscribeSession(listener: () => void): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

function reportSession(status: number, endedWhenSent: boolean) {
  const ended = status === 401;
  // A request sent before the session ended can still succeed late; it proves nothing.
  if (ended === sessionEnded || (!ended && (status >= 400 || !endedWhenSent))) return;
  sessionEnded = ended;
  sessionListeners.forEach((listener) => listener());
}

/** `fetch` for the app's API: maps network failures and reports an ended session. */
async function send(url: string, init: RequestInit): Promise<Response> {
  const endedWhenSent = sessionEnded;
  let res: Response;
  try {
    res = await fetch(url, { credentials: "same-origin", ...init });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw ApiError.network();
  }
  reportSession(res.status, endedWhenSent);
  return res;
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

/**
 * One idempotency key per version of the details (API §3.6). Sending the same details again
 * after a lost answer re-uses the key, so nothing is added twice; the server refuses a used
 * key with other details, so changed ones get their own. A form that stays on screen calls
 * `reset` after a success, so the same details entered again are added again. Where the
 * address varies (a task's id, a date), make it part of the details.
 */
export function idempotencyKeys(create: () => string = newIdempotencyKey) {
  let last: { details: string; key: string } | null = null;
  const keyFor = (details: unknown): string => {
    const text = JSON.stringify(details) ?? "";
    if (last?.details !== text) last = { details: text, key: create() };
    return last.key;
  };
  keyFor.reset = () => {
    last = null;
  };
  return keyFor;
}

export interface ApiFetchOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** For creates (API §3.6): the same key for the first attempt and manual retries. */
  idempotencyKey?: string;
  signal?: AbortSignal;
  /** Lets the request finish after the page is closed (sent while leaving). */
  keepalive?: boolean;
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

  const res = await send(url, {
    method: options.method ?? "GET",
    headers,
    body:
      options.body === undefined
        ? undefined
        : isForm
          ? (options.body as FormData)
          : JSON.stringify(options.body),
    signal: options.signal,
    keepalive: options.keepalive,
  });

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
  const res = await send(url, {
    headers: { Accept: "application/json" },
    signal: options.signal,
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
  const res = await send(url, {
    method: "POST",
    headers: { Accept: "text/event-stream", "Content-Type": "application/json" },
    body: JSON.stringify(options.body ?? {}),
    signal: options.signal,
  });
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

/** Coming back to the window counts as focus even when it was never hidden (two windows side by side). */
function watchWindowFocus() {
  focusManager.setEventListener((onFocus) => {
    const listener = () => onFocus();
    window.addEventListener("visibilitychange", listener);
    window.addEventListener("focus", listener);
    return () => {
      window.removeEventListener("visibilitychange", listener);
      window.removeEventListener("focus", listener);
    };
  });
}

/**
 * The app's QueryClient: API §13.3 retry policy (GET: 2 retries at 0.5 s and
 * 2 s on network/5xx; mutations never retry), 30 s freshness, stale data
 * refetched when the owner comes back to the window (changes made on the phone),
 * and a single place to react to an ended session. After signing in again in
 * another tab, coming back refetches everything that failed.
 */
export function createQueryClient(onUnauthenticated: () => void = () => {}): QueryClient {
  const handle = (error: unknown) => {
    if (error instanceof ApiError && error.status === 401) onUnauthenticated();
  };
  const client = new QueryClient({
    queryCache: new QueryCache({ onError: handle }),
    mutationCache: new MutationCache({ onError: handle }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        retry: shouldRetryQuery,
        retryDelay,
      },
      mutations: { retry: false },
    },
  });
  if (typeof window !== "undefined") {
    watchWindowFocus();
    focusManager.subscribe((focused) => {
      if (focused && sessionEnded) void client.invalidateQueries();
    });
    subscribeSession(() => {
      if (sessionEnded) onUnauthenticated();
      else void client.invalidateQueries();
    });
  }
  return client;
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

import { z } from "zod";
import { ERROR_STATUS, type ErrorCode } from "@/lib/errors";
import { CLIENT_HEADER } from "@/lib/mobile-client";
import { parseSse, type SseEvent } from "./sse";

/**
 * The only code that talks to the PLOS API (ARCHITECTURE §19.4, API §3, §8.4).
 * It adds the session token and the app version, reads the response envelope,
 * and turns every failure into an `ApiError`. It takes `fetch` and the token
 * as parameters, so it has no native imports and is tested in Node.
 */

/**
 * Failures that aren't the API's own error codes:
 * - `NETWORK`: no answer at all (offline, DNS, timeout).
 * - `SERVER_UNAVAILABLE`: something answered, but not the PLOS API (a hosting
 *   error page such as a paused deployment, or a Wi-Fi login page).
 * - `BAD_RESPONSE`: the PLOS API answered with data this app can't check.
 */
export type ClientErrorCode = ErrorCode | "NETWORK" | "SERVER_UNAVAILABLE" | "BAD_RESPONSE";

const CLIENT_MESSAGES = {
  NETWORK: "You're offline or PLOS can't be reached.",
  SERVER_UNAVAILABLE: "PLOS isn't answering right now. Try again later.",
  BAD_RESPONSE: "PLOS sent an answer this app can't read.",
} as const;

export class ApiError extends Error {
  readonly code: ClientErrorCode;
  /** HTTP status; 0 when the request never got an answer. */
  readonly status: number;
  readonly fields: Record<string, string> | undefined;
  readonly requestId: string | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(
    code: ClientErrorCode,
    message: string,
    status: number,
    details: {
      fields?: Record<string, string> | undefined;
      requestId?: string | undefined;
      retryAfterSeconds?: number | undefined;
    } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.fields = details.fields;
    this.requestId = details.requestId;
    this.retryAfterSeconds = details.retryAfterSeconds;
  }
}

/**
 * Whether sending the same request again may succeed (API §13.3): no answer,
 * not the API answering, rate-limited, or a server-side failure. Anything else
 * needs the user.
 */
export function isRetryable(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.code === "NETWORK" || error.code === "SERVER_UNAVAILABLE") return true;
  return error.status === 429 || error.status >= 500;
}

const envelopeSchema = z.union([
  z.object({
    ok: z.literal(true),
    data: z.unknown(),
    meta: z.record(z.string(), z.unknown()).optional(),
  }),
  z.object({
    ok: z.literal(false),
    error: z.object({
      code: z.string(),
      message: z.string(),
      fields: z.record(z.string(), z.string()).optional(),
      requestId: z.string().optional(),
    }),
  }),
]);

export interface RequestOptions<T> {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  /**
   * A file upload (`multipart/form-data`, API §7.11) instead of a JSON body. The
   * platform sets the content type with its boundary.
   */
  form?: FormData;
  /** Checks the response data; a mismatch is `BAD_RESPONSE`, never a silent wrong value. */
  schema: z.ZodType<T>;
  /** Sent on changes so a re-send can't apply twice (API §3.6). */
  idempotencyKey?: string;
  signal?: AbortSignal;
}

/** A request with no answer by then has failed: a dead connection must not hold the queue. */
export const REQUEST_TIMEOUT_MS = 45_000;
/** Files take longer on a slow connection. */
export const UPLOAD_TIMEOUT_MS = 180_000;

/** Aborts after `ms`, or when the caller's own signal does. `done` ends the wait. */
function timeLimit(ms: number, outer?: AbortSignal): { signal: AbortSignal; done: () => void } {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, ms);
  if (outer?.aborted) abort();
  outer?.addEventListener("abort", abort);
  return {
    signal: controller.signal,
    done: () => {
      clearTimeout(timer);
      outer?.removeEventListener("abort", abort);
    },
  };
}

export interface ApiResult<T> {
  data: T;
  meta: Record<string, unknown> | undefined;
}

export interface ApiClientConfig {
  /** From the build configuration; `https` only (ARCHITECTURE §19.4). */
  baseUrl: string;
  versionCode: number;
  /** The session token from the Keystore, or `null` when signed out. */
  getToken: () => Promise<string | null>;
  fetch: typeof fetch;
  /** A fetch that can read a response as it arrives (expo/fetch), for chat replies. */
  streamFetch?: typeof fetch;
  /** The server no longer accepts the session that was sent. */
  onSessionEnded?: () => void;
  /** The server no longer serves this app version (`426`). */
  onUpgradeRequired?: () => void;
}

export interface ApiClient {
  request<T>(path: string, options: RequestOptions<T>): Promise<ApiResult<T>>;
  /**
   * PUTs a file to a signed Storage link (API §7.4). The link is its own permission:
   * the session token and app headers never go to Storage.
   */
  upload(url: string, file: Blob, contentType: string, signal?: AbortSignal): Promise<void>;
  /**
   * A streamed reply (`text/event-stream`, API §7.15): each event as it arrives.
   * Errors before the stream starts are ApiErrors, as for `request`.
   */
  stream(
    path: string,
    options: { body?: unknown; signal?: AbortSignal },
    onEvent: (event: SseEvent) => void,
  ): Promise<void>;
}

function isErrorCode(code: string): code is ErrorCode {
  return Object.prototype.hasOwnProperty.call(ERROR_STATUS, code);
}

export function createApiClient(config: ApiClientConfig): ApiClient {
  const base = new URL(config.baseUrl);
  if (base.protocol !== "https:") throw new Error("The API address must use https.");
  const origin = base.origin;

  async function headersFor(extra: Record<string, string>) {
    const token = await config.getToken();
    const headers: Record<string, string> = {
      [CLIENT_HEADER]: `android/${config.versionCode}`,
      ...extra,
    };
    if (token) headers.authorization = `Bearer ${token}`;
    return { headers, token };
  }

  /** The error a non-OK answer carries, after telling the app about an ended session or a too-old app. */
  async function failure(res: Response, token: string | null): Promise<ApiError> {
    const parsed = envelopeSchema.safeParse(await res.json().catch(() => null));
    if (!parsed.success || parsed.data.ok) {
      return new ApiError("SERVER_UNAVAILABLE", CLIENT_MESSAGES.SERVER_UNAVAILABLE, res.status);
    }
    const { code, message, fields, requestId } = parsed.data.error;
    if (res.status === 401 && token) config.onSessionEnded?.();
    if (res.status === 426) config.onUpgradeRequired?.();
    return new ApiError(isErrorCode(code) ? code : "INTERNAL", message, res.status, {
      fields,
      requestId,
    });
  }

  return {
    async request<T>(path: string, options: RequestOptions<T>): Promise<ApiResult<T>> {
      if (!path.startsWith("/api/")) throw new Error("API paths start with /api/.");
      const token = await config.getToken();
      const headers: Record<string, string> = {
        accept: "application/json",
        [CLIENT_HEADER]: `android/${config.versionCode}`,
      };
      if (token) headers.authorization = `Bearer ${token}`;
      if (options.body !== undefined && !options.form) headers["content-type"] = "application/json";
      if (options.idempotencyKey) headers["idempotency-key"] = options.idempotencyKey;

      const limit = timeLimit(
        options.form ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS,
        options.signal,
      );
      let res: Response;
      let answer: unknown;
      try {
        res = await config.fetch(`${origin}${path}`, {
          method: options.method ?? "GET",
          headers,
          ...(options.form
            ? { body: options.form }
            : options.body !== undefined
              ? { body: JSON.stringify(options.body) }
              : {}),
          signal: limit.signal,
        });
        answer = await res.json().catch((cause: unknown) => {
          // The connection died part-way through; anything else isn't JSON, handled below.
          if (limit.signal.aborted) throw cause;
          return null;
        });
      } catch (cause) {
        // A cancelled request is the caller's own doing, not a failure to report.
        if (options.signal?.aborted) throw cause;
        throw new ApiError("NETWORK", CLIENT_MESSAGES.NETWORK, 0);
      } finally {
        limit.done();
      }

      // Every PLOS API answer is an envelope; anything else came from something in between.
      const parsed = envelopeSchema.safeParse(answer);
      if (!parsed.success) {
        throw new ApiError("SERVER_UNAVAILABLE", CLIENT_MESSAGES.SERVER_UNAVAILABLE, res.status);
      }
      const envelope = parsed.data;

      if (!envelope.ok) {
        const { code, message, fields, requestId } = envelope.error;
        if (res.status === 401 && token) config.onSessionEnded?.();
        if (res.status === 426) config.onUpgradeRequired?.();
        const retryAfter = Number(res.headers.get("retry-after"));
        // A code newer than this app is still a failure it can show and report.
        throw new ApiError(isErrorCode(code) ? code : "INTERNAL", message, res.status, {
          fields,
          requestId,
          retryAfterSeconds: retryAfter > 0 ? retryAfter : undefined,
        });
      }
      if (!res.ok) throw new ApiError("BAD_RESPONSE", CLIENT_MESSAGES.BAD_RESPONSE, res.status);

      const data = options.schema.safeParse(envelope.data);
      if (!data.success) {
        throw new ApiError("BAD_RESPONSE", CLIENT_MESSAGES.BAD_RESPONSE, res.status);
      }
      return { data: data.data, meta: envelope.meta };
    },

    async upload(url, file, contentType, signal) {
      if (new URL(url).protocol !== "https:") throw new Error("Upload links must use https.");
      const limit = timeLimit(UPLOAD_TIMEOUT_MS, signal);
      let res: Response;
      try {
        res = await config.fetch(url, {
          method: "PUT",
          headers: { "content-type": contentType },
          body: file,
          credentials: "omit",
          signal: limit.signal,
        });
      } catch (cause) {
        if (signal?.aborted) throw cause;
        throw new ApiError("NETWORK", CLIENT_MESSAGES.NETWORK, 0);
      } finally {
        limit.done();
      }
      if (!res.ok) {
        throw new ApiError("STORAGE_FAILED", "Couldn't upload this file. Try again.", res.status);
      }
    },

    async stream(path, options, onEvent) {
      if (!path.startsWith("/api/")) throw new Error("API paths start with /api/.");
      const { headers, token } = await headersFor({
        accept: "text/event-stream",
        "content-type": "application/json",
      });
      let res: Response;
      try {
        res = await (config.streamFetch ?? config.fetch)(`${origin}${path}`, {
          method: "POST",
          headers,
          body: JSON.stringify(options.body ?? {}),
          ...(options.signal ? { signal: options.signal } : {}),
        });
      } catch (cause) {
        if (options.signal?.aborted) throw cause;
        throw new ApiError("NETWORK", CLIENT_MESSAGES.NETWORK, 0);
      }
      if (!res.ok || !res.body) throw await failure(res, token);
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
      const last = parseSse(`${buffer}\n\n`);
      last.events.forEach(onEvent);
    },
  };
}

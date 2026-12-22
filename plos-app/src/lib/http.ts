import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { after, NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType } from "zod";
import { HttpError } from "@/lib/api";
import { env } from "@/lib/env";
import { AppError, DEFAULT_MESSAGES, ERROR_STATUS, type ErrorCode } from "@/lib/errors";
import { constantTimeEqual, newRequestId } from "@/lib/ids";
import { logger } from "@/lib/logger";
import { CLIENT_HEADER, isSupportedClient, mobileBearerToken } from "@/lib/mobile-client";
import { SAFE_METHODS, isSameOrigin } from "@/lib/origin";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { claimIdempotent, releaseIdempotent, storeIdempotent } from "@/server/auth/idempotency";
import { consumeRateLimit, type RateLimitRule } from "@/server/auth/rate-limit";
import { clientInfo, type ClientInfo } from "@/server/auth/require";
import { requireToken } from "@/server/auth/tokens";
import type { TokenScope } from "@/generated/prisma/client";
import {
  clearedSessionCookie,
  isHttps,
  resolveSession,
  sessionCookie,
  type ResolvedSession,
  type SessionCookie,
} from "@/server/auth/session";

/**
 * Route-handler wrapper (ARCHITECTURE §8.2, API §2–§5). Every new handler is
 * `defineRoute(options, handler)`: it resolves auth, checks the request origin,
 * validates input with Zod, calls the handler and returns the API envelope.
 */

/**
 * Who may call a route (ARCHITECTURE §7.2):
 * - `session`: the owner, by web cookie or by the Android app's bearer session.
 * - `mobile`: the Android app's bearer session only (sign-out, app updates).
 * - `mobile-public`: no credential, called by the Android app (its sign-in).
 * - `token` / `cron`: an access token with a scope / the scheduler secret.
 * - `public`: no credential, called by the web pages.
 */
export type AuthMode = "session" | "mobile" | "mobile-public" | "cron" | "token" | "public";

export interface RouteContext<P, Q, B> {
  req: NextRequest;
  requestId: string;
  /** Authenticated owner id (`session`, `mobile` and `token` routes; `null` otherwise). */
  userId: string | null;
  /** The resolved session (`session` and `mobile` routes). */
  session: ResolvedSession | null;
  /** Caller IP and user agent, for rate limits and device labels. */
  client: ClientInfo;
  /** Whether cookies set on this response must be `Secure` (request came over HTTPS). */
  secure: boolean;
  /** Sets a cookie on the response (success responses only; never for the Android app). */
  setCookie: (cookie: SessionCookie) => void;
  params: P;
  query: Q;
  body: B;
}

export interface RouteOptions<P, Q, B> {
  auth: AuthMode;
  /** Required scope for `auth: "token"` routes (personal access tokens). */
  scope?: TokenScope;
  params?: ZodType<P>;
  query?: ZodType<Q>;
  body?: ZodType<B>;
  /** HTTP status for success responses (default 200). */
  status?: number;
  /** Rate limits checked after authentication (API §11). */
  rateLimit?: (ctx: { req: NextRequest; userId: string | null }) => RateLimitRule[];
  /**
   * `false` turns off `Idempotency-Key` for this route (API §3.6). Use it where the
   * request or the response carries a credential, because both are stored for 24 h
   * (a hash of the body, and the response): passwords, new token secrets, signed URLs.
   */
  idempotent?: false;
}

/**
 * Every change on a session route may carry an `Idempotency-Key`, so a client
 * can re-send it safely (API §3.6). Uploads are left out: their body isn't
 * read here, so two different files couldn't be told apart.
 */
function acceptsIdempotencyKey(options: { auth: AuthMode; idempotent?: false }, req: Request) {
  if (options.auth !== "session" || options.idempotent === false) return false;
  if (SAFE_METHODS.has(req.method)) return false;
  return !(req.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/");
}

/** Wraps paginated or annotated results: `{ ok, data, meta }`. */
export class WithMeta<T> {
  constructor(
    readonly data: T,
    readonly meta: Record<string, unknown>,
  ) {}
}

export function withMeta<T>(data: T, meta: Record<string, unknown>) {
  return new WithMeta(data, meta);
}

type SegmentContext = { params?: Promise<Record<string, string | string[]>> };

export { isSameOrigin };

/**
 * Runs `task` after the response is sent (Next.js `after()`). Outside a request
 * scope (route handlers called directly in tests) it runs immediately. Failures
 * are logged by name only.
 */
export function runAfterResponse(task: () => Promise<void>): Promise<void> {
  const safe = () =>
    task().catch((err: unknown) => {
      logger.error("after_response_failed", {
        outcome: err instanceof Error ? err.name : typeof err,
      });
    });
  try {
    after(safe);
    return Promise.resolve();
  } catch {
    return safe();
  }
}

/** Verifies `Authorization: Bearer <CRON_SECRET>` (constant time, fail closed). */
export function isAuthorizedCron(req: Request, secret: string | undefined): boolean {
  if (!secret) {
    throw new AppError("INTERNAL", "Scheduled jobs are not configured on this server.");
  }
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const presented = match?.[1]?.trim() ?? "";
  return presented.length > 0 && constantTimeEqual(presented, secret);
}

function fieldsFromZod(error: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.map(String).join(".") : "_root";
    if (!(key in fields)) fields[key] = issue.message;
  }
  return fields;
}

const HTTP_ERROR_CODES: Record<number, ErrorCode> = {
  400: "VALIDATION_FAILED",
  401: "UNAUTHENTICATED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  415: "UNSUPPORTED_MEDIA_TYPE",
  422: "VALIDATION_FAILED",
  429: "RATE_LIMITED",
};

/** Maps any thrown value to `{ status, body }` in the API envelope (exported for tests). */
export function toErrorEnvelope(
  err: unknown,
  requestId: string,
): {
  status: number;
  code: ErrorCode;
  body: { ok: false; error: Record<string, unknown> };
  retryAfterSeconds?: number;
} {
  let code: ErrorCode = "INTERNAL";
  let message: string = DEFAULT_MESSAGES.INTERNAL;
  let fields: Record<string, string> | undefined;
  let retryAfterSeconds: number | undefined;

  if (err instanceof AppError) {
    code = err.code;
    message = err.message;
    fields = err.fields;
    retryAfterSeconds = err.retryAfterSeconds;
  } else if (err instanceof ZodError) {
    code = "VALIDATION_FAILED";
    message = DEFAULT_MESSAGES.VALIDATION_FAILED;
    fields = fieldsFromZod(err);
  } else if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    code = "CONFLICT";
    message = DEFAULT_MESSAGES.CONFLICT;
  } else if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
    code = "NOT_FOUND";
    message = DEFAULT_MESSAGES.NOT_FOUND;
  } else if (err instanceof HttpError) {
    // v1 helpers (lib/api) until every module uses AppError.
    code = HTTP_ERROR_CODES[err.status] ?? "INTERNAL";
    message = code === "INTERNAL" ? DEFAULT_MESSAGES.INTERNAL : err.message;
  }

  const error: Record<string, unknown> = { code, message, requestId };
  if (fields) error.fields = fields;
  return {
    status: ERROR_STATUS[code],
    code,
    body: { ok: false, error },
    ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
  };
}

function finalize(
  res: NextResponse,
  requestId: string,
  cookies: readonly SessionCookie[] = [],
): NextResponse {
  res.headers.set("X-Request-Id", requestId);
  res.headers.set("Cache-Control", "no-store");
  for (const cookie of cookies) res.cookies.set(cookie);
  return res;
}

async function readJson(req: NextRequest): Promise<unknown> {
  const text = await req.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError("VALIDATION_FAILED", "The request body must be valid JSON.");
  }
}

/**
 * A server-sent events response (chat, API §7.15): one `event:`/`data:` pair
 * per item, `data` as JSON. A handler returns it instead of JSON; the route
 * wrapper still adds the request id and no-store headers.
 */
export function sseResponse(events: AsyncIterable<{ event: string; data: unknown }>): NextResponse {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const item of events) {
          controller.enqueue(
            encoder.encode(`event: ${item.event}\ndata: ${JSON.stringify(item.data)}\n\n`),
          );
        }
      } catch (err) {
        logger.error("sse_stream_failed", {
          outcome: err instanceof Error ? err.name : typeof err,
        });
      } finally {
        controller.close();
      }
    },
  });
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "X-Accel-Buffering": "no",
    },
  });
}

/**
 * Reads a JSON body for routes with their own size limit (the external API):
 * `415` unless `application/json`, `413` past `maxBytes`.
 */
export async function readJsonBody(req: NextRequest, maxBytes: number): Promise<unknown> {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    throw new AppError("UNSUPPORTED_MEDIA_TYPE", "Send the data as application/json.");
  }
  if (Number(req.headers.get("content-length") ?? "0") > maxBytes) {
    throw new AppError("PAYLOAD_TOO_LARGE");
  }
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength > maxBytes) throw new AppError("PAYLOAD_TOO_LARGE");
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new AppError("VALIDATION_FAILED", "The request body must be valid JSON.");
  }
}

/**
 * Reads the `file` field of a `multipart/form-data` upload as UTF-8 text
 * (API §2.6). The size is checked before and after reading; the content must
 * decode as UTF-8, whatever the file name says. The file is never stored.
 */
export async function readUploadedText(
  req: NextRequest,
  maxBytes: number,
): Promise<{ name: string; text: string; fields: Record<string, string> }> {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) {
    throw new AppError("UNSUPPORTED_MEDIA_TYPE", "Upload the file as a form with a 'file' field.");
  }
  // The form adds a little overhead around the file itself.
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > maxBytes + 64 * 1024) throw new AppError("PAYLOAD_TOO_LARGE");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new AppError("UNSUPPORTED_MEDIA_TYPE", "Upload the file as a form with a 'file' field.");
  }
  const file = form.get("file");
  if (!(file instanceof Blob)) {
    throw new AppError("VALIDATION_FAILED", "Choose a file to upload.", {
      fields: { file: "Choose a file to upload." },
    });
  }
  if (file.size > maxBytes) throw new AppError("PAYLOAD_TOO_LARGE");
  // The form's other text fields, e.g. a typed confirmation next to the file.
  const fields: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (key !== "file" && typeof value === "string") fields[key] = value;
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    return { name: file instanceof File ? file.name : "upload", text, fields };
  } catch {
    throw new AppError("UNSUPPORTED_MEDIA_TYPE", "The file must be UTF-8 text.");
  }
}

export function defineRoute<P = undefined, Q = undefined, B = undefined, R = unknown>(
  options: RouteOptions<P, Q, B>,
  handler: (ctx: RouteContext<P, Q, B>) => Promise<R | WithMeta<R>>,
) {
  return async (req: NextRequest, segment: SegmentContext = {}): Promise<NextResponse> => {
    const requestId = newRequestId();
    const started = Date.now();
    const route = req.nextUrl.pathname;
    const secure = isHttps(req);
    const cookies: SessionCookie[] = [];
    const errorCookies: SessionCookie[] = [];
    let userId: string | null = null;
    let session: ResolvedSession | null = null;
    // True when the Android app's bearer session authenticated the request.
    let viaBearer = false;
    // The idempotency key this request holds until its answer is stored or it fails.
    let claimed: { userId: string; key: string } | null = null;
    let status = 500;
    let errorCode: string | undefined;

    try {
      // 1. Authentication (ARCHITECTURE §7.2)
      if (options.auth === "session" || options.auth === "mobile") {
        const bearer = mobileBearerToken(req);
        const token = req.cookies.get(SESSION_COOKIE)?.value;
        if (bearer) {
          // A session arrives one way only: with a bearer present the cookie is never used.
          if (token) throw new AppError("UNAUTHENTICATED");
          // The app-only routes stay open to old versions so they can update (API §8.4).
          if (options.auth === "session" && !isSupportedClient(req.headers.get(CLIENT_HEADER))) {
            throw new AppError("UPGRADE_REQUIRED");
          }
          session = await resolveSession(bearer, { renew: true, kind: "MOBILE" });
          if (!session) throw new AppError("UNAUTHENTICATED");
          viaBearer = true;
        } else if (options.auth === "mobile") {
          throw new AppError("UNAUTHENTICATED");
        } else {
          session = await resolveSession(token, { renew: true, kind: "WEB" });
          if (!session) {
            if (token) errorCookies.push(clearedSessionCookie(secure));
            throw new AppError("UNAUTHENTICATED");
          }
          if (session.renewed && token) {
            cookies.push(sessionCookie(token, session.expiresAt, secure));
          }
        }
        userId = session.user.id;
      } else if (options.auth === "token") {
        if (!options.scope) throw new AppError("INTERNAL");
        userId = (await requireToken(req, options.scope)).userId;
      } else if (options.auth === "cron") {
        if (!isAuthorizedCron(req, env.CRON_SECRET)) throw new AppError("UNAUTHENTICATED");
      }

      // 2. Same-origin check for cookie-based state changes (§7.4). Cron, token and
      // Android app requests authenticate with a bearer, which a browser never
      // attaches by itself, so there is no cookie for another site to ride on.
      const fromBrowser = options.auth === "public" || (options.auth === "session" && !viaBearer);
      if (fromBrowser && !SAFE_METHODS.has(req.method)) {
        if (!isSameOrigin(req, env.APP_URL)) {
          throw new AppError("FORBIDDEN", "This request didn't come from PLOS.");
        }
      }

      // 3. Rate limits
      for (const rule of options.rateLimit?.({ req, userId }) ?? []) {
        await consumeRateLimit(rule);
      }

      // 4. Repeat-safe changes. The key is fingerprinted with the route, so reusing
      // it on another endpoint is a CONFLICT rather than a replay of that response.
      // A streamed reply is never stored, so re-sending one runs it again.
      const idempotencyKey =
        userId && acceptsIdempotencyKey(options, req) ? req.headers.get("idempotency-key") : null;
      const rawBody = options.body ? await readJson(req) : undefined;
      const fingerprint = { route: `${req.method} ${req.nextUrl.pathname}`, body: rawBody };
      if (idempotencyKey && userId) {
        const replay = await claimIdempotent(userId, idempotencyKey, fingerprint);
        if (replay) {
          status = replay.status;
          return finalize(
            NextResponse.json(replay.body, { status: replay.status }),
            requestId,
            cookies,
          );
        }
        claimed = { userId, key: idempotencyKey };
      }

      // 5. Input validation
      const rawParams = segment.params ? await segment.params : {};
      const params = (options.params ? options.params.parse(rawParams) : undefined) as P;
      const query = (
        options.query
          ? options.query.parse(Object.fromEntries(req.nextUrl.searchParams.entries()))
          : undefined
      ) as Q;
      const body = (options.body ? options.body.parse(rawBody ?? {}) : undefined) as B;

      // 6. Handler
      const result = await handler({
        req,
        requestId,
        userId,
        session,
        client: clientInfo(req),
        secure,
        // The Android app has no cookie jar, and its token must never be copied into one.
        setCookie: (cookie) => {
          if (!viaBearer && options.auth !== "mobile-public") cookies.push(cookie);
        },
        params,
        query,
        body,
      });
      status = options.status ?? 200;
      // Streamed responses (sseResponse) pass through with the standard headers.
      if (result instanceof NextResponse) {
        // Never stored, so the key is given back: re-sending runs the request again.
        if (claimed) await releaseIdempotent(claimed.userId, claimed.key);
        claimed = null;
        status = result.status;
        return finalize(result, requestId, cookies);
      }
      const envelope =
        result instanceof WithMeta
          ? { ok: true as const, data: result.data, meta: result.meta }
          : { ok: true as const, data: result ?? null };

      if (claimed) {
        const { userId: owner, key } = claimed;
        // The change is saved. A failure to store its answer must not report it as failed.
        claimed = null;
        await storeIdempotent(owner, key, status, envelope).catch(() =>
          logger.error("idempotency_not_stored", { requestId, userId: owner }),
        );
      }
      return finalize(NextResponse.json(envelope, { status }), requestId, cookies);
    } catch (err) {
      if (claimed) {
        // Nothing was saved: let a retry with the same key run. A claim that can't be
        // released ends by itself (IDEMPOTENCY_CLAIM_MS).
        await releaseIdempotent(claimed.userId, claimed.key).catch(() => undefined);
      }
      const mapped = toErrorEnvelope(err, requestId);
      status = mapped.status;
      errorCode = mapped.code;
      if (mapped.code === "INTERNAL") {
        // Error name (and a Prisma code such as P2002) only: messages and stacks
        // can contain data values (ARCHITECTURE §13).
        const code =
          err &&
          typeof err === "object" &&
          "code" in err &&
          typeof err.code === "string" &&
          /^P\d{4}$/.test(err.code)
            ? `:${err.code}`
            : "";
        logger.error("unhandled_error", {
          requestId,
          route,
          method: req.method,
          userId,
          outcome: (err instanceof Error ? err.name : typeof err) + code,
        });
      }
      const res = NextResponse.json(mapped.body, { status: mapped.status });
      if (mapped.retryAfterSeconds)
        res.headers.set("Retry-After", String(mapped.retryAfterSeconds));
      return finalize(res, requestId, errorCookies);
    } finally {
      logger.info("request", {
        requestId,
        route,
        method: req.method,
        status,
        durationMs: Date.now() - started,
        userId,
        errorCode,
      });
    }
  };
}

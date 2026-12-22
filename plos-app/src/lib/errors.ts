/**
 * Error model (ARCHITECTURE §12, API §5). Server code throws `AppError` for
 * expected failures; the route wrapper maps everything else to `INTERNAL`.
 * Messages must be safe to show to the user: no stack traces, SQL, provider
 * text, money amounts, health values, names or file contents.
 */
export const ERROR_STATUS = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  VALIDATION_FAILED: 422,
  IMPORT_INVALID_FORMAT: 422,
  IMPORT_INVALID_ROWS: 422,
  IMPORT_UNMAPPED: 422,
  IMPORT_EXPIRED: 422,
  IMPORT_SAMPLE_DATA: 422,
  UPGRADE_REQUIRED: 426,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  AI_INVALID_OUTPUT: 502,
  STORAGE_FAILED: 502,
  UPDATE_UNAVAILABLE: 502,
  AI_UNAVAILABLE: 503,
  AI_TIMEOUT: 504,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

/** Default user-facing messages; callers may pass a more specific safe message. */
export const DEFAULT_MESSAGES: Record<ErrorCode, string> = {
  UNAUTHENTICATED: "Your session has ended. Sign in again.",
  FORBIDDEN: "You can't do that.",
  NOT_FOUND: "This item doesn't exist or was deleted.",
  CONFLICT: "This changed elsewhere. Reload and try again.",
  PAYLOAD_TOO_LARGE: "The file is too large.",
  UNSUPPORTED_MEDIA_TYPE: "This file type isn't supported.",
  VALIDATION_FAILED: "Some details need attention.",
  IMPORT_INVALID_FORMAT: "This file isn't in a format PLOS can import.",
  IMPORT_INVALID_ROWS: "Some rows in the file are invalid. Nothing was imported.",
  IMPORT_UNMAPPED: "Map every category before importing.",
  IMPORT_EXPIRED: "This import preview has expired. Upload the file again.",
  IMPORT_SAMPLE_DATA: "This is the planner's sample data. Enter your own numbers first.",
  UPGRADE_REQUIRED: "Update PLOS to keep syncing.",
  RATE_LIMITED: "Too many attempts. Try again later.",
  INTERNAL: "Something went wrong. Your data is safe. Try again.",
  AI_INVALID_OUTPUT: "AI is paused. Showing rule-based suggestions.",
  STORAGE_FAILED: "The file couldn't be saved. Try again.",
  UPDATE_UNAVAILABLE: "The update couldn't be downloaded. Try again.",
  AI_UNAVAILABLE: "AI is paused. Showing rule-based suggestions.",
  AI_TIMEOUT: "AI is paused. Showing rule-based suggestions.",
};

export interface AppErrorOptions {
  /** Field-level validation messages keyed by dotted path (`items.3.amount`). */
  fields?: Record<string, string>;
  /** Seconds until a rate-limited caller may retry (sets `Retry-After`). */
  retryAfterSeconds?: number;
  cause?: unknown;
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly fields: Record<string, string> | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(code: ErrorCode, message?: string, options: AppErrorOptions = {}) {
    super(message ?? DEFAULT_MESSAGES[code], { cause: options.cause });
    this.name = "AppError";
    this.code = code;
    this.status = ERROR_STATUS[code];
    this.fields = options.fields;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}

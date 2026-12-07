/**
 * Structured, redacting logger (ARCHITECTURE §13, AGENTS.md §11).
 *
 * Only allow-listed keys are written, and only primitive values. Anything else
 * (bodies, amounts, notes, health values, names, emails, tokens, file contents,
 * prompts, full URLs) is dropped, so a careless call can't leak personal data.
 */
const ALLOWED_KEYS = new Set([
  "requestId",
  "route",
  "method",
  "status",
  "durationMs",
  "errorCode",
  "userId",
  "feature",
  "job",
  "count",
  "attempt",
  "outcome",
]);

const MAX_STRING = 120;

type Level = "info" | "warn" | "error";
export type LogFields = Record<string, unknown>;

/** Returns only the allow-listed, primitive fields (exported for tests). */
export function redact(fields: LogFields): Record<string, string | number | boolean> {
  const safe: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (!ALLOWED_KEYS.has(key)) continue;
    if (typeof value === "number" || typeof value === "boolean") {
      safe[key] = value;
    } else if (typeof value === "string") {
      safe[key] = value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
    }
  }
  return safe;
}

function write(level: Level, event: string, fields: LogFields) {
  const line = JSON.stringify({
    level,
    event,
    time: new Date().toISOString(),
    ...redact(fields),
  });
  if (level === "error") console.error(line);
  else console.warn(line);
}

export const logger = {
  info: (event: string, fields: LogFields = {}) => write("info", event, fields),
  warn: (event: string, fields: LogFields = {}) => write("warn", event, fields),
  error: (event: string, fields: LogFields = {}) => write("error", event, fields),
};

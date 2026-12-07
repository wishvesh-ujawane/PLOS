import { getRouteSession } from "@/server/auth/require";
import { NextResponse } from "next/server";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * v1 helper: the current user id or HttpError(401). Uses the in-house session
 * (ARCHITECTURE §7.2); new routes use `defineRoute({ auth: "session" })` instead.
 */
export async function requireUserId(): Promise<string> {
  const session = await getRouteSession();
  if (!session) throw new HttpError(401, "Unauthorized");
  return session.user.id;
}

/** Wraps an async route handler with auth + error → JSON conversion. */
export function withApi<T>(handler: (userId: string) => Promise<T>) {
  return async () => {
    try {
      const userId = await requireUserId();
      const data = await handler(userId);
      return NextResponse.json(data);
    } catch (err) {
      return toErrorResponse(err);
    }
  };
}

export function toErrorResponse(err: unknown) {
  if (err instanceof HttpError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  // Zod
  if (err && typeof err === "object" && "issues" in err) {
    const issues = (err as { issues: Array<{ path: (string | number)[]; message: string }> })
      .issues;
    const summary = issues
      .map((i) => {
        const p = i.path.length ? i.path.join(".") : "(root)";
        return `${p}: ${i.message}`;
      })
      .join("; ");
    return NextResponse.json({ error: `Validation failed — ${summary}`, issues }, { status: 422 });
  }
  console.error("[api]", err);
  return NextResponse.json({ error: "Internal error" }, { status: 500 });
}

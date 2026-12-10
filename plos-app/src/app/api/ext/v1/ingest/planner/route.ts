import { NextResponse, type NextRequest } from "next/server";
import { defineRoute, readJsonBody } from "@/lib/http";
import { isTokenOrigin, parseToken } from "@/server/auth/tokens";
import { PLANNER_MAX_BYTES, ingestPlanner } from "@/server/imports/planner/service";

/**
 * POST /api/ext/v1/ingest/planner: direct sync from the Master Planner
 * (API §8.1). CORS only for the allowed origin of an active IMPORT_PLANNER
 * token (API §8.2); no cookies.
 */
const SCOPE = "IMPORT_PLANNER";

const tokenId = (req: NextRequest) => {
  const raw = /^Bearer\s+(\S+)$/i.exec((req.headers.get("authorization") ?? "").trim())?.[1];
  return (raw && parseToken(raw)?.id) ?? "unknown";
};

const ingest = defineRoute(
  {
    auth: "token",
    scope: SCOPE,
    rateLimit: ({ req }) => [
      { key: `ingest:token:${tokenId(req)}`, limit: 30, windowSeconds: 3600 },
    ],
  },
  async ({ req, userId }) => ingestPlanner(userId!, await readJsonBody(req, PLANNER_MAX_BYTES)),
);

async function allowedOrigin(req: NextRequest): Promise<string | null> {
  const origin = req.headers.get("origin");
  return (await isTokenOrigin(origin, SCOPE)) ? origin : null;
}

export async function POST(req: NextRequest, ctx: unknown): Promise<NextResponse> {
  const res = await ingest(req, ctx as Parameters<typeof ingest>[1]);
  res.headers.set("Vary", "Origin");
  // The planner needs the header on errors too, to show their message; it always sends a token.
  const origin = req.headers.get("authorization") ? await allowedOrigin(req) : null;
  if (origin) res.headers.set("Access-Control-Allow-Origin", origin);
  return res;
}

export async function OPTIONS(req: NextRequest): Promise<NextResponse> {
  const origin = await allowedOrigin(req);
  if (!origin) return new NextResponse(null, { status: 403, headers: { Vary: "Origin" } });
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Max-Age": "600",
      Vary: "Origin",
    },
  });
}

/**
 * GET   /api/user/ai-provider  →  { aiProvider, available }
 *   - aiProvider: the user's saved override ("ollama" | "gemini" | ... | null)
 *   - available: server-side flag for each provider whose `available()` is true,
 *     so the UI can grey out options for providers with no configured API key.
 *
 * PATCH /api/user/ai-provider { aiProvider: string | null }  →  { ok, aiProvider }
 *
 * ADL #34 (2026-06-19): per-user AI provider override.
 * Tenant isolation: requireUserId() — the row keyed by the session user is
 * the only one ever read or written.
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { aiProviderUpdateSchema } from "@/lib/validations/user";

// Single source of truth for "is this provider key present on the server?".
// Reads process.env directly so toggling `.env.local` is picked up without
// touching the registry. Mirrors the `available()` checks inside each
// provider adapter in src/lib/ai/providers/*.
function availabilityMap() {
  return {
    ollama: true, // ollama is always considered available; errors surface at call time
    gemini: Boolean(process.env.GEMINI_API_KEY),
    openai: Boolean(process.env.OPENAI_API_KEY),
    anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
    groq: false, // adapter not wired
  };
}

export async function GET() {
  try {
    const userId = await requireUserId();
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { aiProvider: true },
    });
    return NextResponse.json({
      aiProvider: user?.aiProvider ?? null,
      available: availabilityMap(),
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const { aiProvider } = aiProviderUpdateSchema.parse(body);
    const user = await prisma.user.update({
      where: { id: userId },
      data: { aiProvider },
      select: { aiProvider: true },
    });
    return NextResponse.json({ ok: true, aiProvider: user.aiProvider });
  } catch (err) {
    return toErrorResponse(err);
  }
}

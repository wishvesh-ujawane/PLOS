/**
 * Per-user AI provider preference helper (ADL #34, 2026-06-19).
 *
 * Returns the value of `User.aiProvider` typed as `AiProviderId | null`.
 * NULL means: use the server-default chain (DEFAULT_AI_PROVIDER + AI_FALLBACK_CHAIN).
 *
 * Centralised here so every AI call site (chat route, planner, plannerPatch,
 * future cron-on-Vercel) reads the field the same way without each
 * re-implementing the cast.
 */
import { prisma } from "@/lib/db";
import type { AiProviderId } from "./types";

const VALID: ReadonlySet<AiProviderId> = new Set<AiProviderId>([
  "ollama",
  "gemini",
  "openai",
  "anthropic",
  "groq",
]);

export async function getUserAiProvider(
  userId: string,
): Promise<AiProviderId | null> {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { aiProvider: true },
  });
  const raw = row?.aiProvider ?? null;
  if (!raw) return null;
  if (VALID.has(raw as AiProviderId)) return raw as AiProviderId;
  console.warn(`[ai] User.aiProvider="${raw}" is not a valid AiProviderId — ignored.`);
  return null;
}

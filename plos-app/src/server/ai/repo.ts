import "server-only";
import { prisma } from "@/lib/db";

/** `ai_usage` writes (DATABASE §9.8): counts and codes only, never content. */
export async function insertUsage(row: {
  userId: string | null;
  feature: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  outcome: string;
}): Promise<void> {
  await prisma.aiUsage.create({ data: row });
}

/** The outcome of the owner's most recent call for a feature since `since`, if any. */
export async function latestOutcome(
  userId: string,
  feature: string,
  since: Date,
): Promise<string | null> {
  const row = await prisma.aiUsage.findFirst({
    where: { userId, feature, createdAt: { gte: since } },
    orderBy: { createdAt: "desc" },
    select: { outcome: true },
  });
  return row?.outcome ?? null;
}

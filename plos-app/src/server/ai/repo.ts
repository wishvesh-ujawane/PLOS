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

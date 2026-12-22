import "server-only";
import type { Goal, Prisma } from "@/generated/prisma/client";
import { valueProgress } from "@/lib/goals";

/**
 * Before a habit, KPI or business is deleted: the goals it measures become
 * manual (the goals CHECK needs the reference for a linked measure) and keep
 * the progress last calculated from it, not the one stored when they were set.
 */
export async function unlinkGoals(
  tx: Prisma.TransactionClient,
  where: Prisma.GoalWhereInput & { userId: string },
  valuesOf: (goal: Goal) => { target: number | null; current: number | null },
): Promise<void> {
  for (const goal of await tx.goal.findMany({ where })) {
    const { target, current } = valuesOf(goal);
    await tx.goal.update({
      where: { id: goal.id },
      data: {
        measure: "MANUAL",
        habitId: null,
        businessKpiId: null,
        progress: valueProgress(target, current) ?? goal.progress,
      },
    });
  }
}

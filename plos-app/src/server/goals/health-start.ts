import "server-only";
import type { HealthMetric, Prisma } from "@/generated/prisma/client";
import { toDbDate, todayIst } from "@/lib/dates";

/**
 * Gives goals measured by `metric` their starting value (kept in
 * `current_value`) once there is something logged: a goal set before the first
 * log has none, and its progress stays 0 until then (FR-GOL-01). The start is
 * the first value from the day the goal was set, else the latest one logged.
 * Called from the check-in's transaction. Kept apart from ./service.ts, which
 * reads health values, so the two modules don't import each other.
 */
export async function setHealthGoalStart(
  tx: Prisma.TransactionClient,
  userId: string,
  metric: HealthMetric,
): Promise<void> {
  const goals = await tx.goal.findMany({
    where: {
      userId,
      measure: "HEALTH_METRIC",
      healthMetric: metric,
      currentValue: null,
      completedAt: null,
    },
    select: { id: true, createdAt: true },
  });
  for (const goal of goals) {
    const logs = { userId, metric, source: "MANUAL" as const };
    const first =
      (await tx.healthLog.findFirst({
        where: { ...logs, date: { gte: toDbDate(todayIst(goal.createdAt)) } },
        orderBy: { date: "asc" },
        select: { value: true },
      })) ??
      (await tx.healthLog.findFirst({
        where: logs,
        orderBy: { date: "desc" },
        select: { value: true },
      }));
    if (!first) continue;
    await tx.goal.update({ where: { id: goal.id }, data: { currentValue: first.value } });
  }
}

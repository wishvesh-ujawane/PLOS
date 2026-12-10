import "server-only";
import { refreshPlannerGoals } from "@/server/goals/service";
import { FINANCE_DETECTORS } from "@/server/nudges/finance-detectors";
import { runNudgeDetectors } from "@/server/nudges/service";

/**
 * Work after new finance data (ARCHITECTURE §5.3 step 5, §5.4 step 4): goal
 * measures, then the finance detectors. Runs in `after()`; the ranking
 * recomputes on its next read because the tables changed.
 */
export async function afterFinanceChange(userId: string): Promise<void> {
  await refreshPlannerGoals(userId);
  await runNudgeDetectors(userId, { detectors: FINANCE_DETECTORS });
}

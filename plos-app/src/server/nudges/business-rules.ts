import { INACTIVE_DAYS, STAGE_LABELS, nextStage, type BusinessStage } from "@/lib/businesses";
import { addDays, diffDays, weekStart } from "@/lib/dates";
import type { DetectorContext, NudgeDraft } from "./rules";

/**
 * Business nudge rules (PRD §8.6 Business, FR-BIZ-07). Pure; titles stay
 * neutral (no names or amounts).
 */
export const KPI_BEHIND_WEEKS = 3;
const TTL_DAYS = 7;

const expiry = (ctx: DetectorContext) => new Date(ctx.now.getTime() + TTL_DAYS * 86_400_000);

export interface ActiveBusiness {
  id: string;
  name: string;
  /** IST day of the last task done or KPI value saved, else of creation. */
  lastActiveOn: string;
}

/** An active business with no task done and no KPI update for 14 days. */
export function inactiveBusinessRule(
  businesses: ActiveBusiness[],
  ctx: DetectorContext & { pillarId: string | null },
): NudgeDraft[] {
  return businesses.flatMap((b) => {
    const days = diffDays(b.lastActiveOn, ctx.today);
    if (days < INACTIVE_DAYS) return [];
    return [
      {
        kind: "business_inactive",
        dedupeKey: `business_inactive:${b.id}:${weekStart(ctx.today)}`,
        severity: "WARN",
        title: "A business has gone quiet",
        body: `Nothing done on ${b.name} for ${days} days. Pick one small step for this week.`,
        linkUrl: `/businesses/${b.id}`,
        entityType: "business",
        entityId: b.id,
        pillarId: ctx.pillarId,
        expiresAt: expiry(ctx),
      },
    ];
  });
}

export interface KpiWeeks {
  kpiId: string;
  kpiName: string;
  businessId: string;
  businessName: string;
  target: number;
  /** Values by week start (Monday). */
  values: Map<string, number>;
}

/** The last 3 finished weeks, oldest first. */
export function finishedWeeks(today: string, count = KPI_BEHIND_WEEKS): string[] {
  const current = weekStart(today);
  return Array.from({ length: count }, (_, i) => addDays(current, -7 * (count - i)));
}

/** A KPI with a value below its target in each of the last 3 finished weeks. */
export function kpiBehindRule(
  kpis: KpiWeeks[],
  ctx: DetectorContext & { pillarId: string | null },
): NudgeDraft[] {
  const weeks = finishedWeeks(ctx.today);
  return kpis.flatMap((k) => {
    const behind = weeks.every((w) => {
      const v = k.values.get(w);
      return v !== undefined && v < k.target;
    });
    if (!behind) return [];
    return [
      {
        kind: "kpi_behind",
        dedupeKey: `kpi_behind:${k.kpiId}:${weekStart(ctx.today)}`,
        severity: "WARN",
        title: "A KPI is behind its target",
        body: `${k.kpiName} for ${k.businessName} has been under target for ${KPI_BEHIND_WEEKS} weeks in a row. Ask the coach for next steps.`,
        linkUrl: `/businesses/${k.businessId}`,
        entityType: "business_kpi",
        entityId: k.kpiId,
        pillarId: ctx.pillarId,
        expiresAt: expiry(ctx),
      },
    ];
  });
}

export interface StageChecklist {
  businessId: string;
  businessName: string;
  stage: BusinessStage;
  total: number;
  done: number;
}

/** Every item of the current stage's checklist is done: suggest the next stage. */
export function checklistCompleteRule(
  rows: StageChecklist[],
  ctx: DetectorContext & { pillarId: string | null },
): NudgeDraft[] {
  return rows.flatMap((r) => {
    const next = nextStage(r.stage);
    if (!next || r.total === 0 || r.done < r.total) return [];
    return [
      {
        kind: "checklist_complete",
        dedupeKey: `checklist_complete:${r.businessId}:${r.stage}`,
        severity: "INFO",
        title: "Ready for the next stage?",
        body: `${r.businessName} finished its ${STAGE_LABELS[r.stage]} checklist. Move it to ${STAGE_LABELS[next]}?`,
        linkUrl: `/businesses/${r.businessId}`,
        entityType: "business",
        entityId: r.businessId,
        pillarId: ctx.pillarId,
        expiresAt: expiry(ctx),
      },
    ];
  });
}

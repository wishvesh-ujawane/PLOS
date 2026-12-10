import "server-only";
import type { BusinessStage } from "@/generated/prisma/client";
import { fromDbDate, todayIst, toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { lastActivity } from "@/server/businesses/service";
import {
  checklistCompleteRule,
  finishedWeeks,
  inactiveBusinessRule,
  kpiBehindRule,
} from "./business-rules";
import type { Detector } from "./detectors";
import type { DetectorContext } from "./rules";

/**
 * Business detectors (PRD §8.6 Business, FR-BIZ-07). Only active, unarchived
 * businesses are checked; the rules in ./business-rules.ts decide.
 */
async function withActive<T>(
  ctx: DetectorContext,
  run: (
    businesses: Array<{ id: string; name: string; stage: BusinessStage; createdAt: Date }>,
    c: DetectorContext & { pillarId: string | null },
  ) => Promise<T[]>,
): Promise<T[]> {
  const businesses = await prisma.business.findMany({
    where: { userId: ctx.userId, status: "ACTIVE", archivedAt: null },
    select: { id: true, name: true, stage: true, createdAt: true },
  });
  if (businesses.length === 0) return [];
  const pillar = await prisma.pillar.findFirst({
    where: { userId: ctx.userId, key: "BUSINESS" },
    select: { id: true },
  });
  return run(businesses, { ...ctx, pillarId: pillar?.id ?? null });
}

const businessInactive: Detector = {
  kind: "business_inactive",
  run: (ctx) =>
    withActive(ctx, async (businesses, c) => {
      const activity = await lastActivity(ctx.userId);
      return inactiveBusinessRule(
        businesses.map((b) => ({
          id: b.id,
          name: b.name,
          lastActiveOn: todayIst(activity.get(b.id) ?? b.createdAt),
        })),
        c,
      );
    }),
};

const kpiBehind: Detector = {
  kind: "kpi_behind",
  run: (ctx) =>
    withActive(ctx, async (businesses, c) => {
      const weeks = finishedWeeks(ctx.today);
      const kpis = await prisma.businessKpi.findMany({
        where: {
          userId: ctx.userId,
          businessId: { in: businesses.map((b) => b.id) },
          archivedAt: null,
          target: { not: null },
        },
        include: {
          entries: { where: { weekStart: { gte: toDbDate(weeks[0]!) } } },
        },
      });
      const names = new Map(businesses.map((b) => [b.id, b.name]));
      return kpiBehindRule(
        kpis.map((k) => ({
          kpiId: k.id,
          kpiName: k.name,
          businessId: k.businessId,
          businessName: names.get(k.businessId) ?? "",
          target: k.target!.toNumber(),
          values: new Map(k.entries.map((e) => [fromDbDate(e.weekStart), e.value.toNumber()])),
        })),
        c,
      );
    }),
};

const checklistComplete: Detector = {
  kind: "checklist_complete",
  run: (ctx) =>
    withActive(ctx, async (businesses, c) => {
      const items = await prisma.businessChecklistItem.findMany({
        where: { userId: ctx.userId, businessId: { in: businesses.map((b) => b.id) } },
        select: { businessId: true, stage: true, doneAt: true },
      });
      return checklistCompleteRule(
        businesses.map((b) => {
          const current = items.filter((i) => i.businessId === b.id && i.stage === b.stage);
          return {
            businessId: b.id,
            businessName: b.name,
            stage: b.stage,
            total: current.length,
            done: current.filter((i) => i.doneAt !== null).length,
          };
        }),
        c,
      );
    }),
};

export const BUSINESS_DETECTORS: readonly Detector[] = [
  businessInactive,
  kpiBehind,
  checklistComplete,
];

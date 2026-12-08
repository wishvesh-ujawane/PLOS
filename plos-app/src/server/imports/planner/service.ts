import "server-only";
import { z } from "zod";
import { Prisma, type ImportBatch, type ImportSource } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { runAfterResponse } from "@/lib/http";
import { AppError } from "@/lib/errors";
import { fromPaise, toPaise } from "@/lib/money";
import { afterFinanceChange } from "@/server/finance/after";
import { PREVIEW_HOURS } from "../finance-clarity/pipeline";
import {
  isLiquidCategory,
  money,
  plannerContentHash,
  snapshotTotals,
  uniqueHoldings,
  type SnapshotTotals,
} from "./rules";
import { plannerBackupSchema, type PlannerBackup } from "./schema";

/**
 * Master Planner snapshots (PRD FR-FIN-06/06a, ARCHITECTURE §5.4, API §7.11
 * and §8.1). Direct sync applies at once; a file upload is previewed first.
 * Either way, content identical to the latest snapshot adds nothing.
 */
export const PLANNER_MAX_BYTES = 1024 * 1024;
const FORMAT = "planner-v2" as const;

type Tx = Prisma.TransactionClient;

export interface PlannerImportPreview {
  /** Null when nothing changed (no batch is created). */
  id: string | null;
  source: "PLANNER_JSON";
  formatVersion: typeof FORMAT;
  status: "PREVIEW" | "UNCHANGED" | ImportBatch["status"];
  expiresAt: string | null;
  counts: Record<"holdings" | "assets" | "liabilities" | "inflows" | "outflows" | "goals", number>;
  totals: SnapshotTotals & { netWorth: string };
  notices: string[];
}

export interface SnapshotResult {
  status: "CREATED" | "UNCHANGED";
  snapshotId: string;
  takenAt: string;
}

const storedSchema = z.object({ kind: z.literal("PLANNER_JSON"), plan: plannerBackupSchema });

/** Validates a backup; sample data is refused (API §8.1). */
export function parseBackup(
  value: unknown,
  code: "VALIDATION_FAILED" | "IMPORT_INVALID_FORMAT",
): PlannerBackup {
  const parsed = plannerBackupSchema.safeParse(value);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.map(String).join(".") || "_root";
      fields[key] ??= issue.message;
    }
    throw new AppError(
      code,
      code === "IMPORT_INVALID_FORMAT" ? "This isn't a Master Planner backup." : undefined,
      { fields },
    );
  }
  if (parsed.data.sampleData) throw new AppError("IMPORT_SAMPLE_DATA");
  return parsed.data;
}

function previewOfPlan(
  plan: PlannerBackup,
): Pick<PlannerImportPreview, "counts" | "totals" | "notices"> {
  const totals = snapshotTotals(plan);
  const skipped = plan.holdings.length - uniqueHoldings(plan).length;
  return {
    counts: {
      holdings: plan.holdings.length,
      assets: plan.assets.length,
      liabilities: plan.liabilities.length,
      inflows: plan.inflows.length,
      outflows: plan.outflows.length,
      goals: plan.goals.length,
    },
    totals: {
      ...totals,
      netWorth: fromPaise(toPaise(totals.totalAssets) - toPaise(totals.totalLiabilities)),
    },
    notices:
      skipped > 0
        ? [
            `${skipped} holding${skipped === 1 ? " is" : "s are"} also listed as an asset, so ${skipped === 1 ? "it's" : "they're"} counted once, as the planner does.`,
          ]
        : [],
  };
}

/** Serialises snapshot writes per owner so two identical syncs can't both add one. */
async function lockOwner(tx: Tx, userId: string) {
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
}

async function latestSnapshot(db: Tx | typeof prisma, userId: string) {
  return db.plannerSnapshot.findFirst({
    where: { userId },
    orderBy: [{ takenAt: "desc" }, { id: "desc" }],
    select: { id: true, contentHash: true, takenAt: true },
  });
}

async function writeSnapshot(
  tx: Tx,
  userId: string,
  batchId: string,
  plan: PlannerBackup,
  hash: string,
  takenAt: Date,
) {
  const totals = snapshotTotals(plan);
  const snapshot = await tx.plannerSnapshot.create({
    data: {
      userId,
      importBatchId: batchId,
      contentHash: hash,
      takenAt,
      ...totals,
      profile: plan.profile,
      assumptions: plan.assumptions,
    },
  });
  const snapshotId = snapshot.id;
  await tx.plannerHolding.createMany({
    data: plan.holdings.map((h) => ({
      userId,
      snapshotId,
      externalId: h.id,
      name: h.name,
      category: h.category,
      currentValue: money(h.value),
      invested: money(h.invested),
      monthlySip: money(h.sip),
      isLiquid: isLiquidCategory(h.category),
    })),
  });
  const sections = [
    ["ASSET", plan.assets],
    ["LIABILITY", plan.liabilities],
    ["INFLOW", plan.inflows],
    ["OUTFLOW", plan.outflows],
  ] as const;
  await tx.plannerLineItem.createMany({
    data: sections.flatMap(([section, items]) =>
      items.map((item) => ({
        userId,
        snapshotId,
        section,
        externalId: item.id,
        name: item.name,
        groupName: item.group,
        amount: money(item.amount),
      })),
    ),
  });
  await tx.plannerGoal.createMany({
    data: plan.goals.map((g) => ({
      userId,
      snapshotId,
      externalId: g.id,
      name: g.name,
      priority: g.priority,
      years: money(g.years),
      currentAmount: money(g.current),
      targetAmount: money(g.target),
      inflationPct: money(g.inflation),
      stepUpPct: money(g.stepUp),
      monthlySip: money(g.sip),
    })),
  });
  return snapshot;
}

const itemCount = (plan: PlannerBackup) =>
  plan.holdings.length +
  plan.assets.length +
  plan.liabilities.length +
  plan.inflows.length +
  plan.outflows.length +
  plan.goals.length;

/**
 * Creates a snapshot unless the content equals the latest one, in one
 * transaction with its import batch (already APPLIED, or the given preview).
 */
async function applyPlan(
  userId: string,
  plan: PlannerBackup,
  source: Extract<ImportSource, "PLANNER_JSON" | "PLANNER_SYNC">,
  previewBatchId: string | null,
  now: Date,
): Promise<SnapshotResult> {
  const hash = plannerContentHash(plan);
  return prisma.$transaction(
    async (tx) => {
      await lockOwner(tx, userId);
      const latest = await latestSnapshot(tx, userId);
      if (latest?.contentHash === hash) {
        if (previewBatchId)
          await tx.importBatch.deleteMany({ where: { id: previewBatchId, userId } });
        return {
          status: "UNCHANGED" as const,
          snapshotId: latest.id,
          takenAt: latest.takenAt.toISOString(),
        };
      }
      const counts = itemCount(plan);
      const applied = {
        status: "APPLIED" as const,
        appliedAt: now,
        preview: Prisma.DbNull,
        rowCount: counts,
        newCount: counts,
        totals: snapshotTotals(plan) as unknown as Prisma.InputJsonValue,
      };
      const batch = previewBatchId
        ? await tx.importBatch.update({ where: { id: previewBatchId }, data: applied })
        : await tx.importBatch.create({
            data: { userId, source, formatVersion: FORMAT, contentHash: hash, ...applied },
          });
      const snapshot = await writeSnapshot(tx, userId, batch.id, plan, hash, now);
      return {
        status: "CREATED" as const,
        snapshotId: snapshot.id,
        takenAt: snapshot.takenAt.toISOString(),
      };
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
}

/** Direct sync from the planner (API §8.1). */
export async function ingestPlanner(
  userId: string,
  body: unknown,
  now = new Date(),
): Promise<SnapshotResult> {
  const result = await applyPlan(
    userId,
    parseBackup(body, "VALIDATION_FAILED"),
    "PLANNER_SYNC",
    null,
    now,
  );
  if (result.status === "CREATED") await runAfterResponse(() => afterFinanceChange(userId));
  return result;
}

/** File upload: a preview, or UNCHANGED when it equals the latest snapshot. */
export async function createPlannerPreview(
  userId: string,
  text: string,
  now = new Date(),
): Promise<PlannerImportPreview> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new AppError("IMPORT_INVALID_FORMAT", "This isn't a Master Planner backup.");
  }
  const plan = parseBackup(json, "IMPORT_INVALID_FORMAT");
  const hash = plannerContentHash(plan);
  const base = { source: "PLANNER_JSON" as const, formatVersion: FORMAT, ...previewOfPlan(plan) };
  if ((await latestSnapshot(prisma, userId))?.contentHash === hash) {
    return { id: null, status: "UNCHANGED", expiresAt: null, ...base };
  }
  const batch = await prisma.importBatch.create({
    data: {
      userId,
      source: "PLANNER_JSON",
      formatVersion: FORMAT,
      contentHash: hash,
      status: "PREVIEW",
      preview: { kind: "PLANNER_JSON", plan },
      expiresAt: new Date(now.getTime() + PREVIEW_HOURS * 3_600_000),
      rowCount: itemCount(plan),
    },
  });
  return { id: batch.id, status: "PREVIEW", expiresAt: batch.expiresAt!.toISOString(), ...base };
}

function storedPlan(batch: ImportBatch): PlannerBackup {
  const parsed = storedSchema.safeParse(batch.preview);
  if (!parsed.success) throw new AppError("IMPORT_EXPIRED");
  return parsed.data.plan;
}

export async function buildPlannerPreview(batch: ImportBatch): Promise<PlannerImportPreview> {
  return {
    id: batch.id,
    source: "PLANNER_JSON",
    formatVersion: FORMAT,
    status: batch.status,
    expiresAt: batch.expiresAt?.toISOString() ?? null,
    ...previewOfPlan(storedPlan(batch)),
  };
}

export async function confirmPlanner(
  userId: string,
  batch: ImportBatch,
  now = new Date(),
): Promise<SnapshotResult & { batchId: string }> {
  const result = await applyPlan(userId, storedPlan(batch), "PLANNER_JSON", batch.id, now);
  return { batchId: batch.id, ...result };
}

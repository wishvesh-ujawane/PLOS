import "server-only";
import { isDeepStrictEqual } from "node:util";
import type { AiAction, Prisma, SourceType } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { runAfterResponse } from "@/lib/http";
import { logger } from "@/lib/logger";
import { lockFiles } from "@/server/attachments/service";
import { getAction, type ApprovalType } from "@/server/ai/actions/registry";
import { assessTier } from "@/server/ai/actions/risk";
import { sourceLink } from "@/server/ai/sources";
import { pendingMemories, type MemoryDto } from "@/server/memory/service";
import { approvalCursor, afterCursor, memoryReason } from "./rules";

/**
 * AI action log and approvals (PRD §8.4, ARCHITECTURE §9.5, API §7.16).
 * Tier 0/1 are applied at once (tier 1 with a 24 h undo); tier 2 waits in
 * Approvals for 7 days; tier 3 and unregistered types are dropped and logged.
 */
export const UNDO_WINDOW_MS = 24 * 60 * 60 * 1000;
export const APPROVAL_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_LIMIT = 50;

export interface ProposeInput {
  type: string;
  payload: unknown;
  reason?: string | null;
  sourceType: SourceType;
  sourceId?: string | null;
}

export interface ActionDto {
  id: string;
  type: string;
  tier: number;
  status: AiAction["status"];
  reason: string | null;
  source: { type: SourceType; id: string | null; link: string | null };
  target: { type: string; id: string } | null;
  createdAt: string;
  undoUntil: string | null;
}

export interface ApprovalDto {
  id: string;
  kind: "ACTION" | "MEMORY";
  type: string;
  approvalType: ApprovalType;
  title: string;
  proposal: unknown;
  reason: string | null;
  source: ActionDto["source"];
  expiresAt: string;
  createdAt: string;
}

function sourceOf(a: AiAction): ActionDto["source"] {
  return { type: a.sourceType, id: a.sourceId, link: sourceLink(a.sourceType, a.sourceId) };
}

export function toActionDto(a: AiAction): ActionDto {
  return {
    id: a.id,
    type: a.type,
    tier: a.tier,
    status: a.status,
    reason: a.reason,
    source: sourceOf(a),
    target: a.targetType && a.targetId ? { type: a.targetType, id: a.targetId } : null,
    createdAt: a.createdAt.toISOString(),
    undoUntil: a.undoUntil?.toISOString() ?? null,
  };
}

function toApprovalDto(a: AiAction): ApprovalDto {
  const def = getAction(a.type);
  const parsed = def?.schema.safeParse(a.payload);
  return {
    id: a.id,
    kind: "ACTION",
    type: a.type,
    approvalType: def && parsed?.success ? def.approvalType(parsed.data) : "TASK",
    title: def && parsed?.success ? def.title(parsed.data) : a.type,
    proposal: a.payload,
    reason: a.reason,
    source: sourceOf(a),
    expiresAt: (a.expiresAt ?? a.createdAt).toISOString(),
    createdAt: a.createdAt.toISOString(),
  };
}

function validationError(error: {
  issues: Array<{ path: PropertyKey[]; message: string }>;
}): AppError {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = ["payload", ...issue.path.map(String)].join(".");
    fields[key] ??= issue.message;
  }
  return new AppError("VALIDATION_FAILED", "This proposal isn't valid.", { fields });
}

/**
 * Records an AI-proposed action and applies it when its tier allows. Returns
 * `null` for tier-3 or unknown types (dropped, logged by type only).
 */
export async function proposeAction(
  userId: string,
  input: ProposeInput,
  now = new Date(),
): Promise<ActionDto | null> {
  const def = getAction(input.type);
  const payload = def?.schema.safeParse(input.payload);
  const tier = assessTier({
    type: input.type,
    payload: (payload?.success ? payload.data : input.payload) as Record<string, unknown>,
    sourceType: input.sourceType,
  });
  if (!def || tier === 3) {
    logger.warn("ai_action_dropped", { userId, feature: input.type, outcome: "tier_3" });
    return null;
  }
  if (!payload?.success) throw validationError(payload!.error);

  const base = {
    userId,
    type: input.type,
    tier,
    payload: payload.data as Prisma.InputJsonValue,
    reason: input.reason ?? null,
    sourceType: input.sourceType,
    sourceId: input.sourceId ?? null,
  };

  if (tier === 2) {
    const row = await prisma.aiAction.create({
      data: { ...base, status: "PENDING", expiresAt: new Date(now.getTime() + APPROVAL_TTL_MS) },
    });
    return toActionDto(row);
  }

  const undoUntil = tier === 1 ? new Date(now.getTime() + UNDO_WINDOW_MS) : null;
  const row = await prisma.$transaction(async (tx) => {
    const action = await tx.aiAction.create({
      data: { ...base, status: "APPLIED", decidedBy: "AUTO", decidedAt: now },
    });
    const applied = await def.apply(
      { userId, actionId: action.id, tx, sourceType: input.sourceType, undoUntil },
      payload.data,
    );
    return tx.aiAction.update({
      where: { id: action.id },
      data: {
        targetType: applied.targetType,
        targetId: applied.targetId,
        ...(undoUntil ? { undoData: applied.undoData ?? {}, undoUntil } : {}),
      },
    });
  });
  return toActionDto(row);
}

async function ownedAction(userId: string, id: string): Promise<AiAction> {
  const action = await prisma.aiAction.findFirst({ where: { id, userId } });
  if (!action) throw new AppError("NOT_FOUND", "This AI action doesn't exist.");
  return action;
}

export async function getActionDetail(userId: string, id: string): Promise<ActionDto> {
  return toActionDto(await ownedAction(userId, id));
}

function memoryApproval(m: MemoryDto, now: Date): ApprovalDto {
  return {
    id: m.id,
    kind: "MEMORY",
    type: "memory.create",
    approvalType: "MEMORY",
    title: m.content,
    proposal: { content: m.content, kind: m.kind, pillarKey: m.pillarKey },
    reason: memoryReason(m),
    source: m.source,
    expiresAt: m.expiresAt ?? now.toISOString(),
    createdAt: m.createdAt,
  };
}

export async function listApprovals(
  userId: string,
  options: { type?: ApprovalType; cursor?: string; limit?: number },
  now = new Date(),
): Promise<{ items: ApprovalDto[]; nextCursor: string | null; total: number }> {
  const limit = Math.min(MAX_LIMIT, Math.max(1, options.limit ?? 20));
  // Planning proposals are reviewed on the Planning page, not here (API §7.8).
  const where = {
    userId,
    status: "PENDING" as const,
    expiresAt: { gt: now },
    NOT: { type: { startsWith: "planning." } },
  };
  const [rows, memories] = await Promise.all([
    prisma.aiAction.findMany({ where, orderBy: [{ expiresAt: "asc" }, { id: "asc" }] }),
    pendingMemories(userId, now),
  ]);
  const all = [...rows.map(toApprovalDto), ...memories.map((m) => memoryApproval(m, now))]
    .filter((a) => !options.type || a.approvalType === options.type)
    .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt) || a.id.localeCompare(b.id));
  const rest = options.cursor ? afterCursor(all, options.cursor) : all;
  const items = rest.slice(0, limit);
  const last = items.at(-1);
  const nextCursor = last && rest.length > limit ? approvalCursor(last) : null;
  return { items, nextCursor, total: all.length };
}

async function pendingAction(userId: string, id: string, now: Date): Promise<AiAction> {
  const action = await ownedAction(userId, id);
  if (action.status !== "PENDING") {
    throw new AppError("CONFLICT", "This proposal was already decided.");
  }
  if (action.expiresAt && action.expiresAt.getTime() <= now.getTime()) {
    await prisma.aiAction.updateMany({
      where: { id, status: "PENDING" },
      data: { status: "EXPIRED", decidedBy: "SYSTEM", decidedAt: now },
    });
    throw new AppError("CONFLICT", "This proposal has expired.");
  }
  return action;
}

/** Approve (optionally edited): payload re-validated and ownership re-checked now. */
export async function approveAction(
  userId: string,
  id: string,
  editedPayload: unknown | undefined,
  now = new Date(),
): Promise<{ action: ActionDto; target: { type: string; id: string } | null }> {
  const action = await pendingAction(userId, id, now);
  const def = getAction(action.type);
  if (!def) throw new AppError("CONFLICT", "This kind of proposal can no longer be applied.");
  const parsed = def.schema.safeParse(editedPayload ?? action.payload);
  if (!parsed.success) throw validationError(parsed.error);
  const tier = assessTier({
    type: action.type,
    payload: parsed.data as Record<string, unknown>,
    sourceType: action.sourceType,
  });
  if (tier === 3) throw new AppError("FORBIDDEN", "This proposal can't be applied.");
  const edited = !isDeepStrictEqual(parsed.data, action.payload);

  const row = await prisma
    .$transaction(async (tx) => {
      const claimed = await tx.aiAction.updateMany({
        where: { id, userId, status: "PENDING" },
        data: {
          status: "APPROVED",
          decidedBy: "OWNER",
          decidedAt: now,
          payload: parsed.data as Prisma.InputJsonValue,
          // What the AI proposed stays readable next to what the owner approved.
          ...(edited ? { proposedPayload: action.payload as Prisma.InputJsonValue } : {}),
        },
      });
      if (claimed.count !== 1) throw new AppError("CONFLICT", "This proposal was already decided.");
      const applied = await def.apply(
        { userId, actionId: id, tx, sourceType: action.sourceType, undoUntil: null },
        parsed.data,
      );
      return tx.aiAction.update({
        where: { id },
        data: { targetType: applied.targetType, targetId: applied.targetId },
      });
    })
    .catch(async (err: unknown) => {
      // PRD §14.2: the item it refers to was deleted → close the proposal.
      if (err instanceof AppError && err.code === "NOT_FOUND") {
        await prisma.aiAction.updateMany({
          where: { id, userId, status: "PENDING" },
          data: { status: "FAILED", errorCode: "NOT_FOUND", decidedBy: "OWNER", decidedAt: now },
        });
        throw new AppError("NOT_FOUND", "This item no longer exists, so the proposal was closed.");
      }
      throw err;
    });
  const dto = toActionDto(row);
  // A goal the owner accepts is planned straight away (R2a, FR-GOL-04). Loaded
  // lazily: the planner proposes through this module.
  if (action.type === "goal.create" && dto.target) {
    const goalId = dto.target.id;
    await runAfterResponse(async () => {
      const { planApprovedGoal } = await import("@/server/goals/plan");
      await planApprovedGoal(userId, goalId);
    });
  }
  return { action: dto, target: dto.target };
}

export async function rejectAction(
  userId: string,
  id: string,
  now = new Date(),
): Promise<ActionDto> {
  await pendingAction(userId, id, now);
  const claimed = await prisma.aiAction.updateMany({
    where: { id, userId, status: "PENDING" },
    data: { status: "REJECTED", decidedBy: "OWNER", decidedAt: now },
  });
  if (claimed.count !== 1) throw new AppError("CONFLICT", "This proposal was already decided.");
  return toActionDto(await prisma.aiAction.findUniqueOrThrow({ where: { id } }));
}

/** Undo a tier-1 action inside its window, if the owner hasn't changed the target since. */
export async function undoAction(userId: string, id: string, now = new Date()): Promise<ActionDto> {
  const action = await ownedAction(userId, id);
  if (action.status !== "APPLIED" || action.tier !== 1 || !action.undoUntil) {
    throw new AppError("CONFLICT", "This action can't be undone.");
  }
  if (action.undoUntil.getTime() <= now.getTime()) {
    throw new AppError("CONFLICT", "The undo window has passed.");
  }
  const def = getAction(action.type);
  if (!def?.undo) throw new AppError("CONFLICT", "This action can't be undone.");

  const row = await prisma.$transaction(async (tx) => {
    // First, as when an item is deleted: undoing an idea deletes one, and both change the log.
    await lockFiles(tx, userId);
    const claimed = await tx.aiAction.updateMany({
      where: { id, userId, status: "APPLIED" },
      data: { status: "UNDONE", decidedBy: "OWNER", decidedAt: now },
    });
    if (claimed.count !== 1) throw new AppError("CONFLICT", "This action was already undone.");
    await def.undo!(
      { userId, actionId: id, tx, sourceType: action.sourceType, undoUntil: null },
      { targetId: action.targetId, undoData: action.undoData },
    );
    return tx.aiAction.findUniqueOrThrow({ where: { id } });
  });
  return toActionDto(row);
}

/** Each id is decided on its own; one failure doesn't stop the rest (API §7.16). */
export async function bulkDecide(
  userId: string,
  ids: string[],
  decision: "APPROVE" | "REJECT",
): Promise<Array<{ id: string; ok: boolean; errorCode?: string }>> {
  const results: Array<{ id: string; ok: boolean; errorCode?: string }> = [];
  for (const id of ids) {
    try {
      if (decision === "APPROVE") await approveAction(userId, id, undefined);
      else await rejectAction(userId, id);
      results.push({ id, ok: true });
    } catch (err) {
      results.push({ id, ok: false, errorCode: err instanceof AppError ? err.code : "INTERNAL" });
    }
  }
  return results;
}

/** Daily upkeep (DATABASE §16): PENDING past expiry → EXPIRED. Returns the count. */
export async function expirePendingActions(now = new Date()): Promise<number> {
  const result = await prisma.aiAction.updateMany({
    where: { status: "PENDING", expiresAt: { lte: now } },
    data: { status: "EXPIRED", decidedBy: "SYSTEM", decidedAt: now },
  });
  return result.count;
}

/**
 * Proposals made by one source (e.g. a weekly review's proposed tasks), newest
 * decisions included, so the source's own page can show and decide them.
 */
export async function approvalsForSource(
  userId: string,
  sourceType: SourceType,
  sourceId: string | null,
): Promise<Array<ApprovalDto & { status: AiAction["status"] }>> {
  const rows = await prisma.aiAction.findMany({
    where: { userId, sourceType, sourceId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return rows.map((a) => ({ ...toApprovalDto(a), status: a.status }));
}

/** Pending memories from one source (e.g. a profile import), as approval items. */
export async function memoryApprovalsForSource(
  userId: string,
  sourceType: SourceType,
  sourceId: string | null,
  now = new Date(),
): Promise<ApprovalDto[]> {
  return (await pendingMemories(userId, now))
    .filter((m) => m.source.type === sourceType && m.source.id === sourceId)
    .map((m) => memoryApproval(m, now));
}

/** Closes a source's undecided proposals (e.g. before its draft is regenerated). */
export async function expireSourceProposals(
  userId: string,
  sourceType: SourceType,
  sourceId: string | null,
  now = new Date(),
): Promise<number> {
  const result = await prisma.aiAction.updateMany({
    where: { userId, sourceType, sourceId, status: "PENDING" },
    data: { status: "EXPIRED", decidedBy: "SYSTEM", decidedAt: now },
  });
  return result.count;
}

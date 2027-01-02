import "server-only";
import { Prisma, type Nudge } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { istMinutes, todayIst } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { rewordNudges } from "./ai";
import { DETECTORS, type Detector } from "./detectors";
import type { DetectorContext, NudgeDraft } from "./rules";

/**
 * Nudge runner and lifecycle (PRD §8.6, DATABASE §9.5). Running twice gives the
 * same result: an open nudge with the same dedupe key is refreshed, a dismissed
 * or acted-on key is never recreated, and open nudges whose condition has gone
 * are expired. Retention (delete 14 days later) is the daily upkeep job.
 */
const MAX_LIST = 50;

const OPEN = { dismissedAt: null, actedAt: null } as const;

export interface NudgeDto {
  id: string;
  kind: string;
  pillarId: string | null;
  severity: Nudge["severity"];
  source: Nudge["source"];
  title: string;
  body: string;
  linkUrl: string | null;
  entityType: string | null;
  entityId: string | null;
  dismissedAt: string | null;
  actedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export function toNudgeDto(n: Nudge): NudgeDto {
  return {
    id: n.id,
    kind: n.kind,
    pillarId: n.pillarId,
    severity: n.severity,
    source: n.source,
    title: n.title,
    body: n.body,
    linkUrl: n.linkUrl,
    entityType: n.entityType,
    entityId: n.entityId,
    dismissedAt: n.dismissedAt?.toISOString() ?? null,
    actedAt: n.actedAt?.toISOString() ?? null,
    expiresAt: n.expiresAt?.toISOString() ?? null,
    createdAt: n.createdAt.toISOString(),
  };
}

export interface RunResult {
  created: number;
  updated: number;
  resolved: number;
  failed: string[];
}

export interface RunOptions {
  now?: Date;
  detectors?: readonly Detector[];
}

function fieldsOf(d: NudgeDraft) {
  return {
    kind: d.kind,
    severity: d.severity,
    source: "SYSTEM" as const,
    title: d.title,
    body: d.body,
    linkUrl: d.linkUrl,
    entityType: d.entityType,
    entityId: d.entityId,
    pillarId: d.pillarId ?? null,
    expiresAt: d.expiresAt,
  };
}

/** Runs every detector for one user and stores the result. A failing detector is logged and skipped. */
export async function runNudgeDetectors(
  userId: string,
  options: RunOptions = {},
): Promise<RunResult> {
  const now = options.now ?? new Date();
  const ctx: DetectorContext = { userId, now, today: todayIst(now), minutesIst: istMinutes(now) };
  const result: RunResult = { created: 0, updated: 0, resolved: 0, failed: [] };

  const ranKinds: string[] = [];
  const drafts = new Map<string, NudgeDraft>();
  for (const detector of options.detectors ?? DETECTORS) {
    try {
      for (const d of await detector.run(ctx)) drafts.set(d.dedupeKey, d);
      ranKinds.push(detector.kind);
    } catch {
      result.failed.push(detector.kind);
      logger.warn("nudge_detector_failed", { userId, feature: detector.kind });
    }
  }

  const keys = [...drafts.keys()];
  const existing = await prisma.nudge.findMany({
    where: {
      userId,
      OR: [{ dedupeKey: { in: keys } }, { kind: { in: ranKinds }, ...OPEN }],
    },
    select: {
      id: true,
      dedupeKey: true,
      dismissedAt: true,
      actedAt: true,
      expiresAt: true,
      title: true,
      source: true,
    },
  });
  const isOpen = (n: (typeof existing)[number]) => !n.dismissedAt && !n.actedAt;

  const toReword: string[] = [];
  for (const draft of drafts.values()) {
    const same = existing.filter((n) => n.dedupeKey === draft.dedupeKey);
    const open = same.find(isOpen);
    if (open) {
      // An AI-worded body is kept while the nudge says the same thing (10.8).
      const keepAiBody = open.source === "AI" && open.title === draft.title;
      const { body, source, ...rest } = fieldsOf(draft);
      await prisma.nudge.update({
        where: { id: open.id },
        data: keepAiBody ? rest : { ...rest, body, source },
      });
      if (open.title !== draft.title) toReword.push(open.id);
      result.updated++;
    } else if (same.length === 0) {
      try {
        const created = await prisma.nudge.create({
          data: { userId, dedupeKey: draft.dedupeKey, ...fieldsOf(draft) },
          select: { id: true },
        });
        toReword.push(created.id);
        result.created++;
      } catch (err) {
        // A concurrent run created the same open nudge first.
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"))
          throw err;
      }
    }
  }

  const gone = existing.filter(
    (n) => isOpen(n) && !drafts.has(n.dedupeKey) && (n.expiresAt === null || n.expiresAt > now),
  );
  if (gone.length > 0) {
    const { count } = await prisma.nudge.updateMany({
      where: { id: { in: gone.map((n) => n.id) }, ...OPEN },
      data: { expiresAt: now },
    });
    result.resolved = count;
  }
  await rewordNudges(userId, toReword);
  return result;
}

/** The reminders about a record that is being deleted: their titles name it (C-07). */
export async function removeNudgesAbout(
  tx: Prisma.TransactionClient,
  userId: string,
  entityType: string,
  entityId: string,
): Promise<void> {
  await tx.nudge.deleteMany({ where: { userId, entityType, entityId } });
}

function liveWhere(userId: string, now: Date): Prisma.NudgeWhereInput {
  return { userId, ...OPEN, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
}

/** Open, unexpired nudges: most severe first, then newest. */
export async function listOpenNudges(
  userId: string,
  options: { limit?: number; now?: Date } = {},
): Promise<{ items: NudgeDto[]; total: number }> {
  const where = liveWhere(userId, options.now ?? new Date());
  const [rows, total] = await Promise.all([
    prisma.nudge.findMany({
      where,
      orderBy: [{ severity: "desc" }, { createdAt: "desc" }],
      take: Math.min(options.limit ?? MAX_LIST, MAX_LIST),
    }),
    prisma.nudge.count({ where }),
  ]);
  return { items: rows.map(toNudgeDto), total };
}

async function close(
  userId: string,
  id: string,
  field: "dismissedAt" | "actedAt",
): Promise<NudgeDto> {
  const nudge = await prisma.nudge.findFirst({ where: { id, userId } });
  if (!nudge) throw new AppError("NOT_FOUND", "This nudge doesn't exist.");
  if (nudge.dismissedAt || nudge.actedAt) return toNudgeDto(nudge);
  await prisma.nudge.updateMany({
    where: { id, userId, ...OPEN },
    data: { [field]: new Date() },
  });
  return toNudgeDto(await prisma.nudge.findFirstOrThrow({ where: { id, userId } }));
}

/** Hides a nudge; its dedupe key isn't recreated. Repeat-safe. */
export function dismissNudge(userId: string, id: string): Promise<NudgeDto> {
  return close(userId, id, "dismissedAt");
}

/** Records that the owner followed the nudge's link. Repeat-safe. */
export function actOnNudge(userId: string, id: string): Promise<NudgeDto> {
  return close(userId, id, "actedAt");
}

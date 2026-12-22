import "server-only";
import { z } from "zod";
import { Prisma, type ImportBatch } from "@/generated/prisma/client";
import { istDayRange, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { focusEndDate } from "@/lib/focus";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { PREVIEW_HOURS } from "../finance-clarity/pipeline";
import {
  LifeBoardFormatError,
  lifeBoardHash,
  mapLifeBoard,
  planNotices,
  type LifeBoardPlan,
} from "./mapping";

/**
 * Life-Board backup import (PRD FR-ONB-01..02, API §7.11): upload → preview →
 * confirm, all-or-nothing. Items already in PLOS (same title, same journal
 * field, same review week, an active focus) are kept as they are, so
 * importing the same backup twice adds nothing.
 */
export const LIFEBOARD_MAX_BYTES = 1024 * 1024;
const FORMAT = "lifeboard-v1" as const;
const HOUR_MS = 3_600_000;

type Tx = Prisma.TransactionClient;

export interface LifeBoardCounts {
  pillars: number;
  focus: number;
  journalDays: number;
  visions: number;
  projects: number;
  inbox: number;
  reviews: number;
}

export interface LifeBoardImportPreview {
  id: string;
  source: "LIFEBOARD_JSON";
  formatVersion: typeof FORMAT;
  status: ImportBatch["status"];
  expiresAt: string | null;
  counts: LifeBoardCounts;
  notices: string[];
}

export interface LifeBoardResult {
  batchId: string;
  status: "APPLIED";
  /** What was actually added or filled in (duplicates skipped). */
  created: LifeBoardCounts;
}

const storedSchema = z.object({
  kind: z.literal("LIFEBOARD_JSON"),
  plan: z.custom<LifeBoardPlan>(),
});

const countsOf = (plan: LifeBoardPlan): LifeBoardCounts => ({
  pillars: plan.pillars.length,
  focus: plan.focus ? 1 : 0,
  journalDays: plan.journal.length,
  visions: plan.visions.length,
  projects: plan.projects.length,
  inbox: plan.inbox.length,
  reviews: plan.reviews.length,
});
const total = (c: LifeBoardCounts) => Object.values(c).reduce((sum, n) => sum + n, 0);

/** A moment on an IST calendar day (e.g. 21:00 for "done that evening"). */
const atIst = (date: string, hour: number) =>
  new Date(istDayRange(date).start.getTime() + hour * HOUR_MS);

function invalid(problem: string): AppError {
  return new AppError("IMPORT_INVALID_FORMAT", `This isn't a Life-Board backup: ${problem}`);
}

async function noticesFor(userId: string, plan: LifeBoardPlan, hash: string): Promise<string[]> {
  const [applied, activeFocus] = await Promise.all([
    prisma.importBatch.findFirst({
      where: { userId, source: "LIFEBOARD_JSON", contentHash: hash, status: "APPLIED" },
      select: { id: true },
    }),
    plan.focus
      ? prisma.focus.findFirst({ where: { userId, status: "ACTIVE" }, select: { id: true } })
      : null,
  ]);
  return [
    ...(applied
      ? ["This backup was imported before. Only items that are missing will be added."]
      : []),
    ...(activeFocus
      ? ["You already have a 90-day focus, so the backup's focus isn't imported."]
      : []),
    ...planNotices(plan),
  ];
}

export async function createLifeBoardPreview(
  userId: string,
  text: string,
  now = new Date(),
): Promise<LifeBoardImportPreview> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw invalid("it isn't valid JSON.");
  }
  let plan: LifeBoardPlan;
  try {
    plan = mapLifeBoard(json, todayIst(now));
  } catch (err) {
    if (err instanceof LifeBoardFormatError) throw invalid(err.message);
    throw err;
  }
  const hash = lifeBoardHash(plan);
  const counts = countsOf(plan);
  const batch = await prisma.importBatch.create({
    data: {
      userId,
      source: "LIFEBOARD_JSON",
      formatVersion: FORMAT,
      contentHash: hash,
      status: "PREVIEW",
      preview: { kind: "LIFEBOARD_JSON", plan } as unknown as Prisma.InputJsonValue,
      expiresAt: new Date(now.getTime() + PREVIEW_HOURS * HOUR_MS),
      rowCount: total(counts),
      invalidCount: plan.skipped.invalidItems,
    },
  });
  return {
    id: batch.id,
    source: "LIFEBOARD_JSON",
    formatVersion: FORMAT,
    status: batch.status,
    expiresAt: batch.expiresAt!.toISOString(),
    counts,
    notices: await noticesFor(userId, plan, hash),
  };
}

function storedPlan(batch: ImportBatch): LifeBoardPlan {
  const parsed = storedSchema.safeParse(batch.preview);
  if (!parsed.success) throw new AppError("IMPORT_EXPIRED");
  return parsed.data.plan;
}

export async function buildLifeBoardPreview(
  userId: string,
  batch: ImportBatch,
): Promise<LifeBoardImportPreview> {
  const plan = storedPlan(batch);
  return {
    id: batch.id,
    source: "LIFEBOARD_JSON",
    formatVersion: FORMAT,
    status: batch.status,
    expiresAt: batch.expiresAt?.toISOString() ?? null,
    counts: countsOf(plan),
    notices: await noticesFor(userId, plan, batch.contentHash),
  };
}

const lower = (s: string) => s.trim().toLowerCase();

/** Only empty fields are filled: what the owner has in PLOS is newer than the backup. */
async function writePillars(tx: Tx, userId: string, plan: LifeBoardPlan, now: Date) {
  await ensureDefaultPillars(tx, userId);
  const rows = await tx.pillar.findMany({
    where: { userId },
    select: {
      id: true,
      key: true,
      score: true,
      nowText: true,
      targetText: true,
      nextText: true,
    },
  });
  const byKey = new Map(rows.map((p) => [p.key as string, p]));
  let filled = 0;
  for (const p of plan.pillars) {
    const current = byKey.get(p.key)!;
    const data: Prisma.PillarUpdateInput = {
      ...(current.score === null && p.score !== null ? { score: p.score } : {}),
      ...(!current.nowText && p.nowText ? { nowText: p.nowText } : {}),
      ...(!current.targetText && p.targetText ? { targetText: p.targetText } : {}),
      ...(!current.nextText && p.nextText ? { nextText: p.nextText } : {}),
    };
    if (Object.keys(data).length === 0) continue;
    await tx.pillar.update({
      where: { id: current.id },
      data: { ...data, statusUpdatedAt: now },
    });
    filled += 1;
  }
  return { filled, idOf: new Map(rows.map((p) => [p.key as string, p.id])) };
}

async function writeFocus(tx: Tx, userId: string, plan: LifeBoardPlan): Promise<number> {
  if (!plan.focus) return 0;
  if (await tx.focus.findFirst({ where: { userId, status: "ACTIVE" }, select: { id: true } })) {
    return 0;
  }
  await tx.focus.create({
    data: {
      userId,
      text: plan.focus.text,
      why: plan.focus.why,
      startDate: toDbDate(plan.focus.startDate),
      endDate: toDbDate(focusEndDate(plan.focus.startDate)),
    },
  });
  return 1;
}

/** New days are added; on days that already exist, only empty fields are filled. */
async function writeJournal(tx: Tx, userId: string, plan: LifeBoardPlan): Promise<number> {
  if (plan.journal.length === 0) return 0;
  const existing = await tx.dailyEntry.findMany({
    where: { userId, date: { in: plan.journal.map((j) => toDbDate(j.date)) } },
  });
  const byDate = new Map(existing.map((e) => [e.date.toISOString().slice(0, 10), e]));
  const doneAt = (j: LifeBoardPlan["journal"][number]) => (j.done ? atIst(j.date, 21) : null);
  let changed = 0;
  const fresh: Prisma.DailyEntryCreateManyInput[] = [];
  for (const j of plan.journal) {
    const current = byDate.get(j.date);
    if (!current) {
      fresh.push({
        userId,
        date: toDbDate(j.date),
        oneThing: j.oneThing,
        oneThingDoneAt: doneAt(j),
        did: j.did,
        offTrack: j.offTrack,
      });
      continue;
    }
    const data: Prisma.DailyEntryUpdateInput = {};
    if (!current.oneThing && j.oneThing) {
      data.oneThing = j.oneThing;
      if (!current.oneThingDoneAt) data.oneThingDoneAt = doneAt(j);
    }
    if (!current.did && j.did) data.did = j.did;
    if (!current.offTrack && j.offTrack) data.offTrack = j.offTrack;
    if (Object.keys(data).length === 0) continue;
    await tx.dailyEntry.update({ where: { id: current.id }, data });
    changed += 1;
  }
  if (fresh.length > 0) await tx.dailyEntry.createMany({ data: fresh });
  return changed + fresh.length;
}

async function writeVisions(tx: Tx, userId: string, plan: LifeBoardPlan): Promise<number> {
  const existing = await tx.vision.findMany({
    where: { userId },
    select: { title: true, sortOrder: true },
  });
  const titles = new Set(existing.map((v) => lower(v.title)));
  let order = existing.reduce((max, v) => Math.max(max, v.sortOrder), -1);
  const data: Prisma.VisionCreateManyInput[] = [];
  for (const v of plan.visions) {
    if (titles.has(lower(v.title))) continue;
    titles.add(lower(v.title));
    order += 1;
    data.push({
      userId,
      title: v.title,
      icon: v.icon,
      targetDate: v.targetDate ? toDbDate(v.targetDate) : null,
      sortOrder: order,
    });
  }
  if (data.length > 0) await tx.vision.createMany({ data });
  return data.length;
}

async function writeProjects(tx: Tx, userId: string, plan: LifeBoardPlan): Promise<number> {
  const titles = new Set(
    (await tx.project.findMany({ where: { userId }, select: { title: true } })).map((p) =>
      lower(p.title),
    ),
  );
  const data: Prisma.ProjectCreateManyInput[] = [];
  for (const p of plan.projects) {
    if (titles.has(lower(p.title))) continue;
    titles.add(lower(p.title));
    data.push({ userId, title: p.title, description: p.description, stage: p.stage });
  }
  if (data.length > 0) await tx.project.createMany({ data });
  return data.length;
}

async function writeInbox(tx: Tx, userId: string, plan: LifeBoardPlan, now: Date): Promise<number> {
  const seen = new Set(
    (await tx.inboxItem.findMany({ where: { userId }, select: { content: true } })).map((i) =>
      lower(i.content),
    ),
  );
  const data: Prisma.InboxItemCreateManyInput[] = [];
  for (const item of plan.inbox) {
    if (seen.has(lower(item.content))) continue;
    seen.add(lower(item.content));
    data.push({
      userId,
      content: item.content,
      state: item.state,
      createdAt: item.date ? atIst(item.date, 12) : now,
    });
  }
  if (data.length > 0) await tx.inboxItem.createMany({ data });
  return data.length;
}

/** Past weekly checks become finalised reviews (read-only history, FR-REV-04). */
async function writeReviews(
  tx: Tx,
  userId: string,
  plan: LifeBoardPlan,
  pillarIdOf: Map<string, string>,
): Promise<number> {
  if (plan.reviews.length === 0) return 0;
  const taken = new Set(
    (
      await tx.review.findMany({
        where: { userId, weekStart: { in: plan.reviews.map((r) => toDbDate(r.weekStart)) } },
        select: { weekStart: true },
      })
    ).map((r) => r.weekStart.toISOString().slice(0, 10)),
  );
  let created = 0;
  for (const r of plan.reviews) {
    if (taken.has(r.weekStart)) continue;
    await tx.review.create({
      data: {
        userId,
        weekStart: toDbDate(r.weekStart),
        status: "FINAL",
        finalisedAt: atIst(r.date, 20),
        pillars: {
          create: r.pillars.map((p) => ({
            userId,
            pillarId: pillarIdOf.get(p.key)!,
            score: p.score,
            nowText: p.nowText,
            targetText: p.targetText,
            nextText: p.nextText,
          })),
        },
      },
    });
    created += 1;
  }
  return created;
}

export async function confirmLifeBoard(
  userId: string,
  batch: ImportBatch,
  now = new Date(),
): Promise<LifeBoardResult> {
  const plan = storedPlan(batch);
  return prisma.$transaction(
    async (tx) => {
      const pillars = await writePillars(tx, userId, plan, now);
      const created: LifeBoardCounts = {
        pillars: pillars.filled,
        focus: await writeFocus(tx, userId, plan),
        journalDays: await writeJournal(tx, userId, plan),
        visions: await writeVisions(tx, userId, plan),
        projects: await writeProjects(tx, userId, plan),
        inbox: await writeInbox(tx, userId, plan, now),
        reviews: await writeReviews(tx, userId, plan, pillars.idOf),
      };
      const applied = await tx.importBatch.updateMany({
        where: { id: batch.id, userId, status: "PREVIEW" },
        data: {
          status: "APPLIED",
          appliedAt: now,
          preview: Prisma.DbNull,
          newCount: total(created),
          duplicateCount: Math.max(0, total(countsOf(plan)) - total(created)),
          totals: created as unknown as Prisma.InputJsonValue,
        },
      });
      // Confirmed twice at once: the other request won; this one writes nothing.
      if (applied.count === 0) throw new AppError("IMPORT_EXPIRED");
      return { batchId: batch.id, status: "APPLIED" as const, created };
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
}

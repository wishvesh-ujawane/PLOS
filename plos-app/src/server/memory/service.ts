import "server-only";
import type { AiMemory, Pillar, Prisma, SourceType } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { MemoriesQuery, MemoryCreateInput, MemoryUpdateInput } from "@/lib/validations/memory";
import { rankByWords, searchWords } from "@/server/ai/search";
import { sourceLink } from "@/server/ai/sources";
import { forgetMemoriesInChats } from "@/server/chat/memory-links";
import { keepForgotten } from "./forget";
import { activeExpiry, classifySensitivity, stricter } from "./rules";
import { earlierVersions } from "./versions";

/**
 * Memory (PRD §7.17, §8.2; ARCHITECTURE §9.6; API §7.16): the owner's list,
 * edits and decisions. The owner's own memories are ACTIVE at once; AI
 * proposals arrive through `propose.ts`. A memory the owner replaced is kept as
 * SUPERSEDED: it's only ever shown as an earlier version of the current one.
 */
const NOT_FOUND = "This memory doesn't exist.";
const DEFAULT_LIMIT = 50;

/** The statuses a client sees; SUPERSEDED rows are history, not memories of their own. */
type CurrentStatus = Exclude<AiMemory["status"], "SUPERSEDED">;
type AnyRow = AiMemory & {
  pillar: Pick<Pillar, "key"> | null;
  supersedes: Pick<AiMemory, "id" | "content" | "status"> | null;
};
export type MemoryRow = AnyRow & { status: CurrentStatus };

const isCurrent = (m: AnyRow): m is MemoryRow => m.status !== "SUPERSEDED";

/** An earlier version of a memory, newest first. */
export interface MemoryVersion {
  id: string;
  content: string;
  replacedAt: string;
}

export interface MemoryDto {
  id: string;
  kind: AiMemory["kind"];
  pillarId: string | null;
  pillarKey: string | null;
  content: string;
  salience: number;
  sensitivity: AiMemory["sensitivity"];
  status: CurrentStatus;
  source: { type: SourceType; id: string | null; link: string | null };
  pinned: boolean;
  expiresAt: string | null;
  lastUsedAt: string | null;
  /** How many times it was given to the AI, and when the owner last said it's still true. */
  useCount: number;
  checkedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** A waiting proposal that would replace an active memory: the one it replaces. */
  replaces: { id: string; content: string } | null;
  /** Lists only: what this memory said before (FR-AIM-04). */
  history?: MemoryVersion[];
}

const withLinks = {
  pillar: { select: { key: true } },
  supersedes: { select: { id: true, content: true, status: true } },
} as const;

export function toMemoryDto(m: MemoryRow): MemoryDto {
  return {
    id: m.id,
    kind: m.kind,
    pillarId: m.pillarId,
    pillarKey: m.pillar?.key ?? null,
    content: m.content,
    salience: m.salience,
    sensitivity: m.sensitivity,
    status: m.status,
    source: { type: m.sourceType, id: m.sourceId, link: sourceLink(m.sourceType) },
    pinned: m.pinned,
    expiresAt: m.expiresAt?.toISOString() ?? null,
    lastUsedAt: m.lastUsedAt?.toISOString() ?? null,
    useCount: m.useCount,
    checkedAt: m.checkedAt?.toISOString() ?? null,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
    replaces:
      m.status === "PENDING" && m.supersedes?.status === "ACTIVE"
        ? { id: m.supersedes.id, content: m.supersedes.content }
        : null,
  };
}

/** Earlier versions can be deleted, but not changed or decided. */
export async function ownedMemory(userId: string, id: string): Promise<MemoryRow> {
  const row = await prisma.aiMemory.findFirst({ where: { id, userId }, include: withLinks });
  if (!row) throw new AppError("NOT_FOUND", NOT_FOUND);
  if (!isCurrent(row)) throw new AppError("CONFLICT", "This is an earlier version of a memory.");
  return row;
}

/** The ids of a memory's earlier versions, newest first. */
async function historyIds(
  db: Prisma.TransactionClient,
  userId: string,
  supersedesId: string | null,
): Promise<string[]> {
  const ids: string[] = [];
  let next = supersedesId;
  while (next && !ids.includes(next)) {
    const row = await db.aiMemory.findFirst({
      where: { id: next, userId, status: "SUPERSEDED" },
      select: { id: true, supersedesId: true },
    });
    if (!row) break;
    ids.push(row.id);
    next = row.supersedesId;
  }
  return ids;
}

/** Adds each memory's earlier versions, newest first. */
export async function withHistory(userId: string, rows: MemoryRow[]): Promise<MemoryDto[]> {
  const items = rows.map(toMemoryDto);
  if (!rows.some((m) => m.supersedesId)) return items;
  const old = await prisma.aiMemory.findMany({
    where: { userId, status: "SUPERSEDED" },
    select: { id: true, content: true, updatedAt: true, supersedesId: true },
  });
  const byId = new Map(old.map((m) => [m.id, m]));
  return items.map((item, i) => {
    const history = earlierVersions(rows[i]?.supersedesId ?? null, byId).map((version) => ({
      id: version.id,
      content: version.content,
      replacedAt: version.updatedAt.toISOString(),
    }));
    return history.length > 0 ? { ...item, history } : item;
  });
}

async function pillarKeyOf(userId: string, pillarId: string | null | undefined) {
  if (!pillarId) return null;
  const pillar = await prisma.pillar.findFirst({
    where: { id: pillarId, userId },
    select: { key: true },
  });
  if (!pillar) throw new AppError("NOT_FOUND", "This pillar doesn't exist.");
  return pillar.key as string;
}

/** Search and filter; pinned first, then most recently changed. Blocked ones only on request. */
export async function listMemories(
  userId: string,
  query: MemoriesQuery,
): Promise<{ items: MemoryDto[]; nextCursor: string | null }> {
  const limit = query.limit ?? DEFAULT_LIMIT;
  const where: Prisma.AiMemoryWhereInput = {
    userId,
    status: query.status ?? { in: ["ACTIVE", "PENDING"] },
    ...(query.kind ? { kind: query.kind } : {}),
    ...(query.pillarId ? { pillarId: query.pillarId } : {}),
    ...(query.sourceType ? { sourceType: query.sourceType } : {}),
    ...(query.q ? { content: { contains: query.q, mode: "insensitive" } } : {}),
  };
  const rows = await prisma.aiMemory.findMany({
    where,
    include: withLinks,
    orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const items = await withHistory(userId, rows.slice(0, limit).filter(isCurrent));
  return { items, nextCursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null };
}

const SEARCH_CANDIDATES = 200;

/** Chat's memory search: active memories containing any of the words, best match first. */
export async function searchMemories(
  userId: string,
  query: string,
  limit: number,
  now = new Date(),
): Promise<Array<Pick<MemoryDto, "id" | "content" | "kind">>> {
  const words = searchWords(query);
  if (words.length === 0) return [];
  const rows = await prisma.aiMemory.findMany({
    where: {
      userId,
      status: "ACTIVE",
      AND: [
        { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        { OR: words.map((w) => ({ content: { contains: w, mode: "insensitive" as const } })) },
      ],
    },
    orderBy: [{ pinned: "desc" }, { salience: "desc" }, { updatedAt: "desc" }],
    take: SEARCH_CANDIDATES,
    select: { id: true, content: true, kind: true },
  });
  return rankByWords(rows, (r) => r.content, words).slice(0, limit);
}

/** "Add a memory by hand": the owner's own words are ACTIVE at once (source MANUAL). */
export async function createMemory(
  userId: string,
  input: MemoryCreateInput,
  now = new Date(),
): Promise<MemoryDto> {
  const pillarKey = await pillarKeyOf(userId, input.pillarId);
  const pinned = input.pinned ?? false;
  const row = await prisma.aiMemory.create({
    data: {
      userId,
      kind: input.kind,
      pillarId: input.pillarId ?? null,
      content: input.content,
      salience: input.salience ?? 3,
      sensitivity: classifySensitivity(input.content, pillarKey),
      status: "ACTIVE",
      sourceType: "MANUAL",
      pinned,
      expiresAt: activeExpiry(input.kind, pinned, now),
    },
    select: { id: true },
  });
  return toMemoryDto(await ownedMemory(userId, row.id));
}

export async function updateMemory(
  userId: string,
  id: string,
  input: MemoryUpdateInput,
  now = new Date(),
): Promise<MemoryDto> {
  const current = await ownedMemory(userId, id);
  const pillarId = input.pillarId === undefined ? current.pillarId : input.pillarId;
  const pillarKey =
    input.pillarId === undefined
      ? (current.pillar?.key ?? null)
      : await pillarKeyOf(userId, pillarId);
  const kind = input.kind ?? current.kind;
  const pinned = input.pinned ?? current.pinned;
  const content = input.content ?? current.content;
  await prisma.aiMemory.update({
    where: { id: current.id },
    data: {
      kind,
      pillarId,
      content,
      pinned,
      ...(input.salience !== undefined ? { salience: input.salience } : {}),
      sensitivity: stricter(current.sensitivity, classifySensitivity(content, pillarKey)),
      // Pending memories keep their approval expiry; blocked ones never expire.
      ...(current.status === "ACTIVE" ? { expiresAt: activeExpiry(kind, pinned, now) } : {}),
    },
  });
  return toMemoryDto(await ownedMemory(userId, id));
}

/**
 * Deletes a memory with its earlier versions. Deleting only an earlier version
 * keeps the ones around it linked. The replies that used them forget them, and
 * their sources aren't asked to learn them again (C-07).
 */
export async function deleteMemory(userId: string, id: string): Promise<null> {
  await prisma.$transaction(async (tx) => {
    const row = await tx.aiMemory.findFirst({
      where: { id, userId },
      select: { status: true, supersedesId: true },
    });
    if (!row) throw new AppError("NOT_FOUND", NOT_FOUND);
    if (row.status === "SUPERSEDED") {
      const newer = await tx.aiMemory.findMany({
        where: { userId, supersedesId: id },
        select: { id: true, updatedAt: true },
      });
      // An earlier version's `updatedAt` is the date shown for it, so relinking keeps it.
      for (const { id: newerId, updatedAt } of newer) {
        await tx.aiMemory.update({
          where: { id: newerId },
          data: { supersedesId: row.supersedesId, updatedAt },
        });
      }
      await keepForgotten(tx, userId, [id]);
      await tx.aiMemory.deleteMany({ where: { id, userId } });
      await forgetMemoriesInChats(tx, userId, [id]);
      return;
    }
    // A proposal has no history of its own: what it would replace belongs to another memory.
    const history = row.status === "PENDING" ? [] : await historyIds(tx, userId, row.supersedesId);
    const ids = [id, ...history];
    await keepForgotten(tx, userId, ids);
    await tx.aiMemory.deleteMany({ where: { userId, id: { in: ids } } });
    await forgetMemoriesInChats(tx, userId, ids);
  });
  return null;
}

/** The active memory a replacement now stands for: the one it named, or what replaced that since. */
export async function activeVersion(
  tx: Prisma.TransactionClient,
  userId: string,
  id: string | null,
): Promise<{ id: string; pinned: boolean; salience: number } | null> {
  const seen = new Set<string>();
  let next = id;
  while (next && !seen.has(next)) {
    seen.add(next);
    const row = await tx.aiMemory.findFirst({
      where: { id: next, userId },
      select: {
        id: true,
        status: true,
        pinned: true,
        salience: true,
        supersededBy: {
          where: { status: { in: ["ACTIVE", "SUPERSEDED"] } },
          select: { id: true },
          take: 1,
        },
      },
    });
    if (!row || row.status === "REJECTED") return null;
    if (row.status === "ACTIVE") return row;
    next = row.supersededBy[0]?.id ?? null;
  }
  return null;
}

/**
 * Approves a proposal. When it replaces an active memory, the old one becomes
 * history in the same transaction and its pin carries over (FR-AIM-04).
 */
export async function approveMemory(
  userId: string,
  id: string,
  now = new Date(),
): Promise<MemoryDto> {
  const current = await ownedMemory(userId, id);
  if (current.status !== "PENDING")
    throw new AppError("CONFLICT", "This memory was already decided.");
  if (current.expiresAt && current.expiresAt <= now) {
    await prisma.aiMemory.deleteMany({ where: { id, userId, status: "PENDING" } });
    throw new AppError("CONFLICT", "This proposal has expired.");
  }
  await prisma.$transaction(async (tx) => {
    const old = await activeVersion(tx, userId, current.supersedesId);
    const pinned = current.pinned || (old?.pinned ?? false);
    const claimed = await tx.aiMemory.updateMany({
      where: { id, userId, status: "PENDING" },
      data: {
        status: "ACTIVE",
        pinned,
        salience: Math.max(current.salience, old?.salience ?? 0),
        supersedesId: old?.id ?? null,
        expiresAt: activeExpiry(current.kind, pinned, now),
        decidedAt: now,
      },
    });
    if (claimed.count !== 1) throw new AppError("CONFLICT", "This memory was already decided.");
    if (!old) return;
    const replaced = await tx.aiMemory.updateMany({
      where: { id: old.id, userId, status: "ACTIVE" },
      data: { status: "SUPERSEDED", pinned: false, expiresAt: null },
    });
    // Another replacement was approved at the same moment: decide this one again.
    if (replaced.count !== 1)
      throw new AppError("CONFLICT", "This memory changed meanwhile. Try again.");
  });
  return toMemoryDto(await ownedMemory(userId, id));
}

/**
 * Reject a proposal, or "Never remember this" on any memory (FR-MEM-02). A
 * rejected replacement leaves the active memory as it is; a rejected memory's
 * earlier versions go with it.
 */
export async function rejectMemory(
  userId: string,
  id: string,
  now = new Date(),
): Promise<MemoryDto> {
  const current = await ownedMemory(userId, id);
  if (current.status === "REJECTED") return toMemoryDto(current);
  await prisma.$transaction(async (tx) => {
    // As in deleteMemory: only a memory that was in use has a history to delete.
    const history =
      current.status === "PENDING" ? [] : await historyIds(tx, userId, current.supersedesId);
    await tx.aiMemory.update({
      where: { id: current.id },
      data: {
        status: "REJECTED",
        pinned: false,
        expiresAt: null,
        supersedesId: null,
        // Only a proposal's rejection counts as a decision (success metrics, 14.8).
        ...(current.status === "PENDING" ? { decidedAt: now } : {}),
      },
    });
    if (history.length > 0) {
      await keepForgotten(tx, userId, history);
      await tx.aiMemory.deleteMany({ where: { userId, id: { in: history } } });
      await forgetMemoriesInChats(tx, userId, history);
    }
  });
  return toMemoryDto(await ownedMemory(userId, id));
}
/** Pending memories as Approvals items (FR-APR-01). */
export async function pendingMemories(userId: string, now = new Date()): Promise<MemoryDto[]> {
  const rows = await prisma.aiMemory.findMany({
    where: { userId, status: "PENDING", expiresAt: { gt: now } },
    include: withLinks,
    orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
  });
  return rows.filter(isCurrent).map(toMemoryDto);
}

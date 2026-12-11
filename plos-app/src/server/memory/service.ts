import "server-only";
import type { AiMemory, Pillar, Prisma, SourceType } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { MemoriesQuery, MemoryCreateInput, MemoryUpdateInput } from "@/lib/validations/memory";
import { sourceLink } from "@/server/ai/sources";
import { activeExpiry, classifySensitivity, stricter } from "./rules";

/**
 * Memory (PRD §7.17, §8.2; ARCHITECTURE §9.6; API §7.16): the owner's list,
 * edits and decisions. The owner's own memories are ACTIVE at once; AI
 * proposals arrive through `propose.ts`.
 */
const NOT_FOUND = "This memory doesn't exist.";
const DEFAULT_LIMIT = 50;

export type MemoryRow = AiMemory & { pillar: Pick<Pillar, "key"> | null };
type Row = MemoryRow;

export interface MemoryDto {
  id: string;
  kind: AiMemory["kind"];
  pillarId: string | null;
  pillarKey: string | null;
  content: string;
  salience: number;
  sensitivity: AiMemory["sensitivity"];
  status: AiMemory["status"];
  source: { type: SourceType; id: string | null; link: string | null };
  pinned: boolean;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const withPillar = { pillar: { select: { key: true } } } as const;

export function toMemoryDto(m: Row): MemoryDto {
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
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}

async function ownedMemory(userId: string, id: string): Promise<Row> {
  const row = await prisma.aiMemory.findFirst({ where: { id, userId }, include: withPillar });
  if (!row) throw new AppError("NOT_FOUND", NOT_FOUND);
  return row;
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
    status: query.status ?? { not: "REJECTED" },
    ...(query.kind ? { kind: query.kind } : {}),
    ...(query.pillarId ? { pillarId: query.pillarId } : {}),
    ...(query.sourceType ? { sourceType: query.sourceType } : {}),
    ...(query.q ? { content: { contains: query.q, mode: "insensitive" } } : {}),
  };
  const rows = await prisma.aiMemory.findMany({
    where,
    include: withPillar,
    orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const items = rows.slice(0, limit).map(toMemoryDto);
  return { items, nextCursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null };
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
    include: withPillar,
  });
  return toMemoryDto(row);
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
  const row = await prisma.aiMemory.update({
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
    include: withPillar,
  });
  return toMemoryDto(row);
}

export async function deleteMemory(userId: string, id: string): Promise<null> {
  const { count } = await prisma.aiMemory.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", NOT_FOUND);
  return null;
}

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
  const claimed = await prisma.aiMemory.updateMany({
    where: { id, userId, status: "PENDING" },
    data: {
      status: "ACTIVE",
      expiresAt: activeExpiry(current.kind, current.pinned, now),
      decidedAt: now,
    },
  });
  if (claimed.count !== 1) throw new AppError("CONFLICT", "This memory was already decided.");
  return toMemoryDto(await ownedMemory(userId, id));
}

/** Reject a proposal, or "Never remember this" on any memory (FR-MEM-02). */
export async function rejectMemory(
  userId: string,
  id: string,
  now = new Date(),
): Promise<MemoryDto> {
  const current = await ownedMemory(userId, id);
  if (current.status === "REJECTED") return toMemoryDto(current);
  const row = await prisma.aiMemory.update({
    where: { id: current.id },
    data: {
      status: "REJECTED",
      pinned: false,
      expiresAt: null,
      // Only a proposal's rejection counts as a decision (success metrics, 14.8).
      ...(current.status === "PENDING" ? { decidedAt: now } : {}),
    },
    include: withPillar,
  });
  return toMemoryDto(row);
}

/** Pending memories as Approvals items (FR-APR-01). */
export async function pendingMemories(userId: string, now = new Date()): Promise<MemoryDto[]> {
  const rows = await prisma.aiMemory.findMany({
    where: { userId, status: "PENDING", expiresAt: { gt: now } },
    include: withPillar,
    orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
  });
  return rows.map(toMemoryDto);
}

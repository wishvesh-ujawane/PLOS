import "server-only";
import type { SourceType } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import {
  activeExpiry,
  classifySensitivity,
  decideProposal,
  pendingExpiry,
  stricter,
  type ExistingMemory,
  type MemoryKind,
  type Sensitivity,
} from "./rules";
import { forgottenFrom } from "./forget";

/**
 * AI memory proposals (ARCHITECTURE §9.6 server-side handling): blocked
 * look-alikes and texts deleted from the same source are dropped, the same text
 * again refreshes a memory, NORMAL new
 * ones become ACTIVE (tier 0) and PERSONAL/SENSITIVE ones wait in Approvals for
 * 7 days (tier 2, FR-AIM-03). An ACTIVE memory's text is never overwritten: a
 * different text waits as its replacement, whatever its sensitivity (FR-AIM-04).
 */
const MAX_EXISTING = 2_000;

export interface MemoryProposal {
  kind: MemoryKind;
  pillarKey: string | null;
  content: string;
  salience: number;
  sensitivity: Sensitivity;
}

export interface ProposeCounts {
  created: number;
  pending: number;
  updated: number;
  blocked: number;
}

interface Known extends ExistingMemory {
  salience: number;
  sensitivity: Sensitivity;
  pinned: boolean;
}

export async function proposeMemories(
  userId: string,
  proposals: MemoryProposal[],
  source: { type: SourceType; id: string | null },
  now = new Date(),
  /** Every new memory waits for approval, whatever its sensitivity (profile import, FR-ONB-03). */
  options: { allPending?: boolean } = {},
): Promise<ProposeCounts> {
  const counts: ProposeCounts = { created: 0, pending: 0, updated: 0, blocked: 0 };
  if (proposals.length === 0) return counts;
  const [pillars, rows, forgotten] = await Promise.all([
    prisma.pillar.findMany({ where: { userId }, select: { id: true, key: true } }),
    prisma.aiMemory.findMany({
      where: { userId, status: { in: ["ACTIVE", "PENDING", "REJECTED"] } },
      orderBy: { updatedAt: "desc" },
      take: MAX_EXISTING,
      include: { pillar: { select: { key: true } } },
    }),
    forgottenFrom(userId, source),
  ]);
  const pillarIdOf = new Map(pillars.map((p) => [p.key as string, p.id]));
  const known: Known[] = rows.flatMap((r) =>
    r.status === "SUPERSEDED"
      ? []
      : [
          {
            id: r.id,
            kind: r.kind,
            pillarKey: r.pillar?.key ?? null,
            content: r.content,
            status: r.status,
            salience: r.salience,
            sensitivity: r.sensitivity,
            pinned: r.pinned,
            supersedesId: r.supersedesId,
          },
        ],
  );
  const byId = (id: string | null) => known.find((m) => m.id === id);

  for (const p of proposals) {
    const pillarKey = p.pillarKey && pillarIdOf.has(p.pillarKey) ? p.pillarKey : null;
    const sensitivity = classifySensitivity(p.content, pillarKey, p.sensitivity);
    const outcome = decideProposal(
      { kind: p.kind, pillarKey, content: p.content },
      known,
      forgotten,
    );
    if (outcome.action === "blocked") {
      counts.blocked += 1;
      continue;
    }
    if (outcome.action === "refresh") {
      const match = byId(outcome.matchId);
      // An imported file never changes what's already there.
      if (!match || options.allPending) continue;
      match.salience = Math.max(match.salience, p.salience);
      match.sensitivity = stricter(match.sensitivity, sensitivity);
      await prisma.aiMemory.update({
        where: { id: match.id },
        data: {
          salience: match.salience,
          sensitivity: match.sensitivity,
          // Seen again: a CONTEXT memory's 90 days start over (FR-AIM-05).
          ...(match.status === "ACTIVE"
            ? { expiresAt: activeExpiry(p.kind, match.pinned, now) }
            : {}),
        },
      });
      counts.updated += 1;
      continue;
    }

    const waiting = byId(
      outcome.action === "update"
        ? outcome.matchId
        : outcome.action === "replace"
          ? outcome.openId
          : null,
    );
    if (waiting) {
      if (options.allPending) continue;
      const salience = Math.max(waiting.salience, p.salience);
      const raised = stricter(waiting.sensitivity, sensitivity);
      // Only while it's still undecided: the owner may have approved it meanwhile.
      const { count } = await prisma.aiMemory.updateMany({
        where: { id: waiting.id, userId, status: "PENDING" },
        data: { content: p.content, salience, sensitivity: raised },
      });
      if (count === 0) continue;
      Object.assign(waiting, { content: p.content, salience, sensitivity: raised });
      counts.updated += 1;
      continue;
    }

    const replaced = outcome.action === "replace" ? byId(outcome.matchId) : undefined;
    const active = sensitivity === "NORMAL" && !options.allPending && !replaced;
    const row = await prisma.aiMemory.create({
      data: {
        userId,
        kind: p.kind,
        pillarId: pillarKey ? (pillarIdOf.get(pillarKey) ?? null) : null,
        content: p.content,
        salience: Math.max(p.salience, replaced?.salience ?? 0),
        sensitivity,
        status: active ? "ACTIVE" : "PENDING",
        sourceType: source.type,
        sourceId: source.id,
        supersedesId: replaced?.id ?? null,
        expiresAt: active ? activeExpiry(p.kind, false, now) : pendingExpiry(now),
      },
    });
    known.push({
      ...p,
      id: row.id,
      pillarKey,
      sensitivity,
      salience: row.salience,
      status: active ? "ACTIVE" : "PENDING",
      pinned: false,
      supersedesId: row.supersedesId,
    });
    if (active) counts.created += 1;
    else counts.pending += 1;
  }
  return counts;
}

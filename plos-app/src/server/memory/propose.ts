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

/**
 * AI memory proposals (ARCHITECTURE §9.6 server-side handling): blocked
 * look-alikes are dropped, near-duplicates update one memory (FR-AIM-04),
 * NORMAL ones become ACTIVE (tier 0) and PERSONAL/SENSITIVE ones wait in
 * Approvals for 7 days (tier 2, FR-AIM-03).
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
  const [pillars, rows] = await Promise.all([
    prisma.pillar.findMany({ where: { userId }, select: { id: true, key: true } }),
    prisma.aiMemory.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      take: MAX_EXISTING,
      include: { pillar: { select: { key: true } } },
    }),
  ]);
  const pillarIdOf = new Map(pillars.map((p) => [p.key as string, p.id]));
  const known: Known[] = rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    pillarKey: r.pillar?.key ?? null,
    content: r.content,
    status: r.status,
    salience: r.salience,
    sensitivity: r.sensitivity,
    pinned: r.pinned,
  }));

  for (const p of proposals) {
    const pillarKey = p.pillarKey && pillarIdOf.has(p.pillarKey) ? p.pillarKey : null;
    const sensitivity = classifySensitivity(p.content, pillarKey, p.sensitivity);
    const outcome = decideProposal({ kind: p.kind, pillarKey, content: p.content }, known);
    if (outcome.action === "blocked") {
      counts.blocked += 1;
      continue;
    }
    const match = outcome.action === "update" ? known.find((m) => m.id === outcome.matchId) : null;
    // Already known: an imported file never rewrites a memory without approval.
    if (match && options.allPending) continue;
    if (match) {
      match.content = p.content;
      match.salience = Math.max(match.salience, p.salience);
      match.sensitivity = stricter(match.sensitivity, sensitivity);
      await prisma.aiMemory.update({
        where: { id: match.id },
        data: {
          content: match.content,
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
    const active = sensitivity === "NORMAL" && !options.allPending;
    const row = await prisma.aiMemory.create({
      data: {
        userId,
        kind: p.kind,
        pillarId: pillarKey ? (pillarIdOf.get(pillarKey) ?? null) : null,
        content: p.content,
        salience: p.salience,
        sensitivity,
        status: active ? "ACTIVE" : "PENDING",
        sourceType: source.type,
        sourceId: source.id,
        expiresAt: active ? activeExpiry(p.kind, false, now) : pendingExpiry(now),
      },
    });
    known.push({ ...p, id: row.id, pillarKey, sensitivity, status: row.status, pinned: false });
    if (active) counts.created += 1;
    else counts.pending += 1;
  }
  return counts;
}

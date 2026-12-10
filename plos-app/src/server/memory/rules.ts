/**
 * Memory rules (PRD §8.2, ARCHITECTURE §9.6). Pure: no database, so every rule
 * is unit-tested.
 * - Sensitivity comes from code: health or money → SENSITIVE, other people →
 *   PERSONAL. The model's own label can only make it stricter.
 * - Near-duplicates (same kind and pillar, similar text) update one memory.
 * - Rejected memories block similar proposals ("never remember this").
 */
import { MEDICAL, MONEY } from "@/server/ai/actions/risk";

export type Sensitivity = "NORMAL" | "PERSONAL" | "SENSITIVE";
export type MemoryKind = "FACT" | "PREFERENCE" | "CONTEXT" | "GOAL";

const RANK: Record<Sensitivity, number> = { NORMAL: 0, PERSONAL: 1, SENSITIVE: 2 };
const HEALTH =
  /\b(health\w*|weigh\w*|kg|bmi|sleep\w*|slept|blood|sugar|cholesterol|pressure|bp|heart|pregnan\w*|injur\w*|ill(ness)?|allerg\w*|therapy|mental|anxi\w*|depress\w*|diet\w*)\b/i;
const PEOPLE =
  /\b(wife|husband|spouse|partner|son|daughter|kids?|children|child|baby|mother|mom|mum|father|dad|parents?|brother|sister|sibling|uncle|aunt|cousin|grand\w+|friend|colleague|boss|manager|in-laws?|girlfriend|boyfriend|fianc\w*)\b/i;

export const CONTEXT_TTL_DAYS = 90;
export const PENDING_TTL_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export function stricter(a: Sensitivity, b: Sensitivity): Sensitivity {
  return RANK[a] >= RANK[b] ? a : b;
}

/** Code-assigned sensitivity; `modelLabel` can only raise it. */
export function classifySensitivity(
  content: string,
  pillarKey: string | null,
  modelLabel: Sensitivity = "NORMAL",
): Sensitivity {
  let rule: Sensitivity = "NORMAL";
  if (pillarKey === "RELATIONSHIPS" || PEOPLE.test(content)) rule = "PERSONAL";
  if (
    pillarKey === "HEALTH" ||
    pillarKey === "FINANCE" ||
    HEALTH.test(content) ||
    MONEY.test(content) ||
    MEDICAL.test(content)
  ) {
    rule = "SENSITIVE";
  }
  return stricter(rule, modelLabel);
}

export function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "is",
  "are",
  "to",
  "of",
  "and",
  "in",
  "on",
  "for",
  "my",
  "i",
  "he",
  "she",
  "they",
  "their",
  "his",
  "her",
]);

function words(text: string): Set<string> {
  return new Set(
    normalise(text)
      .split(" ")
      .filter((t) => t && !STOP_WORDS.has(t)),
  );
}

/** Same text after normalising, or ≥ 80% word overlap (Jaccard). */
export function isSimilar(a: string, b: string): boolean {
  if (normalise(a) === normalise(b)) return true;
  const wa = words(a);
  const wb = words(b);
  if (wa.size === 0 || wb.size === 0) return false;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared += 1;
  return shared / (wa.size + wb.size - shared) >= 0.8;
}

/** When an ACTIVE memory expires: CONTEXT memories after 90 days unless pinned (FR-AIM-05). */
export function activeExpiry(kind: MemoryKind, pinned: boolean, now: Date): Date | null {
  return kind === "CONTEXT" && !pinned ? new Date(now.getTime() + CONTEXT_TTL_DAYS * DAY_MS) : null;
}

/** Pending memories wait 7 days in Approvals (FR-APR-02). */
export function pendingExpiry(now: Date): Date {
  return new Date(now.getTime() + PENDING_TTL_DAYS * DAY_MS);
}

export interface ExistingMemory {
  id: string;
  kind: MemoryKind;
  pillarKey: string | null;
  content: string;
  status: "ACTIVE" | "PENDING" | "REJECTED";
}

export interface Proposal {
  kind: MemoryKind;
  pillarKey: string | null;
  content: string;
}

export type ProposalOutcome =
  | { action: "blocked"; matchId: string }
  | { action: "update"; matchId: string }
  | { action: "create" };

/**
 * What to do with one proposal: a REJECTED look-alike (any kind or pillar)
 * blocks it; a similar ACTIVE or PENDING memory of the same kind and pillar is
 * updated instead of adding a new one (FR-AIM-04, FR-MEM-02).
 */
export function decideProposal(proposal: Proposal, existing: ExistingMemory[]): ProposalOutcome {
  const blocked = existing.find(
    (m) => m.status === "REJECTED" && isSimilar(m.content, proposal.content),
  );
  if (blocked) return { action: "blocked", matchId: blocked.id };
  const match = existing.find(
    (m) =>
      m.status !== "REJECTED" &&
      m.kind === proposal.kind &&
      m.pillarKey === proposal.pillarKey &&
      isSimilar(m.content, proposal.content),
  );
  return match ? { action: "update", matchId: match.id } : { action: "create" };
}

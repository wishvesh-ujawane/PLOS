/**
 * Memory rules (PRD §8.2, ARCHITECTURE §9.6). Pure: no database, so every rule
 * is unit-tested.
 * - Sensitivity comes from code: health or money → SENSITIVE, other people →
 *   PERSONAL. The model's own label can only make it stricter.
 * - The same text again refreshes a memory. A different text about the same
 *   thing never overwrites an ACTIVE memory: it waits as its replacement.
 * - Rejected memories block look-alike proposals ("never remember this").
 * - A deleted memory's words aren't proposed again from the same source (C-07).
 */
import { sha256Hex } from "@/lib/ids";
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

/**
 * True when a memory talks about health, whatever pillar it's filed under
 * (ARCHITECTURE §9.4). "Report" alone is as often a work report as a lab one.
 */
export function isHealthText(content: string): boolean {
  return HEALTH.test(content) || MEDICAL.test(content.replace(/\breports?\b/gi, " "));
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

export function isSameText(a: string, b: string): boolean {
  return normalise(a) === normalise(b);
}

/**
 * What is kept of a deleted memory: a one-way hash that is the same whenever `isSameText`
 * is, so a different wording isn't caught.
 */
export function contentKey(content: string): string {
  return sha256Hex(normalise(content));
}

/** Words that turn a statement around: "is open to" and "is not open to" aren't the same fact. */
const NEGATION =
  /\b(?:not|no|never|none|neither|nor|without|cannot|nothing|nobody|\w+n['’]t|dont|doesnt|didnt|isnt|arent|wasnt|wont|cant|stopped|quit|avoids?|dislikes?|hates?)\b/giu;

function negations(text: string): number {
  return text.match(NEGATION)?.length ?? 0;
}

/** About the same thing (≥ 80% word overlap, Jaccard), even when it says the opposite. */
export function isSimilar(a: string, b: string): boolean {
  if (isSameText(a, b)) return true;
  const wa = words(a);
  const wb = words(b);
  if (wa.size === 0 || wb.size === 0) return false;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared += 1;
  return shared / (wa.size + wb.size - shared) >= 0.8;
}

/** Says the same thing: similar, and neither text negates the other. Safe to merge. */
export function isDuplicate(a: string, b: string): boolean {
  return isSameText(a, b) || (isSimilar(a, b) && negations(a) === negations(b));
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
  /** PENDING only: the ACTIVE memory it would replace. */
  supersedesId?: string | null;
}

export interface Proposal {
  kind: MemoryKind;
  pillarKey: string | null;
  content: string;
}

export type ProposalOutcome =
  /** `matchId` is the rejected memory it looks like; null when it was deleted from this source. */
  | { action: "blocked"; matchId: string | null }
  /** The same text again. */
  | { action: "refresh"; matchId: string }
  /** A better wording of a proposal the owner hasn't decided yet. */
  | { action: "update"; matchId: string }
  /** A different text about an ACTIVE memory; `openId` is its undecided replacement, if any. */
  | { action: "replace"; matchId: string; openId: string | null }
  | { action: "create" };

/**
 * What to do with one proposal (FR-AIM-04, FR-MEM-02). A REJECTED look-alike of
 * any kind or pillar blocks it, unless the owner already keeps this exact text.
 * So does a deleted memory's text (`forgotten`: `contentKey`s of the proposal's
 * source). Otherwise it's matched to an ACTIVE, then a PENDING memory of the
 * same kind and pillar.
 */
export function decideProposal(
  proposal: Proposal,
  existing: ExistingMemory[],
  forgotten: ReadonlySet<string> = new Set(),
): ProposalOutcome {
  const rejected = existing.filter((m) => m.status === "REJECTED");
  const own = existing.filter(
    (m) =>
      m.status !== "REJECTED" && m.kind === proposal.kind && m.pillarKey === proposal.pillarKey,
  );
  const find = (list: ExistingMemory[], test: (a: string, b: string) => boolean) =>
    list.find((m) => test(m.content, proposal.content));

  const blockedText = find(rejected, isSameText);
  if (blockedText) return { action: "blocked", matchId: blockedText.id };
  const active = own.filter((m) => m.status === "ACTIVE");
  const pending = own.filter((m) => m.status === "PENDING");
  const same = find(active, isSameText) ?? find(pending, isSameText);
  if (same) return { action: "refresh", matchId: same.id };
  if (forgotten.has(contentKey(proposal.content))) return { action: "blocked", matchId: null };
  const blocked = find(rejected, isDuplicate);
  if (blocked) return { action: "blocked", matchId: blocked.id };

  const current = find(active, isSimilar);
  if (current) {
    const open = pending.find((m) => m.supersedesId === current.id);
    return { action: "replace", matchId: current.id, openId: open?.id ?? null };
  }
  const waiting = find(pending, isSimilar);
  return waiting ? { action: "update", matchId: waiting.id } : { action: "create" };
}

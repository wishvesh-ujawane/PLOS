/**
 * AI Day Planner (ADL #25).
 *
 * `proposeDayPlan` gathers personal context for a date, asks the LLM to
 * design a time-blocked day, validates the JSON shape, and trims any
 * proposed blocks that collide with the user's existing locked / manual
 * blocks. Returns a PlanProposal — NO DB WRITES happen here.
 *
 * Strict contract with the LLM:
 *   - JSON-only output, no fences, no prose.
 *   - Times in minutes-from-midnight (0..1440), 24h day.
 *   - End > start. Blocks must not overlap each other.
 *   - Block titles short (≤ 80 chars). Reason ≤ 200 chars.
 *
 * Safety nets (small local models occasionally violate JSON contracts):
 *   1. parseEnvelope tolerates code fences + surrounding prose.
 *   2. If Zod still rejects the parsed result, we run ONE retry with a
 *      tighter "your previous reply failed validation" prompt.
 *   3. If retry also fails we throw AiPlannerError with a clear message.
 */
import { prisma } from "@/lib/db";
import { complete } from "@/lib/ai";
import { getUserAiProvider } from "./userPref";
import type { AiProviderId } from "./types";
import { buildUserContext } from "@/lib/ai/context";
import { DEFAULT_TEMPLATES, autoWorkMode, minToHHMM } from "@/lib/planning/timeBlocks";
import {
  planProposalBlockSchema,
  type PlanProposal,
  type PlanProposalBlock,
} from "@/lib/validations/planner";
import type { TemplateSlot } from "@/lib/validations/timeBlock";
import type { WorkMode } from "@/generated/prisma/client";
import { z } from "zod";

const MAX_PROPOSED_BLOCKS = 24;

export class AiPlannerError extends Error {
  constructor(
    message: string,
    public override readonly cause?: unknown,
  ) {
    super(message);
    this.name = "AiPlannerError";
  }
}

// ─── Prompt ────────────────────────────────────────────────────────────────

const SYSTEM_PROMPT =
  `You are PLOS Day Planner — a focused scheduling assistant inside the user's Personal Life OS.

Your one job: design a calm, realistic, time-blocked day plan and return ONE JSON object.

INPUTS YOU WILL RECEIVE:
- The target date and the user's work mode (WFH / WFO / SATURDAY / SUNDAY).
- The user's PERSONAL CONTEXT block (open tasks, active goals, habits this week, journal mood, memory).
- The user's template for this work mode — the rhythm of their typical day (rituals, meals, deep-work windows). Treat this as the default skeleton, not a contract — you may move flex blocks, skip optional ones, or add new work blocks where appropriate.
- The list of LOCKED / MANUAL blocks already on the day. These are immovable — your proposal MUST NOT overlap them.
- Optional user hint (e.g. "heads-down day, no meetings").

OUTPUT — strict JSON, nothing else:
{
  "summary": "<one-paragraph framing, ≤ 400 chars, plain prose>",
  "blocks": [
    {
      "id": "<short kebab-id unique within this proposal, e.g. 'deep-work-am'>",
      "title": "<≤ 80 chars>",
      "startMin": <int 0..1440>,
      "endMin": <int 0..1440, > startMin>,
      "kind": "DEEP_WORK|MEETING|BREAK|EXERCISE|MEAL|COMMUTE|PERSONAL|RITUAL|ADMIN|LEARNING|SLEEP|FLEX",
      "reason": "<≤ 200 chars; why this block, this kind, this time>",
      "flex": <boolean, default true>,
      "locked": <boolean, default false>
    }
    , ...
  ]
}

HARD RULES:
- Output ONLY the JSON. No markdown, no fences, no commentary.
- Times are minutes from midnight local. 9:00 = 540. 13:30 = 810.
- endMin must be strictly greater than startMin.
- Blocks in the array must not overlap each other.
- Proposal must not overlap any LOCKED or MANUAL block listed in the input. If a conflict is unavoidable, omit your block.
- Use at most ${MAX_PROPOSED_BLOCKS} blocks. Quality over quantity.
- Tie deep-work blocks to specific open tasks or active goals when the context makes it obvious. Mention the task title in "reason".
- Include the user's habits and rituals where they fit the existing template rhythm.
- Default block sizes: deep work 60–120 min, admin 30–60 min, breaks 15–30 min, meals 30–60 min.
- Do not schedule past 22:30 unless the user's template runs later.
- Do not invent tasks, projects, goals, or habits the context did not mention. You can create generic blocks ("Wrap-up work", "Walk", "Reading") freely.
`.trim();

// ─── Public API ───────────────────────────────────────────────────────────

interface ExistingBlockShape {
  id: string;
  startMin: number;
  endMin: number;
  title: string;
  flex: boolean;
  locked: boolean;
  source: string;
}

interface ProposeOptions {
  userId: string;
  date: string; // YYYY-MM-DD
  workMode?: WorkMode;
  hint?: string;
}

export async function proposeDayPlan(opts: ProposeOptions): Promise<PlanProposal> {
  const dateObj = parseIsoDate(opts.date);
  const workMode = await resolveWorkMode(opts.userId, dateObj, opts.workMode);

  // Build context once, then delegate to the shared inner function.
  const [context, aiProvider] = await Promise.all([
    buildUserContext(opts.userId),
    getUserAiProvider(opts.userId),
  ]);

  return proposeDayWithContext({
    userId: opts.userId,
    date: opts.date,
    workMode,
    contextText: context.text,
    hint: opts.hint,
    dayLabel: undefined,
    aiProvider,
  });
}

interface RangeProposeOptions {
  userId: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // inclusive
  workModeByDate?: Record<string, WorkMode>;
  hint?: string;
}

const MAX_RANGE_DAYS = 7;

/**
 * Plan up to MAX_RANGE_DAYS days. Context is built ONCE and reused across
 * days (the user's goals/tasks/habits don't change minute-to-minute). Each
 * day is its own LLM call so we still get per-day reasoning, and the prompt
 * is told "day N of M" so the model doesn't double-book a task across days.
 *
 * Failure on day K does NOT abort the range — that day's slot returns an
 * empty proposal with a note explaining what went wrong, and the rest of
 * the week continues. The caller can re-run any failed day from the UI.
 */
export async function proposeDayPlanRange(opts: RangeProposeOptions): Promise<PlanProposal[]> {
  const dates = enumerateDates(opts.startDate, opts.endDate);
  if (dates.length === 0) {
    throw new AiPlannerError("Date range is empty.");
  }
  if (dates.length > MAX_RANGE_DAYS) {
    throw new AiPlannerError(
      `Range too large — max ${MAX_RANGE_DAYS} days at a time, got ${dates.length}.`,
    );
  }

  const [context, aiProvider] = await Promise.all([
    buildUserContext(opts.userId),
    getUserAiProvider(opts.userId),
  ]);

  const out: PlanProposal[] = [];
  for (let i = 0; i < dates.length; i++) {
    const date = dates[i];
    const dateObj = parseIsoDate(date);
    const workMode =
      opts.workModeByDate?.[date] ?? (await resolveWorkMode(opts.userId, dateObj, undefined));

    try {
      const proposal = await proposeDayWithContext({
        userId: opts.userId,
        date,
        workMode,
        contextText: context.text,
        hint: opts.hint,
        dayLabel: { idx: i + 1, total: dates.length },
        priorDays: out,
        aiProvider,
      });
      out.push(proposal);
    } catch (err) {
      const msg = err instanceof AiPlannerError ? err.message : String(err);
      out.push({
        date,
        workMode,
        summary: "",
        blocks: [],
        notes: [`AI planning failed for this day: ${msg}`],
      });
    }
  }
  return out;
}

function enumerateDates(start: string, end: string): string[] {
  const s = parseIsoDate(start);
  const e = parseIsoDate(end);
  if (e < s) return [];
  const out: string[] = [];
  for (let d = new Date(s); d <= e; d.setUTCDate(d.getUTCDate() + 1)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

interface ProposeWithContextOptions {
  userId: string;
  date: string;
  workMode: WorkMode;
  contextText: string;
  hint?: string;
  /** When set, the prompt includes "Day N of M" framing. */
  dayLabel?: { idx: number; total: number };
  /** Prior days in the same range — used to discourage cross-day duplication. */
  priorDays?: PlanProposal[];
  /** ADL #34 — per-user provider override; null = server-default chain. */
  aiProvider?: AiProviderId | null;
}

async function proposeDayWithContext(opts: ProposeWithContextOptions): Promise<PlanProposal> {
  const dateObj = parseIsoDate(opts.date);

  const [template, existingBlocks] = await Promise.all([
    prisma.timeBlockTemplate.findUnique({
      where: { userId_workMode: { userId: opts.userId, workMode: opts.workMode } },
    }),
    prisma.timeBlock.findMany({
      where: { userId: opts.userId, date: dateObj },
      orderBy: { startMin: "asc" },
      select: {
        id: true,
        startMin: true,
        endMin: true,
        title: true,
        flex: true,
        locked: true,
        source: true,
      },
    }),
  ]);

  const templateSlots: TemplateSlot[] =
    (template?.slots as unknown as TemplateSlot[] | null) ?? DEFAULT_TEMPLATES[opts.workMode];

  const immovable = existingBlocks.filter(
    (b) => b.locked || b.source === "MANUAL" || b.source === "CALENDAR",
  );

  const userPrompt = buildUserPrompt({
    date: opts.date,
    workMode: opts.workMode,
    context: opts.contextText,
    templateSlots,
    immovable,
    hint: opts.hint,
    dayLabel: opts.dayLabel,
    priorDays: opts.priorDays,
  });

  // Pass 1 — try the strict prompt.
  // ADL #34: user provider preference is fetched once per outer call and
  // threaded through runPlanner so the same provider is used for retries.
  const aiProvider = opts.aiProvider ?? null;
  let raw = await runPlanner(userPrompt, aiProvider);
  let blocks = tryParseBlocks(raw);

  // Pass 2 — one retry with a tighter prompt if validation failed.
  const notes: string[] = [];
  if (!blocks) {
    notes.push("First LLM reply failed JSON validation — retried with a stricter prompt.");
    const retryPrompt =
      userPrompt +
      "\n\nYOUR PREVIOUS REPLY FAILED VALIDATION. Output ONLY the JSON object described above. No commentary, no code fences. Start with { and end with }.";
    raw = await runPlanner(retryPrompt, aiProvider);
    blocks = tryParseBlocks(raw);
  }
  if (!blocks) {
    throw new AiPlannerError(
      "The AI did not return a valid plan. Try again, or check your local LLM (try a larger Ollama model like llama3.1:8b).",
    );
  }

  const summary = extractSummary(raw);
  const { resolved, droppedNotes } = resolveCollisions(blocks, immovable);
  notes.push(...droppedNotes);

  return {
    date: opts.date,
    workMode: opts.workMode,
    summary,
    blocks: resolved,
    notes,
  };
}

// ─── Internals ────────────────────────────────────────────────────────────

function parseIsoDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

async function resolveWorkMode(
  userId: string,
  date: Date,
  explicit: WorkMode | undefined,
): Promise<WorkMode> {
  if (explicit) return explicit;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { workMode: true },
  });
  return autoWorkMode(date, user?.workMode ?? "WFH");
}

function fmtSlot(s: TemplateSlot): string {
  return `${minToHHMM(s.startMin)}–${minToHHMM(s.endMin)} ${s.title} [${s.kind}${s.flex ? "" : ", fixed"}]`;
}

function fmtExisting(b: ExistingBlockShape): string {
  const tag = b.locked ? "LOCKED" : b.source;
  return `${minToHHMM(b.startMin)}–${minToHHMM(b.endMin)} ${b.title} [${tag}]`;
}

function buildUserPrompt(input: {
  date: string;
  workMode: WorkMode;
  context: string;
  templateSlots: TemplateSlot[];
  immovable: ExistingBlockShape[];
  hint?: string;
  dayLabel?: { idx: number; total: number };
  priorDays?: PlanProposal[];
}): string {
  const lines: string[] = [];
  if (input.dayLabel) {
    lines.push(
      `You are planning DAY ${input.dayLabel.idx} OF ${input.dayLabel.total} in a multi-day plan. Be coherent across days — don't repeat the exact same deep-work block on every day, vary the work, and respect the rhythm of the week.`,
    );
    lines.push("");
  }
  lines.push(`Target date: ${input.date}`);
  lines.push(`Work mode: ${input.workMode}`);
  if (input.hint) {
    lines.push("");
    lines.push(`User hint: ${input.hint.trim()}`);
  }
  lines.push("");
  lines.push(input.context);
  lines.push("");
  lines.push(`Template (${input.workMode} default rhythm):`);
  if (input.templateSlots.length === 0) {
    lines.push("- (none configured — start from scratch)");
  } else {
    for (const s of input.templateSlots) lines.push(`- ${fmtSlot(s)}`);
  }
  lines.push("");
  lines.push("LOCKED / MANUAL blocks already on this day (DO NOT overlap):");
  if (input.immovable.length === 0) {
    lines.push("- (none)");
  } else {
    for (const b of input.immovable) lines.push(`- ${fmtExisting(b)}`);
  }
  if (input.priorDays && input.priorDays.length > 0) {
    lines.push("");
    lines.push(
      "Already-planned earlier days in this range (for continuity — do NOT copy the same blocks; build on / vary them):",
    );
    for (const d of input.priorDays) {
      const titles = d.blocks
        .map((b) => b.title)
        .filter(Boolean)
        .slice(0, 8)
        .join(" · ");
      lines.push(`- ${d.date}: ${titles || "(empty)"}`);
    }
  }
  lines.push("");
  lines.push("Return the JSON now.");
  return lines.join("\n");
}

async function runPlanner(userPrompt: string, aiProvider: AiProviderId | null): Promise<string> {
  try {
    const res = await complete(
      {
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: userPrompt }],
        jsonMode: true,
        temperature: 0.4,
        maxOutputTokens: 2048,
      },
      aiProvider,
    );
    return res.text;
  } catch (err) {
    throw new AiPlannerError(err instanceof Error ? err.message : "AI provider call failed.", err);
  }
}

/** Strip code fences and grab the first JSON object substring. */
function extractJsonObject(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fence?.[1]?.trim() ?? trimmed;
  if (candidate.startsWith("{") && candidate.endsWith("}")) return candidate;
  const first = candidate.indexOf("{");
  const last = candidate.lastIndexOf("}");
  if (first !== -1 && last > first) return candidate.slice(first, last + 1);
  return null;
}

const blocksWrapperSchema = z.object({
  summary: z.string().trim().max(600).optional().default(""),
  blocks: z.array(planProposalBlockSchema).max(MAX_PROPOSED_BLOCKS),
});

/** Returns null when the raw text doesn't validate (caller retries). */
function tryParseBlocks(raw: string): PlanProposalBlock[] | null {
  const jsonStr = extractJsonObject(raw);
  if (!jsonStr) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    return null;
  }
  const r = blocksWrapperSchema.safeParse(parsed);
  if (!r.success) return null;
  return r.data.blocks;
}

function extractSummary(raw: string): string {
  const jsonStr = extractJsonObject(raw);
  if (!jsonStr) return "";
  try {
    const parsed = JSON.parse(jsonStr);
    if (typeof parsed?.summary === "string") {
      return parsed.summary.trim().slice(0, 600);
    }
  } catch {
    /* ignore */
  }
  return "";
}

interface ResolveResult {
  resolved: PlanProposalBlock[];
  droppedNotes: string[];
}

/**
 * Drop blocks that overlap an immovable block or any previously-kept proposal
 * block. Sort by startMin then by length descending so earlier-and-longer
 * blocks win ties. Each drop is announced in `droppedNotes` so the UI can
 * tell the user the AI overreached.
 */
function resolveCollisions(
  proposed: PlanProposalBlock[],
  immovable: ExistingBlockShape[],
): ResolveResult {
  const sorted = [...proposed].sort((a, b) => {
    if (a.startMin !== b.startMin) return a.startMin - b.startMin;
    return b.endMin - b.startMin - (a.endMin - a.startMin);
  });
  const accepted: PlanProposalBlock[] = [];
  const droppedNotes: string[] = [];

  function overlaps(
    a: { startMin: number; endMin: number },
    b: { startMin: number; endMin: number },
  ): boolean {
    return a.startMin < b.endMin && a.endMin > b.startMin;
  }

  for (const b of sorted) {
    const immovableHit = immovable.find((m) => overlaps(b, m));
    if (immovableHit) {
      droppedNotes.push(
        `Dropped "${b.title}" — overlaps your ${immovableHit.source === "MANUAL" ? "manual" : "locked"} block "${immovableHit.title}".`,
      );
      continue;
    }
    const peerHit = accepted.find((p) => overlaps(b, p));
    if (peerHit) {
      droppedNotes.push(
        `Dropped "${b.title}" — overlaps another proposed block "${peerHit.title}".`,
      );
      continue;
    }
    accepted.push(b);
  }

  return { resolved: accepted, droppedNotes };
}

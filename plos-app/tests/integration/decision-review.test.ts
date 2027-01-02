import { NextRequest, type NextResponse } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as reviewPost } from "@/app/api/notes/[id]/review/route";
import { DELETE as noteDelete, PATCH as notePatch } from "@/app/api/notes/[id]/route";
import { POST as notesPost } from "@/app/api/notes/route";
import { GET as searchGet } from "@/app/api/search/route";
import { addDays, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { pastReviews } from "@/lib/notes";
import { searchLibrary } from "@/server/ai/tools/library";
import { fakeResult, setFakeResponder } from "@/server/ai/providers/fake";
import { createSession } from "@/server/auth/session";
import { DECISION_DETECTORS } from "@/server/nudges/decision-detectors";
import { dismissNudge, runNudgeDetectors } from "@/server/nudges/service";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { ensureMorningBrief } from "@/server/planning/start";
import { computeRanking, getRanking } from "@/server/ranking/service";
import { wordRanking } from "@/server/ranking/ai";

/** "Review it" (story C-03, PRD FR-LIB-02, API §7.6b). */
const ORIGIN = "http://localhost:3000";
const TITLE = "Rent for one more year";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let token = "";
let otherToken = "";
const today = todayIst();

async function call<T = unknown>(
  handler: Handler,
  path: string,
  opts: { method?: string; body?: unknown; id?: string; as?: "other" } = {},
) {
  const res = await handler(
    new NextRequest(`${ORIGIN}${path}`, {
      method: opts.method ?? "POST",
      headers: {
        origin: ORIGIN,
        cookie: `plos_session=${opts.as === "other" ? otherToken : token}`,
        ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
    opts.id ? { params: Promise.resolve({ id: opts.id }) } : undefined,
  );
  return {
    status: res.status,
    json: (await res.json()) as {
      data: T;
      error?: { code: string; fields?: Record<string, string> };
    },
  };
}

interface Note {
  id: string;
  title: string;
  outcome: string | null;
  reviewOn: string | null;
  reviewedAt: string | null;
  updatedAt: string;
}

async function decide(over: Record<string, unknown> = {}) {
  const res = await call<Note>(notesPost, "/api/notes", {
    body: { kind: "DECISION", title: TITLE, expected: "Rent stays put", reviewOn: today, ...over },
  });
  expect(res.status).toBe(201);
  return res.json.data;
}

const review = (id: string, body: Record<string, unknown>, as?: "other") =>
  call<Note>(reviewPost, "/x", {
    id,
    body: { outcome: "It held.", sameAgain: "YES", ...body },
    ...(as ? { as } : {}),
  });

const saved = (id: string) => prisma.note.findUniqueOrThrow({ where: { id } });

/** Runs the decision detector as the hourly job would, on the given day at 10:00 IST. */
const nudgeRun = (day = today) =>
  runNudgeDetectors(userId, {
    detectors: DECISION_DETECTORS,
    now: new Date(`${day}T04:30:00.000Z`),
  });

const openNudges = () =>
  prisma.nudge.findMany({
    where: {
      userId,
      kind: "decision_review",
      dismissedAt: null,
      actedAt: null,
      expiresAt: { gt: new Date() },
    },
  });

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "dec@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  const other = await prisma.user.create({
    data: { email: "dec2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterEach(() => setFakeResponder(null));

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("reviewing a decision", () => {
  it("keeps earlier outcomes, closes the reminder and can be found by what happened", async () => {
    const decision = await decide();
    await nudgeRun();
    expect((await openNudges()).map((n) => n.title)).toEqual([`Time to look back: ${TITLE}`]);

    const first = await review(decision.id, { outcome: "The rent held." });
    expect(first.status).toBe(200);
    expect(first.json.data.reviewedAt).not.toBeNull();
    // The date stays as history; the review has answered it.
    expect(first.json.data.reviewOn).toBe(today);
    expect(await openNudges()).toEqual([]);
    await nudgeRun(addDays(today, 30));
    expect(await openNudges()).toEqual([]);

    await review(decision.id, { outcome: "Then it went up.", sameAgain: "PARTLY" });
    expect(pastReviews((await saved(decision.id)).outcome)).toEqual([
      { on: today, sameAgain: "Partly", text: "Then it went up." },
      { on: today, sameAgain: "Yes", text: "The rent held." },
    ]);

    const hits = await call<Array<{ id: string }>>(searchGet, "/api/search?q=held", {
      method: "GET",
    });
    expect(hits.json.data).toEqual([expect.objectContaining({ id: decision.id })]);
    expect((await searchLibrary(userId, "held")).items).toEqual([
      expect.objectContaining({ pastReviews: expect.stringContaining("The rent held.") }),
    ]);
  });

  it("brings the reminder back for a newer date, even after a dismissal", async () => {
    const decision = await decide();
    await nudgeRun();
    const [first] = await openNudges();
    await dismissNudge(userId, first!.id);
    await nudgeRun();
    expect(await openNudges()).toEqual([]);

    const later = addDays(today, 90);
    expect((await review(decision.id, { reviewOn: later })).json.data.reviewOn).toBe(later);
    await nudgeRun(addDays(later, -1));
    expect(await openNudges()).toEqual([]);
    await nudgeRun(later);
    expect((await openNudges()).map((n) => n.dedupeKey)).toEqual([
      `decision_review:${decision.id}:${later}`,
    ]);
  });

  it("ends a planned date when it is reviewed early without a new one", async () => {
    const decision = await decide({ reviewOn: addDays(today, 10) });
    expect((await review(decision.id, {})).json.data.reviewOn).toBeNull();
  });

  it("refuses another owner, a stale version, other kinds and bad input", async () => {
    const decision = await decide();
    const foreign = await review(decision.id, {}, "other");
    expect([foreign.status, foreign.json.error?.code]).toEqual([404, "NOT_FOUND"]);

    const stale = await review(decision.id, { expectedUpdatedAt: "2020-01-01T00:00:00.000Z" });
    expect([stale.status, stale.json.error?.code]).toEqual([409, "CONFLICT"]);

    for (const [body, field] of [
      [{ outcome: "  " }, "outcome"],
      [{ sameAgain: null }, "sameAgain"],
      [{ reviewOn: today }, "reviewOn"],
    ] as const) {
      const res = await review(decision.id, body);
      expect(res.status).toBe(422);
      expect(Object.keys(res.json.error!.fields!)).toEqual([field]);
    }

    const note = await decide({ kind: "NOTE", title: "A note" });
    expect((await review(note.id, {})).status).toBe(409);
    expect((await saved(decision.id)).outcome).toBeNull();

    expect((await review(decision.id, { expectedUpdatedAt: decision.updatedAt })).status).toBe(200);
  });

  it("drops the reminder when the date moves, the kind changes or it is deleted", async () => {
    const changes = [
      (id: string) =>
        call(notePatch, "/x", { method: "PATCH", id, body: { reviewOn: addDays(today, 5) } }),
      (id: string) => call(notePatch, "/x", { method: "PATCH", id, body: { kind: "NOTE" } }),
      (id: string) => call(noteDelete, "/x", { method: "DELETE", id }),
    ];
    for (const change of changes) {
      const decision = await decide();
      await nudgeRun();
      expect(await openNudges()).toHaveLength(1);
      expect((await change(decision.id)).status).toBe(200);
      expect(await openNudges()).toEqual([]);
    }
  });

  it("never sends a private decision's title to an AI feature (FR-LIB-05)", async () => {
    const sent: string[] = [];
    setFakeResponder((req) => {
      sent.push(...req.messages.map((m) => m.content));
      return fakeResult(
        req.feature === "morning_brief" ? '{"brief":"A calm day to get going."}' : '{"items":[]}',
      );
    });
    await ensureDefaultPillars(prisma, userId);
    await prisma.task.create({
      data: { userId, title: "Buy stamps", priority: "P1", dueDate: toDbDate(today) },
    });
    await decide({ useWithAi: false });
    await runNudgeDetectors(userId);
    await computeRanking(userId, today);
    const ranking = await getRanking(userId, today);
    // The owner still sees it on the Board.
    expect([...ranking.doNow, ...ranking.today].map((i) => i.title)).toContain(
      `Time to look back: ${TITLE}`,
    );

    expect(await wordRanking(userId, today)).toBe("OK");
    await ensureMorningBrief(userId, today);
    const everything = sent.join("\n");
    expect(everything).toContain("Buy stamps");
    expect(everything).not.toContain(TITLE);
  });
});

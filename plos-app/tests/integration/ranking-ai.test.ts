import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { fakeResult, setFakeResponder } from "@/server/ai/providers/fake";
import { AiError } from "@/server/ai/types";
import { getBoard } from "@/server/board/service";
import { runTick } from "@/server/jobs/runner";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { getStart } from "@/server/planning/start";
import { applyWording, carryWording, wordRanking } from "@/server/ranking/ai";
import type { RankedItem } from "@/server/ranking/rules";
import { computeRanking } from "@/server/ranking/service";

/** 10.6 AI wording for the ranking and the morning brief (PRD §8.3, §8.5), fake provider. */
let userId = "";
const today = todayIst();

const item = (key: string, over: Partial<RankedItem> = {}): RankedItem => ({
  candidateKey: key,
  kind: "TASK",
  refId: key,
  title: `Task ${key}`,
  pillarKey: null,
  score: 1,
  reason: "Due today",
  firstStep: "Open it",
  effortMin: 15,
  reasonSource: "RULE",
  dueDate: null,
  linkUrl: "/tasks",
  why: [],
  ...over,
});

beforeEach(async () => {
  await prisma.user.deleteMany();
  await prisma.aiUsage.deleteMany();
  await prisma.jobRun.deleteMany();
  userId = (
    await prisma.user.create({ data: { email: "rank-ai@example.test", passwordHash: "x" } })
  ).id;
  await ensureDefaultPillars(prisma, userId);
  for (const title of ["Renew the passport", "Plan the week"]) {
    await prisma.task.create({
      data: { userId, title, priority: "P1", dueDate: toDbDate(today) },
    });
  }
});

afterEach(() => setFakeResponder(null));

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("wording rules (pure)", () => {
  it("applies only valid wording to the top items", () => {
    const items = [item("a"), item("b"), item("c")];
    const worded = applyWording(items, [
      {
        candidateKey: "a",
        reason: "Due today, and it unblocks the week.",
        firstStep: "Find the form",
      },
      {
        candidateKey: "b",
        reason:
          "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen",
        firstStep: "Start",
      },
      { candidateKey: "c", reason: "Take 500 mg first.", firstStep: "Start" },
      { candidateKey: "zz", reason: "Unknown item", firstStep: "Start" },
    ]);
    expect(worded.map((i) => i.reasonSource)).toEqual(["AI", "RULE", "RULE"]);
    expect(worded[0]!.reason).toBe("Due today, and it unblocks the week.");
  });

  it("keeps AI wording across a re-rank while the item is unchanged", () => {
    const previous = [
      item("a", { reason: "AI reason", reasonSource: "AI", ruleReason: "Due today" }),
      item("b", { reason: "Old", reasonSource: "AI", ruleReason: "Due today" }),
    ];
    const next = carryWording([item("a"), item("b", { title: "Renamed" }), item("c")], previous);
    expect(next.map((i) => [i.reason, i.reasonSource])).toEqual([
      ["AI reason", "AI"],
      ["Due today", "RULE"],
      ["Due today", "RULE"],
    ]);
    // Carried twice: the rule's reason travels with the wording.
    expect(carryWording([item("a")], next)[0]!.reason).toBe("AI reason");
  });
});

describe("stored wording", () => {
  it("words the top items once, keeps it on re-rank, and the Board reports OK", async () => {
    await computeRanking(userId, today);
    expect(await wordRanking(userId, today)).toBe("OK");
    const board = await getBoard(userId, today);
    expect(board.aiStatus).toBe("OK");
    expect([...board.doNow, ...board.today].every((i) => i.reasonSource === "AI")).toBe(true);

    // A re-rank keeps the wording, so there is nothing new to word.
    await computeRanking(userId, today, new Date(Date.now() + 1_000));
    expect(await wordRanking(userId, today)).toBe("SKIPPED");
    expect(await prisma.aiUsage.count({ where: { userId, feature: "ranking_wording" } })).toBe(1);
  });

  it("keeps the rule wording when the AI fails, and the Board shows the AI as paused", async () => {
    setFakeResponder(() => {
      throw new AiError("AI_UNAVAILABLE");
    });
    await computeRanking(userId, today);
    expect(await wordRanking(userId, today)).toBe("FALLBACK");
    const stored = await prisma.dailyRanking.findFirstOrThrow({ where: { userId } });
    expect(
      (stored.items as Array<{ reasonSource: string }>).every((i) => i.reasonSource === "RULE"),
    ).toBe(true);
    expect((await getBoard(userId, today)).aiStatus).toBe("FALLBACK");
  });

  it("gives the AI the owner's approved lessons from reviews (F9), not pending ones", async () => {
    const memory = (content: string, status: "ACTIVE" | "PENDING") =>
      prisma.aiMemory.create({
        data: { userId, kind: "PREFERENCE", content, status, sourceType: "REVIEW" },
      });
    await memory("Starts the day with the hardest task", "ACTIVE");
    await memory("Avoids calls before ten", "PENDING");
    let prompt = "";
    setFakeResponder((req) => {
      prompt = req.messages.map((m) => m.content).join("\n");
      return fakeResult('{"items":[]}');
    });
    await computeRanking(userId, today);
    await wordRanking(userId, today);
    expect(prompt).toContain("Lessons from past weekly reviews");
    expect(prompt).toContain("Starts the day with the hardest task");
    expect(prompt).not.toContain("Avoids calls before ten");
  });
});

describe("morning job and brief", () => {
  it("ranks, words and writes the brief once per day; Plan your day shows it", async () => {
    const morning = new Date(`${today}T01:00:00Z`); // 6:30 AM IST
    await runTick(morning);
    const run = await prisma.jobRun.findFirstOrThrow({ where: { job: "morning", userId } });
    expect(run).toMatchObject({
      status: "SUCCEEDED",
      counts: expect.objectContaining({ aiWorded: 1, brief: 1 }),
    });
    const start = await getStart(userId, today, morning);
    expect(start.brief.summary).toBe(
      "A good day to make progress. Start with your top item first.",
    );
  });

  it("leaves the brief empty when the AI fails (the facts still show)", async () => {
    setFakeResponder((req) => {
      if (req.feature === "morning_brief") throw new AiError("AI_TIMEOUT");
      return fakeResult('{"items":[]}');
    });
    await runTick(new Date(`${today}T01:00:00Z`));
    const start = await getStart(userId, today);
    expect(start.brief.summary).toBeNull();
    expect(start.brief.overdueCount).toBe(0);
  });
});

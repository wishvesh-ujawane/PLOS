import { NextRequest, type NextResponse } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as taskComplete } from "@/app/api/tasks/[id]/complete/route";
import { DELETE as blockDelete, PATCH as blockPatch } from "@/app/api/planning/blocks/[id]/route";
import { POST as blockComplete } from "@/app/api/planning/blocks/[id]/complete/route";
import { POST as blocksPost } from "@/app/api/planning/days/[date]/blocks/route";
import { POST as dayFill } from "@/app/api/planning/days/[date]/fill/route";
import { POST as dayReplan } from "@/app/api/planning/days/[date]/replan/route";
import { POST as dayReset } from "@/app/api/planning/days/[date]/reset/route";
import { GET as startGet, POST as startPost } from "@/app/api/planning/days/[date]/start/route";
import { POST as proposalApply } from "@/app/api/planning/proposals/[proposalId]/apply/route";
import { GET as dayGet } from "@/app/api/planning/days/[date]/route";
import { POST as scheduleTask } from "@/app/api/planning/days/[date]/schedule-task/route";
import { PUT as workModePut } from "@/app/api/planning/days/[date]/work-mode/route";
import {
  DELETE as templateDelete,
  PATCH as templatePatch,
} from "@/app/api/planning/template-blocks/[id]/route";
import { POST as templatePost } from "@/app/api/planning/templates/[workMode]/blocks/route";
import { GET as templatesGet } from "@/app/api/planning/templates/route";
import { addDays, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { listApprovals } from "@/server/approvals/service";
import { createSession } from "@/server/auth/session";
import { runNudgeDetectors } from "@/server/nudges/service";
import { STARTER_TEMPLATES } from "@/server/planning/rules";
import { needsDayStart } from "@/server/planning/start";
import { fakeResult, setFakeResponder } from "@/server/ai/providers/fake";
import { AiError } from "@/server/ai/types";

/** IMPLEMENTATION-PLAN 7.2: templates, days, blocks and two-way completion (API §7.8). */
const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

// Tuesday (WFO by default) and Saturday.
const TUE = "2027-01-05";
const SAT = "2027-01-09";

let userId = "";
let otherId = "";
let token = "";
let otherToken = "";

async function call<T = unknown>(
  handler: Handler,
  opts: { method?: string; body?: unknown; params?: Record<string, string>; as?: "other" } = {},
) {
  const res = await handler(
    new NextRequest(`${ORIGIN}/api/x`, {
      method: opts.method ?? "GET",
      headers: {
        origin: ORIGIN,
        cookie: `plos_session=${opts.as === "other" ? otherToken : token}`,
        ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
    opts.params ? { params: Promise.resolve(opts.params) } : undefined,
  );
  return {
    status: res.status,
    json: (await res.json()) as {
      data: T;
      error?: { code: string; fields?: Record<string, string> };
    },
  };
}

interface Block {
  id: string;
  startMin: number;
  endMin: number;
  title: string;
  kind: string;
  movable: boolean;
  locked: boolean;
  done: boolean;
  source: string;
  taskId: string | null;
  overlapsWith: string[];
  containerId: string | null;
}
interface Day {
  date: string;
  workMode: string;
  edited: boolean;
  blocks: Block[];
  unscheduledTasks: Array<{ id: string }>;
}

const getDay = async (date: string, as?: "other") =>
  (await call<Day>(dayGet, { params: { date }, as })).json.data;
const addBlock = (date: string, body: Record<string, unknown>) =>
  call<Block>(blocksPost, { method: "POST", params: { date }, body });

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "plan@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  otherId = (await prisma.user.create({ data: { email: "plan2@example.test", passwordHash: "x" } }))
    .id;
  otherToken = (await createSession(otherId, "vitest")).token;
});

afterEach(() => setFakeResponder(null));

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("day from template (FR-PLN-01..03)", () => {
  it("creates the day once from the weekday's starter routine", async () => {
    const day = await getDay(TUE);
    expect(day.workMode).toBe("WFO");
    expect(day.edited).toBe(false);
    expect(day.blocks.map((b) => b.title)).toEqual(STARTER_TEMPLATES.WFO.map((t) => t.title));
    expect(day.blocks.every((b) => b.source === "TEMPLATE")).toBe(true);
    expect((await getDay(SAT)).workMode).toBe("SATURDAY");

    // Opening again, or in parallel, never copies twice.
    await Promise.all([getDay(TUE), getDay(TUE), getDay(TUE)]);
    expect(await prisma.timeBlock.count({ where: { userId, date: toDbDate(TUE) } })).toBe(
      STARTER_TEMPLATES.WFO.length,
    );
  });

  it("follows the weekday map, and template edits affect only days not yet created", async () => {
    await prisma.user.update({
      where: { id: userId },
      data: {
        workModeByWeekday: {
          "1": "WFO",
          "2": "WFH",
          "3": "WFO",
          "4": "WFO",
          "5": "WFO",
          "6": "SATURDAY",
          "7": "SUNDAY",
        },
      },
    });
    const before = await getDay(TUE);
    expect(before.workMode).toBe("WFH");

    const templates = (await call<Array<{ id: string; title: string }>>(templatesGet, {})).json
      .data;
    const deep = templates.find((t) => t.title === "Deep work")!;
    await call(templatePatch, {
      method: "PATCH",
      params: { id: deep.id },
      body: { title: "Build" },
    });
    await call(templatePost, {
      method: "POST",
      params: { workMode: "WFH" },
      body: { startMin: 1380, endMin: 1410, title: "Read", kind: "LEARNING" },
    });

    expect((await getDay(TUE)).blocks.map((b) => b.title)).toEqual(
      before.blocks.map((b) => b.title),
    );
    const next = await getDay("2027-01-12");
    expect(next.blocks.map((b) => b.title)).toContain("Build");
    expect(next.blocks.map((b) => b.title)).toContain("Read");
  });

  it("switches type only while unedited, and reset starts the day over", async () => {
    await getDay(TUE);
    const switched = await call<Day>(workModePut, {
      method: "PUT",
      params: { date: TUE },
      body: { workMode: "SUNDAY" },
    });
    expect(switched.json.data.workMode).toBe("SUNDAY");
    expect(switched.json.data.blocks.map((b) => b.title)).toEqual(
      STARTER_TEMPLATES.SUNDAY.map((t) => t.title),
    );

    await addBlock(TUE, { startMin: 1380, endMin: 1400, title: "Call", kind: "PERSONAL" });
    const blocked = await call(workModePut, {
      method: "PUT",
      params: { date: TUE },
      body: { workMode: "WFO" },
    });
    expect(blocked.status).toBe(409);

    const reset = await call<Day>(dayReset, { method: "POST", params: { date: TUE } });
    expect(reset.json.data.edited).toBe(false);
    expect(reset.json.data.workMode).toBe("SUNDAY");
    expect(reset.json.data.blocks.map((b) => b.title)).not.toContain("Call");
    expect(
      (await call(workModePut, { method: "PUT", params: { date: TUE }, body: { workMode: "WFO" } }))
        .status,
    ).toBe(200);
  });
});

describe("blocks (FR-PLN-04)", () => {
  it("adds, moves, flags overlaps and keeps locked blocks in place", async () => {
    await getDay(SAT);
    const created = await addBlock(SAT, {
      startMin: 1335,
      endMin: 1380,
      title: "Stretch",
      kind: "EXERCISE",
      locked: true,
      movable: true,
    });
    expect(created.status).toBe(201);
    expect(created.json.data).toMatchObject({ locked: true, movable: false, source: "MANUAL" });

    const moved = await call(blockPatch, {
      method: "PATCH",
      params: { id: created.json.data.id },
      body: { startMin: 1300, endMin: 1345 },
    });
    expect(moved.status).toBe(409);

    const clash = await addBlock(SAT, {
      startMin: 1230,
      endMin: 1260,
      title: "Movie",
      kind: "PERSONAL",
    });
    const day = await getDay(SAT);
    const freeTime = day.blocks.find((b) => b.title === "Free time")!;
    expect(day.blocks.find((b) => b.id === clash.json.data.id)!.overlapsWith).toEqual([
      freeTime.id,
    ]);
    expect(day.edited).toBe(true);

    const bad = await addBlock(SAT, { startMin: 600, endMin: 600, title: "x", kind: "FLEX" });
    expect(bad.status).toBe(422);
    expect(bad.json.error?.fields?.endMin).toBeTruthy();
    const late = await addBlock(SAT, { startMin: 1430, endMin: 1441, title: "x", kind: "FLEX" });
    expect(late.status).toBe(422);

    expect(
      (await call(blockDelete, { method: "DELETE", params: { id: clash.json.data.id } })).status,
    ).toBe(200);
    expect((await getDay(SAT)).blocks.some((b) => b.title === "Movie")).toBe(false);
  });

  it("enforces the range and lock CHECKs in the database", async () => {
    const base = { userId, date: toDbDate(TUE), title: "x", kind: "FLEX" as const };
    await expect(
      prisma.timeBlock.create({ data: { ...base, startMin: 600, endMin: 590 } }),
    ).rejects.toThrow(/time_blocks_range_check/);
    await expect(
      prisma.timeBlock.create({
        data: { ...base, startMin: 600, endMin: 660, locked: true, movable: true },
      }),
    ).rejects.toThrow(/time_blocks_lock_check/);
    await expect(
      prisma.templateBlock.create({
        data: { userId, workMode: "WFH", startMin: 0, endMin: 1441, title: "x", kind: "FLEX" },
      }),
    ).rejects.toThrow(/template_blocks_range_check/);
  });
});

describe("scheduling tasks (FR-PLN-05)", () => {
  it("puts a task inside a focus block and completes both together", async () => {
    const task = await prisma.task.create({
      data: { userId, title: "Write the brief", plannedFor: toDbDate(TUE) },
    });
    expect((await getDay(TUE)).unscheduledTasks.map((t) => t.id)).toEqual([task.id]);

    const res = await call<Block>(scheduleTask, {
      method: "POST",
      params: { date: TUE },
      body: { taskId: task.id, startMin: 540, endMin: 570 },
    });
    expect(res.status).toBe(201);
    const office = (await getDay(TUE)).blocks.find((b) => b.title === "Office focus")!;
    expect(res.json.data).toMatchObject({
      title: "Write the brief",
      kind: "DEEP_WORK",
      taskId: task.id,
      containerId: office.id,
      overlapsWith: [],
    });
    const day = await getDay(TUE);
    expect(day.unscheduledTasks).toEqual([]);
    expect(day.blocks.find((b) => b.id === office.id)!.overlapsWith).toEqual([]);

    // Block done → task done; reopening the block reopens the task.
    await call(blockComplete, { method: "POST", params: { id: res.json.data.id } });
    expect(
      (await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).completedAt,
    ).not.toBeNull();
    await call(blockPatch, {
      method: "PATCH",
      params: { id: res.json.data.id },
      body: { done: false },
    });
    expect(
      (await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).completedAt,
    ).toBeNull();

    // Task done → block done.
    await call(taskComplete, { method: "POST", params: { id: task.id } });
    expect(
      (await prisma.timeBlock.findUniqueOrThrow({ where: { id: res.json.data.id } })).doneAt,
    ).not.toBeNull();

    const again = await call(scheduleTask, {
      method: "POST",
      params: { date: TUE },
      body: { taskId: task.id, startMin: 600, endMin: 630 },
    });
    expect(again.status).toBe(422);
  });
});

describe("block and task together (FR-PLN-05)", () => {
  it("finishes neither when the task can't be completed", async () => {
    // Its next weekly date is past the year 9999, so working it out fails.
    const task = await prisma.task.create({
      data: { userId, title: "Write", dueDate: toDbDate("9999-12-31"), repeatRule: "WEEKLY" },
    });
    const block = await call<Block>(scheduleTask, {
      method: "POST",
      params: { date: TUE },
      body: { taskId: task.id, startMin: 540, endMin: 570 },
    });
    const res = await call(blockComplete, {
      method: "POST",
      params: { id: block.json.data.id },
    });
    expect(res.status).toBe(500);
    const after = await prisma.timeBlock.findUniqueOrThrow({
      where: { id: block.json.data.id },
      include: { task: true },
    });
    expect([after.doneAt, after.task?.completedAt]).toEqual([null, null]);
  });
});

describe("ownership", () => {
  it("hides other users' days, blocks, templates, tasks and links", async () => {
    const day = await getDay(TUE);
    const block = day.blocks[0]!;
    const params = { id: block.id };
    expect((await getDay(TUE, "other")).blocks.some((b) => b.id === block.id)).toBe(false);
    expect(
      (await call(blockPatch, { method: "PATCH", params, body: { title: "x" }, as: "other" }))
        .status,
    ).toBe(404);
    expect((await call(blockDelete, { method: "DELETE", params, as: "other" })).status).toBe(404);
    expect((await call(blockComplete, { method: "POST", params, as: "other" })).status).toBe(404);

    const template = (await call<Array<{ id: string }>>(templatesGet, {})).json.data[0]!;
    expect(
      (
        await call(templatePatch, {
          method: "PATCH",
          params: { id: template.id },
          body: { title: "x" },
          as: "other",
        })
      ).status,
    ).toBe(404);
    expect(
      (await call(templateDelete, { method: "DELETE", params: { id: template.id }, as: "other" }))
        .status,
    ).toBe(404);

    const task = await prisma.task.create({ data: { userId, title: "Mine" } });
    expect(
      (
        await call(scheduleTask, {
          method: "POST",
          params: { date: TUE },
          body: { taskId: task.id, startMin: 600, endMin: 630 },
          as: "other",
        })
      ).status,
    ).toBe(404);
    const habit = await prisma.habit.create({ data: { userId, title: "Run" } });
    const linked = await call(blocksPost, {
      method: "POST",
      params: { date: TUE },
      body: { startMin: 600, endMin: 630, title: "x", kind: "FLEX", habitId: habit.id },
      as: "other",
    });
    expect(linked.status).toBe(404);
  });
});

interface Proposal {
  proposalId: string | null;
  changes: Array<{
    type: "place" | "move";
    changeId: string;
    taskId: string;
    blockId: string | null;
    startMin: number;
    endMin: number;
    containerId: string | null;
    before: { startMin: number; endMin: number } | null;
  }>;
  unplaced: string[];
  aiStatus: string;
}

describe("fill, re-plan and apply (FR-PLN-06)", () => {
  const plannedTask = (title: string, estimateMin: number | null, priority: "P1" | "P3" = "P3") =>
    prisma.task.create({
      data: { userId, title, estimateMin, priority, plannedFor: toDbDate(SAT) },
    });
  const fill = (body: Record<string, unknown> = {}, as?: "other") =>
    call<Proposal>(dayFill, { method: "POST", params: { date: SAT }, body, as });
  const replan = () =>
    call<Proposal>(dayReplan, { method: "POST", params: { date: SAT }, body: { scope: "DAY" } });
  const apply = (proposalId: string, changeIds: string[], as?: "other") =>
    call<Day & { skipped: string[] }>(proposalApply, {
      method: "POST",
      params: { proposalId },
      body: { changeIds },
      as,
    });

  it("places Today tasks in focus time and gaps, and applies only the ticked changes", async () => {
    const a = await plannedTask("Plan trip", 60, "P1");
    const b = await plannedTask("Pay bills", null);
    const res = await fill();
    expect(res.status).toBe(200);
    const p = res.json.data;
    expect(p.aiStatus).toBe("RULES");
    // Saturday: 9:30–10:00 gap first (30 min), then the 11:00–13:00 learning block.
    expect(p.changes.map((c) => [c.taskId, c.startMin, c.endMin])).toEqual([
      [a.id, 660, 720],
      [b.id, 570, 575],
    ]);
    const learning = (await getDay(SAT)).blocks.find((x) => x.title === "Learning block")!;
    expect(p.changes[0]!.containerId).toBe(learning.id);
    expect(p.changes[1]!.containerId).toBeNull();

    // Planning proposals stay out of the Approvals inbox, and nothing changed yet.
    expect((await listApprovals(userId, {})).total).toBe(0);
    expect(await prisma.timeBlock.count({ where: { userId, taskId: { not: null } } })).toBe(0);

    const applied = await apply(p.proposalId!, [p.changes[0]!.changeId]);
    expect(applied.status).toBe(200);
    expect(applied.json.data.skipped).toEqual([]);
    const placed = applied.json.data.blocks.filter((x) => x.taskId);
    expect(placed.map((x) => [x.taskId, x.source, x.containerId])).toEqual([
      [a.id, "AI", learning.id],
    ]);
    expect(applied.json.data.unscheduledTasks.map((t) => t.id)).toEqual([b.id]);
    expect((await prisma.aiAction.findUniqueOrThrow({ where: { id: p.proposalId! } })).status).toBe(
      "APPROVED",
    );
    expect((await apply(p.proposalId!, [p.changes[1]!.changeId])).status).toBe(409);

    // The same selection again (its answer got lost) succeeds and places nothing twice.
    const again = await apply(p.proposalId!, [p.changes[0]!.changeId]);
    expect(again.status).toBe(200);
    expect(again.json.data.skipped).toEqual([]);
    expect(again.json.data.blocks.filter((x) => x.taskId)).toHaveLength(1);
  });

  it("skips changes that went stale and rejects an empty selection", async () => {
    const a = await plannedTask("Call bank", 30);
    const first = (await fill()).json.data;
    await call(scheduleTask, {
      method: "POST",
      params: { date: SAT },
      body: { taskId: a.id, startMin: 1260, endMin: 1290 },
    });
    // Filling again leaves the scheduled task out.
    expect((await fill()).json.data.changes).toEqual([]);
    const res = await apply(first.proposalId!, [first.changes[0]!.changeId]);
    expect(res.json.data.skipped).toEqual([first.changes[0]!.changeId]);
    const retry = await apply(first.proposalId!, [first.changes[0]!.changeId]);
    expect(retry.json.data.skipped).toEqual([first.changes[0]!.changeId]);

    const b = await plannedTask("Water plants", 10);
    const second = (await fill()).json.data;
    expect(second.changes.map((c) => c.taskId)).toEqual([b.id]);
    await apply(second.proposalId!, []);
    expect(
      (await prisma.aiAction.findUniqueOrThrow({ where: { id: second.proposalId! } })).status,
    ).toBe("REJECTED");
    expect(await prisma.timeBlock.count({ where: { userId, taskId: b.id } })).toBe(0);
  });

  it("takes chosen tasks with their minutes, and lists what doesn't fit", async () => {
    const big = await plannedTask("Big", null);
    const small = await plannedTask("Small", 120);
    const res = await fill({
      tasks: [
        { taskId: small.id, minutes: 10 },
        { taskId: big.id, minutes: 600 },
      ],
    });
    expect(res.json.data.changes.map((c) => [c.taskId, c.endMin - c.startMin])).toEqual([
      [small.id, 10],
    ]);
    expect(res.json.data.unplaced).toEqual([big.id]);
    expect((await fill({ tasks: [{ taskId: small.id }] }, "other")).status).toBe(404);
  });

  it("re-plan needs overlaps resolved; the AI proposes, rules step in when it's down", async () => {
    await getDay(SAT);
    const clash = await addBlock(SAT, {
      startMin: 1230,
      endMin: 1260,
      title: "Movie",
      kind: "PERSONAL",
    });
    expect((await replan()).status).toBe(409);
    await call(blockDelete, { method: "DELETE", params: { id: clash.json.data.id } });
    await plannedTask("Read", 30);
    const ok = await replan();
    expect(ok.status).toBe(200);
    expect(ok.json.data.aiStatus).toBe("OK");
    expect(ok.json.data.changes).toEqual([expect.objectContaining({ type: "place" })]);

    setFakeResponder(() => {
      throw new AiError("AI_TIMEOUT");
    });
    const down = await replan();
    expect(down.json.data.aiStatus).toBe("FALLBACK");
    expect(down.json.data.changes).toHaveLength(1);
  });

  it("applies an AI move only while the block is still where it was", async () => {
    const day = await getDay(SAT);
    const brunch = day.blocks.find((b) => b.title === "Brunch")!;
    const move = {
      type: "move",
      blockId: brunch.id,
      start: "09:30",
      end: "10:30",
      reason: "Earlier is calmer",
    };
    setFakeResponder(() => fakeResult(JSON.stringify({ changes: [move] })));
    const first = (await replan()).json.data;
    expect(first.changes).toEqual([
      expect.objectContaining({
        type: "move",
        blockId: brunch.id,
        startMin: 570,
        before: expect.objectContaining({ startMin: 600 }),
      }),
    ]);
    expect(
      (await apply(first.proposalId!, [first.changes[0]!.changeId])).json.data.skipped,
    ).toEqual([]);
    const moved = (await getDay(SAT)).blocks.find((b) => b.id === brunch.id)!;
    expect([moved.startMin, moved.endMin]).toEqual([570, 630]);

    // Proposed again (to 1 PM), then the owner moves it first: the stale move is skipped.
    setFakeResponder(() =>
      fakeResult(JSON.stringify({ changes: [{ ...move, start: "13:00", end: "14:00" }] })),
    );
    const second = (await replan()).json.data;
    await call(blockPatch, {
      method: "PATCH",
      params: { id: brunch.id },
      body: { startMin: 575, endMin: 635 },
    });
    const result = await apply(second.proposalId!, [second.changes[0]!.changeId]);
    expect(result.json.data.skipped).toEqual([second.changes[0]!.changeId]);
  });

  it("proposes nothing for a past day and hides proposals from other users", async () => {
    const past = await call<Proposal>(dayFill, {
      method: "POST",
      params: { date: "2020-01-04" },
      body: {},
    });
    expect(past.json.data.proposalId).toBeNull();

    await plannedTask("Mine", 15);
    const p = (await fill()).json.data;
    expect((await apply(p.proposalId!, [p.changes[0]!.changeId], "other")).status).toBe(404);
  });
});

describe("routine (FR-PLN-02, Settings → Profile & routine)", () => {
  interface Template {
    id: string;
    workMode: string;
    startMin: number;
    endMin: number;
    title: string;
    movable: boolean;
    locked: boolean;
  }
  const list = async (workMode: string) =>
    (await call<Template[]>(templatesGet, {})).json.data.filter((t) => t.workMode === workMode);

  it("seeds the starter routine once, edits blocks, and keeps opened days unchanged", async () => {
    expect((await list("SUNDAY")).map((t) => t.title)).toEqual(
      STARTER_TEMPLATES.SUNDAY.map((t) => t.title),
    );
    expect(await prisma.templateBlock.count({ where: { userId } })).toBe(
      Object.values(STARTER_TEMPLATES).flat().length,
    );

    const created = await call<Template>(templatePost, {
      method: "POST",
      params: { workMode: "SUNDAY" },
      body: {
        startMin: 1290,
        endMin: 1320,
        title: "Journal",
        kind: "RITUAL",
        locked: true,
        movable: true,
      },
    });
    expect(created.status).toBe(201);
    expect(created.json.data).toMatchObject({ workMode: "SUNDAY", locked: true, movable: false });

    const bad = await call(templatePost, {
      method: "POST",
      params: { workMode: "SUNDAY" },
      body: { startMin: 1320, endMin: 1290, title: "x", kind: "RITUAL" },
    });
    expect(bad.status).toBe(422);
    expect(
      (
        await call(templatePost, {
          method: "POST",
          params: { workMode: "HOLIDAY" },
          body: { startMin: 60, endMin: 90, title: "x", kind: "RITUAL" },
        })
      ).status,
    ).toBe(422);

    const sunday = "2027-01-10";
    const opened = await getDay(sunday);
    expect(opened.blocks.map((b) => b.title)).toContain("Journal");
    await call(templateDelete, { method: "DELETE", params: { id: created.json.data.id } });
    expect((await getDay(sunday)).blocks.map((b) => b.title)).toContain("Journal");
    expect((await list("SUNDAY")).map((t) => t.title)).not.toContain("Journal");
  });
});

describe("Plan your day (FR-PLN-10)", () => {
  interface Start {
    started: boolean;
    skipped: boolean;
    workMode: string;
    brief: {
      firstFixed: { title: string; startMin: number } | null;
      overdueCount: number;
      habitsDue: number;
      keyDatesToday: string[];
      nudges: Array<{ title: string }>;
    };
    oneThing: string | null;
    oneThingSuggestion: string | null;
    candidates: Array<{ id: string; title: string }>;
  }
  const getStart = async (date: string) =>
    (await call<Start>(startGet, { params: { date } })).json.data;

  it("briefs the day and lists Today's unscheduled tasks, top task first", async () => {
    await prisma.user.update({ where: { id: userId }, data: { firstName: "Asha" } });
    await prisma.task.create({
      data: { userId, title: "Late report", priority: "P1", dueDate: toDbDate(addDays(TUE, -2)) },
    });
    const planned = await prisma.task.create({
      data: { userId, title: "Gym bag", plannedFor: toDbDate(TUE) },
    });
    await prisma.keyDate.create({
      data: { userId, title: "Anniversary", date: toDbDate("2020-01-05"), repeatsYearly: true },
    });
    const s = await getStart(TUE);
    expect(s).toMatchObject({ started: false, skipped: false, workMode: "WFO" });
    expect(s.brief).toMatchObject({
      overdueCount: 1,
      keyDatesToday: ["Anniversary"],
      firstFixed: { title: "Morning ritual", startMin: 360 },
    });
    expect(s.oneThingSuggestion).toBe("Late report");
    expect(s.candidates.map((t) => t.title)).toEqual(["Late report", "Gym bag"]);

    await call(scheduleTask, {
      method: "POST",
      params: { date: TUE },
      body: { taskId: planned.id, startMin: 540, endMin: 570 },
    });
    expect((await getStart(TUE)).candidates.map((t) => t.title)).toEqual(["Late report"]);
  });

  it("finishing saves the One Thing once; skipping is recorded; the nudge clears", async () => {
    const today = todayIst();
    expect(await needsDayStart(userId)).toBe(true);
    await runNudgeDetectors(userId);
    const open = () =>
      prisma.nudge.count({
        where: { userId, kind: "empty_plan", dismissedAt: null, expiresAt: { gt: new Date() } },
      });
    expect(await open()).toBe(1);

    const done = await call<{ started: boolean; skipped: boolean }>(startPost, {
      method: "POST",
      params: { date: today },
      body: { oneThing: "Ship the planner" },
    });
    expect(done.json.data).toEqual({ started: true, skipped: false });
    expect(await needsDayStart(userId)).toBe(false);
    const first = await prisma.dailyEntry.findUniqueOrThrow({
      where: { userId_date: { userId, date: toDbDate(today) } },
    });
    expect(first.oneThing).toBe("Ship the planner");

    // A second finish changes the One Thing but not the start time.
    await call(startPost, { method: "POST", params: { date: today }, body: { oneThing: "Rest" } });
    const second = await prisma.dailyEntry.findUniqueOrThrow({ where: { id: first.id } });
    expect(second.dayStartedAt).toEqual(first.dayStartedAt);
    expect(second.oneThing).toBe("Rest");

    await runNudgeDetectors(userId);
    expect(await open()).toBe(0);

    const skip = await call<{ skipped: boolean }>(startPost, {
      method: "POST",
      params: { date: TUE },
      body: { skip: true },
    });
    expect(skip.json.data.skipped).toBe(true);
    expect((await getStart(TUE)).started).toBe(true);
    expect((await call(startGet, { params: { date: TUE }, as: "other" })).json.data).toMatchObject({
      started: false,
    });
  });
});

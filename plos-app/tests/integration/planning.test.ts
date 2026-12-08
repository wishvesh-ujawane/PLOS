import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as taskComplete } from "@/app/api/tasks/[id]/complete/route";
import { DELETE as blockDelete, PATCH as blockPatch } from "@/app/api/planning/blocks/[id]/route";
import { POST as blockComplete } from "@/app/api/planning/blocks/[id]/complete/route";
import { POST as blocksPost } from "@/app/api/planning/days/[date]/blocks/route";
import { POST as dayReset } from "@/app/api/planning/days/[date]/reset/route";
import { GET as dayGet } from "@/app/api/planning/days/[date]/route";
import { POST as scheduleTask } from "@/app/api/planning/days/[date]/schedule-task/route";
import { PUT as workModePut } from "@/app/api/planning/days/[date]/work-mode/route";
import {
  DELETE as templateDelete,
  PATCH as templatePatch,
} from "@/app/api/planning/template-blocks/[id]/route";
import { POST as templatePost } from "@/app/api/planning/templates/[workMode]/blocks/route";
import { GET as templatesGet } from "@/app/api/planning/templates/route";
import { toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import { STARTER_TEMPLATES } from "@/server/planning/rules";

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

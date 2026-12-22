import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DELETE as feedbackDelete } from "@/app/api/ranking/feedback/[id]/route";
import { POST as feedbackPost } from "@/app/api/ranking/feedback/route";
import { DELETE as subtaskDelete, PATCH as subtaskPatch } from "@/app/api/subtasks/[id]/route";
import { POST as completeRoute } from "@/app/api/tasks/[id]/complete/route";
import {
  DELETE as taskDelete,
  GET as taskGet,
  PATCH as taskPatch,
} from "@/app/api/tasks/[id]/route";
import { POST as subtasksPost } from "@/app/api/tasks/[id]/subtasks/route";
import { POST as uncompleteRoute } from "@/app/api/tasks/[id]/uncomplete/route";
import { POST as reorderRoute } from "@/app/api/tasks/reorder/route";
import { GET as tasksGet, POST as tasksPost } from "@/app/api/tasks/route";
import { addDays, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { proposeAction, undoAction } from "@/server/approvals/service";
import { createSession } from "@/server/auth/session";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { completeTask } from "@/server/tasks/service";

/** IMPLEMENTATION-PLAN 6.1: tasks, subtasks and ranking feedback (API §7.5). */
const ORIGIN = "http://localhost:3000";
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
  opts: { method?: string; body?: unknown; params?: Record<string, string>; as?: "other" } = {},
) {
  const res = await handler(
    new NextRequest(`${ORIGIN}${path}`, {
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
      meta?: { nextCursor: string | null };
      error?: { code: string; fields?: Record<string, string> };
    },
  };
}

interface Task {
  id: string;
  title: string;
  dueDate: string | null;
  plannedFor: string | null;
  completedAt: string | null;
  isOverdue: boolean;
  source: string;
  aiBadge: { actionId: string; undoUntil: string } | null;
  subtaskCounts: { done: number; total: number };
  repeatRule: string;
}

const add = async (body: Record<string, unknown>) => {
  const res = await call<Task>(tasksPost, "/api/tasks", { method: "POST", body });
  expect(res.status).toBe(201);
  return res.json.data;
};
const view = async (v: string, extra = "") =>
  (await call<Task[]>(tasksGet, `/api/tasks?view=${v}${extra}`)).json.data.map((t) => t.title);

beforeEach(async () => {
  await prisma.user.deleteMany();
  const user = await prisma.user.create({
    data: { email: "tasks@example.test", passwordHash: "x" },
  });
  userId = user.id;
  token = (await createSession(userId, "vitest")).token;
  const other = await prisma.user.create({
    data: { email: "tasks2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("task views", () => {
  it("splits tasks into Today, Week, Overdue, Inbox, All and Done (IST days)", async () => {
    await add({ title: "overdue", dueDate: addDays(today, -2) });
    await add({ title: "due today", dueDate: today });
    await add({ title: "planned today", plannedFor: today });
    await add({ title: "stale plan", plannedFor: addDays(today, -1) });
    await add({ title: "in 3 days", dueDate: addDays(today, 3) });
    await add({ title: "in 10 days", dueDate: addDays(today, 10) });
    await add({ title: "inbox" });
    const done = await add({ title: "done", dueDate: today });
    await call(completeRoute, `/api/tasks/${done.id}/complete`, {
      method: "POST",
      params: { id: done.id },
    });

    expect(await view("TODAY")).toEqual(["overdue", "due today", "planned today"]);
    expect(await view("WEEK")).toEqual(["due today", "in 3 days", "planned today"]);
    expect(await view("OVERDUE")).toEqual(["overdue"]);
    expect((await view("INBOX")).sort()).toEqual(["inbox", "stale plan"]);
    expect(await view("ALL")).toHaveLength(7);
    expect(await view("DONE")).toEqual(["done"]);

    const [overdue] = (await call<Task[]>(tasksGet, "/api/tasks?view=OVERDUE")).json.data;
    expect(overdue.isOverdue).toBe(true);
  });

  it("paginates with an opaque cursor", async () => {
    for (let i = 0; i < 5; i++) await add({ title: `t${i}` });
    const first = await call<Task[]>(tasksGet, "/api/tasks?view=ALL&limit=2");
    expect(first.json.data).toHaveLength(2);
    const second = await call<Task[]>(
      tasksGet,
      `/api/tasks?view=ALL&limit=2&cursor=${first.json.meta!.nextCursor}`,
    );
    const third = await call<Task[]>(
      tasksGet,
      `/api/tasks?view=ALL&limit=2&cursor=${second.json.meta!.nextCursor}`,
    );
    expect(third.json.meta!.nextCursor).toBeNull();
    const ids = [...first.json.data, ...second.json.data, ...third.json.data].map((t) => t.id);
    expect(new Set(ids).size).toBe(5);
  });

  it("filters by pillar and source and rejects unknown parameters", async () => {
    await ensureDefaultPillars(prisma, userId);
    const health = await prisma.pillar.findFirstOrThrow({ where: { userId, key: "HEALTH" } });
    await add({ title: "run", pillarId: health.id });
    await add({ title: "other" });
    expect(await view("ALL", `&pillarId=${health.id}`)).toEqual(["run"]);
    expect(await view("ALL", "&source=AI")).toEqual([]);
    expect((await call(tasksGet, "/api/tasks?view=ALL&priority=P1")).status).toBe(422);
  });
});

describe("create, edit, delete", () => {
  it("validates input", async () => {
    const res = await call(tasksPost, "/api/tasks", {
      method: "POST",
      body: { title: " ", dueDate: "2026-02-30", estimateMin: 0 },
    });
    expect(res.status).toBe(422);
    expect(Object.keys(res.json.error!.fields!).sort()).toEqual([
      "dueDate",
      "estimateMin",
      "title",
    ]);
  });

  it("checks linked ids belong to the owner", async () => {
    const theirs = await prisma.user.findFirstOrThrow({ where: { email: "tasks2@example.test" } });
    const project = await prisma.project.create({
      data: { userId: theirs.id, title: "Theirs", type: "PERSONAL" },
    });
    const res = await call(tasksPost, "/api/tasks", {
      method: "POST",
      body: { title: "x", projectId: project.id },
    });
    expect(res.status).toBe(404);
  });

  it("another user's task is 404 for read, edit, complete and delete", async () => {
    const task = await add({ title: "mine" });
    const params = { id: task.id };
    expect((await call(taskGet, `/api/tasks/${task.id}`, { params, as: "other" })).status).toBe(
      404,
    );
    expect(
      (
        await call(taskPatch, `/api/tasks/${task.id}`, {
          method: "PATCH",
          body: { title: "x" },
          params,
          as: "other",
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(completeRoute, `/api/tasks/${task.id}/complete`, {
          method: "POST",
          params,
          as: "other",
        })
      ).status,
    ).toBe(404);
    expect(
      (await call(taskDelete, `/api/tasks/${task.id}`, { method: "DELETE", params, as: "other" }))
        .status,
    ).toBe(404);
    expect(
      (
        await call(reorderRoute, "/api/tasks/reorder", {
          method: "POST",
          body: { ids: [task.id] },
          as: "other",
        })
      ).status,
    ).toBe(404);
    expect(
      (await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).completedAt,
    ).toBeNull();
  });

  it("edits, reorders and deletes", async () => {
    const a = await add({ title: "a" });
    const b = await add({ title: "b" });
    const edited = await call<Task>(taskPatch, `/api/tasks/${a.id}`, {
      method: "PATCH",
      body: { title: "a2", plannedFor: today, notes: "" },
      params: { id: a.id },
    });
    expect(edited.json.data).toMatchObject({ title: "a2", plannedFor: today });
    await call(reorderRoute, "/api/tasks/reorder", { method: "POST", body: { ids: [b.id, a.id] } });
    expect(await view("ALL")).toEqual(["b", "a2"]);
    expect(
      (await call(taskDelete, `/api/tasks/${a.id}`, { method: "DELETE", params: { id: a.id } }))
        .status,
    ).toBe(200);
    expect(await view("ALL")).toEqual(["b"]);
  });
});

describe("complete", () => {
  it("is repeat-safe, completes linked time blocks and can be undone", async () => {
    const task = await add({ title: "write", dueDate: today });
    await prisma.timeBlock.create({
      data: {
        userId,
        taskId: task.id,
        date: toDbDate(today),
        startMin: 540,
        endMin: 600,
        title: "write",
        kind: "DEEP_WORK",
      },
    });
    const params = { id: task.id };
    const first = await call<{ task: Task; nextTask: Task | null }>(completeRoute, "/x", {
      method: "POST",
      params,
    });
    expect(first.json.data.task.completedAt).not.toBeNull();
    expect(first.json.data.nextTask).toBeNull();
    const again = await call<{ task: Task }>(completeRoute, "/x", { method: "POST", params });
    expect(again.json.data.task.completedAt).toBe(first.json.data.task.completedAt);
    const block = () => prisma.timeBlock.findFirstOrThrow({ where: { taskId: task.id } });
    expect((await block()).doneAt).not.toBeNull();

    const undone = await call<Task>(uncompleteRoute, "/x", { method: "POST", params });
    expect(undone.json.data.completedAt).toBeNull();
    expect((await block()).doneAt).toBeNull();
  });

  it("creates the next repeat once, with its subtasks reset", async () => {
    const task = await add({ title: "water plants", dueDate: today, repeatRule: "WEEKLY" });
    await call(subtasksPost, "/x", {
      method: "POST",
      body: { title: "balcony", completed: true },
      params: { id: task.id },
    });
    const res = await call<{ nextTask: Task }>(completeRoute, "/x", {
      method: "POST",
      params: { id: task.id },
    });
    expect(res.json.data.nextTask).toMatchObject({
      title: "water plants",
      dueDate: addDays(today, 7),
      repeatRule: "WEEKLY",
      completedAt: null,
      subtaskCounts: { done: 0, total: 1 },
    });

    await call(uncompleteRoute, "/x", { method: "POST", params: { id: task.id } });
    const second = await call<{ nextTask: Task | null }>(completeRoute, "/x", {
      method: "POST",
      params: { id: task.id },
    });
    expect(second.json.data.nextTask).toBeNull();
    expect(await prisma.task.count({ where: { userId, title: "water plants" } })).toBe(2);
  });

  it("a monthly task on the 31st comes back to the 31st after a short month (D-34)", async () => {
    const first = await add({ title: "rent", dueDate: "2027-01-31", repeatRule: "MONTHLY" });
    const complete = async (id: string, now: string) => {
      const { nextTask } = await completeTask(userId, id, new Date(`${now}T06:00:00Z`));
      return nextTask!;
    };
    const february = await complete(first.id, "2027-01-31");
    expect(february.dueDate).toBe("2027-02-28");
    // Saving the form again, dates unchanged, keeps the 31st.
    await call(taskPatch, "/x", {
      method: "PATCH",
      body: { title: "rent", dueDate: "2027-02-28", repeatRule: "MONTHLY", notes: "Paid by UPI" },
      params: { id: february.id },
    });
    const march = await complete(february.id, "2027-02-28");
    expect(march.dueDate).toBe("2027-03-31");
    // A new due date is a new day.
    await call(taskPatch, "/x", {
      method: "PATCH",
      body: { dueDate: "2027-03-05" },
      params: { id: march.id },
    });
    expect((await complete(march.id, "2027-03-05")).dueDate).toBe("2027-04-05");
  });

  it("parallel completes create one repeat", async () => {
    const task = await add({ title: "daily", dueDate: today, repeatRule: "DAILY" });
    const params = { id: task.id };
    await Promise.all([
      call(completeRoute, "/x", { method: "POST", params }),
      call(completeRoute, "/x", { method: "POST", params }),
    ]);
    expect(await prisma.task.count({ where: { userId, title: "daily" } })).toBe(2);
  });
});

describe("subtasks", () => {
  it("adds, completes, deletes and counts; another user's subtask is 404", async () => {
    const task = await add({ title: "trip" });
    const created = await call<{ id: string }>(subtasksPost, "/x", {
      method: "POST",
      body: { title: "tickets" },
      params: { id: task.id },
    });
    expect(created.status).toBe(201);
    const id = created.json.data.id;
    await call(subtaskPatch, "/x", { method: "PATCH", body: { completed: true }, params: { id } });
    const detail = await call<{
      subtasks: Array<{ completedAt: string | null }>;
      subtaskCounts: object;
    }>(taskGet, "/x", { params: { id: task.id } });
    expect(detail.json.data.subtaskCounts).toEqual({ done: 1, total: 1 });
    expect(
      (await call(subtaskDelete, "/x", { method: "DELETE", params: { id }, as: "other" })).status,
    ).toBe(404);
    expect((await call(subtaskDelete, "/x", { method: "DELETE", params: { id } })).status).toBe(
      200,
    );
  });
});

describe("AI-created tasks", () => {
  it("carry the AI badge during the undo window, and undo removes them", async () => {
    const action = await proposeAction(userId, {
      type: "task.create",
      payload: { title: "Draft the newsletter", today: true },
      reason: "Mentioned in chat",
      sourceType: "CHAT_MESSAGE",
    });
    const [task] = (await call<Task[]>(tasksGet, "/api/tasks?view=TODAY")).json.data;
    expect(task).toMatchObject({
      title: "Draft the newsletter",
      source: "AI",
      plannedFor: today,
      aiBadge: { actionId: action!.id },
    });
    await undoAction(userId, action!.id);
    expect(await prisma.task.count({ where: { userId } })).toBe(0);
  });

  it("the badge disappears after the undo window", async () => {
    const action = await proposeAction(userId, {
      type: "task.create",
      payload: { title: "Plan the week" },
      sourceType: "CHAT_MESSAGE",
    });
    await prisma.task.updateMany({
      where: { userId },
      data: { undoUntil: new Date(Date.now() - 1000) },
    });
    const [task] = (await call<Task[]>(tasksGet, "/api/tasks?view=INBOX")).json.data;
    expect(task).toMatchObject({ source: "AI", aiBadge: null });
    expect(action).not.toBeNull();
  });

  it("the database refuses an undo window without an AI action", async () => {
    await expect(
      prisma.task.create({ data: { userId, title: "x", undoUntil: new Date() } }),
    ).rejects.toThrow();
  });
});

describe("ranking feedback", () => {
  it("snoozes until a chosen day, marks not relevant for 14 days, and can be undone", async () => {
    const snooze = await call<{ id: string }>(feedbackPost, "/x", {
      method: "POST",
      body: { candidateKey: "task:1", kind: "SNOOZE", untilDate: addDays(today, 3) },
    });
    expect(snooze.status).toBe(201);
    const notRelevant = await call<{ id: string }>(feedbackPost, "/x", {
      method: "POST",
      body: { candidateKey: "task:2", kind: "NOT_RELEVANT" },
    });
    const row = await prisma.rankingFeedback.findUniqueOrThrow({
      where: { id: notRelevant.json.data.id },
    });
    expect(row.untilDate).toEqual(toDbDate(addDays(today, 14)));

    const bad = await call(feedbackPost, "/x", {
      method: "POST",
      body: { candidateKey: "task:3", kind: "SNOOZE" },
    });
    expect(bad.status).toBe(422);
    const past = await call(feedbackPost, "/x", {
      method: "POST",
      body: { candidateKey: "task:3", kind: "SNOOZE", untilDate: today },
    });
    expect(past.status).toBe(422);

    const id = snooze.json.data.id;
    expect(
      (await call(feedbackDelete, "/x", { method: "DELETE", params: { id }, as: "other" })).status,
    ).toBe(404);
    expect((await call(feedbackDelete, "/x", { method: "DELETE", params: { id } })).status).toBe(
      200,
    );
  });
});

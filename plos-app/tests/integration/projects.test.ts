import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  DELETE as projectDelete,
  GET as projectGet,
  PATCH as projectPatch,
} from "@/app/api/projects/[id]/route";
import { GET as projectsGet, POST as projectsPost } from "@/app/api/projects/route";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import { runNudgeDetectors } from "@/server/nudges/service";

/** IMPLEMENTATION-PLAN 6.2: projects (API §7.6, PRD FR-PRJ-01..02). */
const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let token = "";
let otherToken = "";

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
      meta?: { focusCount: number };
      error?: { code: string; fields?: Record<string, string> };
    },
  };
}

interface Project {
  id: string;
  title: string;
  stage: string;
  type: string;
  milestones: string[];
  taskCounts: { open: number; done: number };
}

const add = async (body: Record<string, unknown>) => {
  const res = await call<Project>(projectsPost, "/api/projects", { method: "POST", body });
  expect(res.status).toBe(201);
  return res.json.data;
};

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "proj@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  const other = await prisma.user.create({
    data: { email: "proj2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("projects", () => {
  it("lists Focus now first, then by stage, with the focus count and task counts", async () => {
    await add({ title: "Idea A" });
    const live = await add({ title: "Live B", stage: "LIVE" });
    await add({ title: "Focus C", stage: "FOCUS", type: "OFFICIAL" });
    await add({ title: "Archived D", stage: "ARCHIVED" });
    await prisma.task.createMany({
      data: [
        { userId, title: "t1", projectId: live.id },
        { userId, title: "t2", projectId: live.id, completedAt: new Date() },
      ],
    });
    const res = await call<Project[]>(projectsGet, "/api/projects");
    expect(res.json.data.map((p) => p.title)).toEqual([
      "Focus C",
      "Live B",
      "Idea A",
      "Archived D",
    ]);
    expect(res.json.meta?.focusCount).toBe(1);
    expect(res.json.data[1].taskCounts).toEqual({ open: 1, done: 1 });
    const focusOnly = await call<Project[]>(projectsGet, "/api/projects?stage=FOCUS");
    expect(focusOnly.json.data.map((p) => p.title)).toEqual(["Focus C"]);
  });

  it("validates input and defaults to a personal idea", async () => {
    const bad = await call(projectsPost, "/api/projects", {
      method: "POST",
      body: { title: "", stage: "ACTIVE", status: "ACTIVE" },
    });
    expect(bad.status).toBe(422);
    const p = await add({ title: "  New  ", milestones: [" Plan ", "Ship"] });
    expect(p).toMatchObject({
      title: "New",
      stage: "IDEA",
      type: "PERSONAL",
      milestones: ["Plan", "Ship"],
    });
  });

  it("detail includes open tasks; deleting keeps the tasks without a project", async () => {
    const p = await add({ title: "Trip" });
    await prisma.task.createMany({
      data: [
        { userId, title: "Book hotel", projectId: p.id },
        { userId, title: "Done one", projectId: p.id, completedAt: new Date() },
      ],
    });
    const detail = await call<{ tasks: Array<{ title: string }> }>(projectGet, "/x", {
      params: { id: p.id },
    });
    expect(detail.json.data.tasks.map((t) => t.title)).toEqual(["Book hotel"]);

    const patched = await call<Project>(projectPatch, "/x", {
      method: "PATCH",
      body: { stage: "FOCUS" },
      params: { id: p.id },
    });
    expect(patched.json.data.stage).toBe("FOCUS");

    expect(
      (await call(projectDelete, "/x", { method: "DELETE", params: { id: p.id } })).status,
    ).toBe(200);
    expect(await prisma.task.count({ where: { userId, projectId: null } })).toBe(2);
  });

  it("another user's project is 404 everywhere", async () => {
    const p = await add({ title: "Mine" });
    const params = { id: p.id };
    expect((await call(projectGet, "/x", { params, as: "other" })).status).toBe(404);
    expect(
      (
        await call(projectPatch, "/x", {
          method: "PATCH",
          body: { title: "x" },
          params,
          as: "other",
        })
      ).status,
    ).toBe(404);
    expect(
      (await call(projectDelete, "/x", { method: "DELETE", params, as: "other" })).status,
    ).toBe(404);
    expect(
      (await call<Project[]>(projectsGet, "/api/projects", { as: "other" })).json.data,
    ).toEqual([]);
  });
});

describe("Focus now nudge", () => {
  it("warns when none or several active projects are in focus, and clears at exactly one", async () => {
    await runNudgeDetectors(userId);
    expect(await prisma.nudge.count({ where: { userId, kind: "focus_count" } })).toBe(0);

    const a = await add({ title: "A", stage: "LIVE" });
    await runNudgeDetectors(userId);
    const open = () =>
      prisma.nudge.findMany({
        where: { userId, kind: "focus_count", dismissedAt: null, expiresAt: { gt: new Date() } },
      });
    expect((await open()).map((n) => n.title)).toEqual(["No project is in Focus now"]);

    await prisma.project.update({ where: { id: a.id }, data: { stage: "FOCUS" } });
    await runNudgeDetectors(userId);
    expect(await open()).toEqual([]);

    await add({ title: "B", stage: "FOCUS" });
    await runNudgeDetectors(userId);
    expect((await open()).map((n) => n.title)).toEqual(["Too many projects in Focus now"]);
  });
});

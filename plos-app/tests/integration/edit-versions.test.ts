import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PATCH as businessPatch } from "@/app/api/businesses/[id]/route";
import { PATCH as checkupPatch } from "@/app/api/checkups/[id]/route";
import { PATCH as goalPatch } from "@/app/api/goals/[id]/route";
import { PATCH as habitPatch } from "@/app/api/habits/[id]/route";
import { PATCH as keyDatePatch } from "@/app/api/key-dates/[id]/route";
import { PATCH as kpiPatch } from "@/app/api/kpis/[id]/route";
import { PATCH as learningPatch } from "@/app/api/learning/[id]/route";
import { PATCH as lifeEventPatch } from "@/app/api/life-events/[id]/route";
import { PATCH as medicationPatch } from "@/app/api/medications/[id]/route";
import { PATCH as personPatch } from "@/app/api/people/[id]/route";
import { PATCH as blockPatch } from "@/app/api/planning/blocks/[id]/route";
import { PATCH as templateBlockPatch } from "@/app/api/planning/template-blocks/[id]/route";
import { PATCH as projectPatch } from "@/app/api/projects/[id]/route";
import { PATCH as taskPatch } from "@/app/api/tasks/[id]/route";
import { PATCH as visionPatch } from "@/app/api/visions/[id]/route";
import { toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";

/** V2 Phase 1: the version check of every edit form (`expectedUpdatedAt`, API §3.5). */
const ORIGIN = "http://localhost:3000";
const VERSION = new Date("2026-12-01T06:30:00.123Z");
const OLDER = "2026-12-01T06:30:00.122Z";

type Handler = (
  req: NextRequest,
  ctx: { params: Promise<Record<string, string>> },
) => Promise<Response>;
type Row = { id: string; updatedAt: Date };
type Owned = { userId: string; updatedAt: Date };

let userId = "";
let token = "";

const date = toDbDate("2026-12-20");
const businessOf = (d: Owned) =>
  prisma.business.create({ data: { ...d, name: "Shop", slug: "shop", type: "SAAS" } });

const cases: Array<{
  name: string;
  handler: Handler;
  /** The text field the edit changes. */
  field: string;
  create: (data: Owned) => Promise<Row>;
  read: (id: string) => Promise<unknown>;
}> = [
  {
    name: "tasks",
    handler: taskPatch,
    field: "title",
    create: (d) => prisma.task.create({ data: { ...d, title: "Before" } }),
    read: (id) => prisma.task.findUniqueOrThrow({ where: { id } }),
  },
  {
    name: "projects",
    handler: projectPatch,
    field: "title",
    create: (d) => prisma.project.create({ data: { ...d, title: "Before" } }),
    read: (id) => prisma.project.findUniqueOrThrow({ where: { id } }),
  },
  {
    name: "goals",
    handler: goalPatch,
    field: "title",
    create: (d) => prisma.goal.create({ data: { ...d, title: "Before" } }),
    read: (id) => prisma.goal.findUniqueOrThrow({ where: { id } }),
  },
  {
    name: "habits",
    handler: habitPatch,
    field: "title",
    create: (d) => prisma.habit.create({ data: { ...d, title: "Before" } }),
    read: (id) => prisma.habit.findUniqueOrThrow({ where: { id } }),
  },
  {
    name: "people",
    handler: personPatch,
    field: "name",
    create: (d) => prisma.person.create({ data: { ...d, name: "Before" } }),
    read: (id) => prisma.person.findUniqueOrThrow({ where: { id } }),
  },
  {
    name: "key-dates",
    handler: keyDatePatch,
    field: "title",
    create: (d) => prisma.keyDate.create({ data: { ...d, title: "Before", date } }),
    read: (id) => prisma.keyDate.findUniqueOrThrow({ where: { id } }),
  },
  {
    name: "learning",
    handler: learningPatch,
    field: "title",
    create: (d) => prisma.learningItem.create({ data: { ...d, title: "Before" } }),
    read: (id) => prisma.learningItem.findUniqueOrThrow({ where: { id } }),
  },
  {
    name: "businesses",
    handler: businessPatch,
    field: "name",
    create: businessOf,
    read: (id) => prisma.business.findUniqueOrThrow({ where: { id } }),
  },
  {
    name: "kpis",
    handler: kpiPatch,
    field: "name",
    create: async (d) =>
      prisma.businessKpi.create({
        data: { ...d, businessId: (await businessOf(d)).id, name: "Before", unit: "users" },
      }),
    read: (id) => prisma.businessKpi.findUniqueOrThrow({ where: { id } }),
  },
  {
    name: "medications",
    handler: medicationPatch,
    field: "name",
    create: (d) =>
      prisma.medication.create({
        data: { ...d, name: "Before", dose: "1 tablet", startDate: date, timesMin: [480] },
      }),
    read: (id) => prisma.medication.findUniqueOrThrow({ where: { id } }),
  },
  {
    name: "checkups",
    handler: checkupPatch,
    field: "type",
    create: (d) => prisma.checkup.create({ data: { ...d, type: "Before" } }),
    read: (id) => prisma.checkup.findUniqueOrThrow({ where: { id } }),
  },
  {
    name: "life-events",
    handler: lifeEventPatch,
    field: "title",
    create: (d) => prisma.lifeEvent.create({ data: { ...d, title: "Before", date, kind: "HOME" } }),
    read: (id) => prisma.lifeEvent.findUniqueOrThrow({ where: { id } }),
  },
  {
    name: "visions",
    handler: visionPatch,
    field: "title",
    create: (d) => prisma.vision.create({ data: { ...d, title: "Before", sortOrder: 0 } }),
    read: (id) => prisma.vision.findUniqueOrThrow({ where: { id } }),
  },
  {
    name: "planning/blocks",
    handler: blockPatch,
    field: "title",
    create: (d) =>
      prisma.timeBlock.create({
        data: { ...d, date, startMin: 540, endMin: 600, title: "Before", kind: "FLEX" },
      }),
    read: (id) => prisma.timeBlock.findUniqueOrThrow({ where: { id } }),
  },
  {
    name: "planning/template-blocks",
    handler: templateBlockPatch,
    field: "title",
    create: (d) =>
      prisma.templateBlock.create({
        data: { ...d, workMode: "WFH", startMin: 540, endMin: 600, title: "Before", kind: "FLEX" },
      }),
    read: (id) => prisma.templateBlock.findUniqueOrThrow({ where: { id } }),
  },
];

async function patch(handler: Handler, id: string, body: Record<string, unknown>) {
  const res = await handler(
    new NextRequest(`${ORIGIN}/x`, {
      method: "PATCH",
      headers: {
        origin: ORIGIN,
        cookie: `plos_session=${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
  const json = (await res.json()) as {
    data?: Record<string, unknown>;
    error?: { code: string; fields?: Record<string, string> };
  };
  return { status: res.status, ...json };
}

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (
    await prisma.user.create({ data: { email: "versions@example.test", passwordHash: "x" } })
  ).id;
  token = (await createSession(userId, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe.each(cases)("PATCH /api/$name/:id", ({ handler, field, create, read }) => {
  it("refuses a stale version and changes nothing", async () => {
    const { id } = await create({ userId, updatedAt: VERSION });
    const before = await read(id);
    const res = await patch(handler, id, { [field]: "After", expectedUpdatedAt: OLDER });
    expect([res.status, res.error?.code]).toEqual([409, "CONFLICT"]);
    // No field: that's how the client tells it from a name already in use.
    expect(res.error?.fields).toBeUndefined();
    expect(await read(id)).toEqual(before);
  });

  it("saves the current version and returns the next one", async () => {
    const { id } = await create({ userId, updatedAt: VERSION });
    const expectedUpdatedAt = VERSION.toISOString();
    const saved = await patch(handler, id, { [field]: "After", expectedUpdatedAt });
    expect([saved.status, saved.data?.[field]]).toEqual([200, "After"]);
    const next = String(saved.data?.updatedAt);
    expect(new Date(next).getTime()).toBeGreaterThan(VERSION.getTime());

    expect((await patch(handler, id, { [field]: "Late", expectedUpdatedAt })).status).toBe(409);
    const again = await patch(handler, id, { [field]: "Again", expectedUpdatedAt: next });
    expect([again.status, again.data?.[field]]).toEqual([200, "Again"]);
  });

  it("lets only one of two edits of the same version through", async () => {
    const { id } = await create({ userId, updatedAt: VERSION });
    const expectedUpdatedAt = VERSION.toISOString();
    const results = await Promise.all(
      ["One", "Two"].map((text) => patch(handler, id, { [field]: text, expectedUpdatedAt })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = results.find((r) => r.status === 200);
    expect(await read(id)).toMatchObject({ [field]: winner?.data?.[field] });
  });

  it("saves without a version, as before", async () => {
    const { id } = await create({ userId, updatedAt: VERSION });
    const res = await patch(handler, id, { [field]: "After" });
    expect([res.status, res.data?.[field]]).toEqual([200, "After"]);
  });
});

it("refuses a stale version when a block is ticked with it, and needs none without", async () => {
  const { id } = await prisma.timeBlock.create({
    data: { userId, date, startMin: 540, endMin: 600, title: "Before", kind: "FLEX" },
  });
  const stale = await patch(blockPatch, id, { done: true, expectedUpdatedAt: OLDER });
  expect([stale.status, stale.error?.code]).toEqual([409, "CONFLICT"]);
  const ticked = await patch(blockPatch, id, { done: true });
  expect([ticked.status, ticked.data?.done]).toEqual([200, true]);
});

it("refuses a version that isn't a date and time", async () => {
  const { id } = await prisma.task.create({ data: { userId, title: "Before" } });
  const res = await patch(taskPatch, id, { title: "After", expectedUpdatedAt: "yesterday" });
  expect([res.status, Object.keys(res.error?.fields ?? {})]).toEqual([422, ["expectedUpdatedAt"]]);
});

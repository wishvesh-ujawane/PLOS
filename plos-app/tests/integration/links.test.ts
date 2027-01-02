import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as convertPost } from "@/app/api/inbox/[id]/convert/route";
import { DELETE as linkDelete } from "@/app/api/links/[id]/route";
import { GET as linksGet, POST as linksPost } from "@/app/api/links/route";
import { prisma } from "@/lib/db";
import type { LinkType, RelatedItem } from "@/lib/validations/link";
import { proposeAction, undoAction } from "@/server/approvals/service";
import { createSession } from "@/server/auth/session";
import { deleteBusiness } from "@/server/businesses/service";
import { exportData } from "@/server/data/export";
import { restoreData } from "@/server/data/restore";
import { deleteGoal } from "@/server/goals/service";
import { deleteItem } from "@/server/inbox/service";
import { deleteNote } from "@/server/notes/service";
import { deleteProject } from "@/server/projects/service";
import { deletePerson } from "@/server/relations/service";
import { deleteTask } from "@/server/tasks/service";

/** Related items (PRD FR-LNK-01..03, API §7.6d). */
const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let otherId = "";
let token = "";
let otherToken = "";

async function call<T = unknown>(
  handler: Handler,
  path: string,
  opts: { method?: string; body?: unknown; id?: string; as?: "other" } = {},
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
    opts.id ? { params: Promise.resolve({ id: opts.id }) } : undefined,
  );
  return { status: res.status, json: (await res.json()) as { data: T } };
}

const link = (fromType: LinkType, fromId: string, toType: LinkType, toId: string, as?: "other") =>
  call<RelatedItem>(linksPost, "/api/links", {
    method: "POST",
    body: { fromType, fromId, toType, toId },
    as,
  });

const ask = (type: LinkType, id: string, as?: "other") =>
  call<RelatedItem[]>(linksGet, `/api/links?type=${type}&id=${id}`, { as });

const related = async (type: LinkType, id: string) => {
  const res = await ask(type, id);
  expect(res.status).toBe(200);
  return res.json.data;
};

/** `type:id` of everything on a record's panel, with whether it can be removed. */
const shown = async (type: LinkType, id: string) =>
  (await related(type, id)).map((r) => `${r.type}:${r.itemId}${r.derived ? " derived" : ""}`);

const note = async (owner = userId) =>
  (await prisma.note.create({ data: { userId: owner, title: "Made-up note" } })).id;
const project = async (owner = userId) =>
  (await prisma.project.create({ data: { userId: owner, title: "Made-up project" } })).id;

/** One record of every kind that can be deleted. */
const MAKE: Record<Exclude<LinkType, "journal">, () => Promise<string>> = {
  task: async () => (await prisma.task.create({ data: { userId, title: "Made-up task" } })).id,
  project,
  goal: async () => (await prisma.goal.create({ data: { userId, title: "Made-up goal" } })).id,
  person: async () => (await prisma.person.create({ data: { userId, name: "Test Friend" } })).id,
  business: async () =>
    (
      await prisma.business.create({
        data: { userId, name: "Test Bakery", slug: "test-bakery", type: "SERVICES" },
      })
    ).id,
  note,
  inbox: async () => (await prisma.inboxItem.create({ data: { userId, content: "Tides" } })).id,
};

const DELETE_ONE: Record<keyof typeof MAKE, (id: string) => Promise<unknown>> = {
  task: (id) => deleteTask(userId, id),
  project: (id) => deleteProject(userId, id),
  goal: (id) => deleteGoal(userId, id),
  person: (id) => deletePerson(userId, id),
  business: (id) => deleteBusiness(userId, id),
  note: (id) => deleteNote(userId, id),
  inbox: (id) => deleteItem(userId, id),
};

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "lnk@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  otherId = (await prisma.user.create({ data: { email: "lnk2@example.test", passwordHash: "x" } }))
    .id;
  otherToken = (await createSession(otherId, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("links", () => {
  it("shows each end on the other's panel", async () => {
    const [n, p] = [await note(), await project()];
    const created = await link("project", p, "note", n);
    expect(created.status).toBe(201);
    expect(created.json.data).toMatchObject({
      type: "note",
      itemId: n,
      title: "Made-up note",
      group: "Library",
      href: `/library?item=${n}`,
      derived: false,
    });
    expect(await shown("note", n)).toEqual([`project:${p}`]);
    expect(await shown("project", p)).toEqual([`note:${n}`]);

    const linkId = created.json.data.id!;
    const removed = await call(linkDelete, `/api/links/${linkId}`, {
      method: "DELETE",
      id: linkId,
    });
    expect(removed.status).toBe(200);
    expect(await shown("project", p)).toEqual([]);
  });

  it("keeps one link per pair, whichever side adds it", async () => {
    const [n, p] = [await note(), await project()];
    const first = await link("note", n, "project", p);
    const again = await link("project", p, "note", n);
    expect(again.json.data.id).toBe(first.json.data.id);
    await Promise.all([link("note", n, "project", p), link("project", p, "note", n)]);
    expect(await prisma.link.count({ where: { userId } })).toBe(1);
  });

  it("links a journal day, and refuses a bad day or an item with itself", async () => {
    const n = await note();
    const day = await link("note", n, "journal", "2027-01-02");
    expect(day.json.data).toMatchObject({ type: "journal", href: "/journal?item=2027-01-02" });
    expect((await link("note", n, "journal", "2027-02-30")).status).toBe(422);
    expect((await link("note", n, "note", n)).status).toBe(422);
  });

  it("answers NOT_FOUND for another owner's items and links", async () => {
    const [mine, theirs] = [await note(), await project(otherId)];
    expect((await link("note", mine, "project", theirs)).status).toBe(404);
    expect((await link("project", theirs, "note", mine)).status).toBe(404);
    expect((await ask("project", theirs)).status).toBe(404);
    expect((await ask("note", mine, "other")).status).toBe(404);
    expect(await prisma.link.count()).toBe(0);

    const own = await link("note", mine, "project", await project());
    const linkId = own.json.data.id!;
    const res = await call(linkDelete, `/api/links/${linkId}`, {
      method: "DELETE",
      id: linkId,
      as: "other",
    });
    expect(res.status).toBe(404);
    expect(await prisma.link.count()).toBe(1);
  });

  it.each(Object.keys(MAKE) as Array<keyof typeof MAKE>)(
    "removes a deleted %s's links and keeps the other item",
    async (type) => {
      const id = await MAKE[type]();
      const other = await note();
      expect((await link(type, id, "note", other)).status).toBe(201);
      expect((await link("journal", "2027-01-02", type, id)).status).toBe(201);
      await DELETE_ONE[type](id);
      expect(await prisma.link.count({ where: { userId } })).toBe(0);
      expect(await prisma.note.count({ where: { id: other } })).toBe(1);
    },
  );

  it.each([
    ["task.create", { title: "Call the supplier" }, "task"],
    ["idea.create", { text: "A made-up idea" }, "inbox"],
  ] as const)("removes the links when an AI's %s is undone", async (actionType, payload, type) => {
    const action = await proposeAction(userId, {
      type: actionType,
      payload,
      sourceType: "CHAT_MESSAGE",
    });
    const row = await prisma.aiAction.findUniqueOrThrow({ where: { id: action!.id } });
    expect((await link(type, row.targetId!, "note", await note())).status).toBe(201);
    await undoAction(userId, row.id);
    expect(await prisma.link.count({ where: { userId } })).toBe(0);
  });
});

describe("relations stored elsewhere", () => {
  it("shows a task's project, goal and person on both sides, once", async () => {
    const [p, goal, person] = [await project(), await MAKE.goal(), await MAKE.person()];
    const task = (
      await prisma.task.create({
        data: { userId, title: "Call", projectId: p, goalId: goal, personId: person },
      })
    ).id;
    // Linked by hand as well: still one row, without Remove.
    await link("task", task, "project", p);
    expect(await shown("task", task)).toEqual([
      `project:${p} derived`,
      `goal:${goal} derived`,
      `person:${person} derived`,
    ]);
    for (const [type, id] of [
      ["project", p],
      ["goal", goal],
      ["person", person],
    ] as const) {
      expect(await shown(type, id)).toEqual([`task:${task} derived`]);
    }
    expect((await related("task", task))[0]!.id).toBeNull();
  });

  it("shows what was accepted from sorting an Inbox item, on both sides", async () => {
    const dump = (await prisma.inboxItem.create({ data: { userId, content: "A long dump" } })).id;
    const idea = (await prisma.inboxItem.create({ data: { userId, content: "An idea" } })).id;
    const noteId = await note();
    const accepted = (targetType: string, targetId: string | null, owner = userId) =>
      prisma.aiAction.create({
        data: {
          userId: owner,
          type: "note.create",
          tier: 2,
          status: targetId ? "APPROVED" : "PENDING",
          payload: {},
          sourceType: "INBOX",
          sourceId: dump,
          targetType,
          targetId,
          expiresAt: targetId ? null : new Date(Date.now() + 86_400_000),
        },
      });
    await accepted("note", noteId);
    await accepted("inbox_item", idea);
    await accepted("habit", "a-habit");
    await accepted("note", null);
    await accepted("note", await note(otherId), otherId);

    expect(await shown("note", noteId)).toEqual([`inbox:${dump} derived`]);
    expect(await shown("inbox", idea)).toEqual([`inbox:${dump} derived`]);
    expect(await shown("inbox", dump)).toEqual([`note:${noteId} derived`, `inbox:${idea} derived`]);
  });

  it("keeps the connection when an Inbox item goes to the Library", async () => {
    const item = await MAKE.inbox();
    const res = await call<{ created: { id: string } }>(convertPost, `/api/inbox/${item}/convert`, {
      method: "POST",
      id: item,
      body: { to: "NOTE", fields: { title: "Tides" } },
    });
    expect(res.status).toBe(200);
    const created = res.json.data.created.id;
    expect(await shown("note", created)).toEqual([`inbox:${item} derived`]);
    expect(await shown("inbox", item)).toEqual([`note:${created} derived`]);
  });
});

describe("export and restore", () => {
  it("keeps links, and skips those to items the file doesn't restore", async () => {
    const [n, kept, dropped] = [await note(), await project(), await project()];
    await link("note", n, "project", kept);
    await link("note", n, "project", dropped);
    await link("note", n, "journal", "2027-01-02");
    const file = await exportData(userId);
    expect(file.tables.links).toHaveLength(3);
    file.tables.projects = file.tables.projects!.filter((p) => p.id !== dropped);

    const bytes = new TextEncoder().encode(JSON.stringify(file));
    const { restoredCounts } = await restoreData(userId, "none", bytes, "RESTORE");
    expect(restoredCounts.links).toBe(2);
    token = (await createSession(userId, "vitest")).token;
    expect((await shown("note", n)).sort()).toEqual(["journal:2027-01-02", `project:${kept}`]);
  });
});

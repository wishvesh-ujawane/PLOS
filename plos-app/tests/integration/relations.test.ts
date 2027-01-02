import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DELETE as contactDelete } from "@/app/api/contacts/[id]/route";
import { DELETE as keyDateDelete, PATCH as keyDatePatch } from "@/app/api/key-dates/[id]/route";
import { GET as keyDatesGet, POST as keyDatesPost } from "@/app/api/key-dates/route";
import { GET as upcomingGet } from "@/app/api/key-dates/upcoming/route";
import { POST as contactsPost } from "@/app/api/people/[id]/contacts/route";
import {
  DELETE as personDelete,
  GET as personGet,
  PATCH as personPatch,
} from "@/app/api/people/[id]/route";
import { GET as peopleGet, POST as peoplePost } from "@/app/api/people/route";
import { POST as completePost } from "@/app/api/tasks/[id]/complete/route";
import { POST as tasksPost } from "@/app/api/tasks/route";
import { addDays, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import { runNudgeDetectors } from "@/server/nudges/service";
import { ensureDefaultPillars } from "@/server/pillars/defaults";

/** IMPLEMENTATION-PLAN 5.5: people, contacts and key dates. */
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
      error?: { code: string; fields?: Record<string, string> };
    },
  };
}

interface Person {
  id: string;
  name: string;
  lastContactOn: string | null;
  dueToReachOut: boolean;
  archivedAt: string | null;
}

const addPerson = async (body: Record<string, unknown>) =>
  (await call<Person>(peoplePost, "/api/people", { method: "POST", body })).json.data;

beforeEach(async () => {
  await prisma.user.deleteMany();
  const user = await prisma.user.create({ data: { email: "rel@example.test", passwordHash: "x" } });
  userId = user.id;
  token = (await createSession(userId, "vitest")).token;
  const other = await prisma.user.create({
    data: { email: "rel2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("people", () => {
  it("creates, lists by name, edits, archives and deletes", async () => {
    const zed = await addPerson({ name: "  Zed ", relationship: "", contactEveryDays: 7 });
    expect(zed).toMatchObject({ name: "Zed", lastContactOn: null, dueToReachOut: false });
    await addPerson({ name: "Asha", relationship: "Sister" });

    const list = await call<Person[]>(peopleGet, "/api/people");
    expect(list.json.data.map((p) => p.name)).toEqual(["Asha", "Zed"]);
    const stored = await prisma.person.findUniqueOrThrow({ where: { id: zed.id } });
    expect(stored.relationship).toBeNull();

    const edited = await call<Person>(personPatch, `/api/people/${zed.id}`, {
      method: "PATCH",
      body: { city: "Pune", archived: true },
      params: { id: zed.id },
    });
    expect(edited.json.data.archivedAt).not.toBeNull();
    expect((await call<Person[]>(peopleGet, "/api/people")).json.data).toHaveLength(1);
    expect(
      (await call<Person[]>(peopleGet, "/api/people?archived=true")).json.data.map((p) => p.name),
    ).toEqual(["Zed"]);

    const del = await call(personDelete, `/api/people/${zed.id}`, {
      method: "DELETE",
      params: { id: zed.id },
    });
    expect(del.status).toBe(200);
    expect(await prisma.person.count({ where: { userId } })).toBe(1);
  });

  it("validates input and rejects unknown fields", async () => {
    const bad = await call(peoplePost, "/api/people", {
      method: "POST",
      body: { name: " ", contactEveryDays: 0 },
    });
    expect(bad.status).toBe(422);
    expect(bad.json.error?.fields).toMatchObject({
      name: "Enter a name.",
      contactEveryDays: expect.any(String),
    });
    const extra = await call(peoplePost, "/api/people", {
      method: "POST",
      body: { name: "A", userId: "x" },
    });
    expect(extra.status).toBe(422);
  });

  it("another user's person is 404 everywhere", async () => {
    const p = await addPerson({ name: "Asha" });
    const params = { id: p.id };
    expect((await call(personGet, `/api/people/${p.id}`, { params, as: "other" })).status).toBe(
      404,
    );
    expect(
      (
        await call(personPatch, `/api/people/${p.id}`, {
          method: "PATCH",
          body: { name: "X" },
          params,
          as: "other",
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(contactsPost, `/api/people/${p.id}/contacts`, {
          method: "POST",
          body: { contactedOn: todayIst() },
          params,
          as: "other",
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(keyDatesPost, "/api/key-dates", {
          method: "POST",
          body: { title: "Birthday", date: "1990-05-01", personId: p.id },
          as: "other",
        })
      ).status,
    ).toBe(404);
    expect(
      (await call(personDelete, `/api/people/${p.id}`, { method: "DELETE", params, as: "other" }))
        .status,
    ).toBe(404);
    expect(await prisma.person.count()).toBe(1);
  });
});

describe("contact logs", () => {
  it("logging a contact sets the last contact and clears 'due'", async () => {
    const p = await addPerson({ name: "Asha", contactEveryDays: 7 });
    await prisma.person.update({
      where: { id: p.id },
      data: { createdAt: new Date(Date.now() - 30 * 86_400_000) },
    });
    expect((await call<Person[]>(peopleGet, "/api/people")).json.data[0].dueToReachOut).toBe(true);

    const today = todayIst();
    const logged = await call<{ id: string; contactedOn: string }>(
      contactsPost,
      `/api/people/${p.id}/contacts`,
      {
        method: "POST",
        body: { contactedOn: addDays(today, -2), note: "Called" },
        params: { id: p.id },
      },
    );
    expect(logged.status).toBe(201);
    const [listed] = (await call<Person[]>(peopleGet, "/api/people")).json.data;
    expect(listed).toMatchObject({ lastContactOn: addDays(today, -2), dueToReachOut: false });

    const detail = await call<{ contacts: unknown[] }>(personGet, `/api/people/${p.id}`, {
      params: { id: p.id },
    });
    expect(detail.json.data.contacts).toHaveLength(1);

    const del = await call(contactDelete, `/api/contacts/${logged.json.data.id}`, {
      method: "DELETE",
      params: { id: logged.json.data.id },
      as: "other",
    });
    expect(del.status).toBe(404);
  });

  it("rejects a contact in the future", async () => {
    const p = await addPerson({ name: "Asha" });
    const res = await call(contactsPost, `/api/people/${p.id}/contacts`, {
      method: "POST",
      body: { contactedOn: addDays(todayIst(), 1) },
      params: { id: p.id },
    });
    expect(res.status).toBe(422);
    expect(res.json.error?.fields?.contactedOn).toBeDefined();
  });
});

describe("promises (FR-REL-06)", () => {
  type Promise_ = { id: string; title: string; dueDate: string | null; completedAt: string | null };
  type Detail = Person & {
    openPromises: number;
    promises: { open: Promise_[]; kept: Promise_[] };
  };
  const addTask = async (body: Record<string, unknown>) =>
    (await call<{ id: string }>(tasksPost, "/api/tasks", { method: "POST", body })).json.data.id;
  const finish = (id: string) =>
    call(completePost, `/api/tasks/${id}/complete`, { method: "POST", params: { id } });
  const detailOf = async (id: string) =>
    (await call<Detail>(personGet, `/api/people/${id}`, { params: { id } })).json.data;

  it("shows a person's open tasks soonest first, and counts them on the list", async () => {
    const p = await addPerson({ name: "Asha" });
    const today = todayIst();
    await addTask({ title: "No date", personId: p.id });
    await addTask({ title: "Next week", personId: p.id, dueDate: addDays(today, 7) });
    await addTask({ title: "Late", personId: p.id, dueDate: addDays(today, -1) });
    await addTask({ title: "Nobody's" });

    const detail = await detailOf(p.id);
    expect(detail.promises.open.map((t) => t.title)).toEqual(["Late", "Next week", "No date"]);
    expect(detail.promises.kept).toEqual([]);
    expect(detail.openPromises).toBe(3);
    const [listed] = (await call<Detail[]>(peopleGet, "/api/people")).json.data;
    expect(listed.openPromises).toBe(3);
    const patched = await call<Detail>(personPatch, `/api/people/${p.id}`, {
      method: "PATCH",
      body: { city: "Pune" },
      params: { id: p.id },
    });
    expect(patched.json.data.openPromises).toBe(3);
  });

  it("keeps the last five completed, and a repeating one stays open", async () => {
    const p = await addPerson({ name: "Asha" });
    for (let i = 1; i <= 6; i++) {
      await finish(await addTask({ title: `Kept ${i}`, personId: p.id }));
    }
    const weekly = await addTask({
      title: "Weekly call",
      personId: p.id,
      dueDate: todayIst(),
      repeatRule: "WEEKLY",
    });
    await finish(weekly);

    const detail = await detailOf(p.id);
    expect(detail.promises.kept.map((t) => t.title)).toEqual([
      "Weekly call",
      "Kept 6",
      "Kept 5",
      "Kept 4",
      "Kept 3",
    ]);
    expect(detail.promises.open.map((t) => [t.title, t.dueDate])).toEqual([
      ["Weekly call", addDays(todayIst(), 7)],
    ]);
    expect(detail.openPromises).toBe(1);
  });

  it("never shows another user's tasks, and they can't promise to this person", async () => {
    const p = await addPerson({ name: "Asha" });
    const res = await call(tasksPost, "/api/tasks", {
      method: "POST",
      body: { title: "Sneaky", personId: p.id },
      as: "other",
    });
    expect(res.status).toBe(404);
    const other = await prisma.user.findUniqueOrThrow({ where: { email: "rel2@example.test" } });
    // Even a row written past that check stays its owner's.
    await prisma.task.create({ data: { userId: other.id, title: "Sneaky", personId: p.id } });
    expect((await detailOf(p.id)).promises.open).toEqual([]);
    const [listed] = (await call<Detail[]>(peopleGet, "/api/people")).json.data;
    expect(listed.openPromises).toBe(0);
  });
});

describe("key dates", () => {
  it("returns the next occurrence and lists soonest first", async () => {
    const today = todayIst();
    const soon = addDays(today, 3);
    await call(keyDatesPost, "/api/key-dates", {
      method: "POST",
      body: { title: "Anniversary", date: `2001-${soon.slice(5)}` },
    });
    await call(keyDatesPost, "/api/key-dates", {
      method: "POST",
      body: { title: "Trip", date: addDays(today, 40), repeatsYearly: false, leadDays: [7] },
    });
    const list = await call<Array<{ title: string; nextOccurrence: string; leadDays: number[] }>>(
      keyDatesGet,
      "/api/key-dates",
    );
    expect(list.json.data.map((k) => k.title)).toEqual(["Anniversary", "Trip"]);
    expect(list.json.data[0]).toMatchObject({ nextOccurrence: soon, leadDays: [14, 7, 1] });

    const upcoming = await call<Array<{ daysAway: number }>>(
      upcomingGet,
      "/api/key-dates/upcoming?days=14",
    );
    expect(upcoming.json.data).toEqual([
      expect.objectContaining({ daysAway: 3, nextOccurrence: soon }),
    ]);
    expect((await call(upcomingGet, "/api/key-dates/upcoming?days=7")).status).toBe(422);
  });

  it("validates lead days and dates (DB CHECK backs the API)", async () => {
    const res = await call(keyDatesPost, "/api/key-dates", {
      method: "POST",
      body: { title: "X", date: "2026-02-29", leadDays: [1, 1] },
    });
    expect(res.status).toBe(422);
    expect(Object.keys(res.json.error?.fields ?? {}).sort()).toEqual(["date", "leadDays"]);
    await expect(
      prisma.keyDate.create({
        data: { userId, title: "X", date: new Date("2026-01-01"), leadDays: [61] },
      }),
    ).rejects.toThrow();
  });

  it("edits and deletes, keeping a deleted person's dates unlinked", async () => {
    const p = await addPerson({ name: "Asha" });
    const created = await call<{ id: string }>(keyDatesPost, "/api/key-dates", {
      method: "POST",
      body: { title: "Birthday", date: "1990-05-01", personId: p.id },
    });
    const id = created.json.data.id;
    const patched = await call<{ title: string }>(keyDatePatch, `/api/key-dates/${id}`, {
      method: "PATCH",
      body: { title: "Asha's birthday" },
      params: { id },
    });
    expect(patched.json.data.title).toBe("Asha's birthday");
    await call(personDelete, `/api/people/${p.id}`, { method: "DELETE", params: { id: p.id } });
    expect((await prisma.keyDate.findUniqueOrThrow({ where: { id } })).personId).toBeNull();
    expect(
      (
        await call(keyDateDelete, `/api/key-dates/${id}`, {
          method: "DELETE",
          params: { id },
          as: "other",
        })
      ).status,
    ).toBe(404);
    expect(
      (await call(keyDateDelete, `/api/key-dates/${id}`, { method: "DELETE", params: { id } }))
        .status,
    ).toBe(200);
  });
});

describe("relationship nudges", () => {
  it("key date and out-of-touch detectors create Relationships nudges", async () => {
    await ensureDefaultPillars(prisma, userId);
    const p = await addPerson({ name: "Asha", contactEveryDays: 7 });
    await prisma.person.update({
      where: { id: p.id },
      data: { createdAt: new Date(Date.now() - 10 * 86_400_000) },
    });
    await call(keyDatesPost, "/api/key-dates", {
      method: "POST",
      body: {
        title: "Asha's birthday",
        date: `1990-${addDays(todayIst(), 5).slice(5)}`,
        personId: p.id,
      },
    });

    await runNudgeDetectors(userId);
    const nudges = await prisma.nudge.findMany({
      where: { userId, kind: { in: ["key_date", "out_of_touch"] } },
      include: { pillar: true },
      orderBy: { kind: "asc" },
    });
    expect(nudges.map((n) => n.kind)).toEqual(["key_date", "out_of_touch"]);
    expect(nudges.every((n) => n.pillar?.key === "RELATIONSHIPS")).toBe(true);
    expect(nudges.every((n) => !n.title.includes("Asha"))).toBe(true);

    await call(contactsPost, `/api/people/${p.id}/contacts`, {
      method: "POST",
      body: { contactedOn: todayIst() },
      params: { id: p.id },
    });
    expect((await runNudgeDetectors(userId)).resolved).toBe(1);
  });
});

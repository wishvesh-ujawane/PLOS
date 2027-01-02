import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import { ensureDefaultPillars } from "@/server/pillars/defaults";

// v1 handlers (`requireUserId`) read `cookies()`, which needs a Next request scope.
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "plos_session" ? { value: tokenB } : undefined),
    set: () => undefined,
  }),
  headers: async () => new Headers(),
}));

/**
 * Cross-user ownership sweep (API §2.2, ARCHITECTURE §7.3 and §15). Owner A has
 * one row of every owned resource; owner B calls every method of every route
 * with an id in its path using A's ids. Each call must be refused with
 * NOT_FOUND (or VALIDATION_FAILED before any lookup), never succeed or crash,
 * and A's rows must be unchanged afterwards. A new `[id]` route that forgets to
 * scope by `userId` fails here automatically.
 */

const API_ROOT = fileURLToPath(new URL("../../src/app/api", import.meta.url));
const ORIGIN = "http://localhost:3000";
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
type Handler = (req: NextRequest, ctx: unknown) => Promise<Response>;

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const MONDAY = "2026-11-30";

let tokenB = "";
const ids: Record<string, string> = {};

function findRoutes(dir: string, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) return findRoutes(path.join(dir, entry.name), rel);
    return entry.name === "route.ts" ? [prefix] : [];
  });
}

/** Which of A's rows a path segment before `[id]` points at. */
const RESOURCE_BY_PREFIX: [RegExp, string][] = [
  [/^ai-actions\/\[id\]/, "aiAction"],
  [/^attachments\/\[id\]/, "attachment"],
  [/^backlog\/\[id\]/, "backlogItem"],
  [/^businesses\/\[id\]/, "business"],
  [/^chat\/messages\/\[id\]/, "chatMessage"],
  [/^chat\/sessions\/\[id\]/, "chatSession"],
  [/^checklist-items\/\[id\]/, "checklistItem"],
  [/^checkups\/\[id\]/, "checkup"],
  [/^contacts\/\[id\]/, "contactLog"],
  [/^finance\/aliases\/\[id\]/, "alias"],
  [/^finance\/categories\/\[id\]/, "category"],
  [/^finance\/note-rules\/\[id\]/, "noteRule"],
  [/^focus\/\[id\]/, "focus"],
  [/^goal-criteria\/\[id\]/, "criterion"],
  [/^goals\/\[id\]/, "goal"],
  [/^habits\/\[id\]/, "habit"],
  [/^imports\/\[id\]/, "importBatch"],
  [/^inbox\/\[id\]/, "inboxItem"],
  [/^key-dates\/\[id\]/, "keyDate"],
  [/^kpis\/\[id\]/, "kpi"],
  [/^learning\/\[id\]/, "learningItem"],
  [/^life-events\/\[id\]/, "lifeEvent"],
  [/^links\/\[id\]/, "link"],
  [/^medications\/\[id\]/, "medication"],
  [/^memories\/\[id\]/, "memory"],
  [/^notes\/\[id\]/, "note"],
  [/^nudges\/\[id\]/, "nudge"],
  [/^people\/\[id\]/, "person"],
  [/^pillars\/\[id\]/, "pillar"],
  [/^planning\/blocks\/\[id\]/, "timeBlock"],
  [/^planning\/proposals\/\[proposalId\]/, "aiAction"],
  [/^planning\/template-blocks\/\[id\]/, "templateBlock"],
  [/^profile\/sections\/\[id\]/, "profileSection"],
  [/^projects\/\[id\]/, "project"],
  [/^push\/subscriptions\/\[id\]/, "push"],
  [/^ranking\/feedback\/\[id\]/, "feedback"],
  [/^reviews\/\[id\]/, "review"],
  [/^subtasks\/\[id\]/, "subtask"],
  [/^tasks\/\[id\]/, "task"],
  [/^tokens\/\[id\]/, "token"],
  [/^visions\/\[id\]/, "vision"],
];

/** Path params: owned ids from A, natural keys (dates, work modes) are B's own. */
function paramsFor(route: string): Record<string, string> | null {
  const params: Record<string, string> = {};
  for (const [, name] of route.matchAll(/\[(\w+)\]/g)) {
    if (name === "date") params.date = "2026-12-01";
    else if (name === "weekStart") params.weekStart = MONDAY;
    else if (name === "workMode") params.workMode = "WFH";
    else if (name === "liabilityKey") params.liabilityKey = "home-loan";
    else if (name === "pillarId") params.pillarId = ids.pillar!;
    else if (name === "revisionId") params.revisionId = ids.revision!;
    else {
      const resource = RESOURCE_BY_PREFIX.find(([re]) => re.test(route))?.[1];
      if (!resource) return null;
      params[name!] = ids[resource]!;
    }
  }
  return params;
}

/** Paths whose only dynamic segments are B's own natural keys (not an IDOR surface). */
const ownedRoutes = findRoutes(API_ROOT)
  .filter((r) => /\[(?!date\]|workMode\]|liabilityKey\])\w+\]/.test(r))
  .sort();

/** Bodies that get past most schemas, so the ownership lookup is actually reached. */
const BODIES: unknown[] = [
  {},
  { title: "Hacked" },
  { name: "Hacked" },
  { text: "Hacked" },
  { content: "Hacked" },
  { archived: true },
  { done: true },
  { outcome: "Hacked", sameAgain: "YES" },
];

const replacer = (_k: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);

async function snapshotA(): Promise<string> {
  const rows = await Promise.all(
    Object.entries(SNAPSHOT).map(async ([key, read]) => [key, await read()] as const),
  );
  return JSON.stringify(rows, replacer);
}

const SNAPSHOT: Record<string, () => Promise<unknown>> = {
  task: () => prisma.task.findUnique({ where: { id: ids.task }, include: { subtasks: true } }),
  project: () => prisma.project.findUnique({ where: { id: ids.project } }),
  goal: () => prisma.goal.findUnique({ where: { id: ids.goal }, include: { criteria: true } }),
  habit: () => prisma.habit.findUnique({ where: { id: ids.habit } }),
  habitLogs: () => prisma.habitLog.findMany({ where: { habitId: ids.habit } }),
  inbox: () => prisma.inboxItem.findUnique({ where: { id: ids.inboxItem } }),
  backlog: () => prisma.backlogItem.findUnique({ where: { id: ids.backlogItem } }),
  learning: () => prisma.learningItem.findUnique({ where: { id: ids.learningItem } }),
  business: () =>
    prisma.business.findUnique({
      where: { id: ids.business },
      include: { checklist: true, kpis: { include: { entries: true } } },
    }),
  chat: () =>
    prisma.chatSession.findUnique({
      where: { id: ids.chatSession },
      include: { messages: true },
    }),
  memory: () => prisma.aiMemory.findUnique({ where: { id: ids.memory } }),
  note: () => prisma.note.findUnique({ where: { id: ids.note } }),
  attachment: () => prisma.attachment.findUnique({ where: { id: ids.attachment } }),
  link: () => prisma.link.findUnique({ where: { id: ids.link } }),
  nudge: () => prisma.nudge.findUnique({ where: { id: ids.nudge } }),
  aiAction: () => prisma.aiAction.findUnique({ where: { id: ids.aiAction } }),
  category: () => prisma.financeCategory.findUnique({ where: { id: ids.category } }),
  alias: () => prisma.financeCategoryAlias.findUnique({ where: { id: ids.alias } }),
  noteRule: () => prisma.financeNoteRule.findUnique({ where: { id: ids.noteRule } }),
  importBatch: () => prisma.importBatch.findUnique({ where: { id: ids.importBatch } }),
  token: () => prisma.apiToken.findUnique({ where: { id: ids.token } }),
  person: () =>
    prisma.person.findUnique({ where: { id: ids.person }, include: { contactLogs: true } }),
  keyDate: () => prisma.keyDate.findUnique({ where: { id: ids.keyDate } }),
  focus: () => prisma.focus.findUnique({ where: { id: ids.focus } }),
  lifeEvent: () => prisma.lifeEvent.findUnique({ where: { id: ids.lifeEvent } }),
  profile: () =>
    prisma.profileSection.findUnique({
      where: { id: ids.profileSection },
      include: { revisions: true },
    }),
  review: () => prisma.review.findUnique({ where: { id: ids.review }, include: { pillars: true } }),
  medication: () =>
    prisma.medication.findUnique({ where: { id: ids.medication }, include: { doses: true } }),
  checkup: () => prisma.checkup.findUnique({ where: { id: ids.checkup } }),
  push: () => prisma.pushSubscription.findUnique({ where: { id: ids.push } }),
  feedback: () => prisma.rankingFeedback.findUnique({ where: { id: ids.feedback } }),
  timeBlock: () => prisma.timeBlock.findUnique({ where: { id: ids.timeBlock } }),
  templateBlock: () => prisma.templateBlock.findUnique({ where: { id: ids.templateBlock } }),
  pillar: () => prisma.pillar.findUnique({ where: { id: ids.pillar } }),
  vision: () => prisma.vision.findUnique({ where: { id: ids.vision } }),
};

async function seedOwnerA(userId: string) {
  await ensureDefaultPillars(prisma, userId);
  const u = { userId };
  ids.pillar = (
    await prisma.pillar.findFirstOrThrow({ where: u, orderBy: { sortOrder: "asc" } })
  ).id;
  ids.project = (await prisma.project.create({ data: { ...u, title: "A project" } })).id;
  ids.task = (await prisma.task.create({ data: { ...u, title: "A task" } })).id;
  ids.subtask = (
    await prisma.subtask.create({ data: { ...u, taskId: ids.task, title: "A subtask" } })
  ).id;
  ids.goal = (await prisma.goal.create({ data: { ...u, title: "A goal" } })).id;
  ids.criterion = (
    await prisma.goalCriterion.create({ data: { ...u, goalId: ids.goal, text: "A done-when" } })
  ).id;
  ids.habit = (await prisma.habit.create({ data: { ...u, title: "A habit" } })).id;
  ids.inboxItem = (await prisma.inboxItem.create({ data: { ...u, content: "A idea" } })).id;
  ids.note = (await prisma.note.create({ data: { ...u, title: "A note" } })).id;
  ids.attachment = (
    await prisma.attachment.create({
      data: {
        ...u,
        noteId: ids.note,
        name: "A paper",
        contentType: "application/pdf",
        sizeBytes: 100,
        path: `${userId}/files/00000000-0000-4000-8000-00000000000a`,
      },
    })
  ).id;
  ids.link = (
    await prisma.link.create({
      data: { ...u, fromType: "note", fromId: ids.note, toType: "project", toId: ids.project },
    })
  ).id;
  ids.backlogItem = (await prisma.backlogItem.create({ data: { ...u, title: "A backlog" } })).id;
  ids.learningItem = (await prisma.learningItem.create({ data: { ...u, title: "A course" } })).id;
  ids.business = (
    await prisma.business.create({ data: { ...u, name: "A biz", slug: "a-biz", type: "SAAS" } })
  ).id;
  ids.checklistItem = (
    await prisma.businessChecklistItem.create({
      data: { ...u, businessId: ids.business, stage: "IDEA", text: "A step" },
    })
  ).id;
  ids.kpi = (
    await prisma.businessKpi.create({
      data: { ...u, businessId: ids.business, name: "MRR", unit: "INR" },
    })
  ).id;
  ids.chatSession = (await prisma.chatSession.create({ data: u })).id;
  ids.chatMessage = (
    await prisma.chatMessage.create({
      data: { ...u, sessionId: ids.chatSession, role: "USER", content: "A private message" },
    })
  ).id;
  ids.memory = (
    await prisma.aiMemory.create({
      data: {
        ...u,
        kind: "FACT",
        content: "A secret fact",
        status: "PENDING",
        sourceType: "CHAT_MESSAGE",
      },
    })
  ).id;
  ids.nudge = (
    await prisma.nudge.create({
      data: { ...u, kind: "TEST", title: "A nudge", body: "Body", dedupeKey: "a-nudge" },
    })
  ).id;
  ids.aiAction = (
    await prisma.aiAction.create({
      data: {
        ...u,
        type: "CREATE_TASK",
        tier: 2,
        status: "PENDING",
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
        payload: { title: "A proposal" },
        sourceType: "CHAT_MESSAGE",
      },
    })
  ).id;
  ids.category = (
    await prisma.financeCategory.create({ data: { ...u, name: "A food", class: "SPEND" } })
  ).id;
  ids.alias = (
    await prisma.financeCategoryAlias.create({
      data: { ...u, sourceName: "Food", categoryId: ids.category },
    })
  ).id;
  ids.noteRule = (
    await prisma.financeNoteRule.create({ data: { ...u, pattern: "card paid", class: "SPEND" } })
  ).id;
  ids.importBatch = (
    await prisma.importBatch.create({
      data: { ...u, source: "FINANCE_CLARITY_CSV", contentHash: "a-hash", status: "PREVIEW" },
    })
  ).id;
  ids.token = (
    await prisma.apiToken.create({
      data: { ...u, name: "A planner", secretHash: "x", scopes: ["IMPORT_PLANNER"] },
    })
  ).id;
  ids.person = (await prisma.person.create({ data: { ...u, name: "A mother" } })).id;
  ids.contactLog = (
    await prisma.contactLog.create({
      data: { ...u, personId: ids.person, contactedOn: day("2026-11-20") },
    })
  ).id;
  ids.keyDate = (
    await prisma.keyDate.create({ data: { ...u, title: "A birthday", date: day("2026-12-20") } })
  ).id;
  ids.focus = (
    await prisma.focus.create({
      data: { ...u, text: "A focus", startDate: day("2026-11-01"), endDate: day("2027-01-29") },
    })
  ).id;
  ids.vision = (await prisma.vision.create({ data: { ...u, title: "A vision", sortOrder: 0 } })).id;
  ids.lifeEvent = (
    await prisma.lifeEvent.create({
      data: { ...u, date: day("2020-01-01"), title: "A event", kind: "FAMILY" },
    })
  ).id;
  ids.profileSection = (await prisma.profileSection.create({ data: { ...u, key: "BASICS" } })).id;
  ids.revision = (
    await prisma.profileRevision.create({
      data: { ...u, sectionId: ids.profileSection, version: 1, author: "RULES" },
    })
  ).id;
  ids.review = (await prisma.review.create({ data: { ...u, weekStart: day(MONDAY) } })).id;
  await prisma.reviewPillar.create({
    data: { ...u, reviewId: ids.review, pillarId: ids.pillar },
  });
  ids.medication = (
    await prisma.medication.create({
      data: {
        ...u,
        name: "A pill",
        dose: "1 tab",
        startDate: day("2026-11-01"),
        timesMin: [480],
      },
    })
  ).id;
  ids.checkup = (await prisma.checkup.create({ data: { ...u, type: "Blood test" } })).id;
  ids.push = (
    await prisma.pushSubscription.create({
      data: {
        ...u,
        endpoint: "https://push.example.test/a",
        p256dh: "k",
        auth: "a",
        deviceLabel: "A phone",
      },
    })
  ).id;
  ids.feedback = (
    await prisma.rankingFeedback.create({
      data: { ...u, candidateKey: "TASK:x", kind: "SNOOZE", untilDate: day("2026-12-31") },
    })
  ).id;
  ids.timeBlock = (
    await prisma.timeBlock.create({
      data: {
        ...u,
        date: day("2026-12-01"),
        startMin: 540,
        endMin: 600,
        title: "A block",
        kind: "DEEP_WORK",
      },
    })
  ).id;
  ids.templateBlock = (
    await prisma.templateBlock.create({
      data: {
        ...u,
        workMode: "WFH",
        startMin: 540,
        endMin: 600,
        title: "A template",
        kind: "DEEP_WORK",
      },
    })
  ).id;
}

async function callAsB(
  route: string,
  method: string,
  params: Record<string, string>,
  body?: unknown,
) {
  const mod = (await import(path.join(API_ROOT, route, "route.ts"))) as Record<string, unknown>;
  const handler = mod[method] as Handler;
  let url = `${ORIGIN}/api/${route}`;
  for (const [k, v] of Object.entries(params)) url = url.replace(`[${k}]`, v);
  const res = await handler(
    new NextRequest(url, {
      method,
      headers: {
        origin: ORIGIN,
        cookie: `plos_session=${tokenB}`,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { params: Promise.resolve(params) },
  );
  const text = await res.text();
  let code: string | undefined;
  try {
    code = (JSON.parse(text) as { error?: { code?: string } }).error?.code;
  } catch {
    // Streams and downloads aren't JSON; the status still has to be a refusal.
  }
  return { status: res.status, code };
}

beforeAll(async () => {
  await prisma.user.deleteMany();
  const a = await prisma.user.create({ data: { email: "own-a@example.test", passwordHash: "x" } });
  const b = await prisma.user.create({ data: { email: "own-b@example.test", passwordHash: "x" } });
  await ensureDefaultPillars(prisma, b.id);
  await seedOwnerA(a.id);
  ids.userB = b.id;
  tokenB = (await createSession(b.id, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("linked ids in request bodies (API §2.2 rule 3)", () => {
  const post = async (route: string, body: Record<string, unknown>, params = {}) =>
    callAsB(route, "POST", params, body);

  it.each([
    ["tasks", { title: "x", projectId: "project" }, "projectId"],
    ["tasks", { title: "x", goalId: "goal" }, "goalId"],
    ["tasks", { title: "x", businessId: "business" }, "businessId"],
    ["tasks", { title: "x", personId: "person" }, "personId"],
    ["tasks", { title: "x", pillarId: "pillar" }, "pillarId"],
    ["projects", { title: "x", businessId: "business" }, "businessId"],
    ["goals", { title: "x", habitId: "habit" }, "habitId"],
    ["habits", { title: "x", pillarId: "pillar" }, "pillarId"],
    ["learning", { title: "x", pillarId: "pillar" }, "pillarId"],
    ["key-dates", { title: "x", date: "2026-12-24", personId: "person" }, "personId"],
    ["notes", { title: "x", pillarId: "pillar" }, "pillarId"],
    ["memories", { content: "x", kind: "FACT", pillarId: "pillar" }, "pillarId"],
    ["finance/aliases", { sourceName: "Groceries", categoryId: "category" }, "categoryId"],
  ] as const)("POST /api/%s refuses A's %s", async (route, template, field) => {
    const body = { ...template, [field]: ids[template[field as keyof typeof template] as string] };
    const res = await post(route, body);
    expect([404, 422], `${route} ${field} -> ${res.status} ${res.code}`).toContain(res.status);
  });

  it.each([
    ["blocks", { startMin: 600, endMin: 660, title: "x", kind: "DEEP_WORK" }, "taskId", "task"],
    ["blocks", { startMin: 600, endMin: 660, title: "x", kind: "DEEP_WORK" }, "habitId", "habit"],
    [
      "blocks",
      { startMin: 600, endMin: 660, title: "x", kind: "DEEP_WORK" },
      "projectId",
      "project",
    ],
    ["schedule-task", { startMin: 600, endMin: 660 }, "taskId", "task"],
  ] as const)(
    "POST /api/planning/days/:date/%s refuses A's %s",
    async (action, template, field, resource) => {
      const res = await post(
        `planning/days/[date]/${action}`,
        { ...template, [field]: ids[resource] },
        { date: "2026-12-02" },
      );
      expect([404, 422], `${action} ${field} -> ${res.status} ${res.code}`).toContain(res.status);
      const leaked = await prisma.timeBlock.count({
        where: { OR: [{ taskId: ids.task }, { habitId: ids.habit }, { projectId: ids.project }] },
      });
      expect(leaked).toBe(0);
    },
  );

  it("POST /api/planning/days/:date/fill does not schedule A's task", async () => {
    const res = await post(
      "planning/days/[date]/fill",
      { tasks: [{ taskId: ids.task }] },
      { date: "2026-12-03" },
    );
    expect(res.status).not.toBe(500);
    expect(await prisma.timeBlock.count({ where: { taskId: ids.task } })).toBe(0);
  });

  it.each([
    ["noteId", "note"],
    ["inboxItemId", "inboxItem"],
  ])("POST /api/attachments refuses A's %s", async (field, resource) => {
    // B's own upload path, so the parent's ownership is what refuses it.
    const res = await post("attachments", {
      path: `${ids.userB}/files/00000000-0000-4000-8000-00000000000b`,
      name: "x",
      [field]: ids[resource],
    });
    expect(res.status).toBe(404);
  });

  it("no row of B's points at A's parents", async () => {
    const [tasks, projects, goals, keyDates, aliases] = await Promise.all([
      prisma.task.count({
        where: {
          OR: [
            { projectId: ids.project },
            { goalId: ids.goal },
            { businessId: ids.business },
            { personId: ids.person },
            { pillarId: ids.pillar },
          ],
          NOT: { id: ids.task },
        },
      }),
      prisma.project.count({ where: { businessId: ids.business } }),
      prisma.goal.count({ where: { habitId: ids.habit } }),
      prisma.keyDate.count({ where: { personId: ids.person } }),
      prisma.financeCategoryAlias.count({
        where: { categoryId: ids.category, NOT: { id: ids.alias } },
      }),
    ]);
    expect({ tasks, projects, goals, keyDates, aliases }).toEqual({
      tasks: 0,
      projects: 0,
      goals: 0,
      keyDates: 0,
      aliases: 0,
    });
  });
});

describe("cross-user ownership sweep", { timeout: 120_000 }, () => {
  it("covers every route with an owned id in its path", () => {
    const unmapped = ownedRoutes.filter((r) => paramsFor(r) === null);
    expect(unmapped, "add these routes to RESOURCE_BY_PREFIX").toEqual([]);
    expect(ownedRoutes.length).toBeGreaterThan(60);
  });

  it("never lets owner B read, change or delete owner A's rows", async () => {
    const before = await snapshotA();
    const refusals: string[] = [];
    const handlers = new Set<string>();
    const reachedLookup = new Set<string>();

    for (const route of ownedRoutes) {
      // Ownership is under test here, not the shared AI rate limit (API §11).
      await prisma.rateLimit.deleteMany();
      const mod = (await import(path.join(API_ROOT, route, "route.ts"))) as Record<string, unknown>;
      const params = paramsFor(route)!;
      for (const method of METHODS.filter((m) => typeof mod[m] === "function")) {
        handlers.add(`${method} ${route}`);
        const bodies = method === "GET" || method === "DELETE" ? [undefined] : BODIES;
        for (const body of bodies) {
          const { status, code } = await callAsB(route, method, params, body);
          const label = `${method} /api/${route} ${JSON.stringify(body ?? null)} -> ${status} ${code ?? ""}`;
          if (status === 404) reachedLookup.add(`${method} ${route}`);
          if (status !== 404 && status !== 422) refusals.push(label);
        }
      }
    }

    expect(refusals, "B must get NOT_FOUND or VALIDATION_FAILED only").toEqual([]);
    expect(await snapshotA(), "A's rows changed").toBe(before);
    // Most handlers must actually reach the ownership lookup, not just fail validation.
    const onlyValidation = [...handlers].filter((h) => !reachedLookup.has(h));
    expect(onlyValidation.length / handlers.size, onlyValidation.join("\n")).toBeLessThan(0.2);
  });
});

import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as approveRoute } from "@/app/api/ai-actions/[id]/approve/route";
import { POST as rejectRoute } from "@/app/api/ai-actions/[id]/reject/route";
import { GET as actionGet } from "@/app/api/ai-actions/[id]/route";
import { POST as undoRoute } from "@/app/api/ai-actions/[id]/undo/route";
import { POST as bulkRoute } from "@/app/api/ai-actions/bulk/route";
import { GET as approvalsGet } from "@/app/api/approvals/route";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import {
  APPROVAL_TTL_MS,
  UNDO_WINDOW_MS,
  expirePendingActions,
  proposeAction,
} from "@/server/approvals/service";

/** IMPLEMENTATION-PLAN 5.2: AI action log and approvals core. */
const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let token = "";

async function call<T = unknown>(
  handler: Handler,
  path: string,
  opts: { method?: string; body?: unknown; params?: Record<string, string> } = {},
) {
  const res = await handler(
    new NextRequest(`${ORIGIN}${path}`, {
      method: opts.method ?? "POST",
      headers: {
        origin: ORIGIN,
        cookie: `plos_session=${token}`,
        ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
    opts.params ? { params: Promise.resolve(opts.params) } : undefined,
  );
  return {
    status: res.status,
    json: (await res.json()) as {
      ok: boolean;
      data: T;
      meta?: { nextCursor: string | null; total: number };
      error?: { code: string; fields?: Record<string, string> };
    },
  };
}

const propose = (
  payload: Record<string, unknown>,
  sourceType: "CHAT_MESSAGE" | "REVIEW" = "CHAT_MESSAGE",
) =>
  proposeAction(userId, {
    type: "task.create",
    payload,
    reason: "Mentioned in chat",
    sourceType,
    sourceId: "m1",
  });

beforeEach(async () => {
  await prisma.user.deleteMany();
  const user = await prisma.user.create({ data: { email: "ai@example.test", passwordHash: "x" } });
  userId = user.id;
  token = (await createSession(userId, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("proposeAction tiers", () => {
  it("tier 1 applies at once with a 24 h undo window", async () => {
    const action = await propose({ title: "Draft the newsletter" });
    expect(action).toMatchObject({ tier: 1, status: "APPLIED", target: { type: "task" } });
    const task = await prisma.task.findUniqueOrThrow({ where: { id: action!.target!.id } });
    expect(task.title).toBe("Draft the newsletter");
    const row = await prisma.aiAction.findUniqueOrThrow({ where: { id: action!.id } });
    expect(Math.round((row.undoUntil!.getTime() - Date.now()) / 3_600_000)).toBe(
      UNDO_WINDOW_MS / 3_600_000,
    );
  });

  it("tier 2 waits for approval for 7 days and creates nothing", async () => {
    const action = await propose({ title: "Buy a standing desk" });
    expect(action).toMatchObject({ tier: 2, status: "PENDING", target: null });
    expect(await prisma.task.count()).toBe(0);
    const row = await prisma.aiAction.findUniqueOrThrow({ where: { id: action!.id } });
    expect(Math.round((row.expiresAt!.getTime() - Date.now()) / 86_400_000)).toBe(
      APPROVAL_TTL_MS / 86_400_000,
    );
  });

  it("tier 3 and unknown types are dropped without a record", async () => {
    expect(
      await proposeAction(userId, { type: "task.delete", payload: {}, sourceType: "CHAT_MESSAGE" }),
    ).toBeNull();
    expect(
      await proposeAction(userId, { type: "log_expense", payload: {}, sourceType: "CHAT_MESSAGE" }),
    ).toBeNull();
    expect(await prisma.aiAction.count()).toBe(0);
  });
});

describe("approvals API", () => {
  it("lists pending proposals soonest first, with type filter and count", async () => {
    await propose({ title: "Pay the electricity bill" });
    await propose({ title: "Book a blood test" });
    await propose({ title: "Tidy the desk" }, "REVIEW");
    await propose({ title: "Draft the newsletter" }); // tier 1: not listed
    const all = await call<Array<{ title: string; approvalType: string }>>(
      approvalsGet as Handler,
      "/api/approvals",
      {
        method: "GET",
      },
    );
    expect(all.status).toBe(200);
    expect(all.json.meta?.total).toBe(3);
    expect(all.json.data.map((a) => a.approvalType).sort()).toEqual(["HEALTH", "MONEY", "TASK"]);

    const money = await call<unknown[]>(approvalsGet as Handler, "/api/approvals?type=MONEY", {
      method: "GET",
    });
    expect(money.json.data).toHaveLength(1);

    const page = await call<Array<{ id: string }>>(
      approvalsGet as Handler,
      "/api/approvals?limit=2",
      { method: "GET" },
    );
    expect(page.json.data).toHaveLength(2);
    const next = await call<Array<{ id: string }>>(
      approvalsGet as Handler,
      `/api/approvals?limit=2&cursor=${page.json.meta?.nextCursor}`,
      { method: "GET" },
    );
    expect(next.json.data).toHaveLength(1);

    // The last item of the page is decided before the next page is asked for.
    await prisma.aiAction.update({
      where: { id: page.json.data[1]!.id },
      data: { status: "REJECTED" },
    });
    const after = await call<Array<{ id: string }>>(
      approvalsGet as Handler,
      `/api/approvals?limit=2&cursor=${page.json.meta?.nextCursor}`,
      { method: "GET" },
    );
    expect(after.json.data).toEqual(next.json.data);
    const gone = await call<unknown[]>(approvalsGet as Handler, "/api/approvals?cursor=gone", {
      method: "GET",
    });
    expect(gone.json.data).toEqual([]);
  });

  it("approve applies the (edited) payload once; it is re-validated", async () => {
    const action = await propose({ title: "Buy a standing desk" });
    const approve = (body: unknown) =>
      call<{ target: { id: string } }>(
        approveRoute as Handler,
        `/api/ai-actions/${action!.id}/approve`,
        {
          body,
          params: { id: action!.id },
        },
      );

    const invalid = await approve({ editedPayload: { title: "" } });
    expect(invalid.status).toBe(422);
    expect(Object.keys(invalid.json.error?.fields ?? {})).toContain("payload.title");

    const ok = await approve({ editedPayload: { title: "Buy a cheaper desk" } });
    expect(ok.status).toBe(200);
    const task = await prisma.task.findUniqueOrThrow({ where: { id: ok.json.data.target.id } });
    expect(task.title).toBe("Buy a cheaper desk");
    // Both what the AI proposed and what the owner approved are kept.
    expect(await prisma.aiAction.findUniqueOrThrow({ where: { id: action!.id } })).toMatchObject({
      payload: { title: "Buy a cheaper desk" },
      proposedPayload: { title: "Buy a standing desk" },
    });
    const plain = await propose({ title: "Buy a lamp" });
    await call(approveRoute as Handler, `/api/ai-actions/${plain!.id}/approve`, {
      body: {},
      params: { id: plain!.id },
    });
    expect(
      (await prisma.aiAction.findUniqueOrThrow({ where: { id: plain!.id } })).proposedPayload,
    ).toBeNull();
    await prisma.task.deleteMany({ where: { title: "Buy a lamp" } });
    expect((await approve({})).status).toBe(409);
    expect(await prisma.task.count()).toBe(1);
  });

  it("approve re-checks ownership of linked items and closes it if they're gone", async () => {
    const stranger = await prisma.user.create({
      data: { email: "s@example.test", passwordHash: "x" },
    });
    const theirs = await prisma.project.create({
      data: { userId: stranger.id, title: "Theirs", type: "PERSONAL" },
    });
    const action = await propose({ title: "Pay the deposit", projectId: theirs.id });
    const res = await call(approveRoute as Handler, `/api/ai-actions/${action!.id}/approve`, {
      body: {},
      params: { id: action!.id },
    });
    expect(res.status).toBe(404);
    expect(await prisma.task.count()).toBe(0);
    expect((await prisma.aiAction.findUniqueOrThrow({ where: { id: action!.id } })).status).toBe(
      "FAILED",
    );
  });

  it("reject records the decision; expired proposals can't be decided", async () => {
    const a = await propose({ title: "Invest in the index fund" });
    const rejected = await call<{ action: { status: string } }>(
      rejectRoute as Handler,
      `/api/ai-actions/${a!.id}/reject`,
      {
        params: { id: a!.id },
      },
    );
    expect(rejected.json.data.action.status).toBe("REJECTED");

    const b = await propose({ title: "Prepay the loan" });
    await prisma.aiAction.update({
      where: { id: b!.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const late = await call(approveRoute as Handler, `/api/ai-actions/${b!.id}/approve`, {
      body: {},
      params: { id: b!.id },
    });
    expect(late.status).toBe(409);
    expect((await prisma.aiAction.findUniqueOrThrow({ where: { id: b!.id } })).status).toBe(
      "EXPIRED",
    );
  });

  it("the expiry job closes old proposals", async () => {
    const a = await propose({ title: "Buy a bike" });
    await prisma.aiAction.update({
      where: { id: a!.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(await expirePendingActions()).toBe(1);
    expect((await prisma.aiAction.findUniqueOrThrow({ where: { id: a!.id } })).status).toBe(
      "EXPIRED",
    );
  });

  it("undo removes an untouched tier-1 item inside the window only", async () => {
    const a = await propose({ title: "Draft the newsletter" });
    const undo = (id: string) =>
      call(undoRoute as Handler, `/api/ai-actions/${id}/undo`, { params: { id } });
    expect((await undo(a!.id)).status).toBe(200);
    expect(await prisma.task.count()).toBe(0);
    expect((await undo(a!.id)).status).toBe(409);

    const edited = await propose({ title: "Plan the trip" });
    await new Promise((r) => setTimeout(r, 5));
    await prisma.task.update({
      where: { id: edited!.target!.id },
      data: { title: "Plan the Goa trip" },
    });
    expect((await undo(edited!.id)).status).toBe(409);
    expect(await prisma.task.count()).toBe(1);

    const late = await propose({ title: "Read chapter 2" });
    await prisma.aiAction.update({
      where: { id: late!.id },
      data: { undoUntil: new Date(Date.now() - 1000) },
    });
    expect((await undo(late!.id)).status).toBe(409);
  });

  it("undo keeps an idea the owner has added a file to since", async () => {
    const idea = await proposeAction(userId, {
      type: "idea.create",
      payload: { text: "A garden bench" },
      reason: "Mentioned in chat",
      sourceType: "CHAT_MESSAGE",
      sourceId: "m1",
    });
    const inboxItemId = idea!.target!.id;
    const file = { name: "Plan.pdf", contentType: "application/pdf", sizeBytes: 10 };
    const path = `${userId}/files/00000000-0000-4000-8000-000000000001`;
    await prisma.attachment.create({ data: { ...file, userId, inboxItemId, path } });
    const undo = () =>
      call(undoRoute as Handler, `/api/ai-actions/${idea!.id}/undo`, { params: { id: idea!.id } });
    expect((await undo()).status).toBe(409);
    expect(await prisma.attachment.count()).toBe(1);

    await prisma.attachment.deleteMany();
    expect((await undo()).status).toBe(200);
    expect(await prisma.inboxItem.count()).toBe(0);
  });

  it("bulk decides each item separately", async () => {
    const a = await propose({ title: "Buy a lamp" });
    const b = await propose({ title: "Buy a chair" });
    await prisma.aiAction.update({ where: { id: b!.id }, data: { status: "REJECTED" } });
    const res = await call<{ results: Array<{ id: string; ok: boolean; errorCode?: string }> }>(
      bulkRoute as Handler,
      "/api/ai-actions/bulk",
      { body: { ids: [a!.id, b!.id, "missing"], decision: "APPROVE" } },
    );
    expect(res.json.data.results).toEqual([
      { id: a!.id, ok: true },
      { id: b!.id, ok: false, errorCode: "CONFLICT" },
      { id: "missing", ok: false, errorCode: "NOT_FOUND" },
    ]);
  });

  it("another user's action is NOT_FOUND everywhere", async () => {
    const mine = await propose({ title: "Buy a lamp" });
    const stranger = await prisma.user.create({
      data: { email: "t@example.test", passwordHash: "x" },
    });
    token = (await createSession(stranger.id, "vitest")).token;
    const id = mine!.id;
    expect(
      (await call(actionGet as Handler, `/api/ai-actions/${id}`, { method: "GET", params: { id } }))
        .status,
    ).toBe(404);
    expect(
      (
        await call(approveRoute as Handler, `/api/ai-actions/${id}/approve`, {
          body: {},
          params: { id },
        })
      ).status,
    ).toBe(404);
    expect(
      (await call(rejectRoute as Handler, `/api/ai-actions/${id}/reject`, { params: { id } }))
        .status,
    ).toBe(404);
    expect(
      (await call(undoRoute as Handler, `/api/ai-actions/${id}/undo`, { params: { id } })).status,
    ).toBe(404);
  });
});

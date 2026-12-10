import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as boardGet } from "@/app/api/board/route";
import { POST as checklistPost } from "@/app/api/businesses/[id]/checklist/route";
import { POST as kpisPost } from "@/app/api/businesses/[id]/kpis/route";
import {
  DELETE as businessDelete,
  GET as businessGet,
  PATCH as businessPatch,
} from "@/app/api/businesses/[id]/route";
import { POST as stagePost } from "@/app/api/businesses/[id]/stage/route";
import { GET as businessesGet, POST as businessesPost } from "@/app/api/businesses/route";
import { PATCH as itemPatch } from "@/app/api/checklist-items/[id]/route";
import { POST as confirmPost } from "@/app/api/imports/[id]/confirm/route";
import { PATCH as mappingsPatch } from "@/app/api/imports/[id]/mappings/route";
import { POST as csvPost } from "@/app/api/imports/finance-clarity/route";
import { PUT as entryPut } from "@/app/api/kpis/[id]/entries/[weekStart]/route";
import { PATCH as kpiPatch } from "@/app/api/kpis/[id]/route";
import { POST as tasksPost } from "@/app/api/tasks/route";
import { addDays, todayIst, toDbDate, weekStart } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { ensureStarterRoutine } from "@/server/planning/service";

/** 11.2 Businesses core (PRD §7.10, API §7.12). */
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
  opts: {
    method?: string;
    body?: unknown;
    form?: FormData;
    params?: Record<string, string>;
    as?: "other";
    path?: string;
  } = {},
) {
  const headers: Record<string, string> = {
    origin: ORIGIN,
    cookie: `plos_session=${opts.as === "other" ? otherToken : token}`,
  };
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const res = await handler(
    new NextRequest(`${ORIGIN}${opts.path ?? "/api/businesses"}`, {
      method: opts.method ?? "GET",
      headers,
      ...(body ? { body } : {}),
    }),
    opts.params ? { params: Promise.resolve(opts.params) } : undefined,
  );
  return {
    status: res.status,
    json: (await res.json()) as {
      data: T;
      meta?: Record<string, unknown>;
      error?: { code: string; fields?: Record<string, string> };
    },
  };
}

interface Business {
  id: string;
  slug: string;
  stage: string;
  northStarKpiId: string | null;
  checklist: Array<{ id: string; stage: string; doneAt: string | null }>;
  kpis: Array<{ id: string; entries: Array<{ weekStart: string; value: number }> }>;
  profitAndLoss: Array<{ month: string; income: string; expenses: string; profit: string }>;
  tasks: Array<{ title: string }>;
}

const create = (body: Record<string, unknown>, as?: "other") =>
  call<Business>(businessesPost, { method: "POST", body, ...(as ? { as } : {}) });
const detail = async (id: string) =>
  (await call<Business>(businessGet, { params: { id } })).json.data;

/** A fake applied import batch to hang transactions on. */
async function batch() {
  return prisma.importBatch.create({
    data: {
      userId,
      source: "FINANCE_CLARITY_CSV",
      contentHash: `h-${Math.random()}`,
      status: "APPLIED",
    },
  });
}
async function category(name: string, cls: "INCOME" | "SPEND") {
  return prisma.financeCategory.create({ data: { userId, name, class: cls } });
}

beforeEach(async () => {
  await prisma.financeTransaction.deleteMany();
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "biz@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  await ensureDefaultPillars(prisma, userId);
  await ensureStarterRoutine(userId);
  const other = await prisma.user.create({
    data: { email: "biz2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterAll(async () => {
  await prisma.financeTransaction.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("businesses", () => {
  it("creates at Idea with its default checklist; slugs are unique and valid", async () => {
    const res = await create({ name: "Acme Course", slug: "acme", type: "EDUCATION" });
    expect(res.status).toBe(201);
    const b = await detail(res.json.data.id);
    expect(b.stage).toBe("IDEA");
    expect(b.checklist.filter((c) => c.stage === "IDEA")).toHaveLength(3);

    expect((await create({ name: "Again", slug: "acme", type: "SAAS" })).json.error?.code).toBe(
      "CONFLICT",
    );
    expect((await create({ name: "Bad", slug: "Not ok!", type: "SAAS" })).json.error?.code).toBe(
      "VALIDATION_FAILED",
    );
    // Another owner can use the same slug and can't see this business.
    expect((await create({ name: "Theirs", slug: "acme", type: "SAAS" }, "other")).status).toBe(
      201,
    );
    const foreign = await call(businessGet, { params: { id: b.id }, as: "other" });
    expect(foreign.status).toBe(404);
  });

  it("moves stages with a checklist for the new stage, but not while archived", async () => {
    const id = (await create({ name: "Acme", slug: "acme", type: "SAAS" })).json.data.id;
    const first = (await detail(id)).checklist[0]!;
    await call(itemPatch, { method: "PATCH", params: { id: first.id }, body: { done: true } });

    const moved = await call<Business>(stagePost, {
      method: "POST",
      params: { id },
      body: { stage: "VALIDATE" },
    });
    expect(moved.json.data.stage).toBe("VALIDATE");
    const after = await detail(id);
    expect(after.checklist.filter((c) => c.stage === "VALIDATE")).toHaveLength(3);
    expect(after.checklist.find((c) => c.id === first.id)?.doneAt).not.toBeNull();

    await call(checklistPost, {
      method: "POST",
      params: { id },
      body: { stage: "VALIDATE", text: "Post in two founder groups" },
    });
    expect((await detail(id)).checklist.filter((c) => c.stage === "VALIDATE")).toHaveLength(4);

    await call(businessPatch, { method: "PATCH", params: { id }, body: { archived: true } });
    const blocked = await call(stagePost, {
      method: "POST",
      params: { id },
      body: { stage: "BUILD" },
    });
    expect(blocked.status).toBe(409);
  });

  it("allows at most 5 active KPIs, records weekly values and sets a north star", async () => {
    const id = (await create({ name: "Acme", slug: "acme", type: "SAAS" })).json.data.id;
    const kpis: string[] = [];
    for (const name of ["Users", "Signups", "Calls", "Posts", "Demos"]) {
      const res = await call<{ id: string }>(kpisPost, {
        method: "POST",
        params: { id },
        body: { name, unit: "count", target: 10 },
      });
      expect(res.status).toBe(201);
      kpis.push(res.json.data.id);
    }
    const sixth = await call(kpisPost, {
      method: "POST",
      params: { id },
      body: { name: "More", unit: "x" },
    });
    expect(sixth.status).toBe(409);
    const dupe = await call(kpiPatch, {
      method: "PATCH",
      params: { id: kpis[1]! },
      body: { name: "Users" },
    });
    expect(dupe.status).toBe(409);

    const week = weekStart(today);
    const saved = await call<{ value: number }>(entryPut, {
      method: "PUT",
      params: { id: kpis[0]!, weekStart: week },
      body: { value: 4 },
    });
    expect(saved.json.data.value).toBe(4);
    await call(entryPut, {
      method: "PUT",
      params: { id: kpis[0]!, weekStart: week },
      body: { value: 6 },
    });
    const future = await call(entryPut, {
      method: "PUT",
      params: { id: kpis[0]!, weekStart: addDays(week, 7) },
      body: { value: 1 },
    });
    expect(future.json.error?.code).toBe("VALIDATION_FAILED");

    const star = await call<Business>(businessPatch, {
      method: "PATCH",
      params: { id },
      body: { northStarKpiId: kpis[0] },
    });
    expect(star.json.data.northStarKpiId).toBe(kpis[0]);
    const list = await call<Array<{ northStar: { value: number; target: number } }>>(businessesGet);
    expect(list.json.data[0]?.northStar).toMatchObject({ value: 6, target: 10 });

    // Archiving frees a slot and drops it as the north star.
    await call(kpiPatch, { method: "PATCH", params: { id: kpis[0]! }, body: { archived: true } });
    expect((await detail(id)).northStarKpiId).toBeNull();
    const again = await call(kpisPost, {
      method: "POST",
      params: { id },
      body: { name: "More", unit: "x" },
    });
    expect(again.status).toBe(201);
  });
});

describe("profit and loss from #biz- tags (FR-BIZ-04, FR-FIN-13)", () => {
  it("links tagged rows on creation and sums income, expenses and the second income", async () => {
    const b = await batch();
    const income = await category("Consulting", "INCOME");
    const spend = await category("Hosting", "SPEND");
    const row = (
      fp: string,
      amount: string,
      cls: "INCOME" | "SPEND",
      note: string,
      on = today,
    ) => ({
      userId,
      importBatchId: b.id,
      occurredOn: toDbDate(on),
      direction: cls === "INCOME" ? ("INCOME" as const) : ("EXPENSE" as const),
      amount,
      sourceCategory: cls === "INCOME" ? "Consulting" : "Hosting",
      categoryId: cls === "INCOME" ? income.id : spend.id,
      class: cls,
      classSource: "CATEGORY" as const,
      note,
      fingerprint: fp,
    });
    await prisma.financeTransaction.createMany({
      data: [
        row("a", "5000.00", "INCOME", "Invoice #biz-acme"),
        row("b", "1200.00", "SPEND", "Server #BIZ-Acme"),
        row("c", "900.00", "SPEND", "Other #biz-acme-labs"),
        row("d", "300.00", "SPEND", "No tag"),
      ],
    });
    await prisma.user.update({ where: { id: userId }, data: { secondIncomeTarget: "50000" } });

    const id = (await create({ name: "Acme", slug: "acme", type: "SAAS" })).json.data.id;
    expect(await prisma.financeTransaction.count({ where: { businessId: id } })).toBe(2);
    const month = (await detail(id)).profitAndLoss.at(-1)!;
    expect(month).toMatchObject({ income: "5000.00", expenses: "1200.00", profit: "3800.00" });

    const list = await call<Array<{ profitLast30: string }>>(businessesGet);
    expect(list.json.data[0]?.profitLast30).toBe("3800.00");
    expect(list.json.meta?.secondIncome).toEqual({ last30Days: "5000.00", target: "50000.00" });
    const board = await call<{ secondIncome: { last30Days: string } }>(boardGet, {
      path: "/api/board",
    });
    expect(board.json.data.secondIncome.last30Days).toBe("5000.00");

    // Deleting the business keeps the transactions, unlinked.
    await call(businessDelete, { method: "DELETE", params: { id } });
    expect(await prisma.financeTransaction.count({ where: { userId } })).toBe(4);
  });

  it("links imported rows to the business named by their tag", async () => {
    const id = (await create({ name: "Acme", slug: "acme", type: "SAAS" })).json.data.id;
    const csv = [
      "Date,Category,Amount,Note,Type,Savings correction,Payment method",
      `"${today}","Consulting","2500","Invoice #biz-acme","income","",""`,
      `"${today}","Groceries","400","Weekly shopping","expense","",""`,
    ].join("\n");
    const form = new FormData();
    form.set("file", new File([csv], "financial-clarity-all.csv", { type: "text/csv" }));
    const up = await call<{ id: string }>(csvPost, {
      method: "POST",
      form,
      path: "/api/imports/finance-clarity",
    });
    const importId = up.json.data.id;
    await call(mappingsPatch, {
      method: "PATCH",
      params: { id: importId },
      body: {
        mappings: [
          { sourceName: "Consulting", newCategory: { name: "Consulting", class: "INCOME" } },
          { sourceName: "Groceries", newCategory: { name: "Groceries", class: "SPEND" } },
        ],
      },
    });
    const done = await call(confirmPost, { method: "POST", params: { id: importId } });
    expect(done.status).toBe(200);
    const linked = await prisma.financeTransaction.findMany({ where: { userId, businessId: id } });
    expect(linked.map((t) => t.sourceCategory)).toEqual(["Consulting"]);
  });
});

describe("links from tasks and projects", () => {
  it("accepts only the owner's business on a task", async () => {
    const id = (await create({ name: "Acme", slug: "acme", type: "SAAS" })).json.data.id;
    const task = await call(tasksPost, {
      method: "POST",
      path: "/api/tasks",
      body: { title: "Draft the pricing page", businessId: id },
    });
    expect(task.status).toBe(201);
    expect((await detail(id)).tasks.map((t) => t.title)).toEqual(["Draft the pricing page"]);
    const foreign = await call(tasksPost, {
      method: "POST",
      path: "/api/tasks",
      body: { title: "Not mine", businessId: id },
      as: "other",
    });
    expect(foreign.status).toBe(404);
  });
});

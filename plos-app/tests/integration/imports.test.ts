import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as listGet } from "@/app/api/imports/route";
import { POST as csvPost } from "@/app/api/imports/finance-clarity/route";
import { DELETE as importDelete, GET as importGet } from "@/app/api/imports/[id]/route";
import { PATCH as mappingsPatch } from "@/app/api/imports/[id]/mappings/route";
import { POST as confirmPost } from "@/app/api/imports/[id]/confirm/route";
import { POST as undoPost } from "@/app/api/imports/[id]/undo/route";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import { expirePreviews } from "@/server/imports/service";

/** IMPLEMENTATION-PLAN 9.4: the CSV import pipeline (API §7.11, ARCHITECTURE §5.3). */
const ORIGIN = "http://localhost:3000";
const V2 = "Date,Category,Amount,Note,Type,Savings correction,Payment method";
const EXAMPLE = readFileSync(
  join(process.cwd(), "tests", "fixtures", "finance-clarity", "v2-example.csv"),
  "utf8",
);
let userId = "";
let token = "";
let otherToken = "";

type Handler = (req: NextRequest, ctx?: unknown) => Promise<NextResponse>;
interface Json {
  ok: boolean;
  data: Record<string, unknown> & { id: string };
  error?: { code: string };
  meta?: Record<string, unknown>;
}

async function call(
  handler: unknown,
  method: string,
  path: string,
  options: { body?: unknown; form?: FormData; params?: Record<string, string>; as?: "other" } = {},
) {
  const headers: Record<string, string> = {
    origin: ORIGIN,
    cookie: `plos_session=${options.as ? otherToken : token}`,
  };
  let body: BodyInit | undefined;
  if (options.form) body = options.form;
  else if (options.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  const res = await (handler as Handler)(
    new NextRequest(`${ORIGIN}${path}`, { method, headers, ...(body ? { body } : {}) }),
    { params: Promise.resolve(options.params ?? {}) },
  );
  return { status: res.status, json: (await res.json()) as Json };
}

const fileForm = (text: string, name = "financial-clarity-all-2026-12-08.csv") => {
  const form = new FormData();
  form.set("file", new File([text], name, { type: "text/csv" }));
  return form;
};
const upload = (text: string, as?: "other") =>
  call(csvPost, "POST", "/api/imports/finance-clarity", {
    form: fileForm(text),
    ...(as ? { as } : {}),
  });
const confirm = (id: string, as?: "other", body?: unknown) =>
  call(confirmPost, "POST", `/api/imports/${id}/confirm`, {
    params: { id },
    ...(as ? { as } : {}),
    ...(body ? { body } : {}),
  });
const undo = (id: string, as?: "other") =>
  call(undoPost, "POST", `/api/imports/${id}/undo`, { params: { id }, ...(as ? { as } : {}) });
const mapAll = (id: string, names: Record<string, string>) =>
  call(mappingsPatch, "PATCH", `/api/imports/${id}/mappings`, {
    params: { id },
    body: {
      mappings: Object.entries(names).map(([sourceName, cls]) => ({
        sourceName,
        newCategory: { name: sourceName, class: cls },
      })),
    },
  });
const EXAMPLE_MAP = {
  Groceries: "SPEND",
  Salary: "INCOME",
  "Credit card bill": "SPEND",
  "Emergency fund": "SAVING_TRANSFER",
  "Savings correction": "SPEND",
};

beforeEach(async () => {
  await prisma.financeTransaction.deleteMany();
  await prisma.user.deleteMany();
  userId = (
    await prisma.user.create({ data: { email: "imports@example.test", passwordHash: "x" } })
  ).id;
  token = (await createSession(userId, "vitest")).token;
  const other = await prisma.user.create({
    data: { email: "imports2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterAll(async () => {
  await prisma.financeTransaction.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("CSV import (FR-FIN-01, FR-FIN-02)", () => {
  it("previews, refuses unmapped categories, then applies the mapped file", async () => {
    const up = await upload(EXAMPLE);
    expect(up.status).toBe(201);
    const id = up.json.data.id;
    expect(up.json.data).toMatchObject({
      formatVersion: "fc-csv-v2",
      status: "PREVIEW",
      counts: { rows: 5, new: 5, duplicate: 0, invalid: 0 },
      autoClassified: [
        { rule: "PAYMENT_METHOD", count: 1 },
        { rule: "SAVINGS_CORRECTION", count: 1 },
      ],
    });
    expect(up.json.data.unmappedSources).toHaveLength(5);

    const early = await confirm(id);
    expect(early).toMatchObject({ status: 422, json: { error: { code: "IMPORT_UNMAPPED" } } });
    expect(await prisma.financeTransaction.count()).toBe(0);

    const mapped = await mapAll(id, EXAMPLE_MAP);
    expect(mapped.status).toBe(200);
    expect(mapped.json.data.unmappedSources).toEqual([]);
    expect(mapped.json.data.totals).toEqual({
      SPEND: "1250.50",
      INCOME: "85000.00",
      SAVING_TRANSFER: "5000.00",
      DEBT_PAYMENT: "12000.00",
      RECONCILIATION: "2000.00",
    });

    const done = await confirm(id);
    expect(done.status).toBe(200);
    expect(done.json.data).toMatchObject({ status: "APPLIED", newCount: 5, duplicateCount: 0 });
    const rows = await prisma.financeTransaction.findMany({
      where: { userId },
      orderBy: { occurredOn: "desc" },
    });
    expect(rows.map((r) => [r.class, r.classSource, r.paymentMethod])).toEqual([
      ["SPEND", "CATEGORY", "CREDIT_CARD"],
      ["INCOME", "CATEGORY", null],
      ["DEBT_PAYMENT", "PAYMENT_METHOD", "CREDIT_CARD_PAYMENT"],
      ["SAVING_TRANSFER", "CATEGORY", null],
      ["RECONCILIATION", "SAVINGS_CORRECTION", null],
    ]);
    const batch = await prisma.importBatch.findUniqueOrThrow({ where: { id } });
    expect(batch).toMatchObject({ status: "APPLIED", preview: null, newCount: 5 });

    // Applied: no more preview, and it can't be confirmed again.
    expect((await confirm(id)).json.error?.code).toBe("IMPORT_EXPIRED");
    const history = await call(listGet, "GET", "/api/imports");
    expect(history.json.data).toEqual([
      expect.objectContaining({ id, status: "APPLIED", counts: expect.any(Object) }),
    ]);
    expect(JSON.stringify(history.json.data)).not.toContain("Weekly shopping");
  });

  it("imports nothing on a re-import and only new rows from an overlapping export", async () => {
    const first = (await upload(EXAMPLE)).json.data.id;
    await mapAll(first, EXAMPLE_MAP);
    await confirm(first);

    const again = await upload(EXAMPLE);
    expect(again.json.data.counts).toMatchObject({ new: 0, duplicate: 5 });
    expect((await confirm(again.json.data.id)).json.data).toMatchObject({
      newCount: 0,
      duplicateCount: 5,
    });

    const later = `${EXAMPLE}"2026-12-07","Groceries","300","","expense","","cash"\n`;
    const overlap = await upload(later);
    expect(overlap.json.data.counts).toMatchObject({ rows: 6, new: 1, duplicate: 5 });
    expect((await confirm(overlap.json.data.id)).json.data).toMatchObject({ newCount: 1 });
    expect(await prisma.financeTransaction.count({ where: { userId } })).toBe(6);
  });

  it("skips rows whose category was renamed at the source, unless told to include them (D-12)", async () => {
    const first = (await upload(EXAMPLE)).json.data.id;
    await mapAll(first, EXAMPLE_MAP);
    await confirm(first);

    const renamed = EXAMPLE.replace("Groceries", "Food & home");
    const again = await upload(renamed);
    const id = again.json.data.id;
    expect(again.json.data).toMatchObject({
      counts: { rows: 5, new: 0, duplicate: 5, likelyDuplicate: 1 },
      likelyDuplicates: [{ sourceCategory: "Food & home", existingCategory: "Groceries" }],
    });
    await mapAll(id, { "Food & home": "SPEND" });
    expect((await confirm(id)).json.data).toMatchObject({
      newCount: 0,
      duplicateCount: 5,
      likelyDuplicateCount: 1,
    });
    expect(await prisma.financeTransaction.count({ where: { userId } })).toBe(5);

    const third = (await upload(renamed)).json.data.id;
    expect(
      (await confirm(third, undefined, { includeLikelyDuplicates: true })).json.data,
    ).toMatchObject({ newCount: 1, duplicateCount: 4, likelyDuplicateCount: 0 });
    expect(await prisma.financeTransaction.count({ where: { userId } })).toBe(6);
  });

  it("undoes an applied import once: only its rows go, and the file imports again (D-12)", async () => {
    const first = (await upload(EXAMPLE)).json.data.id;
    await mapAll(first, EXAMPLE_MAP);
    expect((await undo(first)).status).toBe(409); // Not applied yet.
    await confirm(first);
    const later = `${EXAMPLE}"2026-12-07","Groceries","300","","expense","","cash"\n`;
    const second = (await upload(later)).json.data.id;
    await confirm(second);

    expect((await undo(first, "other")).status).toBe(404);
    const undone = await undo(first);
    expect(undone.json.data).toMatchObject({ batchId: first, removedCount: 5 });
    expect(await prisma.financeTransaction.findMany({ where: { userId } })).toEqual([
      expect.objectContaining({ importBatchId: second }),
    ]);
    const history = await call(listGet, "GET", "/api/imports");
    expect(history.json.data).toContainEqual(
      expect.objectContaining({ id: first, status: "EXPIRED", errorCode: "UNDONE" }),
    );
    expect((await undo(first)).json.error?.code).toBe("CONFLICT");

    const again = (await upload(EXAMPLE)).json.data.id;
    expect((await confirm(again)).json.data).toMatchObject({ newCount: 5, duplicateCount: 0 });
  });

  it("saves mappings all together, and reuses a category with the same name", async () => {
    const id = (await upload(EXAMPLE)).json.data.id;
    const mine = await prisma.financeCategory.create({
      data: { userId, name: "Food", class: "SPEND", archivedAt: new Date() },
    });
    const patch = (mappings: unknown[]) =>
      call(mappingsPatch, "PATCH", `/api/imports/${id}/mappings`, {
        params: { id },
        body: { mappings },
      });
    const failed = await patch([
      { sourceName: "Salary", newCategory: { name: "Salary", class: "INCOME" } },
      { sourceName: "Groceries", categoryId: "missing" },
    ]);
    expect(failed.status).toBe(404);
    expect(await prisma.financeCategory.count({ where: { userId } })).toBe(1);
    expect(await prisma.financeCategoryAlias.count({ where: { userId } })).toBe(0);

    const ok = await patch([
      { sourceName: "Groceries", newCategory: { name: "food", class: "SPEND" } },
      { sourceName: "Emergency fund", newCategory: { name: "Food", class: "SPEND" } },
    ]);
    expect(ok.status).toBe(200);
    const aliases = await prisma.financeCategoryAlias.findMany({ where: { userId } });
    expect(aliases.map((a) => a.categoryId)).toEqual([mine.id, mine.id]);
    expect(
      (await prisma.financeCategory.findUniqueOrThrow({ where: { id: mine.id } })).archivedAt,
    ).toBeNull();
  });

  it("blocks a file with invalid rows and lists them", async () => {
    const bad = `${V2}\n"2026-02-30","Food","10","","expense","",""\n"2026-01-01","Food","10","","income","","credit-card"`;
    const up = await upload(bad);
    expect(up.json.data).toMatchObject({
      counts: { rows: 2, invalid: 2 },
      invalidRows: [
        { row: 2, column: "Date" },
        { row: 3, column: "Payment method" },
      ],
    });
    expect((await confirm(up.json.data.id)).json.error?.code).toBe("IMPORT_INVALID_ROWS");
  });

  it("rejects other files by header, type and size", async () => {
    expect((await upload("Name,Amount\nx,1")).json.error?.code).toBe("IMPORT_INVALID_FORMAT");
    const notForm = await call(csvPost, "POST", "/api/imports/finance-clarity", { body: {} });
    expect(notForm.status).toBe(415);
    const big = await upload(`${V2}\n${"x".repeat(4 * 1024 * 1024)}`);
    expect(big.status).toBe(413);
  });

  it("rolls back everything when the apply fails part-way", async () => {
    const id = (await upload(EXAMPLE)).json.data.id;
    await mapAll(id, EXAMPLE_MAP);
    const real = prisma.$transaction.bind(prisma) as (
      fn: (tx: unknown) => Promise<unknown>,
      options?: unknown,
    ) => Promise<unknown>;
    const spy = vi.spyOn(prisma, "$transaction").mockImplementationOnce(((
      fn: (tx: unknown) => Promise<unknown>,
      options?: unknown,
    ) =>
      real(
        (tx) =>
          fn(
            new Proxy(tx as object, {
              get: (target, prop) =>
                prop === "importBatch"
                  ? {
                      updateMany: () => {
                        throw new Error("simulated failure");
                      },
                    }
                  : Reflect.get(target, prop),
            }),
          ),
        options,
      )) as never);
    const res = await confirm(id);
    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(await prisma.financeTransaction.count({ where: { userId } })).toBe(0);
    expect(await prisma.importBatch.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: "PREVIEW",
    });
  });

  it("expires previews after 24 hours", async () => {
    const id = (await upload(EXAMPLE)).json.data.id;
    await prisma.importBatch.update({
      where: { id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const res = await call(importGet, "GET", `/api/imports/${id}`, { params: { id } });
    expect(res.json.error?.code).toBe("IMPORT_EXPIRED");
    expect(await prisma.importBatch.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: "EXPIRED",
      preview: null,
    });

    const other = (await upload(EXAMPLE)).json.data.id;
    expect(await expirePreviews(new Date(Date.now() + 25 * 3_600_000))).toBe(1);
    expect((await confirm(other)).json.error?.code).toBe("IMPORT_EXPIRED");
  });

  it("keeps imports to their owner", async () => {
    const id = (await upload(EXAMPLE)).json.data.id;
    const opts = { params: { id }, as: "other" as const };
    expect((await call(importGet, "GET", `/api/imports/${id}`, opts)).status).toBe(404);
    expect((await confirm(id, "other")).status).toBe(404);
    expect((await call(importDelete, "DELETE", `/api/imports/${id}`, opts)).status).toBe(404);
    const theirCategory = await prisma.financeCategory.create({
      data: {
        userId: (await prisma.user.findFirstOrThrow({ where: { email: "imports2@example.test" } }))
          .id,
        name: "Theirs",
        class: "SPEND",
      },
    });
    const steal = await call(mappingsPatch, "PATCH", `/api/imports/${id}/mappings`, {
      params: { id },
      body: { mappings: [{ sourceName: "Groceries", categoryId: theirCategory.id }] },
    });
    expect(steal.status).toBe(404);
    expect((await call(listGet, "GET", "/api/imports", { as: "other" })).json.data).toEqual([]);

    expect(
      (await call(importDelete, "DELETE", `/api/imports/${id}`, { params: { id } })).status,
    ).toBe(200);
    expect(await prisma.importBatch.count({ where: { id } })).toBe(0);
  });
});

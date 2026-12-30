import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET } from "@/app/api/search/route";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";

/** Universal search (API §7.6a). Made-up data only. */
const ORIGIN = "http://localhost:3000";

let token = "";
let userId = "";
let otherId = "";

async function find(q: string, cookie = token) {
  const res = await GET(
    new NextRequest(`${ORIGIN}/api/search?${new URLSearchParams({ q })}`, {
      headers: { origin: ORIGIN, cookie: `plos_session=${cookie}` },
    }),
  );
  const json = (await res.json()) as { data?: Array<{ type: string; title: string }> };
  return { status: res.status, results: json.data ?? [] };
}

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "find@example.test", passwordHash: "x" } }))
    .id;
  otherId = (await prisma.user.create({ data: { email: "find2@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("GET /api/search", () => {
  it("finds the owner's records and never another user's", async () => {
    await prisma.task.create({ data: { userId, title: "Renew the Zebra permit" } });
    await prisma.inboxItem.create({ data: { userId, content: "zebra crossing idea" } });
    await prisma.task.create({ data: { userId: otherId, title: "Zebra secret" } });

    const { status, results } = await find("zebra");

    expect(status).toBe(200);
    expect(results.map((r) => r.title).sort()).toEqual([
      "Renew the Zebra permit",
      "zebra crossing idea",
    ]);
  });

  it("needs every word and leaves out converted inbox items", async () => {
    await prisma.task.create({ data: { userId, title: "Zebra permit" } });
    await prisma.inboxItem.create({
      data: { userId, content: "zebra permit", state: "CONVERTED", convertedType: "task" },
    });

    expect((await find("zebra permit")).results.map((r) => r.type)).toEqual(["task"]);
    expect((await find("zebra giraffe")).results).toEqual([]);
  });

  it("refuses a short query and a missing session", async () => {
    expect((await find("z")).status).toBe(422);
    expect((await find("zebra", "nope")).status).toBe(401);
  });
});

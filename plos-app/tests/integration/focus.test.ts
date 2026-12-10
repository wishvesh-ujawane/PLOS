import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH as focusPatch } from "@/app/api/focus/[id]/route";
import { GET as focusGet, POST as focusPost } from "@/app/api/focus/route";
import { POST as uploadSign } from "@/app/api/uploads/sign/route";
import { DELETE as visionDelete, PATCH as visionPatch } from "@/app/api/visions/[id]/route";
import { POST as visionsReorder } from "@/app/api/visions/reorder/route";
import { GET as visionsGet, POST as visionsPost } from "@/app/api/visions/route";
import { addDays, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import { runNudgeDetectors } from "@/server/nudges/service";

/** IMPLEMENTATION-PLAN 6.7: 90-day focus, vision board and signed uploads (API §7.4). */
const storage = vi.hoisted(() => ({
  objects: new Map<string, "image/png" | "other" | "too_large">(),
  removed: [] as string[],
}));

vi.mock("@/server/storage", () => ({
  storageConfigured: () => true,
  signUpload: async (path: string) => ({
    uploadUrl: `https://storage.test/upload/${path}?token=t`,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  }),
  signRead: async (path: string) => `https://storage.test/read/${path}?token=t`,
  inspectImage: async (path: string) => storage.objects.get(path) ?? null,
  removeObjects: async (paths: string[]) => {
    storage.removed.push(...paths);
    for (const p of paths) storage.objects.delete(p);
  },
}));

const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let otherId = "";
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
      error?: { code: string; fields?: Record<string, string> };
    },
  };
}

interface Focus {
  id: string;
  text: string;
  startDate: string;
  endDate: string;
  status: string;
  dayNumber: number;
  ended: boolean;
}

interface Vision {
  id: string;
  title: string;
  imagePath: string | null;
  imageUrl: string | null;
  targetDate: string | null;
}

const addVision = async (body: Record<string, unknown>) => {
  const res = await call<Vision>(visionsPost, "/api/visions", { method: "POST", body });
  expect(res.status).toBe(201);
  return res.json.data;
};

beforeEach(async () => {
  storage.objects.clear();
  storage.removed.length = 0;
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "focus@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  otherId = (
    await prisma.user.create({ data: { email: "focus2@example.test", passwordHash: "x" } })
  ).id;
  otherToken = (await createSession(otherId, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("90-day focus", () => {
  it("starts one active focus with a 90-day window and day number", async () => {
    expect((await call(focusGet, "/api/focus")).json.data).toBeNull();
    const start = addDays(today, -9);
    const res = await call<Focus>(focusPost, "/api/focus", {
      method: "POST",
      body: { text: "Ship PLOS v2", why: "Run my life from one place", startDate: start },
    });
    expect(res.status).toBe(201);
    expect(res.json.data).toMatchObject({
      startDate: start,
      endDate: addDays(start, 89),
      status: "ACTIVE",
      dayNumber: 10,
      ended: false,
    });

    const again = await call(focusPost, "/api/focus", {
      method: "POST",
      body: { text: "Another", startDate: today },
    });
    expect(again.status).toBe(409);

    const id = res.json.data.id;
    const done = await call<Focus>(focusPatch, "/x", {
      method: "PATCH",
      body: { status: "COMPLETED" },
      params: { id },
    });
    expect(done.json.data.status).toBe("COMPLETED");
    expect((await call(focusGet, "/api/focus")).json.data).toBeNull();
    expect(
      (
        await call(focusPost, "/api/focus", {
          method: "POST",
          body: { text: "Next", startDate: today },
        })
      ).status,
    ).toBe(201);
    // Reopening the old one would make two active focuses.
    expect(
      (
        await call(focusPatch, "/x", {
          method: "PATCH",
          body: { status: "ACTIVE" },
          params: { id },
        })
      ).status,
    ).toBe(409);
  });

  it("keeps focuses private and enforces the 90-day CHECK", async () => {
    const f = await call<Focus>(focusPost, "/api/focus", {
      method: "POST",
      body: { text: "Mine", startDate: today },
    });
    expect((await call(focusGet, "/api/focus", { as: "other" })).json.data).toBeNull();
    expect(
      (
        await call(focusPatch, "/x", {
          method: "PATCH",
          body: { text: "Theirs" },
          params: { id: f.json.data.id },
          as: "other",
        })
      ).status,
    ).toBe(404);
    await expect(
      prisma.focus.create({
        data: {
          userId: otherId,
          text: "Bad",
          startDate: toDbDate(today),
          endDate: toDbDate(addDays(today, 30)),
        },
      }),
    ).rejects.toThrow(/focuses_ninety_days_check/);
  });

  it("nudges once the 90 days have passed", async () => {
    const start = addDays(today, -95);
    await prisma.focus.create({
      data: {
        userId,
        text: "Old",
        startDate: toDbDate(start),
        endDate: toDbDate(addDays(start, 89)),
      },
    });
    const focus = await call<Focus>(focusGet, "/api/focus");
    expect(focus.json.data).toMatchObject({ dayNumber: 90, ended: true });
    await runNudgeDetectors(userId);
    expect(
      await prisma.nudge.count({ where: { userId, kind: "focus_ended", dismissedAt: null } }),
    ).toBe(1);
  });
});

describe("vision board", () => {
  it("adds, edits, reorders, archives and deletes visions", async () => {
    const a = await addVision({ title: "Trip to Japan", icon: "🗾" });
    const b = await addVision({ title: "Own home", targetDate: addDays(today, 400) });
    expect(a.imageUrl).toBeNull();

    const edited = await call<Vision>(visionPatch, "/x", {
      method: "PATCH",
      body: { title: "Japan in spring" },
      params: { id: a.id },
    });
    expect(edited.json.data.title).toBe("Japan in spring");

    const reordered = await call<Vision[]>(visionsReorder, "/x", {
      method: "POST",
      body: { ids: [b.id, a.id] },
    });
    expect(reordered.json.data.map((v) => v.id)).toEqual([b.id, a.id]);

    await call(visionPatch, "/x", {
      method: "PATCH",
      body: { archived: true },
      params: { id: b.id },
    });
    expect((await call<Vision[]>(visionsGet, "/api/visions")).json.data.map((v) => v.id)).toEqual([
      a.id,
    ]);

    expect(
      (await call(visionDelete, "/x", { method: "DELETE", params: { id: a.id } })).status,
    ).toBe(200);
    expect(await prisma.vision.count({ where: { userId } })).toBe(1);
  });

  it("returns 404 for other users' visions", async () => {
    const v = await addVision({ title: "Mine" });
    const params = { id: v.id };
    expect(
      (
        await call(visionPatch, "/x", {
          method: "PATCH",
          body: { title: "x" },
          params,
          as: "other",
        })
      ).status,
    ).toBe(404);
    expect((await call(visionDelete, "/x", { method: "DELETE", params, as: "other" })).status).toBe(
      404,
    );
    expect(
      (await call(visionsReorder, "/x", { method: "POST", body: { ids: [v.id] }, as: "other" }))
        .status,
    ).toBe(404);
    expect((await call<Vision[]>(visionsGet, "/api/visions", { as: "other" })).json.data).toEqual(
      [],
    );
  });

  it("nudges when a vision's date is near, then again when it passes", async () => {
    const v = await addVision({ title: "Marathon", targetDate: addDays(today, 3) });
    await runNudgeDetectors(userId);
    await runNudgeDetectors(userId);
    const keys = async () =>
      (await prisma.nudge.findMany({ where: { userId, kind: "vision_date" } })).map(
        (n) => n.dedupeKey,
      );
    expect(await keys()).toEqual([`vision_date:${v.id}:${addDays(today, 3)}:soon`]);
    await prisma.vision.update({
      where: { id: v.id },
      data: { targetDate: toDbDate(addDays(today, -1)) },
    });
    await runNudgeDetectors(userId);
    expect(await keys()).toContain(`vision_date:${v.id}:${addDays(today, -1)}:passed`);
  });
});

describe("vision images", () => {
  const sign = (body: Record<string, unknown>, as?: "other") =>
    call<{ uploadUrl: string; path: string; expiresAt: string }>(uploadSign, "/api/uploads/sign", {
      method: "POST",
      body: { kind: "VISION_IMAGE", ...body },
      as,
    });

  it("signs uploads under the user's folder and rejects wrong types and sizes", async () => {
    const ok = await sign({ contentType: "image/png", sizeBytes: 1000 });
    expect(ok.status).toBe(200);
    expect(ok.json.data.path).toMatch(new RegExp(`^${userId}/vision/[0-9a-f-]{36}$`));
    expect(ok.json.data.uploadUrl).toContain(ok.json.data.path);

    expect((await sign({ contentType: "image/gif", sizeBytes: 1000 })).status).toBe(415);
    expect((await sign({ contentType: "image/png", sizeBytes: 5 * 1024 * 1024 + 1 })).status).toBe(
      413,
    );
  });

  it("attaches only the owner's uploaded, sniffed image and deletes it with the vision", async () => {
    const { path } = (await sign({ contentType: "image/png", sizeBytes: 1000 })).json.data;

    // Not uploaded yet.
    const missing = await call(visionsPost, "/api/visions", {
      method: "POST",
      body: { title: "Car", imagePath: path },
    });
    expect(missing.status).toBe(422);
    expect(missing.json.error?.fields?.imagePath).toBeTruthy();

    // Someone else's path.
    const theirs = `${otherId}/vision/00000000-0000-4000-8000-000000000000`;
    storage.objects.set(theirs, "image/png");
    expect(
      (
        await call(visionsPost, "/api/visions", {
          method: "POST",
          body: { title: "x", imagePath: theirs },
        })
      ).status,
    ).toBe(422);

    // Not really an image: rejected and removed.
    storage.objects.set(path, "other");
    expect(
      (
        await call(visionsPost, "/api/visions", {
          method: "POST",
          body: { title: "x", imagePath: path },
        })
      ).status,
    ).toBe(415);
    expect(storage.removed).toEqual([path]);

    // Bigger than declared when signing (the signed URL can't cap it): rejected and removed.
    const { path: big } = (await sign({ contentType: "image/png", sizeBytes: 1000 })).json.data;
    storage.objects.set(big, "too_large");
    expect(
      (
        await call(visionsPost, "/api/visions", {
          method: "POST",
          body: { title: "x", imagePath: big },
        })
      ).status,
    ).toBe(413);
    expect(storage.removed).toContain(big);

    storage.objects.set(path, "image/png");
    const v = await addVision({ title: "Car", imagePath: path });
    expect(v.imageUrl).toBe(`https://storage.test/read/${path}?token=t`);

    // Replacing the image removes the old one.
    const { path: next } = (await sign({ contentType: "image/png", sizeBytes: 1000 })).json.data;
    storage.objects.set(next, "image/png");
    await call(visionPatch, "/x", {
      method: "PATCH",
      body: { imagePath: next },
      params: { id: v.id },
    });
    expect(storage.removed).toContain(path);

    await call(visionDelete, "/x", { method: "DELETE", params: { id: v.id } });
    expect(storage.removed).toContain(next);
  });

  it("the image path CHECK blocks paths outside the owner's folder", async () => {
    await expect(
      prisma.vision.create({
        data: { userId, title: "x", imagePath: `${otherId}/vision/abc`, sortOrder: 0 },
      }),
    ).rejects.toThrow(/visions_image_path_check/);
  });
});

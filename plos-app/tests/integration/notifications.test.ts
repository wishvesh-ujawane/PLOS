import { NextRequest, type NextResponse } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as prefsGet, PUT as prefsPut } from "@/app/api/notifications/prefs/route";
import { POST as testPost } from "@/app/api/notifications/test/route";
import { DELETE as deviceDelete } from "@/app/api/push/subscriptions/[id]/route";
import { GET as devicesGet, POST as devicesPost } from "@/app/api/push/subscriptions/route";
import { istDayRange, toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import { jobContext } from "@/server/jobs/schedule";
import { jobsStopped } from "@/server/jobs/status";
import { dispatchNotifications } from "@/server/notifications/dispatcher";
import {
  capturedEmails,
  clearCapturedEmails,
  setEmailResponder,
} from "@/server/notifications/email";
import { defaultPrefs } from "@/server/notifications/prefs";
import { capturedFcm, clearCapturedFcm, setFcmResponder } from "@/server/notifications/fcm";
import { capturedPushes, clearCapturedPushes, setPushResponder } from "@/server/notifications/push";

/** 12.1–12.4: preferences, devices, test sends and the dispatcher on a fixed clock. */
const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

const DAY = "2026-12-09"; // a Wednesday
let userId = "";
let token = "";
let otherToken = "";

/** An instant at IST hh:mm on `date`. */
const at = (hours: number, minutes = 0, date = DAY) =>
  new Date(istDayRange(date).start.getTime() + (hours * 60 + minutes) * 60_000);
const dispatch = (now: Date) => dispatchNotifications(userId, jobContext(now));

async function call<T = unknown>(
  handler: Handler,
  opts: { method?: string; body?: unknown; params?: Record<string, string>; as?: string } = {},
) {
  const res = await handler(
    new NextRequest(`${ORIGIN}/api/x`, {
      method: opts.method ?? "GET",
      headers: {
        origin: ORIGIN,
        cookie: `plos_session=${opts.as ?? token}`,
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

const device = (n = 1) => ({
  endpoint: `https://push.example.test/sub/${n}`,
  keys: { p256dh: `p256dh-${n}`, auth: `auth-${n}` },
  deviceLabel: "Android · Chrome",
});

const APP_TOKEN = "fcm-registration-token:APA91b-made-up_0123456789";
const appDevice = () => ({
  kind: "FCM",
  token: APP_TOKEN,
  deviceLabel: "Android app · Test phone",
});

const logs = () =>
  prisma.notificationLog.findMany({
    where: { userId },
    orderBy: [{ createdAt: "asc" }, { key: "asc" }],
    select: { key: true, type: true, channel: true, status: true, attempts: true, errorCode: true },
  });

beforeEach(async () => {
  await prisma.user.deleteMany();
  await prisma.rateLimit.deleteMany();
  await prisma.jobRun.deleteMany();
  userId = (await prisma.user.create({ data: { email: "nt@example.test", passwordHash: "x" } })).id;
  token = (await createSession(userId, "vitest")).token;
  const other = await prisma.user.create({
    data: { email: "nt2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
  clearCapturedEmails();
  clearCapturedPushes();
  clearCapturedFcm();
});

afterEach(() => {
  setPushResponder(null);
  setFcmResponder(null);
  setEmailResponder(null);
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.jobRun.deleteMany();
  await prisma.$disconnect();
});

describe("preferences (FR-NOT-01..02)", () => {
  it("starts from the defaults and replaces the whole set", async () => {
    const first =
      await call<
        Array<{ type: string; channel: string; enabled: boolean; timeMin: number | null }>
      >(prefsGet);
    expect(first.json.data).toHaveLength(14);
    expect(first.json.data[0]).toEqual({
      type: "MORNING_BRIEF",
      channel: "PUSH",
      enabled: true,
      timeMin: 390,
    });
    expect(first.json.data[1]).toMatchObject({ channel: "EMAIL", enabled: false });

    const prefs = defaultPrefs().map((p) =>
      p.type === "MORNING_BRIEF" ? { ...p, timeMin: 420, enabled: p.channel === "EMAIL" } : p,
    );
    const saved = await call<Array<{ enabled: boolean; timeMin: number | null }>>(prefsPut, {
      method: "PUT",
      body: { prefs },
    });
    expect(saved.status).toBe(200);
    expect(saved.json.data.slice(0, 2)).toEqual([
      expect.objectContaining({ channel: "PUSH", enabled: false, timeMin: 420 }),
      expect.objectContaining({ channel: "EMAIL", enabled: true, timeMin: 420 }),
    ]);

    const broken = prefs.map((p, i) =>
      i === 0 ? { ...p, timeMin: 500 } : i === 6 ? { ...p, timeMin: 30 } : p,
    );
    const bad = await call(prefsPut, { method: "PUT", body: { prefs: broken } });
    expect(bad.status).toBe(422);
    expect(bad.json.error?.code).toBe("VALIDATION_FAILED");
    expect(await call(prefsPut, { method: "PUT", body: { prefs: prefs.slice(1) } })).toMatchObject({
      status: 422,
    });
  });
});

describe("devices and test sends (FR-NOT-05)", () => {
  it("registers a device once, never returns its keys, and only its owner can remove it", async () => {
    expect(
      (await call<{ id: string }>(devicesPost, { method: "POST", body: device() })).status,
    ).toBe(201);
    const again = await call<{ id: string }>(devicesPost, {
      method: "POST",
      body: { ...device(), deviceLabel: "Windows · Edge" },
    });
    const list = await call<Array<Record<string, unknown>>>(devicesGet);
    expect(list.json.data).toEqual([
      expect.objectContaining({
        id: again.json.data.id,
        deviceLabel: "Windows · Edge",
        active: true,
      }),
    ]);
    expect(JSON.stringify(list.json.data)).not.toContain("p256dh");

    const foreign = await call(deviceDelete, {
      method: "DELETE",
      params: { id: again.json.data.id },
      as: otherToken,
    });
    expect(foreign.json.error?.code).toBe("NOT_FOUND");
    expect(
      (await call(deviceDelete, { method: "DELETE", params: { id: again.json.data.id } })).status,
    ).toBe(200);
  });

  it("sends a test by push or email; a gone device is deactivated", async () => {
    const none = await call<{ status: string }>(testPost, {
      method: "POST",
      body: { channel: "PUSH" },
    });
    expect(none.json.data.status).toBe("SKIPPED");

    await call(devicesPost, { method: "POST", body: device() });
    const sent = await call<{ status: string }>(testPost, {
      method: "POST",
      body: { channel: "PUSH" },
    });
    expect(sent.json.data.status).toBe("SENT");
    expect(JSON.parse(capturedPushes()[0]!.payload)).toMatchObject({ title: "Test notification" });

    setPushResponder(() => 410);
    const gone = await call<{ status: string }>(testPost, {
      method: "POST",
      body: { channel: "PUSH" },
    });
    expect(gone.json.data.status).toBe("FAILED");
    expect(await prisma.pushSubscription.findFirst({ where: { userId } })).toMatchObject({
      active: false,
    });

    const email = await call<{ status: string }>(testPost, {
      method: "POST",
      body: { channel: "EMAIL" },
    });
    expect(email.json.data.status).toBe("SENT");
    expect(capturedEmails().at(-1)).toMatchObject({
      to: "nt@example.test",
      subject: "Test notification",
    });
  });

  it("registers the Android app by its token, which is never returned (FR-MOB-08)", async () => {
    const first = await call<{ id: string }>(devicesPost, { method: "POST", body: appDevice() });
    expect(first.status).toBe(201);
    const again = await call<{ id: string }>(devicesPost, { method: "POST", body: appDevice() });
    expect(again.json.data.id).toBe(first.json.data.id);

    const list = await call<Array<Record<string, unknown>>>(devicesGet);
    expect(list.json.data).toEqual([
      expect.objectContaining({ kind: "FCM", deviceLabel: "Android app · Test phone" }),
    ]);
    expect(JSON.stringify(list.json.data)).not.toContain(APP_TOKEN);
    expect(await prisma.pushSubscription.findFirstOrThrow({ where: { userId } })).toMatchObject({
      kind: "FCM",
      endpoint: APP_TOKEN,
      p256dh: null,
      auth: null,
    });

    const mixed = await call(devicesPost, {
      method: "POST",
      body: { ...appDevice(), keys: device().keys },
    });
    expect(mixed.status).toBe(422);
  });

  it("the database refuses a device whose keys don't match its kind", async () => {
    const insert = (
      kind: "WEB_PUSH" | "FCM",
      keys: { p256dh: string | null; auth: string | null },
    ) =>
      prisma.pushSubscription.create({
        data: { userId, kind, endpoint: `check-${kind}`, deviceLabel: "x", ...keys },
      });
    await expect(insert("FCM", { p256dh: "k", auth: "a" })).rejects.toThrow();
    await expect(insert("WEB_PUSH", { p256dh: null, auth: null })).rejects.toThrow();
    await expect(insert("WEB_PUSH", { p256dh: "k", auth: null })).rejects.toThrow();
  });

  it("sends the test to the Android app through FCM; a dropped token is deactivated", async () => {
    await call(devicesPost, { method: "POST", body: appDevice() });
    const sent = await call<{ status: string }>(testPost, {
      method: "POST",
      body: { channel: "PUSH" },
    });
    expect(sent.json.data.status).toBe("SENT");
    expect(capturedPushes()).toHaveLength(0);
    expect(capturedFcm()).toHaveLength(1);
    expect(capturedFcm()[0]!.token).toBe(APP_TOKEN);
    expect(JSON.parse(capturedFcm()[0]!.message)).toMatchObject({
      notification: { title: "Test notification" },
      data: { url: "/settings/notifications" },
    });

    setFcmResponder(() => 404);
    const gone = await call<{ status: string }>(testPost, {
      method: "POST",
      body: { channel: "PUSH" },
    });
    expect(gone.json.data.status).toBe("FAILED");
    expect(await prisma.pushSubscription.findFirst({ where: { userId } })).toMatchObject({
      active: false,
    });
  });
});

describe("dispatcher (12.4, fixed clock)", () => {
  it("sends the morning brief once: by email while no device can take a push", async () => {
    expect(await dispatch(at(6, 25))).toEqual({ due: 0, push: 0, email: 0 }); // quiet hours
    expect(await dispatch(at(6, 35))).toEqual({ due: 1, push: 0, email: 1 });
    expect(await dispatch(at(6, 40))).toMatchObject({ push: 0, email: 0 });
    expect(await logs()).toEqual([
      expect.objectContaining({
        key: `MORNING_BRIEF:${userId}:${DAY}:PUSH`,
        status: "SKIPPED",
        errorCode: "NO_DEVICE",
      }),
      expect.objectContaining({ key: `MORNING_BRIEF:${userId}:${DAY}:EMAIL`, status: "SENT" }),
    ]);
    expect(capturedEmails()).toHaveLength(1);
    expect(capturedEmails()[0]!.idempotencyKey).toBe(`MORNING_BRIEF:${userId}:${DAY}:EMAIL`);
  });

  it("pushes to a device and skips email; a 410 falls back to email", async () => {
    await call(devicesPost, { method: "POST", body: device() });
    expect(await dispatch(at(6, 35))).toEqual({ due: 1, push: 1, email: 0 });

    setPushResponder(() => 410);
    await prisma.healthLog.deleteMany({ where: { userId } });
    expect(await dispatch(at(21, 5))).toEqual({ due: 1, push: 0, email: 1 });
    expect(await prisma.pushSubscription.count({ where: { userId, active: true } })).toBe(0);
  });

  it("keeps quiet hours, except for medicine; skips a check-in already done", async () => {
    const quiet = { quietStartMin: 22 * 60, quietEndMin: 6 * 60 + 30 };
    await prisma.user.update({ where: { id: userId }, data: quiet });
    await prisma.healthLog.create({
      data: { userId, date: toDbDate(DAY), metric: "STEPS", value: 7000 },
    });
    await prisma.medication.create({
      data: {
        userId,
        name: "Test tablet",
        dose: "1 tablet",
        timesMin: [22 * 60 + 30],
        daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
        startDate: toDbDate("2026-12-01"),
        scheduleFrom: new Date("2026-12-01T00:00:00Z"),
      },
    });
    expect(await dispatch(at(21, 5))).toEqual({ due: 0, push: 0, email: 0 }); // checked in
    expect(await dispatch(at(22, 35))).toEqual({ due: 1, push: 0, email: 1 }); // medicine only
    expect((await logs()).map((l) => l.type)).toEqual(["MEDICATION", "MEDICATION"]);
  });

  it("retries an email that may pass later, up to 3 attempts", async () => {
    setEmailResponder(() => ({ outcome: "RETRY", errorCode: "rate_limit_exceeded" }));
    await dispatch(at(6, 35));
    await dispatch(at(6, 40));
    const failing = (await logs()).find((l) => l.channel === "EMAIL")!;
    expect(failing).toMatchObject({
      status: "FAILED",
      attempts: 2,
      errorCode: "RETRY:rate_limit_exceeded",
    });

    setEmailResponder(null);
    await dispatch(at(6, 45));
    expect((await logs()).find((l) => l.channel === "EMAIL")).toMatchObject({
      status: "SENT",
      attempts: 3,
    });
    await dispatch(at(6, 50));
    expect(capturedEmails()).toHaveLength(3);
  });

  it("tells you about approvals waiting more than a day, at their time", async () => {
    await prisma.aiAction.create({
      data: {
        userId,
        type: "goal.create",
        tier: 2,
        payload: { title: "A goal" },
        sourceType: "CHAT_MESSAGE",
        status: "PENDING",
        expiresAt: at(18, 0, "2026-12-14"),
        createdAt: at(9, 0, "2026-12-08"),
      },
    });
    expect(await dispatch(at(18, 5))).toEqual({ due: 1, push: 0, email: 1 });
    expect((await logs()).map((l) => l.type)).toContain("APPROVALS_WAITING");
  });

  it("leaves a timed reminder to the Android app: no push, and no email fallback on any tick", async () => {
    await call(devicesPost, { method: "POST", body: appDevice() });
    expect(await dispatch(at(6, 35))).toEqual({ due: 1, push: 0, email: 0 });
    expect(await dispatch(at(6, 40))).toMatchObject({ push: 0, email: 0 });
    expect(capturedFcm()).toHaveLength(0);
    expect(capturedEmails()).toHaveLength(0);
    expect(await logs()).toEqual([
      expect.objectContaining({
        key: `MORNING_BRIEF:${userId}:${DAY}:PUSH`,
        status: "SKIPPED",
        errorCode: "ON_DEVICE",
      }),
    ]);
  });

  it("falls back to email once the Android app hasn't been seen for a week (D-28)", async () => {
    await call(devicesPost, { method: "POST", body: appDevice() });
    const seen = (lastSeenAt: Date | null) =>
      prisma.pushSubscription.updateMany({ where: { userId }, data: { lastSeenAt } });
    await seen(at(7, 0, "2026-12-02"));
    expect(await dispatch(at(6, 35))).toEqual({ due: 1, push: 0, email: 0 });

    await seen(at(7, 0, "2026-12-01"));
    expect(await dispatch(at(21, 5))).toEqual({ due: 1, push: 0, email: 1 });
    expect(
      (await logs()).find((l) => l.type === "EVENING_CHECKIN" && l.channel === "PUSH"),
    ).toMatchObject({ status: "SKIPPED", errorCode: "NO_DEVICE" });

    // Opening the app registers it again.
    await call(devicesPost, { method: "POST", body: appDevice() });
    const device = await prisma.pushSubscription.findFirstOrThrow({ where: { userId } });
    expect(Date.now() - device.lastSeenAt!.getTime()).toBeLessThan(60_000);
  });

  it("sends a reminder set inside quiet hours when they end, once, for its own day (D-29)", async () => {
    await prisma.notificationPref.createMany({
      data: defaultPrefs().map((p) => ({
        userId,
        ...p,
        ...(p.type === "EVENING_CHECKIN" ? { timeMin: 23 * 60 } : { enabled: false }),
      })),
    });
    expect(await dispatch(at(23, 5))).toMatchObject({ due: 0 });
    expect(await dispatch(at(6, 15, "2026-12-10"))).toMatchObject({ due: 0 });
    expect(await dispatch(at(6, 30, "2026-12-10"))).toMatchObject({ due: 1, email: 1 });
    expect(await dispatch(at(6, 45, "2026-12-10"))).toMatchObject({ email: 0 });
    expect((await logs()).map((l) => l.key)).toContain(`EVENING_CHECKIN:${userId}:${DAY}:EMAIL`);
  });

  it("still sends the evening reminder when only sleep was logged that morning", async () => {
    await prisma.notificationPref.createMany({
      data: defaultPrefs().map((p) => ({
        userId,
        ...p,
        enabled: p.type === "EVENING_CHECKIN",
      })),
    });
    await prisma.healthLog.create({
      data: { userId, date: toDbDate(DAY), metric: "SLEEP_HOURS", value: 7 },
    });
    expect(await dispatch(at(21, 5))).toMatchObject({ due: 1 });
  });

  it("reminds of a dose just before midnight on the next day's first tick (D-29)", async () => {
    const med = await prisma.medication.create({
      data: {
        userId,
        name: "Test tablet",
        dose: "1 tablet",
        timesMin: [23 * 60 + 50],
        daysOfWeek: [3],
        startDate: toDbDate("2026-12-01"),
        scheduleFrom: at(0, 0, "2026-12-01"),
      },
    });
    expect(await dispatch(at(23, 45))).toMatchObject({ due: 0 });
    expect(await dispatch(at(0, 0, "2026-12-10"))).toEqual({ due: 1, push: 0, email: 1 });
    expect(await dispatch(at(0, 15, "2026-12-10"))).toMatchObject({ email: 0 });
    expect((await logs()).map((l) => l.key)).toContain(
      `MEDICATION:${med.id}@${23 * 60 + 50}:${DAY}:EMAIL`,
    );
    expect(await dispatch(at(1, 0, "2026-12-10"))).toMatchObject({ due: 0 });
  });

  it("still pushes a timed reminder to a browser when the Android app is registered too", async () => {
    await call(devicesPost, { method: "POST", body: appDevice() });
    await call(devicesPost, { method: "POST", body: device() });
    expect(await dispatch(at(6, 35))).toEqual({ due: 1, push: 1, email: 0 });
    expect(capturedPushes()).toHaveLength(1);
    expect(capturedFcm()).toHaveLength(0);
  });

  it("sends approvals waiting to the Android app through FCM; a failure falls back to email", async () => {
    await call(devicesPost, { method: "POST", body: appDevice() });
    const waiting = (createdAt: Date) =>
      prisma.aiAction.create({
        data: {
          userId,
          type: "goal.create",
          tier: 2,
          payload: { title: "A goal" },
          sourceType: "CHAT_MESSAGE",
          status: "PENDING",
          expiresAt: at(18, 0, "2026-12-16"),
          createdAt,
        },
      });
    await waiting(at(9, 0, "2026-12-08"));
    expect(await dispatch(at(18, 5))).toEqual({ due: 1, push: 1, email: 0 });
    expect(JSON.parse(capturedFcm()[0]!.message)).toMatchObject({
      notification: { title: "Waiting for you" },
      data: { url: "/approvals" },
      android: { collapse_key: "approvals-waiting" },
    });

    setFcmResponder(() => 503);
    expect(await dispatch(at(18, 5, "2026-12-10"))).toEqual({ due: 1, push: 0, email: 1 });
    expect(await prisma.pushSubscription.findFirst({ where: { userId } })).toMatchObject({
      active: true,
      failureCount: 1,
    });
  });
});

describe("scheduler health (ARCHITECTURE §14)", () => {
  it("flags stopped jobs only after ticks had been running", async () => {
    const now = at(12, 0);
    expect(await jobsStopped(now)).toBe(false);
    await prisma.jobRun.create({
      data: { key: "tick:test", job: "tick", status: "SUCCEEDED", startedAt: at(11, 40) },
    });
    expect(await jobsStopped(now)).toBe(false);
    expect(await jobsStopped(at(12, 15))).toBe(true);
  });
});

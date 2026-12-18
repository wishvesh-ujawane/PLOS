import { describe, expect, it, vi } from "vitest";
import type { LatestRelease } from "@/lib/validations/app-update";
import { keyValue, migrate } from "~/lib/store/database";
import { memoryDb } from "~/tests/memory-db";
import {
  createUpdateController,
  DISMISSED_KEY,
  LAST_CHECKED_KEY,
  type UpdateEffects,
} from "./controller";
import { CHECK_EVERY_MS, offerFor, sameChecksum, shouldCheck } from "./policy";

const SHA = "ab".repeat(32);
const release = (versionCode: number, min = 1): LatestRelease => ({
  status: "OK",
  versionCode,
  versionName: `0.1.${versionCode}`,
  notes: "- Faster sync.",
  sizeBytes: 41_000_000,
  sha256: SHA,
  publishedAt: "2026-12-18T04:00:00Z",
  minSupportedVersionCode: min,
});
const NOW = new Date("2026-12-18T10:00:00.000Z");

describe("update policy (ARCHITECTURE §19.8)", () => {
  it("checks on opening at most twice a day", () => {
    expect(shouldCheck(null, NOW)).toBe(true);
    const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
    expect(shouldCheck(ago(CHECK_EVERY_MS - 1), NOW)).toBe(false);
    expect(shouldCheck(ago(CHECK_EVERY_MS), NOW)).toBe(true);
    expect(shouldCheck("not a date", NOW)).toBe(true);
  });

  it("offers a newer build until Later, and a newer one after that", () => {
    expect(offerFor(release(12), 11, null)).toEqual({ kind: "available", release: release(12) });
    expect(offerFor(release(12), 12, null)).toEqual({ kind: "none" });
    expect(offerFor(release(12), 11, 12)).toEqual({ kind: "none" });
    expect(offerFor(release(13), 11, 12)).toEqual({ kind: "available", release: release(13) });
    expect(offerFor({ status: "UNKNOWN", minSupportedVersionCode: 1 }, 11, null)).toEqual({
      kind: "none",
    });
  });

  it("requires an update below the server's minimum, even after Later or when unknown", () => {
    expect(offerFor(release(12, 12), 11, 12)).toEqual({
      kind: "required",
      release: release(12, 12),
    });
    expect(offerFor({ status: "UNKNOWN", minSupportedVersionCode: 5 }, 4, null)).toEqual({
      kind: "required",
      release: null,
    });
  });

  it("compares checksums ignoring case and stray spaces only", () => {
    expect(sameChecksum(SHA.toUpperCase(), ` ${SHA} `)).toBe(true);
    expect(sameChecksum("cd".repeat(32), SHA)).toBe(false);
  });
});

async function setup(
  latest: () => Promise<LatestRelease>,
  overrides: Partial<UpdateEffects<string>> = {},
) {
  const db = memoryDb();
  await migrate(db);
  const meta = keyValue(db, "meta");
  const effects: UpdateEffects<string> = {
    latest: vi.fn(latest),
    download: vi.fn(async (versionCode: number, onProgress: (f: number | null) => void) => {
      onProgress(0.5);
      onProgress(1);
      return `plos-update-${versionCode}.apk`;
    }),
    sha256: vi.fn(async () => SHA),
    remove: vi.fn(),
    install: vi.fn(async () => undefined),
    ...overrides,
  };
  const controller = createUpdateController({ effects, meta, installed: 11, now: () => NOW });
  return { controller, effects, meta };
}

describe("in-app update (PRD FR-MOB-09, DESIGN §17.5)", () => {
  it("checks when due, remembers when, and offers the newer build", async () => {
    const t = await setup(async () => release(12));
    await t.controller.checkIfDue();
    expect(t.controller.getState()).toMatchObject({
      checking: false,
      checked: "available",
      offer: { kind: "available" },
      newest: { versionCode: 12 },
    });
    expect(await t.meta.get(LAST_CHECKED_KEY)).toBe(NOW.toISOString());

    await t.controller.checkIfDue();
    expect(t.effects.latest).toHaveBeenCalledTimes(1);
    await t.controller.checkNow();
    expect(t.effects.latest).toHaveBeenCalledTimes(2);
  });

  it("still offers the build after the app is reopened before the next check is due", async () => {
    const t = await setup(async () => release(12));
    await t.controller.checkIfDue();
    const reopened = createUpdateController({
      effects: t.effects,
      meta: t.meta,
      installed: 11,
      now: () => NOW,
    });
    await reopened.checkIfDue();
    expect(t.effects.latest).toHaveBeenCalledTimes(1);
    expect(reopened.getState()).toMatchObject({
      checked: "available",
      offer: { kind: "available" },
      newest: { versionCode: 12 },
    });

    // Once that build is installed, the saved answer offers nothing.
    const updated = createUpdateController({
      effects: t.effects,
      meta: t.meta,
      installed: 12,
      now: () => NOW,
    });
    await updated.checkIfDue();
    expect(updated.getState()).toMatchObject({ checked: "upToDate", offer: { kind: "none" } });
  });

  it("says up to date, or that it couldn't check", async () => {
    const current = await setup(async () => release(11));
    await current.controller.checkNow();
    expect(current.controller.getState()).toMatchObject({
      checked: "upToDate",
      offer: { kind: "none" },
    });

    const offline = await setup(async () => {
      throw new Error("offline");
    });
    await offline.controller.checkNow();
    expect(offline.controller.getState()).toMatchObject({ checked: "unknown", checking: false });

    const noToken = await setup(async () => ({ status: "UNKNOWN", minSupportedVersionCode: 1 }));
    await noToken.controller.checkNow();
    expect(noToken.controller.getState().checked).toBe("unknown");
  });

  it("hides the notice after Later, but About still knows about the build", async () => {
    const t = await setup(async () => release(12));
    await t.controller.checkNow();
    await t.controller.later();
    expect(t.controller.getState()).toMatchObject({
      offer: { kind: "none" },
      newest: { versionCode: 12 },
    });
    expect(await t.meta.get(DISMISSED_KEY)).toBe("12");
    await t.controller.checkNow();
    expect(t.controller.getState().offer.kind).toBe("none");
  });

  it("downloads with progress, checks the file, then hands it to the installer", async () => {
    const t = await setup(async () => release(12));
    await t.controller.checkNow();
    const seen: string[] = [];
    t.controller.subscribe(() => {
      const d = t.controller.getState().download;
      seen.push(d.status === "downloading" ? `downloading ${d.fraction}` : d.status);
    });
    await t.controller.update();
    expect(seen).toEqual([
      "downloading null",
      "downloading 0.5",
      "downloading 1",
      "verifying",
      "installing",
    ]);
    expect(t.effects.install).toHaveBeenCalledWith("plos-update-12.apk");
  });

  it("never installs a file whose checksum doesn't match, and deletes it", async () => {
    const t = await setup(async () => release(12), { sha256: vi.fn(async () => "cd".repeat(32)) });
    await t.controller.checkNow();
    await t.controller.update();
    expect(t.controller.getState().download).toEqual({ status: "failed", reason: "checksum" });
    expect(t.effects.remove).toHaveBeenCalledWith("plos-update-12.apk");
    expect(t.effects.install).not.toHaveBeenCalled();
  });

  it("reports a failed download or install, and a cancelled download goes back to idle", async () => {
    const failing = await setup(async () => release(12), {
      download: vi.fn(async () => {
        throw new Error("connection lost");
      }),
    });
    await failing.controller.checkNow();
    await failing.controller.update();
    expect(failing.controller.getState().download).toEqual({
      status: "failed",
      reason: "download",
    });

    const refused = await setup(async () => release(12), {
      install: vi.fn(async () => {
        throw new Error("no installer");
      }),
    });
    await refused.controller.checkNow();
    await refused.controller.update();
    expect(refused.controller.getState().download).toEqual({ status: "failed", reason: "install" });

    const cancelled = await setup(async () => release(12), {
      download: vi.fn(
        (_code: number, _progress: (f: number | null) => void, signal: AbortSignal) =>
          new Promise<string>((_resolve, reject) => {
            signal.addEventListener("abort", () => reject(new Error("aborted")));
          }),
      ),
    });
    await cancelled.controller.checkNow();
    const running = cancelled.controller.update();
    cancelled.controller.cancel();
    await running;
    expect(cancelled.controller.getState().download).toEqual({ status: "idle" });
  });

  it("does nothing without a newer build", async () => {
    const t = await setup(async () => release(11));
    await t.controller.checkNow();
    await t.controller.update();
    expect(t.effects.download).not.toHaveBeenCalled();
  });
});

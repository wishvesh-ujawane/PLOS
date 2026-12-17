import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { latestReleaseSchema } from "@/lib/validations/app-update";
import {
  appReleases,
  downloadLink,
  isGithubFileUrl,
  latestRelease,
  releaseChannel,
  setGithubTransport,
  versionCodeOf,
  type GithubResponse,
} from "./service";

const SHA = "a".repeat(64);
const SIGNED = "https://release-assets.githubusercontent.com/file?se=2026-12-18&sig=made-up";

function release(tag: string, overrides: Record<string, unknown> = {}) {
  return {
    tag_name: tag,
    name: "1.4",
    body: "Faster sync.",
    draft: false,
    published_at: "2026-12-18T04:00:00Z",
    assets: [{ id: 7, name: "plos-stage-12.apk", size: 41_000_000, digest: `sha256:${SHA}` }],
    ...overrides,
  };
}

const answer = (status: number, body: unknown = null, location: string | null = null) =>
  Promise.resolve<GithubResponse>({ status, location, json: async () => body });

/** GitHub with the given releases; the asset call answers `asset`. */
function github(
  releases: unknown,
  asset: () => Promise<GithubResponse> = () => answer(302, null, SIGNED),
) {
  setGithubTransport((path) =>
    path.includes("/releases/assets/") ? asset() : answer(200, releases),
  );
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => setGithubTransport(null));

describe("release tags and channels (API §10.7)", () => {
  it("reads the version code from this channel's tags only", () => {
    expect(versionCodeOf("android-stage-v12", "stage")).toBe(12);
    expect(versionCodeOf("android-v12", "production")).toBe(12);
    expect(versionCodeOf("android-v12", "stage")).toBeNull();
    expect(versionCodeOf("android-stage-v12", "production")).toBeNull();
    for (const tag of ["android-stage-v", "android-stage-v0", "android-stage-v1.2", "v12", ""]) {
      expect(versionCodeOf(tag, "stage")).toBeNull();
    }
  });

  it("serves production builds only from the production deployment", () => {
    expect(releaseChannel("production")).toBe("production");
    expect(releaseChannel("preview")).toBe("stage");
    expect(releaseChannel(undefined)).toBe("stage");
  });

  it("lists published builds newest first, with their checksum", () => {
    const found = appReleases(
      [release("android-stage-v11"), release("android-stage-v12"), release("android-v99")],
      "stage",
    );
    expect(found.map((r) => r.versionCode)).toEqual([12, 11]);
    expect(found[0]).toEqual({
      versionCode: 12,
      versionName: "1.4",
      notes: "Faster sync.",
      sizeBytes: 41_000_000,
      sha256: SHA,
      publishedAt: "2026-12-18T04:00:00Z",
      assetId: 7,
    });
  });

  it("never offers a draft, or a build without an APK or a recorded SHA-256", () => {
    const apk = { id: 7, name: "plos-stage-12.apk", size: 41_000_000 };
    const skipped = [
      release("android-stage-v12", { draft: true }),
      release("android-stage-v13", { assets: [] }),
      release("android-stage-v14", {
        assets: [{ ...apk, name: "notes.txt", digest: `sha256:${SHA}` }],
      }),
      release("android-stage-v15", { assets: [{ ...apk, digest: null }] }),
      release("android-stage-v16", { assets: [{ ...apk, digest: "sha512:abc" }] }),
      release("android-stage-v17", { assets: [{ ...apk, size: 0, digest: `sha256:${SHA}` }] }),
    ];
    expect(appReleases(skipped, "stage")).toEqual([]);
  });

  it("falls back to the version code for the name and cuts long notes", () => {
    const [found] = appReleases(
      [release("android-stage-v12", { name: "  ", body: "n".repeat(3000) })],
      "stage",
    );
    expect(found?.versionName).toBe("12");
    expect(found?.notes).toHaveLength(2000);
  });

  it("passes on only https links on a GitHub file host", () => {
    expect(isGithubFileUrl(SIGNED)).toBe(true);
    for (const value of [
      null,
      "",
      "not a url",
      "http://release-assets.githubusercontent.com/file",
      "https://githubusercontent.com.evil.example/file",
      "https://evil.example/release-assets.githubusercontent.com",
    ]) {
      expect(isGithubFileUrl(value)).toBe(false);
    }
  });
});

describe("latestRelease (API §8.4)", () => {
  it("answers the newest build in the shape the app validates", async () => {
    github([release("android-stage-v11"), release("android-stage-v12")]);
    const latest = await latestRelease();
    expect(latestReleaseSchema.parse(latest)).toEqual(latest);
    expect(latest).toMatchObject({ status: "OK", versionCode: 12, sha256: SHA });
    expect(latest).not.toHaveProperty("assetId");
  });

  it("answers UNKNOWN when GitHub can't be reached, refuses the token or sends something else", async () => {
    const unknown = { status: "UNKNOWN", minSupportedVersionCode: 1 };
    expect(await latestRelease()).toEqual(unknown);

    setGithubTransport(() => answer(401));
    expect(await latestRelease()).toEqual(unknown);

    setGithubTransport(() => Promise.reject(new Error("timeout")));
    expect(await latestRelease()).toEqual(unknown);

    github({ message: "not a list" });
    expect(await latestRelease()).toEqual(unknown);

    github([]);
    expect(await latestRelease()).toEqual(unknown);
  });
});

describe("downloadLink (API §8.4)", () => {
  const failure = async (promise: Promise<unknown>) => {
    const error = await promise.then(
      () => null,
      (err: unknown) => err,
    );
    expect(error).toBeInstanceOf(AppError);
    return (error as AppError).code;
  };

  it("returns GitHub's signed link for that build", async () => {
    github([release("android-stage-v12")]);
    expect(await downloadLink(12)).toEqual({ url: SIGNED });
  });

  it("is NOT_FOUND for a build that isn't published", async () => {
    github([release("android-stage-v12")]);
    expect(await failure(downloadLink(13))).toBe("NOT_FOUND");
  });

  it("is UPDATE_UNAVAILABLE when there's no usable link", async () => {
    expect(await failure(downloadLink(12))).toBe("UPDATE_UNAVAILABLE");

    const releases = [release("android-stage-v12")];
    github(releases, () => answer(200));
    expect(await failure(downloadLink(12))).toBe("UPDATE_UNAVAILABLE");

    github(releases, () => answer(302, null, "https://evil.example/plos.apk"));
    expect(await failure(downloadLink(12))).toBe("UPDATE_UNAVAILABLE");

    github(releases, () => answer(404));
    expect(await failure(downloadLink(12))).toBe("UPDATE_UNAVAILABLE");

    github(releases, () => Promise.reject(new Error("timeout")));
    expect(await failure(downloadLink(12))).toBe("UPDATE_UNAVAILABLE");
  });
});

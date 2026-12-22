import { latestReleaseSchema, type LatestRelease } from "@/lib/validations/app-update";
import type { KeyValue } from "~/lib/store/database";
import {
  offerFor,
  sameChecksum,
  shouldCheck,
  type AvailableRelease,
  type UpdateOffer,
} from "./policy";

/**
 * The in-app update (PRD FR-MOB-09, DESIGN §17.5): checking, "Later", and
 * download → checksum → Android's installer. The network, files and installer
 * are passed in, so the flow is tested in Node.
 */
export type DownloadState =
  | { status: "idle" }
  /** `fraction` is null while the size isn't known yet. */
  | { status: "downloading"; fraction: number | null }
  | { status: "verifying" }
  /** Handed to Android's installer; it asks the owner to confirm. */
  | { status: "installing" }
  | { status: "failed"; reason: "download" | "checksum" | "install" };

export interface UpdateState {
  checking: boolean;
  /** The last check's outcome, for Settings → About. */
  checked: "never" | "upToDate" | "available" | "unknown";
  /** The newest build found, newer than this one. */
  newest: AvailableRelease | null;
  offer: UpdateOffer;
  download: DownloadState;
}

export interface UpdateEffects<F> {
  latest(): Promise<LatestRelease>;
  download(
    versionCode: number,
    onProgress: (fraction: number | null) => void,
    signal: AbortSignal,
  ): Promise<F>;
  sha256(file: F): Promise<string>;
  remove(file: F): void;
  install(file: F): Promise<void>;
}

export interface UpdateController {
  getState(): UpdateState;
  subscribe(listener: () => void): () => void;
  /** On opening the app: checks only if the last check was over 12 hours ago. */
  checkIfDue(): Promise<void>;
  /** "Check for updates". */
  checkNow(): Promise<void>;
  /** Hides the Board notice until a newer version exists. */
  later(): Promise<void>;
  /** Downloads, checks and installs the newest build. */
  update(): Promise<void>;
  cancel(): void;
}

export const LAST_CHECKED_KEY = "update.lastCheckedAt";
export const DISMISSED_KEY = "update.dismissedVersion";
/** The last answer, so a later opening (or the background check) still knows what to offer. */
export const LATEST_KEY = "update.latest";

export function createUpdateController<F>(deps: {
  effects: UpdateEffects<F>;
  meta: KeyValue;
  installed: number;
  now: () => Date;
}): UpdateController {
  let state: UpdateState = {
    checking: false,
    checked: "never",
    newest: null,
    offer: { kind: "none" },
    download: { status: "idle" },
  };
  let abort: AbortController | null = null;
  const listeners = new Set<() => void>();

  function set(patch: Partial<UpdateState>) {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }

  async function dismissed(): Promise<number | null> {
    const saved = Number(await deps.meta.get(DISMISSED_KEY));
    return Number.isInteger(saved) && saved > 0 ? saved : null;
  }

  async function apply(latest: LatestRelease): Promise<void> {
    const newest = latest.status === "OK" && latest.versionCode > deps.installed ? latest : null;
    set({
      offer: offerFor(latest, deps.installed, await dismissed()),
      newest,
      checked: latest.status === "UNKNOWN" ? "unknown" : newest ? "available" : "upToDate",
    });
  }

  /** The saved answer, if it's still readable; a changed shape is simply ignored. */
  async function saved(): Promise<LatestRelease | null> {
    const raw = await deps.meta.get(LATEST_KEY);
    if (!raw) return null;
    try {
      const parsed = latestReleaseSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  async function check(): Promise<void> {
    if (state.checking) return;
    set({ checking: true });
    try {
      const latest = await deps.effects.latest();
      await deps.meta.set(LAST_CHECKED_KEY, deps.now().toISOString());
      await deps.meta.set(LATEST_KEY, JSON.stringify(latest));
      await apply(latest);
    } catch {
      // Offline or PLOS isn't answering: nothing to offer; About says it couldn't check.
      set({ checked: "unknown" });
    } finally {
      set({ checking: false });
    }
  }

  const controller: UpdateController = {
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    async checkIfDue() {
      if (shouldCheck(await deps.meta.get(LAST_CHECKED_KEY), deps.now())) return check();
      const latest = await saved();
      if (latest) await apply(latest);
    },

    checkNow: check,

    async later() {
      if (state.offer.kind !== "available") return;
      await deps.meta.set(DISMISSED_KEY, String(state.offer.release.versionCode));
      set({ offer: { kind: "none" } });
    },

    async update() {
      const release = state.newest;
      const busy = state.download.status;
      if (!release || busy === "downloading" || busy === "verifying") return;
      const signal = (abort = new AbortController()).signal;
      set({ download: { status: "downloading", fraction: null } });

      let file: F;
      try {
        file = await deps.effects.download(
          release.versionCode,
          (fraction) => set({ download: { status: "downloading", fraction } }),
          signal,
        );
      } catch {
        set({
          download: signal.aborted ? { status: "idle" } : { status: "failed", reason: "download" },
        });
        return;
      }

      set({ download: { status: "verifying" } });
      let matches = false;
      try {
        matches = sameChecksum(await deps.effects.sha256(file), release.sha256);
      } catch {
        // A file that can't be read can't be trusted either.
        matches = false;
      }
      if (!matches) {
        // Never install a file that isn't the one published (ARCHITECTURE §19.8).
        deps.effects.remove(file);
        set({ download: { status: "failed", reason: "checksum" } });
        return;
      }

      set({ download: { status: "installing" } });
      try {
        await deps.effects.install(file);
      } catch {
        set({ download: { status: "failed", reason: "install" } });
      }
    },

    cancel() {
      abort?.abort();
    },
  };
  return controller;
}

import type { KeyValue } from "~/lib/store/database";
import type { OutboxStore, SyncEngine, SyncIssue } from "./outbox";

/**
 * When waiting changes are sent, and what the app shows about it (ARCHITECTURE
 * §19.5, DESIGN §17.2). Sends on start, when the phone comes online, after each
 * change, and when a backoff ends. Pure: timers and the clock are passed in.
 */
export interface SyncStatus {
  online: boolean;
  /** A send is in progress. */
  sending: boolean;
  /** Changes not yet accepted, including issues. */
  waiting: number;
  issues: number;
  /** When the queue was last emptied of everything sendable, or the server last answered. */
  lastSyncedAt: string | null;
}

export interface IssueSummary {
  id: number;
  label: string;
  issue: SyncIssue;
}

export interface SyncRunnerDeps {
  engine: SyncEngine;
  store: OutboxStore;
  meta: KeyValue;
  now: () => Date;
  setTimer: (run: () => void, ms: number) => () => void;
  onSignedOut: () => void;
  onUpgradeRequired: () => void;
}

export interface SyncRunner {
  getStatus(): SyncStatus;
  subscribe(listener: () => void): () => void;
  /** Reads the saved state; call once before anything else. */
  start(): Promise<void>;
  setOnline(online: boolean): void;
  /** Tries to send now (app opened, "Sync now", a change was queued). */
  kick(): Promise<void>;
  issues(): Promise<IssueSummary[]>;
  stop(): void;
}

export const LAST_SYNCED_KEY = "lastSyncedAt";

export function createSyncRunner(deps: SyncRunnerDeps): SyncRunner {
  let status: SyncStatus = {
    online: false,
    sending: false,
    waiting: 0,
    issues: 0,
    lastSyncedAt: null,
  };
  let cancelTimer: (() => void) | null = null;
  let stopped = false;
  const listeners = new Set<() => void>();

  function set(patch: Partial<SyncStatus>) {
    status = { ...status, ...patch };
    for (const listener of listeners) listener();
  }

  async function count() {
    const changes = await deps.store.list();
    set({ waiting: changes.length, issues: changes.filter((c) => c.issue).length });
  }

  function schedule(retryAt: string) {
    cancelTimer?.();
    const ms = Math.max(0, new Date(retryAt).getTime() - deps.now().getTime());
    cancelTimer = deps.setTimer(() => {
      cancelTimer = null;
      void runner.kick();
    }, ms);
  }

  const runner: SyncRunner = {
    getStatus: () => status,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    async start() {
      set({ lastSyncedAt: await deps.meta.get(LAST_SYNCED_KEY) });
      await count();
    },

    setOnline(online) {
      if (online === status.online) return;
      set({ online });
      if (online) void runner.kick();
    },

    async kick() {
      if (stopped) return;
      await count();
      if (!status.online) return;
      set({ sending: true });
      try {
        const result = await deps.engine.flush();
        if (stopped) return;
        switch (result.status) {
          case "done": {
            const at = deps.now().toISOString();
            await deps.meta.set(LAST_SYNCED_KEY, at);
            set({ lastSyncedAt: at });
            break;
          }
          case "waiting":
            schedule(result.retryAt);
            break;
          case "signedOut":
            deps.onSignedOut();
            break;
          case "upgradeRequired":
            deps.onUpgradeRequired();
            break;
          default: {
            const exhaustive: never = result;
            return exhaustive;
          }
        }
      } finally {
        if (!stopped) {
          set({ sending: false });
          await count();
        }
      }
    },

    async issues() {
      return (await deps.store.list())
        .filter((c) => c.issue)
        .map((c) => ({ id: c.id, label: c.label, issue: c.issue as SyncIssue }));
    },

    stop() {
      stopped = true;
      cancelTimer?.();
      cancelTimer = null;
      listeners.clear();
    },
  };
  return runner;
}

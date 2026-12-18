import { onlineManager } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { randomUUID } from "expo-crypto";
import * as Network from "expo-network";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import type { ApiClient } from "~/lib/api/client";
import { build } from "~/lib/build";
import { keyValue, outboxStore, type KeyValue, type SqlDb } from "~/lib/store/database";
import { appDatabase, wipeAppDatabase } from "~/lib/store/open";
import { createSyncEngine, type QueuedChange, type SyncEngine } from "./outbox";
import { createQueryClient, databasePersister, SAVED_FOR_MS } from "./query-client";
import { OWNER_KEY } from "./background";
import { registerBackgroundWork } from "./background-task";
import { isOnline } from "./network";
import { changeFor, isDocumentAction, type QueueAction } from "./registry";
import { createSyncRunner, type SyncRunner, type SyncStatus } from "./runner";
import { createAcceptedTracker, createWaitingList, type WaitingList } from "./waiting";

/**
 * Everything the signed-in app needs to work offline (ARCHITECTURE §19.5): the
 * encrypted database, the saved query cache and the queue of waiting changes.
 */

interface Sync {
  runner: SyncRunner;
  engine: SyncEngine;
  waiting: WaitingList;
  api: () => ApiClient;
  /** App settings kept on the phone (last check for updates, Later, …). */
  meta: KeyValue;
  /** Applies on the phone at once (the caller updates the cache) and sends when it can. */
  queueChange<I>(action: QueueAction<I>, input: I): Promise<string | null>;
}

const SyncContext = createContext<Sync | null>(null);

function useSync(): Sync {
  const sync = useContext(SyncContext);
  if (!sync) throw new Error("useSync is used outside SignedInProviders.");
  return sync;
}

/** The API client, for screens' queries and online-only changes (ARCHITECTURE §19.4). */
export function useApi(): ApiClient {
  return useSync().api();
}

/** Changes not yet accepted, to lay over saved answers (ARCHITECTURE §19.5). */
export function useWaitingChanges(): readonly QueuedChange[] {
  const { waiting } = useSync();
  return useSyncExternalStore(waiting.subscribe, waiting.get, waiting.get);
}

/** The `meta` table of the local database. */
export function useSyncMeta(): KeyValue {
  return useSync().meta;
}

export function useSyncStatus(): SyncStatus {
  const { runner } = useSync();
  return useSyncExternalStore(runner.subscribe, runner.getStatus, runner.getStatus);
}

export function useSyncActions() {
  const { runner, engine, queueChange } = useSync();
  // Stable, so screens can depend on these functions in effects.
  return useMemo(
    () => ({
      queueChange,
      syncNow: () => runner.kick(),
      issues: () => runner.issues(),
      retryIssue: async (id: number, body?: unknown) => {
        await engine.retryIssue(id, body);
        await runner.kick();
      },
      discard: async (id: number) => {
        await engine.discard(id);
        await runner.kick();
      },
      keepMine: async (id: number) => {
        await engine.keepMine(id);
        await runner.kick();
      },
    }),
    [runner, engine, queueChange],
  );
}

/** Opens the database for `ownerId`, erasing what another account left behind. */
async function openFor(ownerId: string): Promise<SqlDb> {
  let db = await appDatabase();
  const owner = await keyValue(db, "meta").get(OWNER_KEY);
  if (owner && owner !== ownerId) {
    await wipeAppDatabase();
    db = await appDatabase();
  }
  await keyValue(db, "meta").set(OWNER_KEY, ownerId);
  return db;
}

export function SignedInProviders({
  ownerId,
  api,
  onSignedOut,
  onUpgradeRequired,
  onDropped,
  loading,
  failed,
  children,
}: {
  ownerId: string;
  api: () => ApiClient;
  onSignedOut: () => void;
  onUpgradeRequired: () => void;
  /** A waiting change was dropped because its item was deleted elsewhere (404). */
  onDropped: (label: string) => void;
  /** Shown while the database opens (a few milliseconds). */
  loading: ReactNode;
  /** Shown if it can't be opened; `retry` tries again. */
  failed: (retry: () => void) => ReactNode;
  children: ReactNode;
}) {
  const queryClient = useMemo(() => createQueryClient(), []);
  const [db, setDb] = useState<SqlDb | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    openFor(ownerId).then(
      (opened) => {
        if (!cancelled) setDb(opened);
      },
      () => {
        if (!cancelled) setError(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [ownerId, attempt]);

  const sync = useMemo<Sync | null>(() => {
    if (!db) return null;
    const store = outboxStore(db);
    const meta = keyValue(db, "meta");
    const engine = createSyncEngine({
      store,
      api,
      now: () => new Date(),
      uuid: randomUUID,
      onDropped: (change) => onDropped(change.label),
      documents: {
        isDocument: isDocumentAction,
        versions: {
          get: (path) => meta.get(`doc:${path}`),
          set: (path, version) => meta.set(`doc:${path}`, version),
        },
      },
    });
    const runner = createSyncRunner({
      engine,
      store,
      meta,
      now: () => new Date(),
      setTimer: (run, ms) => {
        const timer = setTimeout(run, ms);
        return () => clearTimeout(timer);
      },
      onSignedOut,
      onUpgradeRequired,
    });
    return {
      runner,
      engine,
      waiting: createWaitingList(() => engine.waiting()),
      api,
      meta,
      async queueChange(action, input) {
        const { change, createdId } = changeFor(action, input, randomUUID);
        await engine.enqueue(change);
        void runner.kick();
        return createdId;
      },
    };
  }, [db, api, onSignedOut, onUpgradeRequired, onDropped]);

  useEffect(() => {
    if (!sync) return;
    const { runner, waiting } = sync;
    const accepted = createAcceptedTracker();
    const followQueue = runner.subscribe(() => {
      void waiting.reload();
      // Accepted changes alter what the server returns: refresh what's on screen.
      if (accepted(runner.getStatus())) void queryClient.invalidateQueries();
    });
    const follow = (state: Network.NetworkState) => {
      const online = isOnline(state);
      onlineManager.setOnline(online);
      runner.setOnline(online);
    };
    const network = Network.addNetworkStateListener(follow);
    const appState = AppState.addEventListener("change", (next) => {
      if (next === "active") void runner.kick();
    });
    void runner.start().then(async () => follow(await Network.getNetworkStateAsync()));
    // Best effort: without it, waiting changes are still sent whenever the app is open.
    registerBackgroundWork().catch(() => undefined);
    return () => {
      network.remove();
      appState.remove();
      followQueue();
      runner.stop();
    };
  }, [sync, queryClient]);

  const persister = useMemo(
    () => (db ? databasePersister(async () => keyValue(db, "query_cache")) : null),
    [db],
  );

  if (error)
    return (
      <>
        {failed(() => {
          setError(false);
          setAttempt((n) => n + 1);
        })}
      </>
    );
  if (!sync || !persister) return <>{loading}</>;
  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        maxAge: SAVED_FOR_MS,
        // A new app version may read answers differently; it starts from fresh ones.
        buster: String(build.versionCode),
      }}
    >
      <SyncContext.Provider value={sync}>{children}</SyncContext.Provider>
    </PersistQueryClientProvider>
  );
}

/** Erases everything this phone saved for the signed-in account (sign-out). */
export { wipeAppDatabase as eraseSavedData };

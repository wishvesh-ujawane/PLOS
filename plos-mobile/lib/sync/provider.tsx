import { focusManager, onlineManager, type Query } from "@tanstack/react-query";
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
import { todayIst } from "@/lib/dates";
import { isRetryable, type ApiClient } from "~/lib/api/client";
import { build } from "~/lib/build";
import { keyValue, outboxStore, type KeyValue, type SqlDb } from "~/lib/store/database";
import { appDatabase, RESET_KEY, wipeAppDatabase } from "~/lib/store/open";
import { acceptedLog } from "./accepted";
import {
  documentCacheKey,
  documentVersions,
  isDocumentChange,
  mergeKeepingMine,
} from "./documents";
import { createSyncEngine, type QueuedChange, type SyncEngine } from "./outbox";
import { createQueryClient, databasePersister, SAVED_FOR_MS } from "./query-client";
import { OWNER_KEY } from "./background";
import { registerBackgroundWork } from "./background-task";
import { isOnline } from "./network";
import { changeFor, type QueueAction } from "./registry";
import { createSyncRunner, type SyncRunner, type SyncStatus } from "./runner";
import { showItem } from "./saved-item";
import { createAcceptedTracker, createWaitingList, type WaitingList } from "./waiting";

/**
 * Everything the signed-in app needs to work offline (ARCHITECTURE §19.5): the
 * encrypted database, the saved query cache and the queue of waiting changes.
 */

interface Sync {
  runner: SyncRunner;
  engine: SyncEngine;
  waiting: WaitingList;
  accepted: ReturnType<typeof acceptedLog>;
  /** Fetches again what's on screen. */
  refresh: () => Promise<void>;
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
  const { runner, engine, queueChange, refresh } = useSync();
  // Stable, so screens can depend on these functions in effects.
  return useMemo(
    () => ({
      queueChange,
      syncNow: async () => {
        await runner.kick();
        await refresh();
      },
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
    [runner, engine, queueChange, refresh],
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
  onSavedDataReset,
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
  /** This phone's saved data couldn't be read any more and was replaced. */
  onSavedDataReset: () => void;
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
        isDocument: isDocumentChange,
        keepMine: mergeKeepingMine,
        versions: documentVersions(meta),
      },
      // Leaving a day and coming back must show what was just saved, also offline.
      onAccepted: async (change, data) => {
        const key = documentCacheKey(change.path);
        if (!data) return;
        if (!key) return change.method === "PATCH" ? showItem(queryClient, data) : undefined;
        // An answer read before this save would put the older text back.
        await queryClient.cancelQueries({ queryKey: key });
        queryClient.setQueryData(key, data);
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
    const accepted = acceptedLog(meta);
    const waiting = createWaitingList(async () => [
      ...(await accepted.read()).map((a) => a.change),
      ...(await engine.waiting()),
    ]);
    return {
      runner,
      engine,
      accepted,
      refresh: () => queryClient.invalidateQueries(),
      waiting,
      api,
      meta,
      async queueChange(action, input) {
        const { change, createdId } = changeFor(action, input, randomUUID);
        await engine.enqueue(change);
        // On screen before the caller goes on: a form that stays open compares with it.
        await waiting.reload();
        void runner.kick();
        return createdId;
      },
    };
  }, [db, api, queryClient, onSignedOut, onUpgradeRequired, onDropped]);

  useEffect(() => {
    if (!sync) return;
    const { runner, waiting, meta, accepted: sentInBackground } = sync;
    void meta.get(RESET_KEY).then(async (at) => {
      if (!at) return;
      onSavedDataReset();
      await meta.remove(RESET_KEY);
    });
    const accepted = createAcceptedTracker();
    let day = todayIst();
    /** Shows what the background task sent, then drops it once fresh data is in. */
    const settle = async () => {
      const sent = await sentInBackground.read();
      if (sent.length === 0) return;
      for (const { change, data } of sent) {
        const key = documentCacheKey(change.path);
        if (key && data) queryClient.setQueryData(key, data);
        else if (change.method === "PATCH") await showItem(queryClient, data);
      }
      await waiting.reload();
      if (!onlineManager.isOnline()) return;
      // Screens opened before are fetched again too, not only the one on screen.
      const readable = (query: Query) => query.isActive() || query.options.queryFn !== undefined;
      await queryClient.invalidateQueries({ predicate: readable, refetchType: "all" });
      const missed = queryClient
        .getQueryCache()
        .getAll()
        .some(
          (q) => readable(q) && (q.state.fetchStatus === "paused" || isRetryable(q.state.error)),
        );
      // Kept until it worked: these changes are in no saved answer yet.
      if (missed) return;
      await sentInBackground.clear();
      await waiting.reload();
    };
    const followQueue = runner.subscribe(() => {
      void waiting.reload();
      // Accepted changes alter what the server returns: refresh what's on screen.
      if (accepted(runner.getStatus())) void queryClient.invalidateQueries();
    });
    const follow = (state: Network.NetworkState) => {
      const online = isOnline(state);
      onlineManager.setOnline(online);
      runner.setOnline(online);
      if (online) void settle().catch(() => undefined);
    };
    const network = Network.addNetworkStateListener(follow);
    // Back on screen: answers older than 30 s are fetched again (FR-MOB-03), and
    // all of them when the day has changed.
    focusManager.setFocused(AppState.currentState === "active");
    const appState = AppState.addEventListener("change", (next) => {
      focusManager.setFocused(next === "active");
      if (next !== "active") return;
      void runner.kick();
      void settle().catch(() => undefined);
      const today = todayIst();
      if (today !== day) void queryClient.invalidateQueries();
      day = today;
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
  }, [sync, queryClient, onSavedDataReset]);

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

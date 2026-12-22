import type { ApiClient } from "~/lib/api/client";
import { keyValue, outboxStore, type KeyValue, type SqlDb } from "~/lib/store/database";
import { acceptedLog } from "./accepted";
import { documentVersions, isDocumentChange } from "./documents";
import { createSyncEngine } from "./outbox";
import { createSyncRunner } from "./runner";

/** Which account the local database holds (ARCHITECTURE §19.5). */
export const OWNER_KEY = "ownerId";

/**
 * The background task's work (ARCHITECTURE §19.2, §19.5, §19.6, §19.8): send
 * waiting changes, rebuild the phone's reminders, refresh the home-screen
 * widget, then check for an app update if one is due. Android decides when it
 * runs, about every 15 minutes at best. Everything is passed in, so it's
 * tested in Node.
 */
export interface BackgroundDeps {
  /** The signed-in account's id from the Keystore, or null when signed out. */
  signedInAs(): Promise<string | null>;
  /** The app is on screen: it sends for itself, and two senders would race. */
  appActive(): boolean;
  online(): Promise<boolean>;
  openDb(): Promise<SqlDb>;
  api: () => ApiClient;
  now: () => Date;
  uuid: () => string;
  /** Sets the phone's reminders from fresh data (ARCHITECTURE §19.6). */
  rebuildReminders(): Promise<unknown>;
  /** Shows today's One Thing and blocks on the home-screen widget (DESIGN §17.8). */
  refreshWidget(): Promise<unknown>;
  /** Checks for an update if one is due and saves the answer for the next opening. */
  checkForUpdate(meta: KeyValue): Promise<void>;
}

export type BackgroundOutcome = "signedOut" | "foreground" | "offline" | "otherAccount" | "done";

const nothing = () => undefined;

export async function runBackgroundWork(deps: BackgroundDeps): Promise<BackgroundOutcome> {
  if (deps.appActive()) return "foreground";
  const ownerId = await deps.signedInAs();
  if (!ownerId) return "signedOut";
  if (!(await deps.online())) return "offline";

  const db = await deps.openDb();
  const meta = keyValue(db, "meta");
  // Never erased in the background: another account's data waits until the app opens.
  if ((await meta.get(OWNER_KEY)) !== ownerId) return "otherAccount";

  const store = outboxStore(db);
  const accepted = acceptedLog(meta);
  const engine = createSyncEngine({
    store,
    api: deps.api,
    now: deps.now,
    uuid: deps.uuid,
    // The same rules as the app: each save of a day follows the phone's last one.
    documents: { isDocument: isDocumentChange, versions: documentVersions(meta) },
    onAccepted: accepted.add,
  });
  const runner = createSyncRunner({
    engine,
    store,
    meta,
    now: deps.now,
    // One pass only: a change that must wait is tried again on the next run or when the app opens.
    setTimer: () => nothing,
    // An ended session or a too-old app is shown when the app next opens; the queue keeps its changes.
    onSignedOut: nothing,
    onUpgradeRequired: nothing,
  });
  await runner.start();
  runner.setOnline(true);
  await runner.kick();
  runner.stop();

  // A failure keeps the reminders set earlier; they're planned days ahead.
  await deps.rebuildReminders().catch(() => undefined);
  await deps.refreshWidget().catch(() => undefined);
  await deps.checkForUpdate(meta);
  return "done";
}

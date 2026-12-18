import type { ChangeMethod, NewChange } from "./outbox";
import { newTempId } from "./temp-ids";

/**
 * The offline registry (ARCHITECTURE §19.5, PRD FR-MOB-04, FR-MOB-06). A change
 * can wait in the queue only if its feature declares it here, in
 * `features/<module>/offline.ts`, with `queueAction`. Everything else is
 * online-only: the screen calls the API directly and disables the action when
 * the phone is offline.
 */
export interface QueueRequest {
  method: ChangeMethod;
  path: string;
  body?: unknown;
  /** Shown in Sync issues if the server refuses it. */
  label: string;
}

export interface QueueAction<I> {
  readonly name: string;
  /** Builds the request. A create receives the temporary id it will be known by until it's sent. */
  build(input: I, createdId: string | null): QueueRequest;
  /** Whether this action creates an item (and so gets a temporary id). */
  readonly creates: boolean;
}

const names = new Set<string>();

export function queueAction<I>(
  name: string,
  options: { creates?: boolean; build: (input: I, createdId: string | null) => QueueRequest },
): QueueAction<I> {
  // Each name means one request shape; a duplicate would make two actions indistinguishable.
  if (names.has(name)) throw new Error(`Offline action declared twice: ${name}`);
  names.add(name);
  return { name, creates: options.creates ?? false, build: options.build };
}

/** The change to queue for `action` with `input`, and the temporary id of what it creates. */
export function changeFor<I>(
  action: QueueAction<I>,
  input: I,
  uuid: () => string,
): { change: NewChange; createdId: string | null } {
  const createdId = action.creates ? newTempId(uuid) : null;
  const request = action.build(input, createdId);
  return {
    change: {
      action: action.name,
      method: request.method,
      path: request.path,
      body: request.body ?? null,
      label: request.label,
      createsId: createdId,
    },
    createdId,
  };
}

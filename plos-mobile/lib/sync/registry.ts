import { editBase, type EditBase } from "./edit";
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
  /** For an edit made in a form: see `madeOn`. */
  base?: EditBase;
}

/**
 * Add to a form's edit: the item as the form showed it when it was saved, so the
 * edit never replaces a newer value unseen. Quick actions (archive, done) leave
 * `item` out: they apply to whatever is there.
 */
export function madeOn(item: object | undefined, patch: object): { base?: EditBase } {
  return item ? { base: editBase(item, patch) } : {};
}

export interface QueueAction<I> {
  readonly name: string;
  /** Builds the request. A create receives the temporary id it will be known by until it's sent. */
  build(input: I, createdId: string | null): QueueRequest;
  /** Whether this action creates an item (and so gets a temporary id). */
  readonly creates: boolean;
  /** An autosaved document save (`DocumentRules` in outbox.ts). */
  readonly document: boolean;
}

const actions = new Map<string, QueueAction<never>>();

export function queueAction<I>(
  name: string,
  options: {
    creates?: boolean;
    document?: boolean;
    build: (input: I, createdId: string | null) => QueueRequest;
  },
): QueueAction<I> {
  // Each name means one request shape; a duplicate would make two actions indistinguishable.
  if (actions.has(name)) throw new Error(`Offline action declared twice: ${name}`);
  const action: QueueAction<I> = {
    name,
    creates: options.creates ?? false,
    document: options.document ?? false,
    build: options.build,
  };
  actions.set(name, action);
  return action;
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
      ...(request.base ? { base: request.base } : {}),
    },
    createdId,
  };
}

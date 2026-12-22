import { ApiError } from "~/lib/api/client";

/**
 * One save of a form at a time, tied to the opening of the form it was started in.
 * An answer that comes after the form was closed, opened for another item or given
 * up on is ignored: it must not close or change what is on screen now. Pure: the
 * timer is passed in.
 */
export interface SaveHandlers<T> {
  saved: (answer: T) => void;
  failed: (error: unknown) => void;
}

/** A form never waits longer than this, whatever happens to its request. */
export const SAVE_LIMIT_MS = 60_000;
const TOO_LONG = "This is taking too long. Check your connection and try again.";

export interface SaveGate {
  /** The form was opened, closed or opened for something else. */
  opened(): void;
  /** Does nothing while a save is under way (a double tap). */
  run<T>(save: () => Promise<T>, handlers: SaveHandlers<T>): void;
}

export function createSaveGate(deps: {
  onPending: (pending: boolean) => void;
  setTimer: (run: () => void, ms: number) => () => void;
}): SaveGate {
  /** Ends the save under way; null when there is none. */
  let end: (() => void) | null = null;
  return {
    opened: () => end?.(),
    run(save, handlers) {
      if (end) return;
      let cancelTimer = () => {};
      const mine = () => {
        end = null;
        cancelTimer();
        deps.onPending(false);
      };
      const settle = (then: () => void) => {
        if (end !== mine) return;
        mine();
        then();
      };
      end = mine;
      cancelTimer = deps.setTimer(
        () => settle(() => handlers.failed(new ApiError("NETWORK", TOO_LONG, 0))),
        SAVE_LIMIT_MS,
      );
      deps.onPending(true);
      save().then(
        (answer) => settle(() => handlers.saved(answer)),
        (error: unknown) => settle(() => handlers.failed(error)),
      );
    },
  };
}

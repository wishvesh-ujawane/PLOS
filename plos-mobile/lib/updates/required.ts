/**
 * Whether the server has refused this app version (`426 UPGRADE_REQUIRED`,
 * ARCHITECTURE §19.4). Set by the API client from any request; the root layout
 * then shows "Update required" (DESIGN §17.5). Saved data stays readable:
 * "View saved data" hides the screen until the app is next opened.
 */
export interface UpgradeRequired {
  get(): { required: boolean; hidden: boolean };
  subscribe(listener: () => void): () => void;
  set(): void;
  hide(): void;
}

export function createUpgradeRequired(): UpgradeRequired {
  let state = { required: false, hidden: false };
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set() {
      if (state.required) return;
      state = { required: true, hidden: false };
      emit();
    },
    hide() {
      if (!state.required || state.hidden) return;
      state = { ...state, hidden: true };
      emit();
    },
  };
}

"use client";

import { useSyncExternalStore } from "react";

/**
 * Small UI store (no library). Device preferences persist in localStorage:
 * the active chat persona, the collapsed sidebar and its Pillars section, and
 * keyboard shortcuts (DESIGN §7.2, §7.5: single-letter shortcuts can be switched off).
 */
interface AppState {
  paletteOpen: boolean;
  setPaletteOpen: (v: boolean) => void;

  captureOpen: boolean;
  setCaptureOpen: (v: boolean) => void;

  moreOpen: boolean;
  setMoreOpen: (v: boolean) => void;

  sidebarCollapsed: boolean;
  setSidebarCollapsed: (v: boolean) => void;

  pillarsCollapsed: boolean;
  setPillarsCollapsed: (v: boolean) => void;

  shortcutsEnabled: boolean;
  setShortcutsEnabled: (v: boolean) => void;

  activePersonaId: string | null;
  setActivePersonaId: (id: string | null) => void;
}

type PersistedState = Pick<
  AppState,
  "activePersonaId" | "sidebarCollapsed" | "pillarsCollapsed" | "shortcutsEnabled"
>;
const PERSISTED_KEYS: Array<keyof PersistedState> = [
  "activePersonaId",
  "sidebarCollapsed",
  "pillarsCollapsed",
  "shortcutsEnabled",
];

const STORAGE_KEY = "plos-ui";

const listeners = new Set<() => void>();
let hydrated = false;

let state: AppState = {
  paletteOpen: false,
  setPaletteOpen: (paletteOpen) => setState({ paletteOpen }),

  captureOpen: false,
  setCaptureOpen: (captureOpen) => setState({ captureOpen }),

  moreOpen: false,
  setMoreOpen: (moreOpen) => setState({ moreOpen }),

  sidebarCollapsed: false,
  setSidebarCollapsed: (sidebarCollapsed) => setState({ sidebarCollapsed }),

  pillarsCollapsed: false,
  setPillarsCollapsed: (pillarsCollapsed) => setState({ pillarsCollapsed }),

  shortcutsEnabled: true,
  setShortcutsEnabled: (shortcutsEnabled) => setState({ shortcutsEnabled }),

  activePersonaId: null,
  setActivePersonaId: (activePersonaId) => setState({ activePersonaId }),
};

const serverState = state;

function readPersisted(): Partial<PersistedState> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    // Older builds (zustand `persist`) wrapped the values in `{ state: … }`.
    const source =
      parsed && typeof parsed === "object" && "state" in parsed
        ? (parsed as { state: unknown }).state
        : parsed;
    if (!source || typeof source !== "object") return {};
    const value = source as Record<string, unknown>;
    const result: Partial<PersistedState> = {};
    if (typeof value.activePersonaId === "string" || value.activePersonaId === null) {
      result.activePersonaId = value.activePersonaId;
    }
    if (typeof value.sidebarCollapsed === "boolean")
      result.sidebarCollapsed = value.sidebarCollapsed;
    if (typeof value.pillarsCollapsed === "boolean")
      result.pillarsCollapsed = value.pillarsCollapsed;
    if (typeof value.shortcutsEnabled === "boolean")
      result.shortcutsEnabled = value.shortcutsEnabled;
    return result;
  } catch {
    return {};
  }
}

function writePersisted() {
  try {
    const persisted: PersistedState = {
      activePersonaId: state.activePersonaId,
      sidebarCollapsed: state.sidebarCollapsed,
      pillarsCollapsed: state.pillarsCollapsed,
      shortcutsEnabled: state.shortcutsEnabled,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
  } catch {
    // Storage can be unavailable (private mode, quota); UI state still works in memory.
  }
}

function hydrate() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  state = { ...state, ...readPersisted() };
}

function setState(patch: Partial<AppState>) {
  hydrate();
  state = { ...state, ...patch };
  if (PERSISTED_KEYS.some((key) => key in patch)) writePersisted();
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  hydrate();
  return state;
}

function getServerSnapshot() {
  return serverState;
}

/** Selector hook with the same call shape as the previous zustand store. */
export function useAppStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(getSnapshot()),
    () => selector(getServerSnapshot()),
  );
}

"use client";

import { useSyncExternalStore } from "react";
import type { WorkMode } from "@/generated/prisma/client";

interface AppState {
  // UI
  paletteOpen: boolean;
  setPaletteOpen: (v: boolean) => void;

  // Mobile nav drawer (open/closed). Desktop sidebar is always visible at md+.
  mobileNavOpen: boolean;
  setMobileNavOpen: (v: boolean) => void;

  // AI
  activePersonaId: string | null;
  setActivePersonaId: (id: string | null) => void;

  // Local mirror of user.workMode (server is source of truth on load).
  workMode: WorkMode;
  setWorkMode: (m: WorkMode) => void;
}

type PersistedState = Pick<AppState, "activePersonaId" | "workMode">;

const STORAGE_KEY = "plos-ui";
const WORK_MODES: readonly WorkMode[] = ["WFH", "WFO", "SATURDAY", "SUNDAY"];

const listeners = new Set<() => void>();
let hydrated = false;

let state: AppState = {
  paletteOpen: false,
  setPaletteOpen: (paletteOpen) => setState({ paletteOpen }),

  mobileNavOpen: false,
  setMobileNavOpen: (mobileNavOpen) => setState({ mobileNavOpen }),

  activePersonaId: null,
  setActivePersonaId: (activePersonaId) => setState({ activePersonaId }),

  workMode: "WFH",
  setWorkMode: (workMode) => setState({ workMode }),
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
    if (typeof value.workMode === "string" && WORK_MODES.includes(value.workMode as WorkMode)) {
      result.workMode = value.workMode as WorkMode;
    }
    return result;
  } catch {
    return {};
  }
}

function writePersisted() {
  try {
    const persisted: PersistedState = {
      activePersonaId: state.activePersonaId,
      workMode: state.workMode,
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
  if ("activePersonaId" in patch || "workMode" in patch) writePersisted();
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

"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { WorkMode } from "@prisma/client";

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

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      paletteOpen: false,
      setPaletteOpen: (paletteOpen) => set({ paletteOpen }),

      mobileNavOpen: false,
      setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),

      activePersonaId: null,
      setActivePersonaId: (activePersonaId) => set({ activePersonaId }),

      workMode: "WFH",
      setWorkMode: (workMode) => set({ workMode }),
    }),
    {
      name: "plos-ui",
      // Don't persist transient UI flags across reloads.
      partialize: (s) => ({
        activePersonaId: s.activePersonaId,
        workMode: s.workMode,
      }),
    },
  ),
);

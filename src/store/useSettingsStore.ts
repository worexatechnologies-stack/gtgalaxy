"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ChipDenomination, ClubSettingsStateData } from "@/types";
import { INITIAL_CLUB_SETTINGS } from "@/mock-data";

interface SettingsStoreState {
  settings: ClubSettingsStateData;
  hasHydrated: boolean;
  setHasHydrated: (hydrated: boolean) => void;
  updateClubProfile: (
    profile: ClubSettingsStateData["clubProfile"]
  ) => void;
  updateLogo: (logoDataUrl: string | undefined) => void;
  updateTableConfig: (
    config: ClubSettingsStateData["tableConfig"]
  ) => void;
  updateSeatConfig: (config: ClubSettingsStateData["seatConfig"]) => void;
  updateDenomination: (
    denom: ChipDenomination,
    data: { enabled: boolean; label: string; colorName: string }
  ) => void;
  updateAppConfig: (config: ClubSettingsStateData["appConfig"]) => void;
  resetSettings: () => void;
}

export const useSettingsStore = create<SettingsStoreState>()(
  persist(
    (set) => ({
      settings: INITIAL_CLUB_SETTINGS,
      hasHydrated: false,
      setHasHydrated: (hydrated) => set({ hasHydrated: hydrated }),

      updateClubProfile: (clubProfile) =>
        set((state) => ({
          settings: { ...state.settings, clubProfile },
        })),

      updateLogo: (logoDataUrl) =>
        set((state) => ({
          settings: { ...state.settings, logoDataUrl },
        })),

      updateTableConfig: (tableConfig) =>
        set((state) => ({
          settings: { ...state.settings, tableConfig },
        })),

      updateSeatConfig: (seatConfig) =>
        set((state) => ({
          settings: { ...state.settings, seatConfig },
        })),

      updateDenomination: (denom, data) =>
        set((state) => ({
          settings: {
            ...state.settings,
            chipDenominations: {
              ...state.settings.chipDenominations,
              [denom]: data,
            },
          },
        })),

      updateAppConfig: (appConfig) =>
        set((state) => ({
          settings: { ...state.settings, appConfig },
        })),

      resetSettings: () => set({ settings: INITIAL_CLUB_SETTINGS }),
    }),
    {
      name: "poker-club-settings-storage",
      version: 4,
      migrate: () => ({ settings: INITIAL_CLUB_SETTINGS }),
      partialize: (state) => ({
        settings: state.settings,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);

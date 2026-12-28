"use client";

import { create } from "zustand";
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

export const useSettingsStore = create<SettingsStoreState>()((set) => ({
      settings: INITIAL_CLUB_SETTINGS,
      hasHydrated: true,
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
    }));

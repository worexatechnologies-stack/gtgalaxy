"use client";

import { create } from "zustand";

export interface ClubBrandingState {
  clubName: string;
  logoUrl: string | null;
  updatedAt: string | null;
  hasLoaded: boolean;
  isLoading: boolean;
  fetchBranding: () => Promise<void>;
  setBranding: (data: {
    clubName?: string;
    logoUrl: string | null;
    updatedAt: string | null;
  }) => void;
}

export const useBrandingStore = create<ClubBrandingState>((set, get) => ({
  clubName: "GT Galaxy",
  logoUrl: null,
  updatedAt: null,
  hasLoaded: false,
  isLoading: false,

  fetchBranding: async () => {
    if (get().isLoading) return;
    set({ isLoading: true });
    try {
      const response = await fetch("/api/public/branding", {
        cache: "no-store",
      });
      if (!response.ok) return;
      const data = (await response.json()) as {
        clubName?: string;
        logoUrl?: string | null;
        updatedAt?: string | null;
      };
      set({
        clubName: data.clubName?.trim() || "GT Galaxy",
        logoUrl: data.logoUrl ?? null,
        updatedAt: data.updatedAt ?? null,
        hasLoaded: true,
      });
    } catch {
      // Keep current branding state when network is temporarily unavailable
    } finally {
      set({ isLoading: false });
    }
  },

  setBranding: (data) =>
    set((state) => ({
      clubName: data.clubName?.trim() || state.clubName || "GT Galaxy",
      logoUrl: data.logoUrl,
      updatedAt: data.updatedAt,
      hasLoaded: true,
    })),
}));

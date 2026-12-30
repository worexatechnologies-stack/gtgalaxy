"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ClubNotification } from "@/types";
import { INITIAL_NOTIFICATIONS } from "@/mock-data";

interface LayoutState {
  sidebarCollapsed: boolean;
  mobileSidebarOpen: boolean;
  leaderboardDisplayMode: boolean;
  globalSearchQuery: string;
  notifications: ClubNotification[];
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setMobileSidebarOpen: (open: boolean) => void;
  setLeaderboardDisplayMode: (enabled: boolean) => void;
  toggleLeaderboardDisplayMode: () => void;
  setGlobalSearchQuery: (query: string) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
}

export const useLayoutStore = create<LayoutState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      mobileSidebarOpen: false,
      leaderboardDisplayMode: false,
      globalSearchQuery: "",
      notifications: INITIAL_NOTIFICATIONS,
      toggleSidebar: () =>
        set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
      setMobileSidebarOpen: (open) => set({ mobileSidebarOpen: open }),
      setLeaderboardDisplayMode: (enabled) =>
        set({ leaderboardDisplayMode: enabled }),
      toggleLeaderboardDisplayMode: () =>
        set((state) => ({
          leaderboardDisplayMode: !state.leaderboardDisplayMode,
        })),
      setGlobalSearchQuery: (query) => set({ globalSearchQuery: query }),
      markNotificationRead: (id) =>
        set((state) => ({
          notifications: state.notifications.map((item) =>
            item.id === id ? { ...item, unread: false } : item
          ),
        })),
      markAllNotificationsRead: () =>
        set((state) => ({
          notifications: state.notifications.map((item) => ({
            ...item,
            unread: false,
          })),
        })),
    }),
    {
      name: "poker-club-layout-storage",
      partialize: (state) => ({
        sidebarCollapsed: state.sidebarCollapsed,
      }),
    }
  )
);

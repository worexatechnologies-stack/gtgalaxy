"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  AppNotification,
  NotificationCategory,
  NotificationEventType,
} from "@/types";
import { INITIAL_APP_NOTIFICATIONS } from "@/mock-data";

export interface PushNotificationInput {
  eventType: NotificationEventType;
  category: NotificationCategory;
  title: string;
  message: string;
  href: string;
  actorName?: string;
}

interface NotificationsState {
  notifications: AppNotification[];
  hasHydrated: boolean;
  setHasHydrated: (hydrated: boolean) => void;
  pushNotification: (input: PushNotificationInput) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  resetDemoNotifications: () => void;
}

function nowDisplay(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

export const useNotificationsStore = create<NotificationsState>()(
  persist(
    (set) => ({
      notifications: INITIAL_APP_NOTIFICATIONS,
      hasHydrated: false,
      setHasHydrated: (hydrated) => set({ hasHydrated: hydrated }),

      pushNotification: (input) => {
        const entry: AppNotification = {
          id: `ntf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          eventType: input.eventType,
          category: input.category,
          title: input.title,
          message: input.message,
          timestamp: nowDisplay(),
          unread: true,
          href: input.href,
          actorName: input.actorName,
        };

        set((state) => ({
          notifications: [entry, ...state.notifications].slice(0, 100),
        }));
      },

      markAsRead: (id) =>
        set((state) => ({
          notifications: state.notifications.map((n) =>
            n.id === id ? { ...n, unread: false } : n
          ),
        })),

      markAllAsRead: () =>
        set((state) => ({
          notifications: state.notifications.map((n) => ({
            ...n,
            unread: false,
          })),
        })),

      resetDemoNotifications: () =>
        set({ notifications: INITIAL_APP_NOTIFICATIONS }),
    }),
    {
      name: "poker-club-notifications-storage",
      version: 2,
      migrate: () => ({ notifications: [] }),
      partialize: (state) => ({
        notifications: state.notifications,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);

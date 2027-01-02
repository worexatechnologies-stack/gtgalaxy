"use client";

import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAuthStore } from "@/store/useAuthStore";
import { useBrandingStore } from "@/store/useBrandingStore";
import { SmoothScrollProvider } from "@/components/layout/SmoothScrollProvider";

declare global {
  interface Window {
    __pokerRealtimeConnected?: boolean;
  }
}

const LEGACY_STORAGE_KEYS = [
  "poker-club-players-storage",
  "poker-club-staff-workflow-v1",
  "poker-club-employees-storage",
  "poker-club-chips-cashier-storage",
  "poker-club-operations-storage",
  "poker-club-dealer-runner-storage",
  "poker-club-settlements-storage",
  "poker-club-notifications-storage",
  "poker-club-settings-storage",
] as const;

export function Providers({ children }: { children: React.ReactNode }) {
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 5_000, retry: 1, refetchOnWindowFocus: true },
          mutations: { retry: false },
        },
      })
  );

  React.useEffect(() => {
    try {
      for (const key of LEGACY_STORAGE_KEYS) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage access errors in restricted browsing modes
    }

    void useBrandingStore.getState().fetchBranding();
  }, []);

  React.useEffect(() => {
    const setStatus = (connected: boolean) => {
      window.__pokerRealtimeConnected = connected;
      window.dispatchEvent(
        new CustomEvent("pokerclub:connection", { detail: { connected } })
      );
    };

    // Only open an authenticated WebSocket once a user is signed in to avoid
    // unauthenticated 1008 console errors & reconnect churn on public pages.
    if (!userId) {
      setStatus(false);
      return;
    }

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const isLocalSplitPorts =
      (window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1") &&
      window.location.port === "3001";
    const realtimeBase =
      process.env.NODE_ENV === "development" || isLocalSplitPorts
        ? `${protocol}//${window.location.hostname}:4001`
        : window.location.origin.replace(/^http/, "ws");
    const host = `${realtimeBase}/api/events`;
    let socket: WebSocket | null = null;
    let retryTimer = 0;
    let retryDelay = 1000;
    let closed = false;

    const connect = () => {
      if (closed) return;
      window.clearTimeout(retryTimer);
      if (socket && socket.readyState <= WebSocket.OPEN) {
        socket.close();
      }
      socket = new WebSocket(host);
      socket.onopen = () => {
        retryDelay = 1000;
        setStatus(true);
        void useBrandingStore.getState().fetchBranding();
      };
      socket.onmessage = (message) => {
        try {
          const event = JSON.parse(String(message.data)) as {
            type?: string;
            at?: string;
          };
          if (event.type && event.type !== "connected") {
            if (event.type === "branding.updated") {
              void useBrandingStore.getState().fetchBranding();
            }
            window.dispatchEvent(
              new CustomEvent("pokerclub:realtime", { detail: event })
            );
            void queryClient.invalidateQueries({ queryKey: [event.type] });
            if (
              event.type === "accounting.updated" ||
              event.type === "cashier.updated" ||
              event.type === "checkin.updated" ||
              event.type === "attendance.updated" ||
              event.type === "booking.updated" ||
              event.type === "seat.updated" ||
              event.type === "tables.updated" ||
              event.type === "club.tables.updated" ||
              event.type === "chip-requests.updated" ||
              event.type === "chip-custody.updated" ||
              event.type === "chip-vault.updated" ||
              event.type === "dealer-rounds.updated"
            ) {
              void queryClient.invalidateQueries({ queryKey: ["accounting"] });
              void queryClient.invalidateQueries({ queryKey: ["active-breaks"] });
              void queryClient.invalidateQueries({ queryKey: ["seat-map"] });
              void queryClient.invalidateQueries({ queryKey: ["chip-custody"] });
              void queryClient.invalidateQueries({ queryKey: ["chip-requests"] });
              void queryClient.invalidateQueries({ queryKey: ["vault"] });
              void queryClient.invalidateQueries({ queryKey: ["cashier"] });
            }
          }
        } catch (error) {
          if (process.env.NODE_ENV !== "production") {
            console.error("Could not read a live club update.", error);
          }
        }
      };
      socket.onclose = () => {
        setStatus(false);
        if (closed) return;
        retryTimer = window.setTimeout(connect, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 10_000);
      };
      socket.onerror = () => socket?.close();
    };

    const handleAuthChanged = () => {
      retryDelay = 500;
      connect();
    };

    window.addEventListener("pokerclub:auth-changed", handleAuthChanged);
    connect();

    return () => {
      closed = true;
      window.removeEventListener("pokerclub:auth-changed", handleAuthChanged);
      window.clearTimeout(retryTimer);
      socket?.close();
      setStatus(false);
    };
  }, [queryClient, userId]);

  return (
    <QueryClientProvider client={queryClient}>
      <SmoothScrollProvider>{children}</SmoothScrollProvider>
    </QueryClientProvider>
  );
}

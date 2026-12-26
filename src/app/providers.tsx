"use client";

import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useBrandingStore } from "@/store/useBrandingStore";

declare global {
  interface Window {
    __pokerRealtimeConnected?: boolean;
  }
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: false },
          mutations: { retry: false },
        },
      })
  );

  React.useEffect(() => {
    void useBrandingStore.getState().fetchBranding();

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const developmentBackend =
      process.env.NODE_ENV === "development"
        ? `${protocol}//${window.location.hostname}:4001`
        : window.location.origin.replace(/^http/, "ws");
    const host = `${developmentBackend}/api/events`;
    let socket: WebSocket | null = null;
    let retryTimer = 0;
    let retryDelay = 1000;
    let closed = false;

    const setStatus = (connected: boolean) => {
      window.__pokerRealtimeConnected = connected;
      window.dispatchEvent(
        new CustomEvent("pokerclub:connection", { detail: { connected } })
      );
    };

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
          }
        } catch (error) {
          console.error("Could not read a live club update.", error);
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
    };
  }, [queryClient]);

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

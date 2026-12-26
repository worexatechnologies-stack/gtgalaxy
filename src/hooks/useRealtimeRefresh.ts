"use client";

import * as React from "react";

type RealtimeEvent = { type: string; at?: string };

export function useRealtimeRefresh(types: string | string[], refresh: () => void | Promise<void>) {
  const key = Array.isArray(types) ? types.join("|") : types;

  React.useEffect(() => {
    const accepted = new Set(key.split("|"));
    const handleUpdate = (event: Event) => {
      const detail = (event as CustomEvent<RealtimeEvent>).detail;
      if (detail?.type && accepted.has(detail.type)) void refresh();
    };
    window.addEventListener("pokerclub:realtime", handleUpdate);
    return () => window.removeEventListener("pokerclub:realtime", handleUpdate);
  }, [key, refresh]);
}

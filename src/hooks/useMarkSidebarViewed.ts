"use client";

import * as React from "react";

const CLICK_INTENT_KEY = "gt_sidebar_clicked_menu";
const CLICK_EVENT_NAME = "gt-sidebar-menu-clicked";

/** Called when a user explicitly clicks a sidebar link. */
export function recordSidebarMenuClick(menuKey: string) {
  try {
    sessionStorage.setItem(
      CLICK_INTENT_KEY,
      JSON.stringify({ menuKey, clickedAt: Date.now() })
    );
    window.dispatchEvent(
      new CustomEvent(CLICK_EVENT_NAME, { detail: menuKey })
    );
  } catch {
    // Ignore storage quota / privacy errors
  }
}

function consumeSidebarMenuClick(menuKey: string): boolean {
  try {
    const raw = sessionStorage.getItem(CLICK_INTENT_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { menuKey?: string; clickedAt?: number };
    if (
      parsed.menuKey === menuKey &&
      typeof parsed.clickedAt === "number" &&
      Date.now() - parsed.clickedAt < 30_000
    ) {
      sessionStorage.removeItem(CLICK_INTENT_KEY);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function postMarkViewed(menuKey: string) {
  const viewedUpTo = new Date().toISOString();
  void fetch("/api/sidebar-badges/mark-viewed", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ menuKey, viewedUpTo }),
  }).catch(() => {
    // Ignore transient failure
  });
}

/**
 * Mark a sidebar menu badge as viewed ONLY after:
 *  1. The user clicked that sidebar menu item (NOT merely landing on login dashboard), AND
 *  2. The relevant records have actually loaded and rendered (`ready === true`).
 * Also handles clicking the already-active sidebar menu item (e.g. clicking
 * Reception Check-In right after landing on /reception).
 * Never deletes or alters any database pending record.
 */
export function useMarkSidebarViewed(
  menuKey: string | null,
  ready: boolean
) {
  React.useEffect(() => {
    if (!menuKey || !ready) return;

    let timer: number | null = null;
    if (consumeSidebarMenuClick(menuKey)) {
      timer = window.setTimeout(() => postMarkViewed(menuKey), 450);
    }

    const onMenuClick = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (detail === menuKey) {
        consumeSidebarMenuClick(menuKey);
        if (timer !== null) window.clearTimeout(timer);
        timer = window.setTimeout(() => postMarkViewed(menuKey), 300);
      }
    };
    window.addEventListener(CLICK_EVENT_NAME, onMenuClick);

    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener(CLICK_EVENT_NAME, onMenuClick);
    };
  }, [menuKey, ready]);
}

export function formatSidebarBadgeCount(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count >= 6 ? "6+" : String(Math.floor(count));
}

export function formatShortRelativeTime(iso: string | null): string | null {
  if (!iso) return null;
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return null;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  return `${Math.floor(diffSec / 86400)}d`;
}

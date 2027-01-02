"use client";

import * as React from "react";
import Link from "next/link";
import {
  Bell,
  BellOff,
  CheckCheck,
  ChefHat,
  Coins,
  Spade,
  Trash2,
  Utensils,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { cn } from "@/utils";

export type LiveNotificationItem = {
  id: string;
  category: "ORDERS" | "KITCHEN" | "SEATING" | "TOKENS" | "MENU" | string;
  type: string;
  title: string;
  message: string;
  href: string | null;
  orderId: string | null;
  unread: boolean;
  createdAt: string;
};

function playGentleChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const note = (freq: number, start: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.11, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur);
    };

    note(659.25, now, 0.22);
    note(880, now + 0.14, 0.3);
    window.setTimeout(() => void ctx.close().catch(() => undefined), 700);
  } catch {
    // Browser autoplay policies may block audio until user interacts
  }
}

function formatRelativeTime(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const sec = Math.max(0, Math.floor(diffMs / 1000));
  if (sec < 45) return "Just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function categoryIcon(category: string) {
  if (category === "KITCHEN") return ChefHat;
  if (category === "ORDERS" || category === "MENU") return Utensils;
  if (category === "TOKENS") return Coins;
  if (category === "SEATING") return Spade;
  return Bell;
}

const NOTIFICATIONS_MUTED_KEY = "gt_notifications_muted";
const NOTIFICATIONS_MUTED_EVENT = "gt-notifications-muted-changed";

function readNotificationsMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(NOTIFICATIONS_MUTED_KEY) === "1";
  } catch {
    return false;
  }
}

export function LiveNotificationBell({
  variant = "square",
  label,
  enableSoundToggle = false,
  className,
}: {
  variant?: "square" | "pill";
  label?: string;
  enableSoundToggle?: boolean;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [onlyUnread, setOnlyUnread] = React.useState(false);
  const [soundEnabled, setSoundEnabled] = React.useState(enableSoundToggle);
  const [muted, setMuted] = React.useState(false);
  const [items, setItems] = React.useState<LiveNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [loading, setLoading] = React.useState(true);

  const containerRef = React.useRef<HTMLDivElement>(null);
  const seenIdsRef = React.useRef<Set<string> | null>(null);
  const soundEnabledRef = React.useRef(soundEnabled);
  const mutedRef = React.useRef(false);

  React.useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  React.useEffect(() => {
    const syncMuted = () => {
      const next = readNotificationsMuted();
      setMuted(next);
      mutedRef.current = next;
    };
    syncMuted();
    window.addEventListener(NOTIFICATIONS_MUTED_EVENT, syncMuted);
    window.addEventListener("storage", syncMuted);
    return () => {
      window.removeEventListener(NOTIFICATIONS_MUTED_EVENT, syncMuted);
      window.removeEventListener("storage", syncMuted);
    };
  }, []);

  const toggleMuted = () => {
    const next = !muted;
    setMuted(next);
    mutedRef.current = next;
    try {
      window.localStorage.setItem(NOTIFICATIONS_MUTED_KEY, next ? "1" : "0");
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new Event(NOTIFICATIONS_MUTED_EVENT));
    if (next) {
      toast.info("Notifications turned off (popups & chimes muted).");
    } else {
      toast.success("Notifications turned on.");
    }
  };

  const fetchNotifications = React.useCallback(async () => {
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as {
        notifications?: LiveNotificationItem[];
        unreadCount?: number;
      };
      const next = data.notifications ?? [];
      setItems(next);
      setUnreadCount(
        typeof data.unreadCount === "number"
          ? data.unreadCount
          : next.filter((n) => n.unread).length
      );

      if (seenIdsRef.current === null) {
        seenIdsRef.current = new Set(next.map((n) => n.id));
      } else {
        const freshUnread = next.filter(
          (n) => n.unread && !seenIdsRef.current!.has(n.id)
        );
        for (const n of next) seenIdsRef.current.add(n.id);

        if (freshUnread.length > 0 && typeof window !== "undefined" && !mutedRef.current) {
          // Suppress duplicate self-echoes & double popups when viewing /notifications
          const onNotifPage = window.location.pathname === "/notifications";
          const candidate = freshUnread.find(
            (n) => n.type !== "CHIP_REQUEST_SENT"
          );
          if (candidate && !onNotifPage) {
            const win = window as unknown as {
              __gtLastNotifToast?: { key: string; at: number };
            };
            const dedupeKey = `${candidate.type}:${candidate.title}`;
            const now = Date.now();
            const prev = win.__gtLastNotifToast;
            if (!prev || prev.key !== dedupeKey || now - prev.at > 4000) {
              win.__gtLastNotifToast = { key: dedupeKey, at: now };
              toast.info(candidate.title, {
                id: `notif-${candidate.id}`,
                description: candidate.message,
              });
              if (soundEnabledRef.current) {
                playGentleChime();
              }
            }
          }
        }
      }
    } catch {
      // Keep last known items silently
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void fetchNotifications();
    const timer = window.setInterval(() => void fetchNotifications(), 30_000);
    const onLocalSync = () => void fetchNotifications();
    window.addEventListener("gt-notifications-changed", onLocalSync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("gt-notifications-changed", onLocalSync);
    };
  }, [fetchNotifications]);

  useRealtimeRefresh(
    [
      "notifications.updated",
      "orders.updated",
      "menu.updated",
      "tokens.updated",
      "checkin.updated",
      "waitlist.updated",
    ],
    fetchNotifications
  );

  React.useEffect(() => {
    if (!open) return;
    const onOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const markRead = async (id: string) => {
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, unread: false } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
    try {
      await fetch(`/api/notifications/${id}/read`, { method: "POST" });
      window.dispatchEvent(new Event("gt-notifications-changed"));
    } catch {
      void fetchNotifications();
    }
  };

  const markAllRead = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, unread: false })));
    setUnreadCount(0);
    try {
      await fetch("/api/notifications/read-all", { method: "POST" });
      window.dispatchEvent(new Event("gt-notifications-changed"));
    } catch {
      void fetchNotifications();
    }
  };

  const deleteNotification = async (id: string, wasUnread: boolean) => {
    const prevItems = items;
    const prevUnread = unreadCount;
    setItems((prev) => prev.filter((n) => n.id !== id));
    if (wasUnread) setUnreadCount((prev) => Math.max(0, prev - 1));
    try {
      const res = await fetch(`/api/notifications/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
      window.dispatchEvent(new Event("gt-notifications-changed"));
    } catch {
      setItems(prevItems);
      setUnreadCount(prevUnread);
      toast.error("Could not delete notification.");
    }
  };

  const clearAllNotifications = async () => {
    if (items.length === 0) return;
    const prevItems = items;
    const prevUnread = unreadCount;
    setItems([]);
    setUnreadCount(0);
    try {
      const res = await fetch("/api/notifications", { method: "DELETE" });
      if (!res.ok) throw new Error("Clear failed");
      toast.success("Notifications cleared.");
      window.dispatchEvent(new Event("gt-notifications-changed"));
    } catch {
      setItems(prevItems);
      setUnreadCount(prevUnread);
      toast.error("Could not clear notifications.");
    }
  };

  const visibleItems = onlyUnread
    ? items.filter((n) => n.unread)
    : items;

  return (
    <div ref={containerRef} className={cn("relative shrink-0", className)}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={muted ? "Open notifications (muted)" : "Open notifications"}
        aria-expanded={open}
        title={muted ? "Notifications are turned off" : "Open notifications"}
        className={cn(
          "relative inline-flex items-center justify-center gap-1.5 border transition-colors cursor-pointer",
          muted
            ? "border-[#E5E7EB] bg-[#F3F4F6] text-[#6B7280] hover:border-[#D1D5DB] hover:text-[#374151]"
            : "border-[#F0B8C2] bg-[#F8FAFC] text-[#A84D5F] hover:border-[#C9687A] hover:bg-[#FDF2F4] hover:text-[#111827]",
          variant === "pill"
            ? label
              ? "h-9 rounded-full px-3 text-xs font-semibold"
              : "h-9 w-9 rounded-full"
            : label
              ? "h-9 rounded-lg px-3 text-xs font-semibold"
              : "h-9 w-9 rounded-lg"
        )}
      >
        {muted ? (
          <BellOff className="h-4 w-4 text-[#6B7280]" />
        ) : (
          <Bell className={cn("h-4 w-4", unreadCount > 0 && "text-[#C9687A]")} />
        )}
        {label && <span>{muted ? `${label} Off` : label}</span>}
        {!muted && unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-[#C9687A] px-1 font-sans text-[10px] font-bold text-white shadow-xs tabular-nums">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Live notifications"
          className="fixed inset-x-3 top-[calc(3.75rem+env(safe-area-inset-top))] z-[65] overflow-hidden rounded-2xl border border-[#F6D8DD] bg-white shadow-[0_18px_40px_-12px_rgba(15,23,42,0.22)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <span className="text-sm font-semibold text-[#111827]">
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-2 py-0.5 text-[10px] font-bold text-[#A84D5F] tabular-nums">
                  {unreadCount} new
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMuted}
                aria-pressed={muted}
                title={muted ? "Turn on notifications" : "Turn off notifications"}
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition cursor-pointer",
                  muted
                    ? "border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                    : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                )}
              >
                {muted ? (
                  <>
                    <BellOff className="h-3 w-3" />
                    <span>Off</span>
                  </>
                ) : (
                  <>
                    <Bell className="h-3 w-3" />
                    <span>On</span>
                  </>
                )}
              </button>
              {enableSoundToggle && !muted && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !soundEnabled;
                    setSoundEnabled(next);
                    if (next) playGentleChime();
                  }}
                  title={soundEnabled ? "Mute order chime" : "Enable order chime"}
                  aria-label={soundEnabled ? "Mute order chime" : "Enable order chime"}
                  className={cn(
                    "inline-flex h-7 w-7 items-center justify-center rounded-lg border transition cursor-pointer",
                    soundEnabled
                      ? "border-[#C9687A] bg-[#FDF2F4] text-[#A84D5F]"
                      : "border-[#E5E7EB] bg-white text-[#6B7280] hover:text-[#111827]"
                  )}
                >
                  {soundEnabled ? (
                    <Volume2 className="h-3.5 w-3.5" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#FDF2F4] hover:text-[#111827] cursor-pointer sm:hidden"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between border-b border-[#E5E7EB]/70 bg-white px-4 py-2 text-[11px]">
            <div className="inline-flex gap-1 rounded-lg bg-[#F8FAFC] p-0.5">
              <button
                type="button"
                onClick={() => setOnlyUnread(false)}
                className={cn(
                  "rounded-md px-2.5 py-1 font-semibold transition cursor-pointer",
                  !onlyUnread
                    ? "bg-[#C9687A] text-white"
                    : "text-[#4B5563] hover:text-[#111827]"
                )}
              >
                All ({items.length})
              </button>
              <button
                type="button"
                onClick={() => setOnlyUnread(true)}
                className={cn(
                  "rounded-md px-2.5 py-1 font-semibold transition cursor-pointer",
                  onlyUnread
                    ? "bg-[#C9687A] text-white"
                    : "text-[#4B5563] hover:text-[#111827]"
                )}
              >
                Unread ({unreadCount})
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="inline-flex items-center gap-1 font-semibold text-[#A84D5F] hover:text-[#C9687A] cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Read all
                </button>
              )}
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={() => void clearAllNotifications()}
                  className="inline-flex items-center gap-1 font-semibold text-red-600 hover:text-red-700 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear all
                </button>
              )}
            </div>
          </div>

          {muted && (
            <div className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50/80 px-4 py-2 text-[11px] text-amber-950">
              <span>Notifications are off — popups, chimes &amp; badges muted.</span>
              <button
                type="button"
                onClick={toggleMuted}
                className="shrink-0 cursor-pointer font-bold text-[#A84D5F] hover:underline"
              >
                Turn On
              </button>
            </div>
          )}

          {loading && items.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-[#6B7280]">
              Loading notifications…
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-[#4B5563]">
              {onlyUnread
                ? "All caught up — no unread notifications."
                : "No notifications yet. Live updates appear here automatically."}
            </div>
          ) : (
            <ul className="max-h-[min(60dvh,360px)] divide-y divide-[#E5E7EB]/70 overflow-y-auto">
              {visibleItems.map((item) => {
                const Icon = categoryIcon(item.category);
                const inner = (
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        "mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl border",
                        item.unread
                          ? "border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]"
                          : "border-[#E5E7EB] bg-[#F8FAFC] text-[#6B7280]"
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-[#111827]">
                          {item.unread && (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#C9687A]" />
                          )}
                          <span className="truncate">{item.title}</span>
                        </p>
                        <span className="shrink-0 text-[10px] font-medium text-[#6B7280]">
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#4B5563]">
                        {item.message}
                      </p>
                    </div>
                  </div>
                );

                return (
                  <li key={item.id} className="group flex items-stretch">
                    {item.href ? (
                      <Link
                        href={item.href}
                        onClick={() => {
                          if (item.unread) void markRead(item.id);
                          setOpen(false);
                        }}
                        className={cn(
                          "block min-w-0 flex-1 px-4 py-3 transition-colors hover:bg-[#FDF2F4]/55",
                          item.unread && "bg-[#FDF2F4]/25"
                        )}
                      >
                        {inner}
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (item.unread) void markRead(item.id);
                        }}
                        className={cn(
                          "block min-w-0 flex-1 px-4 py-3 text-left transition-colors hover:bg-[#FDF2F4]/55 cursor-pointer",
                          item.unread && "bg-[#FDF2F4]/25"
                        )}
                      >
                        {inner}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        void deleteNotification(item.id, item.unread);
                      }}
                      title="Delete notification"
                      aria-label={`Delete notification: ${item.title}`}
                      className={cn(
                        "flex w-10 shrink-0 items-center justify-center border-l border-[#E5E7EB]/60 text-[#9CA3AF] transition-colors hover:bg-red-50 hover:text-red-600 cursor-pointer",
                        item.unread && "bg-[#FDF2F4]/25"
                      )}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="border-t border-[#E5E7EB] bg-[#F8FAFC] px-4 py-2.5 text-center">
            <Link
              href="/notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-[#A84D5F] hover:text-[#C9687A] hover:underline"
            >
              View all notifications →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

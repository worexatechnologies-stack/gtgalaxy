"use client";

import * as React from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { canAccessRoute } from "@/lib/roles";
import { useAuthStore, useNotificationsStore } from "@/store";
import { LiveNotificationBell } from "@/features/notifications/LiveNotificationBell";
import { cn } from "@/utils";

export function NotificationMenu() {
  const [open, setOpen] = React.useState(false);
  const [onlyUnread, setOnlyUnread] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  const user = useAuthStore((s) => s.user);
  const notifications = useNotificationsStore((s) => s.notifications);
  const markAsRead = useNotificationsStore((s) => s.markAsRead);
  const markAllAsRead = useNotificationsStore((s) => s.markAllAsRead);
  const useLiveFeed =
    user?.role === "KITCHEN_STAFF" ||
    user?.role === "SUPER_ADMIN" ||
    user?.role === "CASHIER" ||
    user?.role === "DEALER" ||
    user?.role === "GAME_RUNNER" ||
    user?.role === "MANAGER" ||
    user?.role === "RECEPTIONIST";

  const unreadCount = notifications.filter((n) => n.unread).length;
  const canViewAllNotifications = user
    ? canAccessRoute(user.role, "/notifications")
    : false;

  const visibleItems = React.useMemo(() => {
    const base = onlyUnread
      ? notifications.filter((n) => n.unread)
      : notifications;
    return base.slice(0, 8);
  }, [notifications, onlyUnread]);

  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (useLiveFeed) {
    return (
      <LiveNotificationBell enableSoundToggle={user?.role === "KITCHEN_STAFF"} />
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Open notifications"
        aria-expanded={open}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] text-[#A84D5F] transition-colors hover:bg-[#FDF2F4] hover:text-[#111827] cursor-pointer"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#C9687A] px-1 text-[10px] font-bold text-white tabular-nums">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-80 sm:w-96 overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-[0_14px_34px_-10px_rgba(15,23,42,0.18)]">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[#111827]">
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="rounded-full border border-[#F6D8DD] bg-[#FDF2F4] px-2 py-0.5 text-[11px] font-semibold text-[#A84D5F]">
                  {unreadCount} unread
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOnlyUnread((prev) => !prev)}
                className="text-[11px] font-medium text-[#4B5563] hover:text-[#111827] cursor-pointer"
              >
                {onlyUnread ? "Show all" : "Unread only"}
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#A84D5F] hover:text-[#C9687A] cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Read all
                </button>
              )}
            </div>
          </div>

          {visibleItems.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[#4B5563]">
              {onlyUnread
                ? "All notifications have been read."
                : "No notifications recorded yet."}
            </div>
          ) : (
            <ul className="max-h-80 divide-y divide-[#E5E7EB]/60 overflow-y-auto">
              {visibleItems.map((item) => {
                const allowed = user
                  ? canAccessRoute(user.role, item.href)
                  : false;

                if (allowed) {
                  return (
                    <li key={item.id}>
                      <Link
                        href={item.href}
                        onClick={() => {
                          markAsRead(item.id);
                          setOpen(false);
                        }}
                        className={cn(
                          "block px-4 py-3 transition-colors hover:bg-[#FDF2F4]/45",
                          item.unread && "bg-[#F8FAFC]"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {item.unread && (
                              <span className="h-1.5 w-1.5 rounded-full bg-[#C9687A] shrink-0" />
                            )}
                            <p className="truncate text-xs font-semibold text-[#111827]">
                              {item.title}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] text-[#6B7280]">
                            {item.timestamp}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#4B5563] line-clamp-2">
                          {item.message}
                        </p>
                      </Link>
                    </li>
                  );
                }

                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => markAsRead(item.id)}
                      className={cn(
                        "block w-full px-4 py-3 text-left transition-colors hover:bg-[#FDF2F4]/45 cursor-pointer",
                        item.unread && "bg-[#F8FAFC]"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {item.unread && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#C9687A] shrink-0" />
                          )}
                          <p className="truncate text-xs font-semibold text-[#111827]">
                            {item.title}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-[#6B7280]">
                          {item.timestamp}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#4B5563] line-clamp-2">
                        {item.message}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {canViewAllNotifications && (
            <div className="border-t border-[#E5E7EB] bg-[#F8FAFC] px-4 py-2.5 text-center">
              <Link
                href="/notifications"
                onClick={() => setOpen(false)}
                className="text-xs font-medium text-[#A84D5F] hover:text-[#C9687A]"
              >
                Open Notification Center ({notifications.length})
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

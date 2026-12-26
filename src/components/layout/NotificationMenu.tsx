"use client";

import * as React from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { canAccessRoute } from "@/lib/roles";
import { useAuthStore, useNotificationsStore } from "@/store";
import { cn } from "@/utils";

export function NotificationMenu() {
  const [open, setOpen] = React.useState(false);
  const [onlyUnread, setOnlyUnread] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  const user = useAuthStore((s) => s.user);
  const notifications = useNotificationsStore((s) => s.notifications);
  const markAsRead = useNotificationsStore((s) => s.markAsRead);
  const markAllAsRead = useNotificationsStore((s) => s.markAllAsRead);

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

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Open notifications"
        aria-expanded={open}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] text-[#92505B] transition-colors hover:bg-[#F5EBDD] hover:text-[#49363A] cursor-pointer"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#B76E79] px-1 text-[10px] font-bold text-white tabular-nums">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-80 sm:w-96 overflow-hidden rounded-xl border border-[#E8D5CF] bg-[#FFFCF8] shadow-[0_14px_34px_-10px_rgba(146,80,91,0.18)]">
          <div className="flex items-center justify-between border-b border-[#E8D5CF] bg-[#FFF8F0] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[#49363A]">
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="rounded-full border border-[#E8C6BE] bg-[#F5EBDD] px-2 py-0.5 text-[11px] font-semibold text-[#92505B]">
                  {unreadCount} unread
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOnlyUnread((prev) => !prev)}
                className="text-[11px] font-medium text-[#806C6D] hover:text-[#49363A] cursor-pointer"
              >
                {onlyUnread ? "Show all" : "Unread only"}
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#92505B] hover:text-[#B76E79] cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Read all
                </button>
              )}
            </div>
          </div>

          {visibleItems.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[#806C6D]">
              {onlyUnread
                ? "All notifications have been read."
                : "No notifications recorded yet."}
            </div>
          ) : (
            <ul className="max-h-80 divide-y divide-[#E8D5CF]/60 overflow-y-auto">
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
                          "block px-4 py-3 transition-colors hover:bg-[#F5EBDD]/45",
                          item.unread && "bg-[#FFF8F0]"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {item.unread && (
                              <span className="h-1.5 w-1.5 rounded-full bg-[#B76E79] shrink-0" />
                            )}
                            <p className="truncate text-xs font-semibold text-[#49363A]">
                              {item.title}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] text-[#A18B8C]">
                            {item.timestamp}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#806C6D] line-clamp-2">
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
                        "block w-full px-4 py-3 text-left transition-colors hover:bg-[#F5EBDD]/45 cursor-pointer",
                        item.unread && "bg-[#FFF8F0]"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {item.unread && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#B76E79] shrink-0" />
                          )}
                          <p className="truncate text-xs font-semibold text-[#49363A]">
                            {item.title}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-[#A18B8C]">
                          {item.timestamp}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#806C6D] line-clamp-2">
                        {item.message}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {canViewAllNotifications && (
            <div className="border-t border-[#E8D5CF] bg-[#FFF8F0] px-4 py-2.5 text-center">
              <Link
                href="/notifications"
                onClick={() => setOpen(false)}
                className="text-xs font-medium text-[#92505B] hover:text-[#B76E79]"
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

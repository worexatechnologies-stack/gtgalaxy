"use client";

import * as React from "react";
import Link from "next/link";
import {
  Bell,
  Check,
  CheckCheck,
  ChefHat,
  Clock3,
  Coins,
  ExternalLink,
  RefreshCw,
  Search,
  Spade,
  Trash2,
  Utensils,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  EmptyState,
  ErrorBanner,
  Input,
  LoadingState,
  PageHeader,
  Pagination,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import { useAuthStore } from "@/store";
import { useMarkSidebarViewed } from "@/hooks/useMarkSidebarViewed";
import { usePagination } from "@/hooks/usePagination";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { cn } from "@/utils";
import type { LiveNotificationItem } from "./LiveNotificationBell";

function categoryIcon(category: string) {
  if (category === "KITCHEN") return ChefHat;
  if (category === "ORDERS" || category === "MENU") return Utensils;
  if (category === "TOKENS") return Coins;
  if (category === "SEATING") return Spade;
  return Bell;
}

function formatIstDateTime(iso: string) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

export function NotificationsView() {
  const user = useAuthStore((s) => s.user);
  const [items, setItems] = React.useState<LiveNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const feedRef = React.useRef<HTMLDivElement>(null);
  const [readFilter, setReadFilter] = React.useState<"ALL" | "UNREAD" | "READ">(
    "ALL"
  );
  const [categoryFilter, setCategoryFilter] = React.useState<string>("ALL");
  const [search, setSearch] = React.useState("");
  useMarkSidebarViewed("notifications", !loading);

  const loadNotifications = React.useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`Could not load notifications (${response.status}).`);
      }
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
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load notifications."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  React.useEffect(() => {
    void loadNotifications(false);
    const timer = window.setInterval(() => void loadNotifications(false), 20_000);
    const onLocalSync = () => void loadNotifications(false);
    window.addEventListener("gt-notifications-changed", onLocalSync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("gt-notifications-changed", onLocalSync);
    };
  }, [loadNotifications]);

  useRealtimeRefresh(
    [
      "notifications.updated",
      "tokens.updated",
      "checkin.updated",
      "orders.updated",
      "menu.updated",
      "waitlist.updated",
    ],
    React.useCallback(() => {
      void loadNotifications(false);
    }, [loadNotifications])
  );

  const markRead = async (id: string) => {
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, unread: false } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
    try {
      await fetch(`/api/notifications/${id}/read`, { method: "POST" });
      window.dispatchEvent(new Event("gt-notifications-changed"));
    } catch {
      void loadNotifications(false);
    }
  };

  const markAllRead = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, unread: false })));
    setUnreadCount(0);
    try {
      await fetch("/api/notifications/read-all", { method: "POST" });
      toast.success("All notifications marked as read.");
      window.dispatchEvent(new Event("gt-notifications-changed"));
    } catch {
      void loadNotifications(false);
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
      toast.success("Notification deleted.");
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
      toast.success("All notifications cleared.");
      window.dispatchEvent(new Event("gt-notifications-changed"));
    } catch {
      setItems(prevItems);
      setUnreadCount(prevUnread);
      toast.error("Could not clear notifications.");
    }
  };

  const categories = React.useMemo(() => {
    const unique = Array.from(new Set(items.map((n) => n.category)));
    return ["ALL", ...unique];
  }, [items]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((n) => {
      const matchRead =
        readFilter === "ALL" ||
        (readFilter === "UNREAD" ? n.unread : !n.unread);
      const matchCategory =
        categoryFilter === "ALL" || n.category === categoryFilter;
      const matchSearch =
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.message.toLowerCase().includes(q);
      return matchRead && matchCategory && matchSearch;
    });
  }, [items, readFilter, categoryFilter, search]);

  const notifPg = usePagination(filtered, {
    initialPageSize: 15,
    resetKey: `${readFilter}|${categoryFilter}|${search}`,
  });

  if (loading) {
    return (
      <LoadingState
        title="Loading Notifications"
        description="Connecting to live club notifications..."
      />
    );
  }

  const isCashier = user?.role === "CASHIER";
  const isDealer = user?.role === "DEALER";
  const isGameRunner = user?.role === "GAME_RUNNER";

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Notifications"
        description={
          isCashier
            ? "Live floor alerts for newly checked-in players and chip token allocations from Reception."
            : isDealer
              ? "Live table alerts for newly checked-in players and chip token allocations from Reception."
              : isGameRunner
                ? "Live floor alerts for checked-in players and chip movements across tables."
                : "Live club notifications across orders, menu QR updates, check-ins, and chip tokens."
        }
        breadcrumbs={[
          {
            label: isCashier
              ? "Cashier"
              : isDealer
                ? "Dealer"
                : isGameRunner
                  ? "Game Runner (GR)"
                  : "Club Operations",
          },
          { label: "Notifications" },
        ]}
        badge={
          <StatusBadge
            label={`${unreadCount} Unread`}
            variant={unreadCount > 0 ? "gold" : "success"}
          />
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              isLoading={refreshing}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void loadNotifications(true)}
            >
              Refresh
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={unreadCount === 0}
              leftIcon={<CheckCheck className="h-4 w-4" />}
              onClick={() => void markAllRead()}
            >
              Mark All Read
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={items.length === 0}
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              className="border-red-200 text-red-700 hover:border-red-300 hover:bg-red-50 hover:text-red-800"
              onClick={() => void clearAllNotifications()}
            >
              Clear All
            </Button>
          </div>
        }
      />

      {/* KPI Strip */}
      {error && (
        <ErrorBanner
          title="Could not refresh notifications"
          message={error}
          onRetry={() => void loadNotifications(true)}
          isRetrying={refreshing}
        />
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryCard
          title="Total Alerts"
          value={items.length}
          subtitle="Live notifications"
          icon={<Bell className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Unread"
          value={unreadCount}
          subtitle="Needs attention"
          icon={<Bell className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Chip Tokens"
          value={items.filter((n) => n.category === "TOKENS").length}
          subtitle="Allocations & updates"
          icon={<Coins className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Floor / Seating"
          value={items.filter((n) => n.category === "SEATING").length}
          subtitle="Check-ins & seats"
          icon={<Spade className="h-4.5 w-4.5" />}
          accent="gold"
        />
      </div>

      {/* Filters */}
      <Card className="border-[#E5E7EB] bg-white">
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
              placeholder="Search notifications..."
              containerClassName="w-full sm:max-w-sm"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              {(["ALL", "UNREAD", "READ"] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setReadFilter(status)}
                  className={cn(
                    "h-8 rounded-lg border px-3 text-xs font-semibold transition cursor-pointer",
                    readFilter === status
                      ? "border-[#C9687A] bg-[#C9687A] text-white"
                      : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563] hover:border-[#F0B8C2] hover:bg-[#FDF2F4]"
                  )}
                >
                  {status === "ALL"
                    ? "All"
                    : status === "UNREAD"
                      ? `Unread (${unreadCount})`
                      : "Read"}
                </button>
              ))}
            </div>
          </div>

          {categories.length > 2 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-[11px] font-semibold transition cursor-pointer",
                    categoryFilter === cat
                      ? "border-[#A84D5F] bg-[#A84D5F] text-white"
                      : "border-[#F6D8DD] bg-[#FDF2F4]/60 text-[#4B5563] hover:bg-[#FDF2F4]"
                  )}
                >
                  {cat === "ALL" ? "All Categories" : cat}
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Feed */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-5 w-5 text-[#A84D5F]" />}
          title="No notifications yet"
          description={
            isCashier || isDealer || isGameRunner
              ? "When Reception checks in a player or adds chip tokens, live notifications appear here automatically."
              : "No notifications match your current filters."
          }
        />
      ) : (
        <div ref={feedRef}>
        <Card className="overflow-hidden border-[#E5E7EB] bg-white">
          <ul className="divide-y divide-[#E5E7EB]/70">
            {notifPg.pageItems.map((item) => {
              const Icon = categoryIcon(item.category);
              return (
                <li
                  key={item.id}
                  className={cn(
                    "flex flex-col gap-3 px-4 py-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between sm:px-5",
                    item.unread ? "bg-[#FDF2F4]/35" : "bg-white hover:bg-[#F8FAFC]"
                  )}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className={cn(
                        "mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl border",
                        item.unread
                          ? "border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]"
                          : "border-[#E5E7EB] bg-[#F8FAFC] text-[#6B7280]"
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {item.unread && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-[#C9687A]" />
                        )}
                        <p className="text-sm font-semibold text-[#111827]">
                          {item.title}
                        </p>
                        <StatusBadge
                          label={item.category}
                          variant={item.unread ? "gold" : "neutral"}
                          dot={false}
                        />
                      </div>
                      <p className="text-xs leading-relaxed text-[#4B5563]">
                        {item.message}
                      </p>
                      <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B7280]">
                        <Clock3 className="h-3 w-3" />
                        {formatIstDateTime(item.createdAt)}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 pl-12 sm:flex-nowrap sm:pl-0">
                    {item.unread && (
                      <Button
                        variant="outline"
                        size="sm"
                        leftIcon={<Check className="h-3.5 w-3.5" />}
                        onClick={() => void markRead(item.id)}
                      >
                        Mark Read
                      </Button>
                    )}
                    {item.href && (
                      <Link
                        href={item.href}
                        onClick={() => {
                          if (item.unread) void markRead(item.id);
                        }}
                      >
                        <Button
                          variant="ghost"
                          size="sm"
                          rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                        >
                          Open
                        </Button>
                      </Link>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Delete notification: ${item.title}`}
                      leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                      className="text-red-600 hover:bg-red-50 hover:text-red-700"
                      onClick={() => void deleteNotification(item.id, item.unread)}
                    >
                      Delete
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
          <Pagination
            page={notifPg.page}
            pageSize={notifPg.pageSize}
            totalItems={notifPg.totalItems}
            totalPages={notifPg.totalPages}
            onPageChange={notifPg.setPage}
            onPageSizeChange={notifPg.setPageSize}
            pageSizeOptions={[15, 30, 50]}
            itemLabel="notifications"
            scrollTargetRef={feedRef}
          />
        </Card>
        </div>
      )}
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronsLeft, ChevronsRight, X } from "lucide-react";
import { toast } from "sonner";
import { ClubLogo } from "@/components/ui/ClubLogo";
import {
  formatShortRelativeTime,
  recordSidebarMenuClick,
} from "@/hooks/useMarkSidebarViewed";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { NAV_ITEMS, NAV_SECTIONS } from "@/lib/navigation";
import {
  canAccessRoute,
  getDefaultRouteForRole,
  getRoleConfig,
} from "@/lib/roles";
import {
  useAuthStore,
  useBrandingStore,
  useLayoutStore,
  useNotificationsStore,
  useSettingsStore,
} from "@/store";
import { cn } from "@/utils";
import { NavIcon } from "./NavIcon";

function SidebarContent({
  collapsed,
  onNavigate,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const toggleSidebar = useLayoutStore((s) => s.toggleSidebar);
  const user = useAuthStore((s) => s.user);
  const notifications = useNotificationsStore((s) => s.notifications);
  const clubProfile = useSettingsStore((s) => s.settings.clubProfile);
  const clubName = useBrandingStore((s) => s.clubName);

  const unreadNotificationsCount = React.useMemo(
    () => notifications.filter((n) => n.unread).length,
    [notifications]
  );
  const [liveUnreadCount, setLiveUnreadCount] = React.useState(0);
  const [sidebarBadges, setSidebarBadges] = React.useState<
    Record<
      string,
      {
        count: number;
        display: string | null;
        latestAt: string | null;
        latestLabel: string | null;
        isLast: boolean;
      }
    >
  >({});
  const [totalBadgeUnread, setTotalBadgeUnread] = React.useState(0);
  const [lastMenuKey, setLastMenuKey] = React.useState<string | null>(null);
  const [lastActivityAt, setLastActivityAt] = React.useState<string | null>(null);
  const [clearingBadges, setClearingBadges] = React.useState(false);

  const useLiveUnread =
    user?.role === "SUPER_ADMIN" ||
    user?.role === "CASHIER" ||
    user?.role === "GAME_RUNNER" ||
    user?.role === "MANAGER" ||
    user?.role === "KITCHEN_STAFF" ||
    user?.role === "RECEPTIONIST";

  const loadBadges = React.useCallback(async () => {
    if (!useLiveUnread) return;
    try {
      const res = await fetch("/api/sidebar-badges", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        badges?: Record<
          string,
          {
            count: number;
            display: string | null;
            latestAt: string | null;
            latestLabel: string | null;
            isLast: boolean;
          }
        >;
        totalUnread?: number;
        lastMenuKey?: string | null;
        lastActivityAt?: string | null;
      };
      setSidebarBadges(data.badges ?? {});
      setTotalBadgeUnread(typeof data.totalUnread === "number" ? data.totalUnread : 0);
      setLastMenuKey(data.lastMenuKey ?? null);
      setLastActivityAt(data.lastActivityAt ?? null);
      const notifCount = data.badges?.notifications?.count;
      if (typeof notifCount === "number") {
        setLiveUnreadCount(notifCount);
      }
    } catch {
      // Ignore transient failure
    }
  }, [useLiveUnread]);

  React.useEffect(() => {
    if (!useLiveUnread) return;
    void loadBadges();
    const timer = window.setInterval(() => void loadBadges(), 20_000);
    return () => {
      window.clearInterval(timer);
    };
  }, [loadBadges, pathname, useLiveUnread]);

  useRealtimeRefresh(
    [
      "sidebar-badges.updated",
      "booking.updated",
      "checkin.updated",
      "member.kyc.updated",
      "member.created",
      "member.deleted",
      "chip-requests.updated",
      "chip-custody.updated",
      "accounting.updated",
      "orders.updated",
      "dealer-rounds.updated",
    ],
    loadBadges
  );

  const visibleItems = React.useMemo(() => {
    if (!user) return [];
    const allowed = NAV_ITEMS.filter(
      (item) => canAccessRoute(user.role, item.href) && item.href !== "/notifications"
    );
    if (user.role === "SUPER_ADMIN") {
      const hiddenLegacy = new Set([
        "/chip-runner",
        "/club-entry",
        "/front-desk",
        "/lounge",
        "/settlements",
        "/reports",
        "/gr/floor",
        "/cashier/wallet",
        "/dealer",
      ]);
      return allowed.filter((item) => !hiddenLegacy.has(item.href));
    }
    if (user.role === "RECEPTIONIST") {
      const primary = new Set([
        "/reception",
        "/reception/activity",
        "/players",
        "/leaderboard",
        "/kyc",
        "/tables",
      ]);
      return allowed.filter((item) => primary.has(item.href));
    }
    if (user.role === "DEALER") {
      const primary = new Set(["/dealer/rounds"]);
      return allowed.filter((item) => primary.has(item.href));
    }
    if (user.role === "CASHIER") {
      const primary = new Set([
        "/cashier",
        "/cashier/requests",
        "/cashier/issue",
        "/cashier/statements",
        "/cashier/amount",
        "/cashier/reference",
        "/cashier/remarks",
        "/cashier/balance",
        "/chips",
        "/notifications",
      ]);
      return allowed.filter((item) => primary.has(item.href));
    }
    if (user.role === "MANAGER") {
      const primary = new Set([
        "/cashier",
        "/cashier/returns",
        "/cashier/amount",
        "/cashier/remarks",
        "/cashier/balance",
        "/cashier/statements",
        "/gr/history",
        "/chips",
        "/notifications",
      ]);
      return allowed.filter((item) => primary.has(item.href));
    }
    if (user.role === "GAME_RUNNER") {
      const primary = new Set([
        "/gr",
        "/gr/handover",
        "/gr/returns",
        "/gr/sessions",
        "/gr/history",
        "/tables",
        "/dealer-rounds",
        "/notifications",
      ]);
      return allowed.filter((item) => primary.has(item.href));
    }
    return allowed;
  }, [user]);

  const homeHref = user ? getDefaultRouteForRole(user.role) : "/";
  const roleConfig = user ? getRoleConfig(user.role) : null;
  const fallbackUnreadCount = useLiveUnread ? liveUnreadCount : unreadNotificationsCount;

  const handleClearBadges = async () => {
    if (clearingBadges) return;
    setClearingBadges(true);
    try {
      const keys = visibleItems.map((i) => i.id);
      const res = await fetch("/api/sidebar-badges/clear-all", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ menuKeys: keys }),
      });
      if (!res.ok) throw new Error("Could not clear indicators.");
      setSidebarBadges((prev) => {
        const next: typeof prev = {};
        for (const key of Object.keys(prev)) {
          next[key] = { ...prev[key], count: 0, display: null, isLast: false };
        }
        return next;
      });
      setTotalBadgeUnread(0);
      setLastMenuKey(null);
      setLastActivityAt(null);
      setLiveUnreadCount(0);
      toast.success("Notification indicators cleared (pending records kept).");
    } catch {
      toast.error("Could not clear notification indicators.");
    } finally {
      setClearingBadges(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-white text-[#111827] select-none">
      {/* Brand Header */}
      <div
        className={cn(
          "flex h-11 shrink-0 items-center border-b border-[#E5E7EB] bg-white px-3",
          collapsed ? "justify-center" : "justify-between"
        )}
      >
        <Link
          href={homeHref}
          onClick={onNavigate}
          className="flex items-center gap-2.5 min-w-0"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#F0B8C2] bg-[#C9687A] text-white shadow-xs overflow-hidden">
            <ClubLogo iconClassName="h-4 w-4" alt={clubName} />
          </div>
          {!collapsed && (
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[13px] font-semibold tracking-tight text-[#111827]">
                {clubName}
              </p>
              <p className="truncate text-[10px] font-medium text-[#A84D5F]">
                {clubProfile.tagline}
              </p>
            </div>
          )}
        </Link>

        {!collapsed && (
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="Collapse sidebar"
            className="hidden lg:inline-flex h-6.5 w-6.5 items-center justify-center rounded-md text-[#4B5563] transition-colors hover:bg-[#F6D8DD]/40 hover:text-[#A84D5F] cursor-pointer"
          >
            <ChevronsLeft className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Role-filtered navigation scrolls independently from the fixed header and footer. */}
      <nav
        aria-label="Main navigation"
        className="sidebar-scroll min-h-0 flex-1 space-y-0.5 overflow-x-hidden overflow-y-auto overscroll-contain px-2 py-1 touch-pan-y"
      >
        {NAV_SECTIONS.map((section) => {
          const items = visibleItems.filter((item) => item.section === section);
          if (items.length === 0) return null;

          return (
            <div key={section} className="space-y-0.5">
              {!collapsed ? (
                <p className="px-2.5 pt-0.5 pb-0.5 text-[9px] font-semibold uppercase leading-none tracking-widest text-[#6B7280]">
                  {section}
                </p>
              ) : (
                <div className="mx-auto my-1.5 h-px w-6 bg-[#E5E7EB]" />
              )}

              {items.map((item) => {
                const hasMoreSpecificMatch = visibleItems.some(
                  (other) =>
                    other.href !== item.href &&
                    other.href.startsWith(`${item.href}/`) &&
                    (pathname === other.href ||
                      pathname.startsWith(`${other.href}/`))
                );
                const isActive =
                  !hasMoreSpecificMatch &&
                  (item.href === "/"
                    ? pathname === "/"
                    : pathname === item.href ||
                      pathname.startsWith(`${item.href}/`));

                const badge = sidebarBadges[item.id];
                const badgeCount =
                  item.id === "notifications" && !useLiveUnread
                    ? fallbackUnreadCount
                    : (badge?.count ?? 0);
                const badgeDisplay =
                  badgeCount >= 6 ? "6+" : badgeCount > 0 ? String(badgeCount) : null;
                const isLastItem = Boolean(badge?.isLast && badgeCount > 0);
                const lastShortTime = formatShortRelativeTime(badge?.latestAt ?? null);
                const tooltipText =
                  badgeDisplay && badge?.latestLabel
                    ? `${item.label} · ${badgeDisplay} pending (${badge.latestLabel}${lastShortTime ? ` · ${lastShortTime}` : ""})`
                    : collapsed
                      ? item.label
                      : undefined;

                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => {
                      recordSidebarMenuClick(item.id);
                      onNavigate?.();
                    }}
                    title={tooltipText}
                    className={cn(
                      "group relative flex items-center rounded-lg text-[12px] font-medium leading-tight transition-colors duration-150",
                      collapsed
                        ? "justify-center px-2 py-2"
                        : "gap-2 px-2.5 py-1",
                      isActive
                        ? "bg-[#FDF2F4]/65 text-[#A84D5F] border border-[#F6D8DD] shadow-[0_3px_10px_-4px_rgba(15,23,42,0.10)]"
                        : "text-[#4B5563] border border-transparent hover:bg-[#FDF2F4]/35 hover:text-[#111827]"
                    )}
                  >
                    {isActive && (
                      <span
                        className="absolute left-0 top-1 bottom-1 w-1 rounded-r bg-[#C9687A]"
                        aria-hidden="true"
                      />
                    )}

                    <div className="relative shrink-0">
                      <NavIcon
                        name={item.iconName}
                        className={cn(
                          "h-4 w-4 shrink-0 transition-colors",
                          isActive
                            ? "text-[#C9687A]"
                            : "text-[#6B7280] group-hover:text-[#A84D5F]"
                        )}
                      />
                      {collapsed && badgeDisplay && (
                        <span
                          aria-label={`${badgeDisplay} pending`}
                          className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#16A34A] px-1 text-[9px] font-bold leading-none text-white shadow-xs tabular-nums"
                        >
                          {badgeDisplay}
                        </span>
                      )}
                    </div>

                    {!collapsed && (
                      <span className="flex-1 truncate text-[12px]">
                        {item.label}
                      </span>
                    )}

                    {!collapsed && badgeDisplay && (
                      <span className="ml-auto flex shrink-0 items-center gap-1">
                        {isLastItem && (
                          <span
                            title={badge?.latestLabel ? `Last: ${badge.latestLabel}` : "Latest pending activity"}
                            className="rounded-full border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-emerald-800 leading-none"
                          >
                            Last
                          </span>
                        )}
                        <span
                          aria-label={`${badgeDisplay} pending`}
                          className="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-[#16A34A] px-1.5 text-[10px] font-bold leading-none text-white shadow-xs tabular-nums"
                        >
                          {badgeDisplay}
                        </span>
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Footer / Role Status */}
      <div className="shrink-0 border-t border-[#E5E7EB] bg-white p-2">
        {collapsed ? (
          <div className="hidden lg:flex flex-col items-center">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="flex h-7 w-full items-center justify-center rounded-lg text-[#4B5563] transition-colors hover:bg-[#F6D8DD]/40 hover:text-[#A84D5F] cursor-pointer"
            >
              <ChevronsRight className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="space-y-1.5">
            {totalBadgeUnread > 0 && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/75 px-2.5 py-1">
                <div className="min-w-0">
                  <p className="truncate text-[10px] font-bold text-emerald-900">
                    {totalBadgeUnread >= 6 ? "6+" : totalBadgeUnread} Pending
                    {lastMenuKey && lastActivityAt
                      ? ` · Last ${formatShortRelativeTime(lastActivityAt) ?? "now"}`
                      : ""}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={clearingBadges}
                  onClick={() => void handleClearBadges()}
                  className="shrink-0 cursor-pointer rounded-md border border-emerald-300 bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
                  title="Clear sidebar notification indicators (pending records stay in database)"
                >
                  {clearingBadges ? "..." : "Clear"}
                </button>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#C9687A]" />
                <span className="truncate text-[11px] font-semibold text-[#111827]">
                  {roleConfig?.label ?? "Club Terminal"}
                </span>
              </div>
              <span className="shrink-0 text-[10px] text-[#4B5563] tabular-nums">
                {visibleItems.length} {visibleItems.length === 1 ? "item" : "items"}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function Sidebar() {
  const sidebarCollapsed = useLayoutStore((s) => s.sidebarCollapsed);
  const mobileSidebarOpen = useLayoutStore((s) => s.mobileSidebarOpen);
  const setMobileSidebarOpen = useLayoutStore((s) => s.setMobileSidebarOpen);

  return (
    <>
      {/* Desktop Sidebar — Fixed to viewport, never scrolls with page */}
      <aside
        className={cn(
          "no-print hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:h-dvh lg:overflow-hidden lg:flex-col lg:shrink-0 border-r border-[#E5E7EB] bg-white transition-[width] duration-200 ease-in-out",
          sidebarCollapsed ? "lg:w-[74px]" : "lg:w-60"
        )}
      >
        <SidebarContent collapsed={sidebarCollapsed} />
      </aside>

      {/* Mobile & Tablet Slide-over Drawer */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation drawer"
        >
          <div
            className="fixed inset-0 bg-[#111827]/40 backdrop-blur-[2px]"
            onClick={() => setMobileSidebarOpen(false)}
            aria-hidden="true"
          />

          <div className="relative z-10 flex h-dvh w-72 max-w-[82vw] flex-col overflow-hidden shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-3 z-20 rounded-lg p-1.5 text-[#4B5563] hover:bg-[#F6D8DD]/40 hover:text-[#111827] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent
              collapsed={false}
              onNavigate={() => setMobileSidebarOpen(false)}
            />
          </div>
        </div>
      )}
    </>
  );
}

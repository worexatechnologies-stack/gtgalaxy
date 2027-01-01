"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronsLeft, ChevronsRight, X } from "lucide-react";
import { ClubLogo } from "@/components/ui/ClubLogo";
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
  const useLiveUnread =
    user?.role === "CASHIER" ||
    // user?.role === "DEALER" || // Dealer commented out
    user?.role === "GAME_RUNNER" ||
    user?.role === "MANAGER" ||
    user?.role === "KITCHEN_STAFF" ||
    user?.role === "RECEPTIONIST";

  React.useEffect(() => {
    if (!useLiveUnread) return;
    let active = true;
    const loadCount = async () => {
      try {
        const res = await fetch("/api/notifications", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { unreadCount?: number };
        if (active && typeof data.unreadCount === "number") {
          setLiveUnreadCount(data.unreadCount);
        }
      } catch {
        // Ignore transient failure
      }
    };
    void loadCount();
    const timer = window.setInterval(() => void loadCount(), 20_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [useLiveUnread, pathname]);

  const badgeUnreadCount = useLiveUnread
    ? liveUnreadCount
    : unreadNotificationsCount;

  const pendingMemberKycCount = 0;

  const visibleItems = React.useMemo(() => {
    if (!user) return [];
    const allowed = NAV_ITEMS.filter((item) => canAccessRoute(user.role, item.href));
    if (user.role === "SUPER_ADMIN") {
      // Dealer commented out; Super Admin sees live Cashier & GR dashboards with zero notifications
      const primary = new Set([
        "/reception",
        "/reception/activity",
        "/players",
        "/leaderboard",
        "/kyc",
        "/tables",
        "/gr",
        "/dealer-rounds",
        "/cashier",
        "/cashier/amount",
        "/cashier/reference",
        "/cashier/remarks",
        "/cashier/balance",
        "/kitchen",
        "/superadmin/sheet",
        "/employees",
        "/reports",
        "/settings",
      ]);
      return allowed.filter((item) => primary.has(item.href));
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
        "/cashier/returns",
        "/cashier/amount",
        "/cashier/reference",
        "/cashier/bonus",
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
        "/gr/history",
        "/dealer-rounds",
        "/notifications",
      ]);
      return allowed.filter((item) => primary.has(item.href));
    }
    return allowed;
  }, [user]);

  const homeHref = user ? getDefaultRouteForRole(user.role) : "/";
  const roleConfig = user ? getRoleConfig(user.role) : null;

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

      {/* Role-Filtered Navigation Sections — Compact no-scroll fit on every dashboard */}
      <nav
        aria-label="Main navigation"
        className="flex-1 min-h-0 overflow-hidden px-2 py-1 space-y-0.5"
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

                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={onNavigate}
                    title={collapsed ? item.label : undefined}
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

                    <NavIcon
                      name={item.iconName}
                      className={cn(
                        "h-4 w-4 shrink-0 transition-colors",
                        isActive
                          ? "text-[#C9687A]"
                          : "text-[#6B7280] group-hover:text-[#A84D5F]"
                      )}
                    />

                    {!collapsed && (
                      <span className="flex-1 truncate text-[12px]">
                        {item.label}
                      </span>
                    )}

                    {!collapsed &&
                      (item.id === "kyc" || item.id === "superadmin" ? (
                        pendingMemberKycCount > 0 && (
                          <span
                            className={cn(
                              "ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                              isActive
                                ? "bg-[#C9687A] text-white"
                                : "bg-[#F6D8DD]/60 text-[#A84D5F]"
                            )}
                          >
                            {pendingMemberKycCount}
                          </span>
                        )
                      ) : item.id === "notifications" ? (
                        badgeUnreadCount > 0 && (
                          <span
                            className={cn(
                              "ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                              isActive
                                ? "bg-[#C9687A] text-white"
                                : "bg-[#F6D8DD]/60 text-[#A84D5F]"
                            )}
                          >
                            {badgeUnreadCount}
                          </span>
                        )
                      ) : null)}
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

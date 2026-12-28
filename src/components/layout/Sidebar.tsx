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

  const pendingMemberKycCount = 0;

  const visibleItems = React.useMemo(() => {
    if (!user) return [];
    const allowed = NAV_ITEMS.filter((item) => canAccessRoute(user.role, item.href));
    if (user.role === "SUPER_ADMIN") {
      const primary = new Set([
        "/reception",
        "/players",
        "/leaderboard",
        "/kyc",
        "/tables",
        "/kitchen",
        "/employees",
        "/reports",
        "/settings",
      ]);
      return allowed.filter((item) => primary.has(item.href));
    }
    if (user.role === "RECEPTIONIST") {
      const primary = new Set(["/reception", "/players", "/leaderboard", "/tables"]);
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
          "flex h-16 shrink-0 items-center border-b border-[#E5E7EB] bg-white px-4",
          collapsed ? "justify-center" : "justify-between"
        )}
      >
        <Link
          href={homeHref}
          onClick={onNavigate}
          className="flex items-center gap-3 min-w-0"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#F0B8C2] bg-[#C9687A] text-white shadow-xs overflow-hidden">
            <ClubLogo iconClassName="h-4.5 w-4.5" alt={clubName} />
          </div>
          {!collapsed && (
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-semibold tracking-tight text-[#111827]">
                {clubName}
              </p>
              <p className="truncate text-[11px] font-medium text-[#A84D5F]">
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
            className="hidden lg:inline-flex h-7 w-7 items-center justify-center rounded-md text-[#4B5563] transition-colors hover:bg-[#F6D8DD]/40 hover:text-[#A84D5F] cursor-pointer"
          >
            <ChevronsLeft className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Role-Filtered Navigation Sections */}
      <nav
        aria-label="Main navigation"
        className="sidebar-scroll flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-4 space-y-5"
      >
        {NAV_SECTIONS.map((section) => {
          const items = visibleItems.filter((item) => item.section === section);
          if (items.length === 0) return null;

          return (
            <div key={section} className="space-y-1">
              {!collapsed ? (
                <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-widest text-[#6B7280]">
                  {section}
                </p>
              ) : (
                <div className="mx-auto my-2 h-px w-6 bg-[#E5E7EB]" />
              )}

              {items.map((item) => {
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname === item.href ||
                      pathname.startsWith(`${item.href}/`);

                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={onNavigate}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      "group relative flex items-center rounded-lg text-sm font-medium transition-colors duration-150",
                      collapsed
                        ? "justify-center px-2 py-2.5"
                        : "gap-3 px-3 py-2",
                      isActive
                        ? "bg-[#FDF2F4]/65 text-[#A84D5F] border border-[#F6D8DD] shadow-[0_4px_14px_-4px_rgba(15,23,42,0.12)]"
                        : "text-[#4B5563] border border-transparent hover:bg-[#FDF2F4]/35 hover:text-[#111827]"
                    )}
                  >
                    {isActive && (
                      <span
                        className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-[#C9687A]"
                        aria-hidden="true"
                      />
                    )}

                    <NavIcon
                      name={item.iconName}
                      className={cn(
                        "h-4.5 w-4.5 shrink-0 transition-colors",
                        isActive
                          ? "text-[#C9687A]"
                          : "text-[#6B7280] group-hover:text-[#A84D5F]"
                      )}
                    />

                    {!collapsed && (
                      <span className="flex-1 truncate text-[13px]">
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
                        unreadNotificationsCount > 0 && (
                          <span
                            className={cn(
                              "ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                              isActive
                                ? "bg-[#C9687A] text-white"
                                : "bg-[#F6D8DD]/60 text-[#A84D5F]"
                            )}
                          >
                            {unreadNotificationsCount}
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
      <div className="shrink-0 space-y-2 border-t border-[#E5E7EB] bg-white p-3">
        {collapsed ? (
          <div className="hidden lg:flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="flex h-8 w-full items-center justify-center rounded-lg text-[#4B5563] transition-colors hover:bg-[#F6D8DD]/40 hover:text-[#A84D5F] cursor-pointer"
            >
              <ChevronsRight className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3 py-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#C9687A]" />
                <span className="truncate text-xs font-semibold text-[#111827]">
                  {roleConfig?.label ?? "Club Terminal"}
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-[#4B5563]">
                {visibleItems.length} section
                {visibleItems.length === 1 ? "" : "s"}
              </p>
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
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "no-print hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:shrink-0 border-r border-[#E5E7EB] transition-[width] duration-200 ease-in-out",
          sidebarCollapsed ? "lg:w-[74px]" : "lg:w-64"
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

          <div className="relative z-10 flex w-72 max-w-[82vw] flex-col shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-4 z-20 rounded-lg p-1.5 text-[#4B5563] hover:bg-[#F6D8DD]/40 hover:text-[#111827] cursor-pointer"
            >
              <X className="h-4.5 w-4.5" />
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

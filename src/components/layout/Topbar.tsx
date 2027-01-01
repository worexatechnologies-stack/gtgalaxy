"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { LogOut, Menu, PanelLeft } from "lucide-react";
import { toast } from "sonner";
import { useAuthStore, useLayoutStore } from "@/store";
import { ClubLogo } from "@/components/ui";
import { Breadcrumbs } from "./Breadcrumbs";
import { NotificationMenu } from "./NotificationMenu";
import { UserMenu } from "./UserMenu";

function subscribeRealtime(callback: () => void) {
  window.addEventListener("pokerclub:connection", callback);
  return () => window.removeEventListener("pokerclub:connection", callback);
}

export function Topbar() {
  const router = useRouter();
  const logout = useAuthStore((s) => s.logout);
  const role = useAuthStore((s) => s.user?.role);
  const realtimeConnected = React.useSyncExternalStore(
    subscribeRealtime,
    () => Boolean(window.__pokerRealtimeConnected),
    () => false
  );
  const toggleSidebar = useLayoutStore((s) => s.toggleSidebar);
  const sidebarCollapsed = useLayoutStore((s) => s.sidebarCollapsed);
  const setMobileSidebarOpen = useLayoutStore((s) => s.setMobileSidebarOpen);

  const handleQuickSignOut = async () => {
    const result = await logout();
    if (!result.success) {
      toast.error(result.error ?? "Sign out failed.");
      return;
    }
    toast.success("Signed out.");
    router.replace("/login?tab=staff");
  };

  const hideSidebar = role === "DEALER" || role === "BOUNCER";

  return (
    <header
      className={`no-print sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#E5E7EB] bg-white/95 px-4 backdrop-blur-xs transition-[left] duration-200 ease-in-out sm:px-6 lg:fixed lg:right-0 lg:top-0 ${
        hideSidebar
          ? "lg:left-0"
          : sidebarCollapsed
            ? "lg:left-[74px]"
            : "lg:left-60"
      }`}
    >
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        {hideSidebar ? (
          <div className="flex shrink-0 items-center gap-2 pr-1">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#F0B8C2] bg-[#C9687A] text-white shadow-xs">
              <ClubLogo iconClassName="h-4 w-4" alt="GT Galaxy" />
            </span>
            <span className="hidden text-sm font-semibold tracking-tight text-[#111827] sm:inline">
              GT Galaxy
            </span>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open navigation drawer"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] text-[#A84D5F] transition-colors hover:bg-[#FDF2F4] hover:text-[#111827] lg:hidden cursor-pointer"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>

            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Toggle sidebar width"
              className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] text-[#A84D5F] transition-colors hover:bg-[#FDF2F4] hover:text-[#111827] lg:inline-flex cursor-pointer"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
          </>
        )}

        <Breadcrumbs />
      </div>

      <div className="flex min-w-0 shrink-0 items-center gap-2 sm:gap-2.5">
        <span
          className="hidden shrink-0 items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#4B5563] xl:inline-flex"
          title={
            realtimeConnected
              ? "Live updates connected"
              : "Connecting to live updates"
          }
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              realtimeConnected
                ? "bg-[#C9687A]"
                : "animate-pulse bg-[#C9687A]"
            }`}
          />
          {realtimeConnected ? "Live" : "Syncing"}
        </span>

        {/* Hide notifications bell for Super Admin, Dealer & Bouncer (dedicated single-screen views) */}
        {role !== "SUPER_ADMIN" && role !== "DEALER" && role !== "BOUNCER" && (
          <NotificationMenu />
        )}
        <UserMenu />

        <button
          type="button"
          onClick={() => void handleQuickSignOut()}
          title="Sign out"
          aria-label="Sign out"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#F0B8C2] bg-[#F8FAFC] px-2.5 text-xs font-semibold text-[#A84D5F] transition-colors hover:bg-[#FDF2F4] hover:text-[#111827] sm:px-3 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5 text-[#C9687A]" />
          <span className="hidden sm:inline">Sign out</span>
        </button>
      </div>
    </header>
  );
}

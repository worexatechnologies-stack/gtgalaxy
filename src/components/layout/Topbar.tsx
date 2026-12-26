"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { LogOut, Menu, PanelLeft } from "lucide-react";
import { toast } from "sonner";
import { useAuthStore, useLayoutStore } from "@/store";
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
  const realtimeConnected = React.useSyncExternalStore(
    subscribeRealtime,
    () => Boolean(window.__pokerRealtimeConnected),
    () => false
  );
  const toggleSidebar = useLayoutStore((s) => s.toggleSidebar);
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

  return (
    <header className="no-print sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#E8D5CF] bg-[#FFFCF8]/95 px-4 backdrop-blur-xs sm:px-6">
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(true)}
          aria-label="Open navigation drawer"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] text-[#92505B] transition-colors hover:bg-[#F5EBDD] hover:text-[#49363A] lg:hidden cursor-pointer"
        >
          <Menu className="h-4.5 w-4.5" />
        </button>

        <button
          type="button"
          onClick={toggleSidebar}
          aria-label="Toggle sidebar width"
          className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] text-[#92505B] transition-colors hover:bg-[#F5EBDD] hover:text-[#49363A] lg:inline-flex cursor-pointer"
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <Breadcrumbs />
      </div>

      <div className="flex min-w-0 shrink-0 items-center gap-2 sm:gap-2.5">
        <span
          className="hidden shrink-0 items-center gap-1.5 rounded-full border border-[#E8D5CF] bg-[#FFF8F0] px-2.5 py-1 text-[11px] font-medium text-[#806C6D] xl:inline-flex"
          title={
            realtimeConnected
              ? "Live updates connected"
              : "Connecting to live updates"
          }
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              realtimeConnected
                ? "bg-[#B76E79]"
                : "animate-pulse bg-[#B76E79]"
            }`}
          />
          {realtimeConnected ? "Live" : "Syncing"}
        </span>

        <NotificationMenu />
        <UserMenu />

        <button
          type="button"
          onClick={() => void handleQuickSignOut()}
          title="Sign out"
          aria-label="Sign out"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D9A0A8] bg-[#FFF8F0] px-2.5 text-xs font-semibold text-[#92505B] transition-colors hover:bg-[#F5EBDD] hover:text-[#49363A] sm:px-3 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5 text-[#B76E79]" />
          <span className="hidden sm:inline">Sign out</span>
        </button>
      </div>
    </header>
  );
}

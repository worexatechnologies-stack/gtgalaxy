"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { Eye } from "lucide-react";
import { AuthGuard } from "@/features/auth";
import { useAuthStore, useLayoutStore } from "@/store";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const leaderboardDisplayMode = useLayoutStore(
    (s) => s.leaderboardDisplayMode
  );
  const setLeaderboardDisplayMode = useLayoutStore(
    (s) => s.setLeaderboardDisplayMode
  );

  const sidebarCollapsed = useLayoutStore((s) => s.sidebarCollapsed);
  const role = useAuthStore((s) => s.user?.role);
  const hideSidebar = role === "DEALER" || role === "BOUNCER";
  const isLeaderboardPath = pathname === "/leaderboard";
  const hideChrome = isLeaderboardPath && leaderboardDisplayMode;

  React.useEffect(() => {
    if (!isLeaderboardPath && leaderboardDisplayMode) {
      setLeaderboardDisplayMode(false);
    }
  }, [isLeaderboardPath, leaderboardDisplayMode, setLeaderboardDisplayMode]);

  React.useEffect(() => {
    if (!hideChrome) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLeaderboardDisplayMode(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hideChrome, setLeaderboardDisplayMode]);

  const isStandalonePage = [
    "/",
    "/login",
    "/member-login",
    "/member-kyc",
    "/member-dashboard",
    "/menu",
    "/reset-password",
  ].includes(pathname);

  return (
    <AuthGuard>
      {isStandalonePage ? (
        <main className="min-h-screen w-full bg-background text-foreground">
          {children}
        </main>
      ) : hideChrome ? (
        <div className="relative min-h-screen w-full bg-white text-foreground">
          <button
            type="button"
            onClick={() => setLeaderboardDisplayMode(false)}
            title="Show top bar & menu (Esc)"
            aria-label="Show top bar and menu"
            className="no-print fixed right-4 top-4 z-50 inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white/90 px-3.5 text-xs font-semibold text-[#4B5563] opacity-55 shadow-sm backdrop-blur-xs transition hover:border-[#C9687A] hover:bg-white hover:text-[#111827] hover:opacity-100 cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5 text-[#C9687A]" />
            <span>Show Header</span>
          </button>
          <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8 sm:py-8">
            {children}
          </main>
        </div>
      ) : (
        <div className="min-h-screen w-full overflow-x-clip bg-background text-foreground">
          {!hideSidebar && <Sidebar />}

          <div
            className={`flex min-h-screen min-w-0 flex-1 flex-col transition-[padding-left] duration-200 ease-in-out ${
              hideSidebar ? "" : sidebarCollapsed ? "lg:pl-[74px]" : "lg:pl-60"
            }`}
          >
            <Topbar />

            <main className="flex-1 min-w-0 px-4 pb-6 pt-5 sm:px-6 lg:px-8 lg:pt-20">
              <div className="mx-auto w-full max-w-[1440px]">{children}</div>
            </main>
          </div>
        </div>
      )}
    </AuthGuard>
  );
}

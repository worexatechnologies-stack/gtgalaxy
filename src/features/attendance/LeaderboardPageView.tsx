"use client";

import * as React from "react";
import { Eye, EyeOff, Maximize2, Minimize2, Trophy } from "lucide-react";
import { ClubLogo, PageHeader } from "@/components/ui";
import { useAuthStore, useBrandingStore, useLayoutStore } from "@/store";
import { AttendanceLeaderboard } from "./AttendanceLeaderboard";

export function LeaderboardPageView() {
  const user = useAuthStore((s) => s.user);
  const clubName = useBrandingStore((s) => s.clubName) || "GT Galaxy";
  const displayMode = useLayoutStore((s) => s.leaderboardDisplayMode);
  const toggleDisplayMode = useLayoutStore(
    (s) => s.toggleLeaderboardDisplayMode
  );
  const isRankingsOnly = user?.role === "LEADERBOARD";
  const [isFullscreen, setIsFullscreen] = React.useState(false);

  React.useEffect(() => {
    const syncFullscreen = () =>
      setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () =>
      document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Browser may block fullscreen outside direct gesture
    }
  };

  return (
    <div className="space-y-5">
      {displayMode ? (
        <header className="relative overflow-hidden rounded-3xl border border-[#F6D8DD] bg-gradient-to-br from-emerald-50/55 via-white to-blue-50/45 px-5 py-6 text-center shadow-[0_12px_32px_-16px_rgba(15,23,42,0.14)] sm:px-8">
          <div className="flex flex-col items-center gap-2.5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl border border-[#F0B8C2] bg-[#C9687A] text-white shadow-xs">
                <ClubLogo iconClassName="h-5 w-5 fill-current" alt={clubName} />
              </span>
              <span className="font-serif text-lg font-bold tracking-wider text-[#A84D5F] sm:text-xl">
                {clubName.toUpperCase()}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                Live Public Display
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#A84D5F]">
                <Trophy className="h-3 w-3" />
                Top 10 Weekly
              </span>
            </div>

            <h1 className="font-serif text-3xl font-bold tracking-tight text-[#111827] sm:text-4xl">
              Top Weekly Leaderboard
            </h1>
            <p className="text-xs font-medium text-[#4B5563] sm:text-sm">
              Top 10 players by cumulative active playing time (Monday–Sunday, IST)
            </p>
          </div>
        </header>
      ) : (
        <PageHeader
          title="Top Weekly Leaderboard"
          description="Live Top 10 weekly player rankings by cumulative active playing time (Monday–Sunday, IST). Ready for public club display."
          breadcrumbs={
            isRankingsOnly
              ? [{ label: "Leaderboard" }]
              : [{ label: "Front Desk & Floor" }, { label: "Leaderboard" }]
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleDisplayMode}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F0B8C2] bg-[#FDF2F4] px-3 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#C9687A] hover:text-white cursor-pointer"
              >
                {displayMode ? (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    <span>Show Header</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    <span>Hide Header</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-[#111827] transition hover:border-[#C9687A] hover:text-[#A84D5F] cursor-pointer"
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Exit Fullscreen</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Fullscreen</span>
                  </>
                )}
              </button>
            </div>
          }
        />
      )}

      <AttendanceLeaderboard
        rankingsOnly={isRankingsOnly || displayMode}
        publicDisplay={displayMode}
        topLimit={10}
      />
    </div>
  );
}

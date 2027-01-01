"use client";

import * as React from "react";
import { EyeOff, Maximize2, Minimize2 } from "lucide-react";
import { ClubLogo, PageHeader } from "@/components/ui";
import { useAuthStore, useBrandingStore, useLayoutStore } from "@/store";
import { AttendanceLeaderboard } from "./AttendanceLeaderboard";

export function LeaderboardPageView() {
  const user = useAuthStore((s) => s.user);
  const clubName = useBrandingStore((s) => s.clubName) || "GT Galaxy";
  const displayMode = useLayoutStore((s) => s.leaderboardDisplayMode);
  const setLeaderboardDisplayMode = useLayoutStore(
    (s) => s.setLeaderboardDisplayMode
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
        <header className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-[#E5E7EB] bg-white px-6 py-5 shadow-[0_8px_24px_-16px_rgba(15,23,42,0.14)] sm:flex-row">
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#F0B8C2] bg-[#C9687A] text-white shadow-xs">
              <ClubLogo iconClassName="h-5 w-5 fill-current" alt={clubName} />
            </span>
            <div className="text-left">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#A84D5F]">
                {clubName}
              </p>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
                Top 10 Weekly Leaderboard
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              Live · IST
            </span>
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
        </header>
      ) : (
        <PageHeader
          title="Weekly Leaderboard"
          description="Live player play-time rankings (Mon–Sun, IST)."
          breadcrumbs={
            isRankingsOnly
              ? [{ label: "Leaderboard" }]
              : [{ label: "Front Desk & Floor" }, { label: "Leaderboard" }]
          }
          actions={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLeaderboardDisplayMode(true)}
                title="Hide header & sidebar for public TV display (Esc to exit)"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F0B8C2] bg-[#FDF2F4] px-3 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#C9687A] hover:text-white cursor-pointer"
              >
                <EyeOff className="h-3.5 w-3.5" />
                <span>Public Display</span>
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
        topLimit={isRankingsOnly || displayMode ? 10 : undefined}
      />
    </div>
  );
}

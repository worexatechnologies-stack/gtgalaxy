"use client";

import * as React from "react";
import { PageHeader } from "@/components/ui";
import { useAuthStore } from "@/store";
import { AttendanceLeaderboard } from "./AttendanceLeaderboard";

export function LeaderboardPageView() {
  const user = useAuthStore((s) => s.user);
  const isRankingsOnly = user?.role === "LEADERBOARD";

  return (
    <div className="space-y-6">
      <PageHeader
        title={isRankingsOnly ? "Weekly Rankings Leaderboard" : "Players Leaderboard"}
        description={
          isRankingsOnly
            ? "Live weekly player rankings based on total active playing time (Monday–Sunday, IST)."
            : "Live weekly cumulative active playing time rankings (Monday–Sunday, IST)."
        }
        breadcrumbs={
          isRankingsOnly
            ? [{ label: "Leaderboard" }]
            : [{ label: "Front Desk & Floor" }, { label: "Leaderboard" }]
        }
      />
      <AttendanceLeaderboard rankingsOnly={isRankingsOnly} />
    </div>
  );
}

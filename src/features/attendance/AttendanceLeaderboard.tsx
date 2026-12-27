"use client";

import * as React from "react";
import { Activity, Coffee, RefreshCw, Trophy } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, PlayerAvatar } from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";

type AttendanceMember = {
  memberId: string;
  name: string;
  photoUrl: string | null;
  tableLabel: string;
  seats: string[];
  status: "PLAYING" | "ON_BREAK" | "CHECKED_OUT" | "NOT_CHECKED_IN";
  checkedInAt: string | null;
  checkedOutAt: string | null;
  secondsToday: number;
};

type AttendanceResponse = {
  serverNow: string;
  members: AttendanceMember[];
};

function duration(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remaining = total % 60;
  return [hours, minutes, remaining]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

function clockTime(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(value));
}

export function AttendanceLeaderboard() {
  const [members, setMembers] = React.useState<AttendanceMember[]>([]);
  const [serverNow, setServerNow] = React.useState("");
  const [tick, setTick] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  const refresh = React.useCallback(async () => {
    const response = await fetch("/api/reception/attendance/today", {
      cache: "no-store",
    });
    const payload = (await response.json()) as AttendanceResponse & {
      error?: string;
    };
    if (!response.ok) throw new Error(payload.error || "Attendance could not be loaded.");
    setMembers(payload.members ?? []);
    setServerNow(payload.serverNow);
    setTick(0);
    setError("");
  }, []);

  const refreshSafely = React.useCallback(async () => {
    try {
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Attendance could not be loaded.");
    }
  }, [refresh]);

  useRealtimeRefresh(["attendance.updated", "checkin.updated"], refreshSafely);

  React.useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        await refresh();
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Attendance could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const fallback = window.setInterval(() => void load(), 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.clearInterval(fallback);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  React.useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const ordered = [...members]
    .map((member) => ({
      ...member,
      liveSeconds:
        member.secondsToday + (member.status === "PLAYING" ? tick : 0),
    }))
    .sort((a, b) => b.liveSeconds - a.liveSeconds || a.name.localeCompare(b.name));

  return (
    <Card className="overflow-hidden border-[#D9C68B]/70 bg-[#FFFCF8] shadow-[0_6px_22px_-10px_rgba(37,78,60,0.18)]">
      <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-[#E8D5CF] bg-gradient-to-r from-[#F4F0E1] to-[#FFF8F0] px-4 py-3 sm:px-5">
        <div>
          <CardTitle className="flex items-center gap-2 text-base text-[#254E3C]">
            <Trophy className="h-4 w-4 text-[#A98342]" />
            Today’s Playing Time
          </CardTitle>
          <p className="mt-1 text-xs text-[#806C6D]">
            Ranked by active play time · India time {clockTime(serverNow)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refreshSafely()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#D9A0A8] bg-white px-3 text-xs font-semibold text-[#92505B] transition hover:bg-[#FFF4EF]"
          aria-label="Refresh attendance leaderboard"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </CardHeader>
      <CardContent className="p-3 sm:p-4">
        {error ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E8C6BE] bg-[#FFF4EF] p-3 text-xs text-[#92505B]">
            <span>{error}</span>
            <button type="button" onClick={() => void refreshSafely()} className="font-semibold underline">Try again</button>
          </div>
        ) : loading ? (
          <p className="rounded-xl bg-[#FFF8F0] p-5 text-center text-sm text-[#806C6D]">Loading today’s attendance…</p>
        ) : ordered.length === 0 ? (
          <p className="rounded-xl bg-[#FFF8F0] p-5 text-center text-sm text-[#806C6D]">No members have checked in today.</p>
        ) : (
          <ol className="space-y-2">
            {ordered.map((member, index) => (
              <li key={member.memberId} className="grid grid-cols-[auto_auto_1fr_auto] items-center gap-2.5 rounded-xl border border-[#E8D5CF] bg-white px-3 py-2.5 sm:gap-3">
                <span className={`grid h-7 w-7 place-items-center rounded-full text-xs font-bold ${index === 0 ? "bg-[#D9C68B] text-[#49363A]" : "bg-[#F5EBDD] text-[#806C6D]"}`}>
                  {index + 1}
                </span>
                <PlayerAvatar src={member.photoUrl} name={member.name} size="md" rounded="full" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#49363A]">{member.name}</p>
                  <p className="truncate text-[11px] text-[#806C6D]">
                    {member.tableLabel}{member.seats.length ? ` · ${member.seats.join(", ")}` : ""}
                    {member.checkedInAt ? ` · In ${clockTime(member.checkedInAt)}` : ""}
                    {member.checkedOutAt ? ` · Out ${clockTime(member.checkedOutAt)}` : ""}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-sm font-bold tabular-nums text-[#254E3C]">{duration(member.liveSeconds)}</p>
                  <p className={`inline-flex items-center gap-1 text-[10px] font-semibold ${member.status === "PLAYING" ? "text-emerald-700" : member.status === "ON_BREAK" ? "text-amber-700" : "text-[#806C6D]"}`}>
                    {member.status === "PLAYING" ? <Activity className="h-3 w-3" /> : member.status === "ON_BREAK" ? <Coffee className="h-3 w-3" /> : null}
                    {member.status === "PLAYING" ? "Playing" : member.status === "ON_BREAK" ? "On break" : "Checked out"}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-3 text-[10px] text-[#A18B8C]">Timer runs locally between saved attendance changes. This screen syncs on changes and every 30 seconds.</p>
      </CardContent>
      <span className="sr-only" aria-live="off">{tick}</span>
    </Card>
  );
}

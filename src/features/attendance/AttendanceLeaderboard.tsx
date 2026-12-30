"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Coffee,
  Crown,
  Mail,
  Medal,
  Phone,
  RefreshCw,
  Search,
  Trophy,
} from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Modal,
  ViewProfilePhotoButton,
} from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";

type AttendanceStatus =
  | "PLAYING"
  | "ON_BREAK"
  | "CHECKED_OUT"
  | "NOT_CHECKED_IN";

type WeeklyMember = {
  memberId: string;
  playerId: string;
  name: string;
  photoUrl: string | null;
  tableLabel: string;
  seats: string[];
  status: AttendanceStatus;
  hasActiveSession: boolean;
  sessionsCount: number;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  secondsInWeek: number;
  breakSecondsInWeek: number;
};

type WeeklyAttendanceResponse = {
  weekStartKey: string;
  weekEndKey: string;
  weekLabel: string;
  currentWeekStartKey: string;
  isCurrentWeek: boolean;
  isFutureWeek: boolean;
  serverNow: string;
  totalPlayers: number;
  activeNowCount: number;
  members: WeeklyMember[];
};

type AttendanceBreakItem = {
  id: string;
  startedAt: string;
  endedAt: string | null;
  startedBy: string | null;
  endedBy: string | null;
};

type AttendanceVisit = {
  id: string;
  table: string;
  seats: string[];
  checkedInAt: string;
  checkedOutAt: string | null;
  checkedInBy: string | null;
  checkedOutBy: string | null;
  status: AttendanceStatus;
  playingSeconds: number;
  breakSeconds: number;
  spansMultipleWeeks?: boolean;
  weekPlayingSeconds?: number;
  weekBreakSeconds?: number;
  breaks: AttendanceBreakItem[];
};

type MemberWeeklyResponse = {
  member: {
    id: string;
    playerId: string;
    fullName: string;
    email: string | null;
    phone: string | null;
    employeeId: string | null;
    profilePhotoUrl: string | null;
    kycStatus: string;
    createdAt: string;
  };
  serverNow: string;
  allTimePlayingSeconds: number;
  activeSession: AttendanceVisit | null;
  weekSummary: {
    weekStartKey: string;
    weekEndKey: string;
    weekLabel: string;
    currentWeekStartKey: string;
    isCurrentWeek: boolean;
    totalPlayingSeconds: number;
    totalBreakSeconds: number;
    totalCheckIns: number;
    activeSessionId: string | null;
    sessions: AttendanceVisit[];
  };
  visits: AttendanceVisit[];
};

function currentIstWeekStartKey() {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  const daysSinceMonday = (ist.getUTCDay() + 6) % 7;
  const monday = new Date(
    Date.UTC(
      ist.getUTCFullYear(),
      ist.getUTCMonth(),
      ist.getUTCDate() - daysSinceMonday
    )
  );
  return `${monday.getUTCFullYear()}-${String(monday.getUTCMonth() + 1).padStart(2, "0")}-${String(monday.getUTCDate()).padStart(2, "0")}`;
}

function shiftWeekKey(weekStartKey: string, deltaWeeks: number): string {
  const [yRaw, mRaw, dRaw] = weekStartKey.split("-");
  const year = Number(yRaw);
  const month = Number(mRaw);
  const day = Number(dRaw);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return currentIstWeekStartKey();
  }
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaWeeks * 7));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
}

function normalizeToMondayKey(dateKey: string): string {
  const [yRaw, mRaw, dRaw] = dateKey.split("-");
  const year = Number(yRaw);
  const month = Number(mRaw);
  const day = Number(dRaw);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return currentIstWeekStartKey();
  }
  const target = new Date(Date.UTC(year, month - 1, day));
  const daysSinceMonday = (target.getUTCDay() + 6) % 7;
  const monday = new Date(Date.UTC(year, month - 1, day - daysSinceMonday));
  return `${monday.getUTCFullYear()}-${String(monday.getUTCMonth() + 1).padStart(2, "0")}-${String(monday.getUTCDate()).padStart(2, "0")}`;
}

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

function dateTime(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(new Date(value));
}

function statusLabel(status: AttendanceStatus) {
  if (status === "PLAYING") return "PLAYING";
  if (status === "ON_BREAK") return "ON BREAK";
  if (status === "CHECKED_OUT") return "CHECKED OUT";
  return "NOT CHECKED IN";
}

function statusClass(status: AttendanceStatus) {
  if (status === "PLAYING") {
    return "border-[#C9687A] bg-[#C9687A] text-white";
  }
  if (status === "ON_BREAK") {
    return "border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]";
  }
  if (status === "CHECKED_OUT") {
    return "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563]";
  }
  return "border-[#E5E7EB] bg-white text-[#6B7280]";
}

function rankBadgeClass(index: number, hasTime: boolean) {
  if (!hasTime) return "bg-[#F8FAFC] text-[#6B7280] border border-[#E5E7EB]";
  if (index === 0) {
    return "bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-200";
  }
  if (index === 1) {
    return "bg-orange-500 text-white shadow-sm ring-2 ring-orange-200";
  }
  if (index === 2) {
    return "bg-blue-600 text-white shadow-sm ring-2 ring-blue-200";
  }
  return "bg-[#FDF2F4] text-[#4B5563] border border-[#E5E7EB]";
}

function rankRowClass(index: number, hasTime: boolean) {
  if (hasTime && index === 0) {
    return "border-emerald-400 bg-emerald-50/65 hover:bg-emerald-50";
  }
  if (hasTime && index === 1) {
    return "border-orange-300 bg-orange-50/65 hover:bg-orange-50";
  }
  if (hasTime && index === 2) {
    return "border-blue-300 bg-blue-50/65 hover:bg-blue-50";
  }
  return "border-[#E5E7EB] bg-[#FFFFFF] hover:border-[#F0B8C2] hover:bg-[#F8FAFC]";
}

export function MemberProfileDialog({
  member,
  weekKey,
  defaultTab = "WEEK",
  onClose,
}: {
  member: Pick<WeeklyMember, "memberId" | "name" | "photoUrl"> & {
    status?: AttendanceStatus;
    secondsInWeek?: number;
  };
  weekKey?: string;
  defaultTab?: "WEEK" | "ALL";
  onClose: () => void;
}) {
  const effectiveWeekKey = weekKey ?? currentIstWeekStartKey();
  const [profile, setProfile] = React.useState<MemberWeeklyResponse | null>(
    null
  );
  const [historyTab, setHistoryTab] = React.useState<"WEEK" | "ALL">(defaultTab);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [tick, setTick] = React.useState(0);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(
        `/api/reception/players/${member.memberId}/attendance/weekly?week=${encodeURIComponent(effectiveWeekKey)}`,
        { cache: "no-store" }
      );
      const payload = (await response.json()) as MemberWeeklyResponse & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || "Member details could not be loaded.");
      }
      setProfile(payload);
      setTick(0);
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Member details could not be loaded."
      );
    } finally {
      setLoading(false);
    }
  }, [member.memberId, effectiveWeekKey]);

  React.useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useRealtimeRefresh(["attendance.updated", "checkin.updated"], load);

  const activeSession = profile?.activeSession ?? null;
  const currentStatus: AttendanceStatus =
    activeSession?.status ??
    (member.status === "NOT_CHECKED_IN" && (profile?.visits.length ?? 0) === 0
      ? "NOT_CHECKED_IN"
      : "CHECKED_OUT");
  const isPlayingNow = currentStatus === "PLAYING";

  React.useEffect(() => {
    if (!isPlayingNow) return;
    const timer = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [isPlayingNow]);

  const weekSummary = profile?.weekSummary;
  const weekSessions = weekSummary?.sessions ?? [];
  const allVisits = profile?.visits ?? [];

  const liveWeekPlayed =
    (weekSummary?.totalPlayingSeconds ?? member.secondsInWeek ?? 0) +
    (isPlayingNow && weekSummary?.isCurrentWeek ? tick : 0);
  const liveAllTimePlayed =
    (profile?.allTimePlayingSeconds ?? 0) + (isPlayingNow ? tick : 0);

  const visibleVisits = historyTab === "WEEK" ? weekSessions : allVisits;

  return (
    <Modal
      open
      onClose={onClose}
      title="Member Attendance Profile"
      description={
        weekSummary
          ? `Week of ${weekSummary.weekLabel} cumulative playing time & all-time history`
          : "Weekly playing time & complete session history"
      }
      size="lg"
    >
      {loading && !profile ? (
        <div className="rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-8 text-center text-sm text-[#4B5563]">
          Loading member attendance…
        </div>
      ) : error && !profile ? (
        <div className="space-y-4 rounded-2xl border border-[#F6D8DD] bg-[#FEF2F2] p-5 text-sm text-[#A84D5F]">
          <p>{error}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void load()}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Try again
          </Button>
        </div>
      ) : profile ? (
        <div className="space-y-4">
          {error && (
            <p className="rounded-xl border border-[#F6D8DD] bg-[#FEF2F2] px-3 py-2 text-xs text-[#A84D5F]">
              Showing last saved attendance details. {error}
            </p>
          )}

          {/* Member Header */}
          <section className="rounded-2xl border border-[#F6D8DD] bg-[#F8FAFC] p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-3">
              <ViewProfilePhotoButton
                src={profile.member.profilePhotoUrl || member.photoUrl}
                name={profile.member.fullName || member.name}
                size="xl"
                rounded="xl"
                className="border-2 border-white shadow-sm"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#A84D5F]">
                  GT Galaxy Member
                </p>
                <h3 className="mt-0.5 break-words text-xl font-bold text-[#111827]">
                  {profile.member.fullName || member.name}
                </h3>
                <p className="mt-0.5 font-mono text-xs text-[#4B5563]">
                  Player ID · {profile.member.playerId}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold tracking-wide ${statusClass(currentStatus)}`}
              >
                {currentStatus === "PLAYING" ? (
                  <Activity className="h-3.5 w-3.5" />
                ) : currentStatus === "ON_BREAK" ? (
                  <Coffee className="h-3.5 w-3.5" />
                ) : (
                  <Clock3 className="h-3.5 w-3.5" />
                )}
                {statusLabel(currentStatus)}
              </span>
            </div>

            {activeSession && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F0B8C2] bg-[#FFFFFF] px-3.5 py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-[#A84D5F]">
                    Current Active Session · {activeSession.table}
                    {activeSession.seats.length
                      ? ` (${activeSession.seats.join(", ")})`
                      : ""}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#4B5563]">
                    Checked in {dateTime(activeSession.checkedInAt)}
                  </p>
                </div>
                <span className="rounded-lg bg-[#FDF2F4] px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-[#A84D5F]">
                  {duration(
                    activeSession.playingSeconds + (isPlayingNow ? tick : 0)
                  )}
                </span>
              </div>
            )}

            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-2">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#4B5563]">
                  <Phone className="h-3.5 w-3.5 text-[#C9687A]" /> Mobile
                </p>
                <p className="mt-0.5 break-all text-xs font-semibold text-[#111827]">
                  {profile.member.phone
                    ? `+91 ${profile.member.phone}`
                    : "Not provided"}
                </p>
              </div>
              <div className="rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-2">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#4B5563]">
                  <Mail className="h-3.5 w-3.5 text-[#C9687A]" /> Email
                </p>
                <p className="mt-0.5 break-all text-xs font-semibold text-[#111827]">
                  {profile.member.email || "Not provided"}
                </p>
              </div>
            </div>
          </section>

          {/* Summary KPI Grid */}
          <section
            className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            aria-label="Playing time summary"
          >
            <div className="rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-[#A84D5F]">
                This Week
              </p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#111827] sm:text-lg">
                {duration(liveWeekPlayed)}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-[#4B5563]">
                Check-Ins
              </p>
              <p className="mt-1 text-base font-bold tabular-nums text-[#A84D5F] sm:text-lg">
                {weekSummary?.totalCheckIns ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-[#4B5563]">
                Break Time
              </p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#4B5563] sm:text-lg">
                {duration(weekSummary?.totalBreakSeconds ?? 0)}
              </p>
            </div>
            <div className="rounded-xl border border-[#F6D8DD] bg-[#F8FAFC] p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-[#4B5563]">
                All-Time Total
              </p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#111827] sm:text-lg">
                {duration(liveAllTimePlayed)}
              </p>
            </div>
          </section>

          {/* Session History */}
          <section className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-[#FFFFFF]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
              <div className="inline-flex rounded-xl border border-[#E5E7EB] bg-[#FDF2F4] p-1">
                <button
                  type="button"
                  onClick={() => setHistoryTab("WEEK")}
                  className={`cursor-pointer rounded-lg px-3 py-1 text-xs font-semibold transition ${
                    historyTab === "WEEK"
                      ? "bg-[#C9687A] text-white shadow-xs"
                      : "text-[#4B5563] hover:text-[#111827]"
                  }`}
                >
                  {weekSummary?.weekLabel ?? "Selected Week"} (
                  {weekSessions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryTab("ALL")}
                  className={`cursor-pointer rounded-lg px-3 py-1 text-xs font-semibold transition ${
                    historyTab === "ALL"
                      ? "bg-[#C9687A] text-white shadow-xs"
                      : "text-[#4B5563] hover:text-[#111827]"
                  }`}
                >
                  All-Time ({allVisits.length})
                </button>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void load()}
                isLoading={loading}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              >
                Refresh
              </Button>
            </div>

            <div className="max-h-[42vh] space-y-3 overflow-y-auto p-3 sm:p-4">
              {visibleVisits.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] p-5 text-center text-xs text-[#4B5563]">
                  {historyTab === "WEEK"
                    ? `No sessions recorded for ${weekSummary?.weekLabel ?? "this week"}.`
                    : "No door check-ins have been recorded for this member."}
                </p>
              ) : (
                visibleVisits.map((visit, index) => {
                  const isActiveRow =
                    activeSession?.id === visit.id &&
                    visit.status === "PLAYING";
                  const showWeekSlice =
                    historyTab === "WEEK" &&
                    typeof visit.weekPlayingSeconds === "number";
                  const netSeconds =
                    (showWeekSlice
                      ? visit.weekPlayingSeconds!
                      : visit.playingSeconds) + (isActiveRow ? tick : 0);
                  const brkSeconds = showWeekSlice
                    ? (visit.weekBreakSeconds ?? visit.breakSeconds)
                    : visit.breakSeconds;

                  return (
                    <article
                      key={visit.id}
                      className="rounded-xl border border-[#E5E7EB] bg-white p-3 sm:p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="break-words text-sm font-bold text-[#111827]">
                            {visit.table}
                            {visit.seats.length
                              ? ` · ${visit.seats.join(", ")}`
                              : ""}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#4B5563]">
                            Session #{visibleVisits.length - index} ·{" "}
                            {dateTime(visit.checkedInAt)}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {visit.spansMultipleWeeks && (
                            <span className="rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-2 py-0.5 text-[10px] font-semibold text-[#A84D5F]">
                              Split across weeks
                            </span>
                          )}
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusClass(visit.status)}`}
                          >
                            {statusLabel(visit.status)}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        <div className="rounded-lg bg-[#FDF2F4]/60 px-3 py-2">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#4B5563]">
                            Check-In (IST)
                          </p>
                          <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#111827]">
                            {dateTime(visit.checkedInAt)}
                          </p>
                          {visit.checkedInBy && (
                            <p className="mt-0.5 text-[10px] text-[#4B5563]">
                              By {visit.checkedInBy}
                            </p>
                          )}
                        </div>
                        <div className="rounded-lg bg-[#FDF2F4]/60 px-3 py-2">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#4B5563]">
                            Check-Out (IST)
                          </p>
                          <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#111827]">
                            {visit.checkedOutAt
                              ? dateTime(visit.checkedOutAt)
                              : "Still checked in"}
                          </p>
                          {visit.checkedOutBy && (
                            <p className="mt-0.5 text-[10px] text-[#4B5563]">
                              By {visit.checkedOutBy}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        <div className="flex items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2">
                          <span className="text-xs font-semibold text-[#4B5563]">
                            Break duration
                          </span>
                          <span className="font-mono text-xs font-bold tabular-nums text-[#4B5563]">
                            {duration(brkSeconds)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between rounded-lg border border-[#F0B8C2] bg-[#FDF2F4] px-3 py-2">
                          <span className="text-xs font-semibold text-[#A84D5F]">
                            {showWeekSlice && visit.spansMultipleWeeks
                              ? "Net in week"
                              : "Net playing time"}
                          </span>
                          <span className="font-mono text-sm font-bold tabular-nums text-[#111827]">
                            {duration(netSeconds)}
                          </span>
                        </div>
                      </div>

                      {showWeekSlice && visit.spansMultipleWeeks && (
                        <p className="mt-2 text-[10px] text-[#4B5563]">
                          Full session across both weeks:{" "}
                          <span className="font-mono font-semibold tabular-nums text-[#111827]">
                            {duration(visit.playingSeconds + (isActiveRow ? tick : 0))}
                          </span>{" "}
                          playing ·{" "}
                          <span className="font-mono tabular-nums">
                            {duration(visit.breakSeconds)}
                          </span>{" "}
                          break.
                        </p>
                      )}

                      {visit.breaks.length > 0 && (
                        <div className="mt-3 rounded-lg border border-[#F6D8DD] bg-[#F8FAFC] p-3">
                          <p className="flex items-center gap-1.5 text-xs font-bold text-[#A84D5F]">
                            <Coffee className="h-3.5 w-3.5" /> Breaks (
                            {visit.breaks.length})
                          </p>
                          <div className="mt-1.5 space-y-1">
                            {visit.breaks.map((pause, pauseIndex) => (
                              <p
                                key={pause.id}
                                className="text-[11px] text-[#4B5563]"
                              >
                                Break {pauseIndex + 1}:{" "}
                                <span className="font-mono tabular-nums text-[#111827]">
                                  {clockTime(pause.startedAt)} –{" "}
                                  {pause.endedAt
                                    ? clockTime(pause.endedAt)
                                    : "In progress"}
                                </span>
                                {pause.startedBy
                                  ? ` · started by ${pause.startedBy}`
                                  : ""}
                                {pause.endedBy
                                  ? ` · ended by ${pause.endedBy}`
                                  : ""}
                              </p>
                            ))}
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-[10px] text-[#4B5563]">
              <CalendarDays className="h-3.5 w-3.5 text-[#C9687A]" />
              India Standard Time (Monday–Sunday). Breaks are excluded; midnight &amp; week-end sessions split automatically.
            </p>
            <Link
              href={`/players/${profile.member.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#C9687A] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#A84D5F]"
            >
              Open full profile <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

export function AttendanceLeaderboard({
  compact = false,
  rankingsOnly = false,
  publicDisplay = false,
  topLimit,
}: {
  compact?: boolean;
  rankingsOnly?: boolean;
  publicDisplay?: boolean;
  topLimit?: number;
} = {}) {
  const [selectedWeek, setSelectedWeek] = React.useState<string>(() =>
    currentIstWeekStartKey()
  );
  const [currentWeekStartKey, setCurrentWeekStartKey] = React.useState<string>(
    () => currentIstWeekStartKey()
  );
  const [currentWeekEndKey, setCurrentWeekEndKey] = React.useState<string>(() =>
    shiftWeekKey(currentIstWeekStartKey(), 1)
  );
  const [weekLabel, setWeekLabel] = React.useState<string>("");
  const [isCurrentWeek, setIsCurrentWeek] = React.useState(true);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [members, setMembers] = React.useState<WeeklyMember[]>([]);
  const [serverNow, setServerNow] = React.useState("");
  const [tick, setTick] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [selectedMember, setSelectedMember] = React.useState<
    (WeeklyMember & { liveSeconds: number }) | null
  >(null);
  const closeMemberProfile = React.useCallback(
    () => setSelectedMember(null),
    []
  );

  const refresh = React.useCallback(
    async (targetWeek = selectedWeek) => {
      const response = await fetch(
        `/api/reception/attendance/weekly?week=${encodeURIComponent(targetWeek)}`,
        { cache: "no-store" }
      );
      const payload = (await response.json()) as WeeklyAttendanceResponse & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(
          payload.error || "Weekly leaderboard could not be loaded."
        );
      }
      setMembers(payload.members ?? []);
      setWeekLabel(payload.weekLabel);
      setCurrentWeekStartKey(payload.currentWeekStartKey);
      const sunday = new Date(
        Date.UTC(
          Number(payload.currentWeekStartKey.slice(0, 4)),
          Number(payload.currentWeekStartKey.slice(5, 7)) - 1,
          Number(payload.currentWeekStartKey.slice(8, 10)) + 6
        )
      );
      setCurrentWeekEndKey(
        `${sunday.getUTCFullYear()}-${String(sunday.getUTCMonth() + 1).padStart(2, "0")}-${String(sunday.getUTCDate()).padStart(2, "0")}`
      );
      setIsCurrentWeek(payload.isCurrentWeek);
      setServerNow(payload.serverNow);
      setTick(0);
      setError("");
    },
    [selectedWeek]
  );

  const refreshSafely = React.useCallback(async () => {
    try {
      await refresh(selectedWeek);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Weekly leaderboard could not be loaded."
      );
    }
  }, [refresh, selectedWeek]);

  useRealtimeRefresh(
    ["attendance.updated", "checkin.updated", "member.created"],
    refreshSafely
  );

  React.useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        await refresh(selectedWeek);
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Weekly leaderboard could not be loaded."
          );
        }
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
  }, [refresh, selectedWeek]);

  React.useEffect(() => {
    if (!isCurrentWeek) return;
    const timer = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [isCurrentWeek]);

  const goToWeek = (rawDateOrMonday: string) => {
    if (!rawDateOrMonday) return;
    const normalized = normalizeToMondayKey(rawDateOrMonday);
    if (normalized > currentWeekStartKey) return;
    setLoading(true);
    setTick(0);
    setSelectedWeek(normalized);
  };

  const rankedMembers = React.useMemo(() => {
    const all = members
      .map((member) => ({
        ...member,
        liveSeconds:
          member.secondsInWeek +
          (isCurrentWeek && member.status === "PLAYING" ? tick : 0),
      }))
      .sort(
        (a, b) =>
          b.liveSeconds - a.liveSeconds || a.name.localeCompare(b.name)
      )
      .map((member, idx) => ({ ...member, rank: idx + 1 }))
      .filter((member) => member.liveSeconds > 0);
    return typeof topLimit === "number" && topLimit > 0
      ? all.slice(0, topLimit)
      : all;
  }, [members, isCurrentWeek, tick, topLimit]);

  const ordered = React.useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return rankedMembers
      .filter((member) => {
        if (!query) return true;
        return (
          member.name.toLowerCase().includes(query) ||
          member.playerId.toLowerCase().includes(query) ||
          member.memberId.toLowerCase().includes(query)
        );
      });
  }, [rankedMembers, searchQuery]);

  const activeNowCount = members.filter(
    (m) => m.status === "PLAYING" || m.status === "ON_BREAK"
  ).length;
  const totalCheckIns = members.reduce((sum, m) => sum + m.sessionsCount, 0);

  const podiumTop3 = React.useMemo(() => {
    if (compact || searchQuery.trim()) return [];
    return rankedMembers.slice(0, 3);
  }, [compact, searchQuery, rankedMembers]);

  const maxWeekSeconds = React.useMemo(
    () => Math.max(1, ...rankedMembers.map((m) => m.liveSeconds)),
    [rankedMembers]
  );

  return (
    <div className={compact ? "space-y-4" : "space-y-5"}>
      {/* Clean 3-Metric Header Strip (full view) */}
      {!compact && (
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5 shadow-[0_6px_18px_-10px_rgba(15,23,42,0.08)] sm:p-4">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280] sm:text-[11px]">
              {topLimit ? `Top ${topLimit} Ranked` : "Players Ranked"}
            </p>
            <p className="mt-1 font-sans text-2xl font-extrabold text-[#111827] tabular-nums">
              {rankedMembers.length}
            </p>
            <p className="text-[10px] text-[#4B5563] sm:text-[11px]">
              This week
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/75 p-3.5 shadow-[0_6px_18px_-10px_rgba(15,23,42,0.08)] sm:p-4">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 sm:text-[11px]">
              Playing Now
            </p>
            <p className="mt-1 flex items-center gap-2 font-sans text-2xl font-extrabold text-emerald-700 tabular-nums">
              {activeNowCount}
              {isCurrentWeek && activeNowCount > 0 && (
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-500" />
              )}
            </p>
            <p className="text-[10px] text-emerald-800/80 sm:text-[11px]">
              Live timers running
            </p>
          </div>
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5 shadow-[0_6px_18px_-10px_rgba(15,23,42,0.08)] sm:p-4">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280] sm:text-[11px]">
              Total Check-Ins
            </p>
            <p className="mt-1 font-sans text-2xl font-extrabold text-[#111827] tabular-nums">
              {totalCheckIns}
            </p>
            <p className="text-[10px] text-[#4B5563] sm:text-[11px]">
              Mon–Sun sessions
            </p>
          </div>
        </div>
      )}

      {/* Public Podium: 1st GREEN · 2nd ORANGE · 3rd BLUE */}
      {!compact && podiumTop3.length > 0 && (
        <div
          aria-label="Top 3 weekly rankings"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:items-end"
        >
          {[podiumTop3[1], podiumTop3[0], podiumTop3[2]].map((entry, slot) => {
            if (!entry) return <div key={`empty-${slot}`} className="hidden sm:block" />;
            const isFirst = entry.rank === 1;
            const isSecond = entry.rank === 2;
            const cardStyle = isFirst
              ? "order-1 border-emerald-500 bg-gradient-to-b from-emerald-100/85 via-emerald-50/40 to-white sm:order-2 sm:py-8 ring-2 ring-emerald-300/70"
              : isSecond
                ? "order-2 border-orange-400 bg-gradient-to-b from-orange-100/85 via-orange-50/40 to-white sm:order-1 ring-2 ring-orange-200/80"
                : "order-3 border-blue-400 bg-gradient-to-b from-blue-100/85 via-blue-50/40 to-white sm:order-3 ring-2 ring-blue-200/80";
            const pillStyle = isFirst
              ? "bg-emerald-600 text-white shadow-sm"
              : isSecond
                ? "bg-orange-500 text-white shadow-sm"
                : "bg-blue-600 text-white shadow-sm";
            const photoRing = isFirst
              ? "ring-4 ring-emerald-400 shadow-md"
              : isSecond
                ? "ring-4 ring-orange-300 shadow-sm"
                : "ring-4 ring-blue-300 shadow-sm";
            const timerBoxStyle = isFirst
              ? "border-emerald-200 bg-emerald-50/90"
              : isSecond
                ? "border-orange-200 bg-orange-50/90"
                : "border-blue-200 bg-blue-50/90";
            const timerTextStyle = isFirst
              ? "text-emerald-800"
              : isSecond
                ? "text-orange-700"
                : "text-blue-800";
            const subTextStyle = isFirst
              ? "text-emerald-700"
              : isSecond
                ? "text-orange-600"
                : "text-blue-700";

            return (
              <div
                key={entry.memberId}
                className={`relative flex flex-col items-center rounded-2xl border-2 p-5 text-center shadow-[0_14px_34px_-16px_rgba(15,23,42,0.20)] transition hover:-translate-y-0.5 ${cardStyle}`}
              >
                <span
                  className={`mb-3 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[11px] font-extrabold tracking-wide ${pillStyle}`}
                >
                  {isFirst ? (
                    <Crown className="h-3.5 w-3.5" />
                  ) : (
                    <Medal className="h-3.5 w-3.5" />
                  )}
                  {isFirst
                    ? "1ST PLACE · CHAMPION"
                    : isSecond
                      ? "2ND PLACE"
                      : "3RD PLACE"}
                </span>

                <ViewProfilePhotoButton
                  src={entry.photoUrl}
                  name={entry.name}
                  size={isFirst ? "xl" : "lg"}
                  rounded="full"
                  className={photoRing}
                />

                <p className="mt-3 max-w-full truncate text-lg font-extrabold text-[#111827]">
                  {entry.name}
                </p>
                {!publicDisplay && (
                  <p className="mt-0.5 text-[11px] font-semibold text-[#6B7280]">
                    {entry.playerId}
                  </p>
                )}

                <div className={`mt-3 w-full rounded-xl border px-3 py-2.5 ${timerBoxStyle}`}>
                  <p className={`font-sans text-2xl font-extrabold tabular-nums ${timerTextStyle}`}>
                    {duration(entry.liveSeconds)}
                  </p>
                  <p className={`mt-0.5 text-[10px] font-bold uppercase tracking-wider ${subTextStyle}`}>
                    {entry.sessionsCount} session{entry.sessionsCount === 1 ? "" : "s"}
                    {entry.status === "PLAYING" ? " · LIVE" : ""}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Card className="overflow-hidden border-[#F6D8DD] bg-white shadow-[0_8px_24px_-10px_rgba(15,23,42,0.14)]">
        <CardHeader className="space-y-3 border-b border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base text-[#111827]">
                <span className="grid h-8 w-8 place-items-center rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]">
                  <Trophy className="h-4 w-4" />
                </span>
                <span>
                  {compact
                    ? "Weekly Leaderboard"
                    : topLimit
                      ? `Top ${topLimit} Weekly Leaderboard`
                      : "Weekly Playing Time Leaderboard"}
                </span>
              </CardTitle>
              <p className="mt-1 text-xs text-[#4B5563]">
                {compact
                  ? weekLabel || selectedWeek
                  : `Cumulative active play across all check-ins (Mon–Sun) · ${weekLabel || selectedWeek} · IST ${clockTime(serverNow)}`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!compact && (
                <>
                  <span className="rounded-full border border-[#E5E7EB] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#4B5563]">
                    {rankedMembers.length} ranked player{rankedMembers.length === 1 ? "" : "s"} ·{" "}
                    {totalCheckIns} session{totalCheckIns === 1 ? "" : "s"}
                  </span>
                  {isCurrentWeek && activeNowCount > 0 && (
                    <span className="rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-2.5 py-1 text-[11px] font-semibold text-[#A84D5F]">
                      {activeNowCount} active now
                    </span>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => void refreshSafely()}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[#F0B8C2] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#FDF2F4]"
                aria-label="Refresh weekly leaderboard"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </div>
          </div>

          {/* Week Selector & Search (search hidden on clean public TV display) */}
          {!compact && !publicDisplay && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => goToWeek(shiftWeekKey(selectedWeek, -1))}
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] text-[#A84D5F] transition hover:border-[#C9687A] hover:bg-[#FDF2F4]"
                  aria-label="Previous week"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <span className="inline-flex h-9 items-center rounded-lg border border-[#F6D8DD] bg-[#FDF2F4] px-3 text-xs font-semibold text-[#111827]">
                  {weekLabel || selectedWeek}
                </span>

                <input
                  type="date"
                  value={selectedWeek}
                  max={currentWeekEndKey}
                  onChange={(event) => goToWeek(event.target.value)}
                  aria-label="Jump to week by picking a date"
                  className="h-9 rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#111827] outline-none focus:border-[#C9687A]"
                />

                <button
                  type="button"
                  disabled={selectedWeek >= currentWeekStartKey}
                  onClick={() => goToWeek(shiftWeekKey(selectedWeek, 1))}
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] text-[#A84D5F] transition hover:border-[#C9687A] hover:bg-[#FDF2F4] disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Next week"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>

                {!isCurrentWeek && (
                  <button
                    type="button"
                    onClick={() => goToWeek(currentWeekStartKey)}
                    className="ml-1 cursor-pointer rounded-lg border border-[#F0B8C2] bg-[#FDF2F4] px-2.5 py-1.5 text-[11px] font-semibold text-[#A84D5F] transition hover:bg-[#F6D8DD]/60"
                  >
                    This Week
                  </button>
                )}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7280]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search player name or ID…"
                  aria-label="Search leaderboard by player name or ID"
                  className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] pl-8 pr-3 text-xs text-[#111827] placeholder:text-[#6B7280] outline-none focus:border-[#C9687A]"
                />
              </div>
            </div>
          )}
        </CardHeader>

        <CardContent className="p-3 sm:p-4">
          {error ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#F6D8DD] bg-[#FEF2F2] p-3 text-xs text-[#A84D5F]">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void refreshSafely()}
                className="cursor-pointer font-semibold underline"
              >
                Try again
              </button>
            </div>
          ) : loading ? (
            <p className="rounded-xl bg-[#F8FAFC] p-5 text-center text-sm text-[#4B5563]">
              Loading weekly leaderboard…
            </p>
          ) : ordered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D1D5DB] bg-[#F8FAFC] px-5 py-7 text-center">
              <span className="mx-auto grid h-10 w-10 place-items-center rounded-xl border border-[#F0B8C2] bg-white text-[#A84D5F]">
                <Trophy className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-[#111827]">
                {searchQuery.trim()
                  ? "No ranked players match your search"
                  : totalCheckIns > 0
                    ? "No playing time recorded yet"
                    : "No playing time recorded this week"}
              </p>
              <p className="mx-auto mt-1 max-w-xl text-xs leading-5 text-[#4B5563]">
                {searchQuery.trim()
                  ? "Search by another name or member ID."
                  : totalCheckIns > 0
                    ? `${totalCheckIns} check-in session${totalCheckIns === 1 ? " has" : "s have"} no saved playing time for this week yet. Once a player is checked in and playing, their timer will appear here.`
                    : "Player time will appear here after the first check-in starts a session."}
              </p>
            </div>
          ) : (
            <ol className="space-y-2">
              {ordered.map((member) => {
                const rankIndex = member.rank - 1;
                const hasTime = member.liveSeconds > 0;
                return (
                  <li key={member.memberId}>
                    <div
                      role={rankingsOnly ? undefined : "button"}
                      tabIndex={rankingsOnly ? undefined : 0}
                      onClick={rankingsOnly ? undefined : () => setSelectedMember(member)}
                      onKeyDown={
                        rankingsOnly
                          ? undefined
                          : (event) => {
                              if (event.target !== event.currentTarget) return;
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                setSelectedMember(member);
                              }
                            }
                      }
                      aria-label={
                        rankingsOnly
                          ? `Rank ${member.rank}: ${member.name}`
                          : `View weekly attendance for ${member.name}`
                      }
                      className={`group grid w-full grid-cols-[auto_auto_1fr_auto] items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition duration-150 sm:gap-3 sm:px-4 ${rankingsOnly ? "" : "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9687A]/45"} ${rankRowClass(rankIndex, hasTime)}`}
                    >
                      <span
                        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold ${rankBadgeClass(rankIndex, hasTime)}`}
                      >
                        {rankingsOnly ? `#${member.rank}` : member.rank}
                      </span>

                      <ViewProfilePhotoButton
                        src={member.photoUrl}
                        name={member.name}
                        size="md"
                        rounded="full"
                        className="transition group-hover:ring-2 group-hover:ring-[#F0B8C2]"
                      />

                      {compact ? (
                        <>
                          <p className="min-w-0 truncate text-sm font-bold text-[#111827] group-hover:text-[#A84D5F]">
                            {member.name}
                          </p>
                          <p className="rounded-lg border border-[#F6D8DD] bg-[#FDF2F4] px-3 py-1.5 font-mono text-sm font-extrabold tabular-nums text-[#111827]">
                            {duration(member.liveSeconds)}
                          </p>
                        </>
                      ) : (
                        <>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="truncate text-sm font-bold text-[#111827] group-hover:text-[#A84D5F]">
                                {member.name}
                              </p>
                              {!publicDisplay && (
                                <span className="rounded-md border border-[#E5E7EB] bg-[#F8FAFC] px-1.5 py-0.5 text-[10px] font-semibold text-[#4B5563]">
                                  {member.playerId}
                                </span>
                              )}
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold tracking-wide ${statusClass(member.status)}`}
                              >
                                {member.status === "PLAYING" ? (
                                  <Activity className="h-2.5 w-2.5" />
                                ) : member.status === "ON_BREAK" ? (
                                  <Coffee className="h-2.5 w-2.5" />
                                ) : (
                                  <Clock3 className="h-2.5 w-2.5" />
                                )}
                                {statusLabel(member.status)}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-[#4B5563]">
                              {member.sessionsCount} check-in
                              {member.sessionsCount === 1 ? "" : "s"}
                              {member.breakSecondsInWeek > 0
                                ? ` · Break ${duration(member.breakSecondsInWeek)}`
                                : ""}
                              {!rankingsOnly && member.tableLabel
                                ? ` · ${member.tableLabel}${member.seats.length ? ` (${member.seats.join(", ")})` : ""}`
                                : ""}
                            </p>
                            {/* Visual play-time progress bar relative to #1 */}
                            <div className="mt-1.5 h-2 w-full max-w-[300px] overflow-hidden rounded-full bg-[#E5E7EB]">
                              <div
                                style={{
                                  width: `${hasTime ? Math.max(4, Math.round((member.liveSeconds / maxWeekSeconds) * 100)) : 0}%`,
                                }}
                                className={`h-full rounded-full transition-all duration-300 ${
                                  rankIndex === 0
                                    ? "bg-emerald-600"
                                    : rankIndex === 1
                                      ? "bg-orange-500"
                                      : rankIndex === 2
                                        ? "bg-blue-600"
                                        : "bg-[#C9687A]"
                                }`}
                              />
                            </div>
                            {!rankingsOnly && (
                              <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-[#A84D5F] opacity-85 transition group-hover:opacity-100">
                                View sessions &amp; history{" "}
                                <ArrowUpRight className="h-3 w-3" />
                              </span>
                            )}
                          </div>

                          <div
                            className={`min-w-[100px] rounded-xl border px-3 py-1.5 text-right ${
                              rankIndex === 0 && hasTime
                                ? "border-emerald-300 bg-emerald-100/80"
                                : rankIndex === 1 && hasTime
                                  ? "border-orange-300 bg-orange-100/80"
                                  : rankIndex === 2 && hasTime
                                    ? "border-blue-300 bg-blue-100/80"
                                    : "border-[#F6D8DD] bg-[#FDF2F4]"
                            }`}
                          >
                            <p
                              className={`font-sans text-sm font-extrabold tabular-nums sm:text-base ${
                                rankIndex === 0 && hasTime
                                  ? "text-emerald-800"
                                  : rankIndex === 1 && hasTime
                                    ? "text-orange-700"
                                    : rankIndex === 2 && hasTime
                                      ? "text-blue-800"
                                      : "text-[#111827]"
                              }`}
                            >
                              {duration(member.liveSeconds)}
                            </p>
                            <p
                              className={`mt-0.5 text-[10px] font-semibold ${
                                rankIndex === 0 && hasTime
                                  ? "text-emerald-700"
                                  : rankIndex === 1 && hasTime
                                    ? "text-orange-600"
                                    : rankIndex === 2 && hasTime
                                      ? "text-blue-700"
                                      : "text-[#A84D5F]"
                              }`}
                            >
                              Week total
                            </p>
                          </div>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          {!compact && (
            <p className="mt-3 text-[10px] text-[#6B7280]">
              Weekly totals (Monday–Sunday) are computed by the server in India Standard Time (Asia/Kolkata). Breaks are excluded; timers never reset on checkout or re-entry. Auto-syncs every 30 seconds.
            </p>
          )}
        </CardContent>
        <span className="sr-only" aria-live="off">
          {tick}
        </span>
      </Card>

      {!rankingsOnly && selectedMember && (
        <MemberProfileDialog
          key={`${selectedMember.memberId}-${selectedWeek}`}
          member={selectedMember}
          weekKey={selectedWeek}
          onClose={closeMemberProfile}
        />
      )}
    </div>
  );
}

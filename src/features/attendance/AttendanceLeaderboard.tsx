"use client";

import * as React from "react";
import Link from "next/link";
import {
  Armchair,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Crown,
  Mail,
  Medal,
  Phone,
  RefreshCw,
  Search,
  Trophy,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  Button,
  Modal,
  ViewProfilePhotoButton,
} from "@/components/ui";
import { formatCallTime } from "@/features/gr/CallTimePicker";
import {
  ExtendCallTimeModal,
  type ExtendCallTimeTarget,
} from "@/features/gr/ExtendCallTimeModal";
import {
  ReleaseSeatModal,
  type ReleaseSeatTarget,
} from "@/features/gr/ReleaseSeatModal";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useAuthStore } from "@/store";

type AttendanceStatus =
  | "PLAYING"
  | "ON_BREAK"
  | "CHECKED_OUT"
  | "NOT_CHECKED_IN";

type DisplayStatus =
  | "PLAYING"
  | "ON_BREAK"
  | "CALL_TIME_DONE"
  | "SEATED"
  | "CHECKED_OUT"
  | "NOT_ENTERED";

type FilterTab = "ALL" | "TOP10" | "RANKED" | "INSIDE";
type LeaderboardPeriod = "session" | "day" | "week" | "all";

type WeeklyMember = {
  memberId: string;
  playerId: string;
  name: string;
  photoUrl: string | null;
  tableLabel: string;
  seats: string[];
  status: AttendanceStatus;
  hasActiveSession: boolean;
  hasActiveTimer?: boolean;
  activeSessionId?: string | null;
  plannedMinutes?: number | null;
  pausedReason?: "CALL_TIME_DONE" | "OUT_OF_CHIPS" | "MANUAL_BREAK" | null;
  callTimeDone?: boolean;
  remainingSeconds?: number | null;
  activeSessionSeconds?: number;
  sessionsCount: number;
  checkedInAt: string | null;
  seatInAt?: string | null;
  checkedOutAt: string | null;
  secondsInWeek: number;
  breakSecondsInWeek: number;
};

type RankedMember = WeeklyMember & {
  liveSeconds: number;
  liveActiveSessionSeconds: number;
  remainingSeconds: number | null;
  isTimeUp: boolean;
  rank: number | null;
  displayStatus: DisplayStatus;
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
  seatInAt?: string | null;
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
    timeStyle: "short",
  }).format(new Date(value));
}

function resolveDisplayStatus(member: {
  status: AttendanceStatus;
  hasActiveSession?: boolean;
  hasActiveTimer?: boolean;
  seatInAt?: string | null;
  checkedOutAt?: string | null;
  sessionsCount?: number;
  pausedReason?: "CALL_TIME_DONE" | "OUT_OF_CHIPS" | "MANUAL_BREAK" | null;
  callTimeDone?: boolean;
}): DisplayStatus {
  if (member.callTimeDone || member.pausedReason === "CALL_TIME_DONE") {
    return "CALL_TIME_DONE";
  }
  if (member.status === "PLAYING") return "PLAYING";
  if (member.status === "ON_BREAK") return "ON_BREAK";
  if (
    member.hasActiveSession &&
    !(member.hasActiveTimer ?? Boolean(member.seatInAt))
  ) {
    return "SEATED";
  }
  if (member.status === "CHECKED_OUT") return "CHECKED_OUT";
  return "NOT_ENTERED";
}

function resolveVisitStatus(visit: AttendanceVisit): DisplayStatus {
  if (visit.status === "PLAYING") return "PLAYING";
  if (visit.status === "ON_BREAK") return "ON_BREAK";
  if (!visit.checkedOutAt) return "SEATED";
  return "CHECKED_OUT";
}

function statusMeta(status: DisplayStatus): {
  label: string;
  pillClass: string;
  dotClass?: string;
} {
  if (status === "PLAYING") {
    return {
      label: "Playing",
      pillClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
      dotClass: "bg-emerald-500 animate-pulse",
    };
  }
  if (status === "CALL_TIME_DONE") {
    return {
      label: "Call Time Done · Paused",
      pillClass: "border-red-300 bg-red-100 text-red-800",
      dotClass: "bg-red-600 animate-ping",
    };
  }
  if (status === "ON_BREAK") {
    return {
      label: "On Break",
      pillClass: "border-amber-200 bg-amber-50 text-amber-700",
      dotClass: "bg-amber-500",
    };
  }
  if (status === "SEATED") {
    return {
      label: "Seated · Awaiting Chips",
      pillClass: "border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]",
      dotClass: "bg-[#C9687A]",
    };
  }
  if (status === "CHECKED_OUT") {
    return {
      label: "Checked Out",
      pillClass: "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563]",
    };
  }
  return {
    label: "Not Entered",
    pillClass: "border-[#E5E7EB] bg-white text-[#6B7280]",
  };
}

function StatusPill({ status }: { status: DisplayStatus }) {
  const meta = statusMeta(status);
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.pillClass}`}
    >
      {meta.dotClass ? (
        <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      ) : null}
      {meta.label}
    </span>
  );
}

function rankBadgeClass(rank: number | null) {
  if (rank === 1) return "bg-emerald-600 text-white shadow-xs ring-2 ring-emerald-100";
  if (rank === 2) return "bg-orange-500 text-white shadow-xs ring-2 ring-orange-100";
  if (rank === 3) return "bg-blue-600 text-white shadow-xs ring-2 ring-blue-100";
  if (rank !== null) return "bg-[#FDF2F4] text-[#A84D5F] border border-[#F0B8C2]";
  return "bg-transparent text-[#9CA3AF]";
}

function rankRowBg(rank: number | null) {
  if (rank === 1) return "bg-emerald-50/45 hover:bg-emerald-50/80";
  if (rank === 2) return "bg-orange-50/40 hover:bg-orange-50/75";
  if (rank === 3) return "bg-blue-50/40 hover:bg-blue-50/75";
  return "bg-white hover:bg-[#FDF2F4]/45";
}

function rankTimerColor(rank: number | null) {
  if (rank === 1) return "text-emerald-700";
  if (rank === 2) return "text-orange-600";
  if (rank === 3) return "text-blue-700";
  if (rank !== null) return "text-[#111827]";
  return "text-[#9CA3AF]";
}

function rankBarColor(rank: number | null) {
  if (rank === 1) return "bg-emerald-600";
  if (rank === 2) return "bg-orange-500";
  if (rank === 3) return "bg-blue-600";
  return "bg-[#C9687A]";
}

function statusSortWeight(status: DisplayStatus): number {
  if (status === "CALL_TIME_DONE") return 0;
  if (status === "PLAYING") return 0;
  if (status === "ON_BREAK") return 1;
  if (status === "SEATED") return 2;
  if (status === "CHECKED_OUT") return 3;
  return 4;
}

function playTimerAlert(
  playerName: string,
  ctx: AudioContext | null,
  callTimeMinutes?: number | null
) {
  try {
    if (ctx) {
      if (ctx.state === "suspended") void ctx.resume();
      const now = ctx.currentTime;
      const freqs = [880, 660, 880, 1046];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.2);
        gain.gain.setValueAtTime(0.001, now + idx * 0.2);
        gain.gain.linearRampToValueAtTime(0.45, now + idx * 0.2 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.2 + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.2);
        osc.stop(now + idx * 0.2 + 0.19);
      });
    }
  } catch {
    // Browser may block autoplay before first click
  }
  try {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const timeText = callTimeMinutes ? ` of ${formatCallTime(callTimeMinutes)}` : "";
      const utter = new SpeechSynthesisUtterance(
        `${playerName}, your call time${timeText} is complete. Your timer is now paused.`
      );
      utter.rate = 0.95;
      utter.volume = 1;
      window.speechSynthesis.speak(utter);
    }
  } catch {
    // Speech synthesis unavailable on this device
  }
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

  const openSession =
    profile?.activeSession ??
    profile?.visits.find((visit) => !visit.checkedOutAt) ??
    null;

  const currentStatus: DisplayStatus = openSession
    ? resolveVisitStatus(openSession)
    : (profile?.visits.length ?? 0) > 0
      ? "CHECKED_OUT"
      : "NOT_ENTERED";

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
      title="Player Attendance"
      description={weekSummary ? `Week of ${weekSummary.weekLabel}` : undefined}
      size="lg"
    >
      {loading && !profile ? (
        <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-8 text-center text-sm text-[#4B5563]">
          Loading attendance…
        </div>
      ) : error && !profile ? (
        <div className="space-y-3 rounded-xl border border-[#F6D8DD] bg-[#FEF2F2] p-5 text-sm text-[#A84D5F]">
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
            <p className="rounded-lg border border-[#F6D8DD] bg-[#FEF2F2] px-3 py-2 text-xs text-[#A84D5F]">
              {error}
            </p>
          )}

          <section className="rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-4">
            <div className="flex flex-wrap items-center gap-3.5">
              <ViewProfilePhotoButton
                src={profile.member.profilePhotoUrl || member.photoUrl}
                name={profile.member.fullName || member.name}
                size="xl"
                rounded="full"
                className="border-2 border-white shadow-xs"
              />
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-lg font-bold text-[#111827]">
                  {profile.member.fullName || member.name}
                </h3>
                <p className="font-mono text-xs text-[#6B7280]">
                  {profile.member.playerId}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4B5563]">
                  {profile.member.phone && (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="h-3 w-3 text-[#C9687A]" />
                      +91 {profile.member.phone}
                    </span>
                  )}
                  {profile.member.email && (
                    <span className="inline-flex items-center gap-1 break-all">
                      <Mail className="h-3 w-3 text-[#C9687A]" />
                      {profile.member.email}
                    </span>
                  )}
                </div>
              </div>
              <StatusPill status={currentStatus} />
            </div>

            {openSession && (
              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F0B8C2] bg-white px-3.5 py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-[#111827]">
                    {openSession.table}
                    {openSession.seats.length
                      ? ` · ${openSession.seats.join(", ")}`
                      : ""}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#6B7280]">
                    Checked in {dateTime(openSession.checkedInAt)}
                    {openSession.seatInAt
                      ? ` · Timer started ${clockTime(openSession.seatInAt)}`
                      : " · Waiting for GR chips to start timer"}
                  </p>
                </div>
                <span className="rounded-lg bg-[#FDF2F4] px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-[#A84D5F]">
                  {duration(
                    openSession.playingSeconds + (isPlayingNow ? tick : 0)
                  )}
                </span>
              </div>
            )}
          </section>

          <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#A84D5F]">
                This Week
              </p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#111827]">
                {duration(liveWeekPlayed)}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
                Check-Ins
              </p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#111827]">
                {weekSummary?.totalCheckIns ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
                Break Time
              </p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#4B5563]">
                {duration(weekSummary?.totalBreakSeconds ?? 0)}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
                All-Time
              </p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#111827]">
                {duration(liveAllTimePlayed)}
              </p>
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5">
              <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setHistoryTab("WEEK")}
                  className={`cursor-pointer rounded-md px-3 py-1 text-xs font-semibold transition ${
                    historyTab === "WEEK"
                      ? "bg-[#C9687A] text-white"
                      : "text-[#4B5563] hover:text-[#111827]"
                  }`}
                >
                  This Week ({weekSessions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryTab("ALL")}
                  className={`cursor-pointer rounded-md px-3 py-1 text-xs font-semibold transition ${
                    historyTab === "ALL"
                      ? "bg-[#C9687A] text-white"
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

            <div className="max-h-[40vh] divide-y divide-[#E5E7EB] overflow-y-auto">
              {visibleVisits.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#6B7280]">
                  No sessions recorded.
                </p>
              ) : (
                visibleVisits.map((visit) => {
                  const visitStatus = resolveVisitStatus(visit);
                  const isActiveRow =
                    openSession?.id === visit.id && visitStatus === "PLAYING";
                  const showWeekSlice =
                    historyTab === "WEEK" &&
                    typeof visit.weekPlayingSeconds === "number";
                  const netSeconds =
                    (showWeekSlice
                      ? visit.weekPlayingSeconds!
                      : visit.playingSeconds) + (isActiveRow ? tick : 0);

                  return (
                    <div key={visit.id} className="space-y-2 p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[#111827]">
                            {visit.table}
                            {visit.seats.length
                              ? ` · ${visit.seats.join(", ")}`
                              : ""}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#6B7280]">
                            In {dateTime(visit.checkedInAt)}
                            {" → "}
                            {visit.checkedOutAt
                              ? dateTime(visit.checkedOutAt)
                              : "Still inside"}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusPill status={visitStatus} />
                          <span className="rounded-lg bg-[#FDF2F4] px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-[#111827]">
                            {duration(netSeconds)}
                          </span>
                        </div>
                      </div>
                      {visit.breaks.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6B7280]">
                          <Coffee className="h-3 w-3 text-[#C9687A]" />
                          {visit.breaks.map((pause, i) => (
                            <span key={pause.id} className="font-mono tabular-nums">
                              B{i + 1}: {clockTime(pause.startedAt)}–
                              {pause.endedAt ? clockTime(pause.endedAt) : "live"}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <div className="flex justify-end">
            <Link
              href={`/players/${profile.member.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#C9687A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#A84D5F]"
            >
              Full Player Profile <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

function PodiumSection({
  entries,
  publicDisplay,
  clickable,
  onSelect,
}: {
  entries: RankedMember[];
  publicDisplay: boolean;
  clickable: boolean;
  onSelect: (entry: RankedMember) => void;
}) {
  if (entries.length === 0) return null;

  // Single Champion: full-width balanced horizontal spotlight (no empty gaps!)
  if (entries.length === 1) {
    const champ = entries[0];
    return (
      <div
        role={clickable ? "button" : undefined}
        tabIndex={clickable ? 0 : undefined}
        onClick={clickable ? () => onSelect(champ) : undefined}
        onKeyDown={
          clickable
            ? (e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(champ);
                }
              }
            : undefined
        }
        className={`flex flex-col items-center justify-between gap-4 rounded-2xl border-2 border-emerald-400 bg-gradient-to-r from-emerald-50 via-white to-emerald-50/70 px-6 py-5 shadow-[0_10px_28px_-16px_rgba(5,150,105,0.35)] sm:flex-row ${clickable ? "cursor-pointer transition hover:border-emerald-500" : ""}`}
      >
        <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
          <div className="relative">
            <ViewProfilePhotoButton
              src={champ.photoUrl}
              name={champ.name}
              size="xl"
              rounded="full"
              className="ring-4 ring-emerald-400 shadow-sm"
            />
            <span className="absolute -bottom-1 -right-1 grid h-6 w-6 place-items-center rounded-full bg-emerald-600 text-white shadow-xs ring-2 ring-white">
              <Crown className="h-3.5 w-3.5" />
            </span>
          </div>
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              1st Place · Leader
            </span>
            <p className="mt-1.5 text-xl font-extrabold text-[#111827] sm:text-2xl">
              {champ.name}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center justify-center gap-2 text-xs text-[#4B5563] sm:justify-start">
              {!publicDisplay && (
                <span className="font-mono font-medium">{champ.playerId}</span>
              )}
              <span>
                {champ.sessionsCount} session
                {champ.sessionsCount === 1 ? "" : "s"}
              </span>
              {champ.tableLabel && !publicDisplay && (
                <span>
                  · {champ.tableLabel}
                  {champ.seats.length ? ` (${champ.seats.join(", ")})` : ""}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-white px-5 py-3 text-center shadow-2xs sm:text-right">
          <p className="font-mono text-3xl font-extrabold tabular-nums text-emerald-700">
            {duration(champ.liveSeconds)}
          </p>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600">
            {champ.displayStatus === "PLAYING" ? "Live Play Time" : "Weekly Play Time"}
          </p>
        </div>
      </div>
    );
  }

  // 2 players: balanced 2-column centered podium
  if (entries.length === 2) {
    return (
      <div className="mx-auto grid max-w-3xl grid-cols-1 gap-3.5 sm:grid-cols-2">
        {entries.map((entry) => {
          const isFirst = entry.rank === 1;
          return (
            <PodiumCard
              key={entry.memberId}
              entry={entry}
              isFirst={isFirst}
              publicDisplay={publicDisplay}
              clickable={clickable}
              onSelect={onSelect}
            />
          );
        })}
      </div>
    );
  }

  // 3 players: classic elevated podium (2nd Orange · 1st Green center · 3rd Blue)
  const [first, second, third] = entries;
  return (
    <div
      aria-label="Top 3 weekly rankings"
      className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:items-end"
    >
      <div className="order-2 sm:order-1">
        <PodiumCard
          entry={second}
          isFirst={false}
          publicDisplay={publicDisplay}
          clickable={clickable}
          onSelect={onSelect}
        />
      </div>
      <div className="order-1 sm:order-2">
        <PodiumCard
          entry={first}
          isFirst
          publicDisplay={publicDisplay}
          clickable={clickable}
          onSelect={onSelect}
        />
      </div>
      <div className="order-3">
        <PodiumCard
          entry={third}
          isFirst={false}
          publicDisplay={publicDisplay}
          clickable={clickable}
          onSelect={onSelect}
        />
      </div>
    </div>
  );
}

function PodiumCard({
  entry,
  isFirst,
  publicDisplay,
  clickable,
  onSelect,
}: {
  entry: RankedMember;
  isFirst: boolean;
  publicDisplay: boolean;
  clickable: boolean;
  onSelect: (entry: RankedMember) => void;
}) {
  const rank = entry.rank ?? 1;
  const cardStyle =
    rank === 1
      ? "border-emerald-400 bg-gradient-to-b from-emerald-50 to-white sm:py-7 ring-1 ring-emerald-200"
      : rank === 2
        ? "border-orange-300 bg-gradient-to-b from-orange-50 to-white ring-1 ring-orange-100"
        : "border-blue-300 bg-gradient-to-b from-blue-50 to-white ring-1 ring-blue-100";
  const pillStyle =
    rank === 1
      ? "bg-emerald-600 text-white"
      : rank === 2
        ? "bg-orange-500 text-white"
        : "bg-blue-600 text-white";
  const photoRing =
    rank === 1
      ? "ring-4 ring-emerald-400"
      : rank === 2
        ? "ring-4 ring-orange-300"
        : "ring-4 ring-blue-300";
  const timerBox =
    rank === 1
      ? "border-emerald-200 bg-white text-emerald-700"
      : rank === 2
        ? "border-orange-200 bg-white text-orange-600"
        : "border-blue-200 bg-white text-blue-700";

  return (
    <div
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={clickable ? () => onSelect(entry) : undefined}
      onKeyDown={
        clickable
          ? (e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(entry);
              }
            }
          : undefined
      }
      className={`flex flex-col items-center rounded-2xl border-2 p-5 text-center shadow-[0_8px_24px_-16px_rgba(15,23,42,0.22)] ${cardStyle} ${clickable ? "cursor-pointer transition hover:-translate-y-0.5" : ""}`}
    >
      <span
        className={`mb-3 inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider ${pillStyle}`}
      >
        {isFirst ? <Crown className="h-3 w-3" /> : <Medal className="h-3 w-3" />}
        {rank === 1 ? "1st Place" : rank === 2 ? "2nd Place" : "3rd Place"}
      </span>
      <ViewProfilePhotoButton
        src={entry.photoUrl}
        name={entry.name}
        size={isFirst ? "xl" : "lg"}
        rounded="full"
        className={photoRing}
      />
      <p className="mt-3 max-w-full truncate text-base font-extrabold text-[#111827]">
        {entry.name}
      </p>
      {!publicDisplay && (
        <p className="font-mono text-[11px] text-[#6B7280]">{entry.playerId}</p>
      )}
      <div className={`mt-3 w-full rounded-xl border px-3 py-2 ${timerBox}`}>
        <p className="font-mono text-2xl font-extrabold tabular-nums">
          {duration(entry.liveSeconds)}
        </p>
        <p className="text-[10px] font-semibold uppercase tracking-wide opacity-80">
          {entry.sessionsCount} session{entry.sessionsCount === 1 ? "" : "s"}
          {entry.displayStatus === "PLAYING" ? " · Live" : ""}
        </p>
      </div>
    </div>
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
  const [period, setPeriod] = React.useState<LeaderboardPeriod>("week");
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
  const [filterTab, setFilterTab] = React.useState<FilterTab>("ALL");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [members, setMembers] = React.useState<WeeklyMember[]>([]);
  const [tick, setTick] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState("");
  const [selectedMember, setSelectedMember] = React.useState<RankedMember | null>(
    null
  );
  const user = useAuthStore((s) => s.user);
  const [extendTarget, setExtendTarget] = React.useState<ExtendCallTimeTarget | null>(null);
  const [quitTarget, setQuitTarget] = React.useState<ReleaseSeatTarget | null>(null);

  const [soundEnabled, setSoundEnabled] = React.useState(true);
  const [dismissedAlerts, setDismissedAlerts] = React.useState<Record<string, boolean>>({});
  const audioCtxRef = React.useRef<AudioContext | null>(null);
  const alertedKeysRef = React.useRef<Set<string>>(new Set());
  const syncedPauseKeysRef = React.useRef<Set<string>>(new Set());

  const ensureAudio = React.useCallback((): AudioContext | null => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === "suspended") {
        void audioCtxRef.current.resume();
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  React.useEffect(() => {
    return () => {
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        void audioCtxRef.current.close();
      }
    };
  }, []);

  const closeMemberProfile = React.useCallback(
    () => setSelectedMember(null),
    []
  );

  const isPublicMode = publicDisplay || rankingsOnly;
  const canManageCallTime =
    !isPublicMode &&
    (user?.role === "GAME_RUNNER" ||
      user?.role === "SUPER_ADMIN" ||
      user?.role === "RECEPTIONIST" ||
      user?.role === "DEALER");
  const canQuitPlayer =
    !isPublicMode &&
    (user?.role === "GAME_RUNNER" || user?.role === "SUPER_ADMIN");

  const refresh = React.useCallback(
    async (targetWeek = selectedWeek, targetPeriod = period) => {
      const response = await fetch(
        `/api/reception/attendance/weekly?week=${encodeURIComponent(targetWeek)}&period=${encodeURIComponent(targetPeriod)}`,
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
      setTick(0);
      setError("");
    },
    [period, selectedWeek]
  );

  const refreshSafely = React.useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh(selectedWeek, period);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Weekly leaderboard could not be loaded."
      );
    } finally {
      setRefreshing(false);
    }
  }, [period, refresh, selectedWeek]);

  useRealtimeRefresh(
    ["attendance.updated", "checkin.updated", "member.created"],
    refreshSafely
  );

  React.useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        await refresh(selectedWeek, period);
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
  }, [period, refresh, selectedWeek]);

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

  // Enrich & sort ALL players, freezing live timers at their Call Time limit.
  const allMembers = React.useMemo<RankedMember[]>(() => {
    const enriched = members.map((member) => {
      const hasTimer = member.hasActiveTimer ?? Boolean(member.seatInAt);
      const hasPlan =
        Boolean(member.hasActiveSession) &&
        typeof member.plannedMinutes === "number" &&
        member.plannedMinutes > 0;
      const limitSeconds = hasPlan ? member.plannedMinutes! * 60 : null;
      const baseActive = member.activeSessionSeconds ?? 0;
      const rawTickDelta =
        isCurrentWeek &&
        member.status === "PLAYING" &&
        hasTimer &&
        !member.callTimeDone
          ? tick
          : 0;
      const effectiveTickDelta =
        limitSeconds !== null
          ? Math.max(0, Math.min(rawTickDelta, limitSeconds - baseActive))
          : rawTickDelta;

      const liveSeconds = member.secondsInWeek + effectiveTickDelta;
      const liveActiveSessionSeconds = baseActive + effectiveTickDelta;
      const remainingSeconds =
        limitSeconds !== null ? Math.max(0, limitSeconds - liveActiveSessionSeconds) : null;
      const isTimeUp = Boolean(
        member.callTimeDone ||
          member.pausedReason === "CALL_TIME_DONE" ||
          (limitSeconds !== null && liveActiveSessionSeconds >= limitSeconds)
      );
      const displayStatus = resolveDisplayStatus({
        ...member,
        callTimeDone: isTimeUp,
      });
      return {
        ...member,
        displayStatus,
        liveSeconds,
        liveActiveSessionSeconds,
        remainingSeconds,
        isTimeUp,
        rank: null as number | null,
      };
    });

    enriched.sort((a, b) => {
      const aRanked = a.liveSeconds > 0;
      const bRanked = b.liveSeconds > 0;
      if (aRanked !== bRanked) return aRanked ? -1 : 1;
      if (aRanked && bRanked) {
        return b.liveSeconds - a.liveSeconds || a.name.localeCompare(b.name);
      }
      const wDiff =
        statusSortWeight(a.displayStatus) - statusSortWeight(b.displayStatus);
      if (wDiff !== 0) return wDiff;
      return (
        a.tableLabel.localeCompare(b.tableLabel) || a.name.localeCompare(b.name)
      );
    });

    let nextRank = 1;
    return enriched.map((entry) =>
      entry.liveSeconds > 0 ? { ...entry, rank: nextRank++ } : entry
    );
  }, [members, isCurrentWeek, tick]);

  const rankedOnly = React.useMemo(
    () => allMembers.filter((m) => m.liveSeconds > 0),
    [allMembers]
  );

  const timeUpPlayers = React.useMemo(
    () =>
      allMembers.filter(
        (m) =>
          m.isTimeUp &&
          m.activeSessionId &&
          m.plannedMinutes &&
          !dismissedAlerts[`${m.activeSessionId}:${m.plannedMinutes}`]
      ),
    [allMembers, dismissedAlerts]
  );

  // Trigger beep + spoken alert once per (activeSessionId, plannedMinutes) when Call Time finishes,
  // and silently refresh once so the backend persists the exact auto-pause break immediately.
  React.useEffect(() => {
    if (!isCurrentWeek || compact) return;
    let shouldSyncServer = false;
    for (const m of allMembers) {
      if (!m.isTimeUp || !m.activeSessionId || !m.plannedMinutes) {
        continue;
      }
      const key = `${m.activeSessionId}:${m.plannedMinutes}`;
      if (m.status === "PLAYING" && !syncedPauseKeysRef.current.has(key)) {
        syncedPauseKeysRef.current.add(key);
        shouldSyncServer = true;
      }
      if (alertedKeysRef.current.has(key)) continue;
      alertedKeysRef.current.add(key);
      if (soundEnabled) {
        playTimerAlert(m.name, ensureAudio(), m.plannedMinutes);
      }
    }
    if (shouldSyncServer) {
      void refresh(selectedWeek, period).catch(() => undefined);
    }
  }, [allMembers, compact, ensureAudio, isCurrentWeek, period, refresh, selectedWeek, soundEnabled]);

  const playingLiveCount = allMembers.filter(
    (m) =>
      m.displayStatus === "PLAYING" ||
      m.displayStatus === "ON_BREAK" ||
      m.displayStatus === "CALL_TIME_DONE"
  ).length;
  const seatedWaitingCount = allMembers.filter(
    (m) => m.displayStatus === "SEATED"
  ).length;
  const insideNowCount = playingLiveCount + seatedWaitingCount;
  const totalCheckIns = allMembers.reduce((sum, m) => sum + m.sessionsCount, 0);

  const maxWeekSeconds = React.useMemo(
    () => Math.max(1, ...rankedOnly.map((m) => m.liveSeconds)),
    [rankedOnly]
  );

  const podiumTop3 = React.useMemo(() => {
    if (compact || searchQuery.trim()) return [];
    if (!isPublicMode && filterTab === "INSIDE") return [];
    return rankedOnly.slice(0, 3);
  }, [compact, searchQuery, isPublicMode, filterTab, rankedOnly]);

  const visibleRows = React.useMemo(() => {
    if (compact) {
      return allMembers.slice(0, 5);
    }
    if (isPublicMode) {
      return typeof topLimit === "number" && topLimit > 0
        ? rankedOnly.slice(0, topLimit)
        : rankedOnly;
    }

    let pool: RankedMember[];
    if (filterTab === "RANKED") {
      pool = rankedOnly;
    } else if (filterTab === "TOP10") {
      pool = allMembers.slice(0, 10);
    } else if (filterTab === "INSIDE") {
      pool = allMembers.filter(
        (m) =>
          m.displayStatus === "PLAYING" ||
          m.displayStatus === "ON_BREAK" ||
          m.displayStatus === "SEATED"
      );
    } else {
      pool = allMembers;
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return pool;
    return pool.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.playerId.toLowerCase().includes(q) ||
        m.tableLabel.toLowerCase().includes(q) ||
        m.seats.some((s) => s.toLowerCase().includes(q))
    );
  }, [compact, isPublicMode, topLimit, filterTab, searchQuery, allMembers, rankedOnly]);

  // Compact widget for Super Admin overview
  if (compact) {
    return (
      <section className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-[0_6px_22px_-12px_rgba(15,23,42,0.10)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F8FAFC] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#FDF2F4] text-[#A84D5F]">
              <Trophy className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-[#111827]">
                Weekly Leaderboard
              </h2>
              <p className="text-[11px] text-[#6B7280]">
                {weekLabel || selectedWeek} · {rankedOnly.length} ranked ·{" "}
                {insideNowCount} inside
              </p>
            </div>
          </div>
          <Link
            href="/leaderboard"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#A84D5F] hover:text-[#111827]"
          >
            View all ({allMembers.length}) <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {loading ? (
          <p className="p-5 text-center text-xs text-[#6B7280]">Loading…</p>
        ) : visibleRows.length === 0 ? (
          <p className="p-5 text-center text-xs text-[#6B7280]">
            No players found.
          </p>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            {visibleRows.map((member) => (
              <button
                key={member.memberId}
                type="button"
                onClick={() => setSelectedMember(member)}
                className="flex w-full cursor-pointer items-center gap-3 px-5 py-3 text-left transition hover:bg-[#FDF2F4]/50"
              >
                <span
                  className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${rankBadgeClass(member.rank)}`}
                >
                  {member.rank ?? "—"}
                </span>
                <ViewProfilePhotoButton
                  src={member.photoUrl}
                  name={member.name}
                  size="sm"
                  rounded="full"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[#111827]">
                    {member.name}
                  </p>
                  <p className="truncate text-[11px] text-[#6B7280]">
                    {member.tableLabel
                      ? `${member.tableLabel}${member.seats.length ? ` · ${member.seats.join(", ")}` : ""}`
                      : statusMeta(member.displayStatus).label}
                  </p>
                </div>
                <span
                  className={`font-mono text-sm font-bold tabular-nums ${rankTimerColor(member.rank)}`}
                >
                  {duration(member.liveSeconds)}
                </span>
              </button>
            ))}
          </div>
        )}

        {selectedMember && (
          <MemberProfileDialog
            key={`${selectedMember.memberId}-${selectedWeek}`}
            member={selectedMember}
            weekKey={selectedWeek}
            onClose={closeMemberProfile}
          />
        )}
      </section>
    );
  }

  return (
    <div className="space-y-5">
      {/* Clean 4-Metric Summary Strip */}
      {!isPublicMode && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#E5E7EB] bg-white px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
              Total Players
            </p>
            <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#111827]">
              {allMembers.length}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
              Ranked
            </p>
            <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-emerald-800">
              {rankedOnly.length}
            </p>
          </div>
          <div className="rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4]/70 px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#A84D5F]">
              Inside Now
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-extrabold tabular-nums text-[#111827]">
                {insideNowCount}
              </span>
              <span className="text-[11px] text-[#6B7280]">
                {playingLiveCount} live · {seatedWaitingCount} seated
              </span>
            </div>
          </div>
          <div className="rounded-2xl border border-[#E5E7EB] bg-white px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
              Check-Ins
            </p>
            <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#111827]">
              {totalCheckIns}
            </p>
          </div>
        </div>
      )}

      {/* CALL TIME DONE Alert Banner */}
      {timeUpPlayers.length > 0 && (
        <div className="space-y-2 rounded-2xl border-2 border-red-400 bg-red-50 px-4 py-3 text-red-950 shadow-md">
          {timeUpPlayers.map((p) => {
            const alertKey = `${p.activeSessionId}:${p.plannedMinutes}`;
            return (
              <div
                key={alertKey}
                className="flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2 font-bold">
                  <Volume2 className="h-4 w-4 animate-bounce text-red-700" />
                  <span>
                    {p.name} ({p.playerId}) — Call Time complete! Timer paused.
                  </span>
                  <span className="rounded-md bg-red-600 px-1.5 py-0.5 font-mono text-[10px] text-white">
                    {formatCallTime(p.plannedMinutes)} DONE
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {canManageCallTime && p.activeSessionId && (
                    <button
                      type="button"
                      onClick={() =>
                        setExtendTarget({
                          seatBookingId: p.activeSessionId!,
                          playerCode: p.playerId,
                          playerName: p.name,
                          plannedMinutes: p.plannedMinutes ?? null,
                          playSeconds: p.liveActiveSessionSeconds,
                          callTimeDone: true,
                        })
                      }
                      className="cursor-pointer rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                    >
                      Extend Timer
                    </button>
                  )}
                  {canQuitPlayer && p.activeSessionId && (
                    <button
                      type="button"
                      onClick={() =>
                        setQuitTarget({
                          seatBookingId: p.activeSessionId!,
                          playerCode: p.playerId,
                          playerName: p.name,
                          tableName: p.tableLabel || "Table",
                          chairs: p.seats,
                        })
                      }
                      className="cursor-pointer rounded-lg border border-red-400 bg-white px-2.5 py-1 text-[11px] font-bold text-red-800 hover:bg-red-100"
                    >
                      Quit (Check Chips)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (soundEnabled) {
                        playTimerAlert(p.name, ensureAudio(), p.plannedMinutes);
                      }
                    }}
                    className="cursor-pointer rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-100"
                  >
                    Replay Sound
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDismissedAlerts((prev) => ({ ...prev, [alertKey]: true }))
                    }
                    className="cursor-pointer rounded-lg bg-red-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-800"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Centered Top 3 Podium (1st Green · 2nd Orange · 3rd Blue) */}
      {!loading && podiumTop3.length > 0 && (
        <PodiumSection
          entries={podiumTop3}
          publicDisplay={publicDisplay}
          clickable={!isPublicMode}
          onSelect={(entry) => setSelectedMember(entry)}
        />
      )}

      {/* Clean Unified Table Surface */}
      <section className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-[0_6px_22px_-12px_rgba(15,23,42,0.10)]">
        {/* Single-Row Toolbar (staff only) */}
        {!isPublicMode && (
          <div className="flex flex-col gap-3 border-b border-[#E5E7EB] bg-[#F8FAFC] p-3.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E5E7EB] bg-white p-1">
              {(
                [
                  { id: "ALL", label: "All", count: allMembers.length },
                  { id: "TOP10", label: "Top 10", count: Math.min(10, allMembers.length) },
                  { id: "RANKED", label: "Ranked", count: rankedOnly.length },
                  { id: "INSIDE", label: "Inside Now", count: insideNowCount },
                ] as const
              ).map((tab) => {
                const active = filterTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterTab(tab.id)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-[#C9687A] text-white shadow-2xs"
                        : "text-[#4B5563] hover:bg-[#FDF2F4] hover:text-[#111827]"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                        active
                          ? "bg-white/25 text-white"
                          : "bg-[#F3F4F6] text-[#4B5563]"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1 sm:w-56 sm:flex-initial">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search player, ID, table…"
                  aria-label="Search leaderboard"
                  className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white pl-8 pr-3 text-xs text-[#111827] placeholder:text-[#9CA3AF] outline-none focus:border-[#C9687A]"
                />
              </div>

              {/* Period Filter: Session / Day / Week / All */}
              <div className="inline-flex h-9 items-center rounded-lg border border-[#F0B8C2] bg-[#FDF2F4]/60 p-0.5">
                {(
                  [
                    { id: "session", label: "Session" },
                    { id: "day", label: "Day" },
                    { id: "week", label: "Week" },
                    { id: "all", label: "All" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setLoading(true);
                      setTick(0);
                      setPeriod(opt.id);
                    }}
                    className={`h-full cursor-pointer rounded-md px-2.5 text-xs font-bold transition ${
                      period === opt.id
                        ? "bg-[#C9687A] text-white shadow-2xs"
                        : "text-[#A84D5F] hover:bg-white/80"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Compact Week Picker (only shown in Week mode) */}
              {period === "week" && (
              <div className="inline-flex h-9 items-center overflow-hidden rounded-lg border border-[#E5E7EB] bg-white">
                <button
                  type="button"
                  onClick={() => goToWeek(shiftWeekKey(selectedWeek, -1))}
                  aria-label="Previous week"
                  className="grid h-full w-8 cursor-pointer place-items-center text-[#4B5563] transition hover:bg-[#FDF2F4] hover:text-[#A84D5F]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="relative flex h-full items-center border-x border-[#E5E7EB] px-2.5 text-xs font-semibold text-[#111827]">
                  <CalendarDays className="mr-1.5 h-3.5 w-3.5 text-[#C9687A]" />
                  <span className="whitespace-nowrap">{weekLabel || selectedWeek}</span>
                  <input
                    type="date"
                    value={selectedWeek}
                    max={currentWeekEndKey}
                    onChange={(e) => goToWeek(e.target.value)}
                    aria-label="Pick week date"
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </div>
                <button
                  type="button"
                  disabled={selectedWeek >= currentWeekStartKey}
                  onClick={() => goToWeek(shiftWeekKey(selectedWeek, 1))}
                  aria-label="Next week"
                  className="grid h-full w-8 cursor-pointer place-items-center text-[#4B5563] transition hover:bg-[#FDF2F4] hover:text-[#A84D5F] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              )}

              {period === "week" && !isCurrentWeek && (
                <button
                  type="button"
                  onClick={() => goToWeek(currentWeekStartKey)}
                  className="h-9 cursor-pointer rounded-lg border border-[#F0B8C2] bg-[#FDF2F4] px-2.5 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#C9687A] hover:text-white"
                >
                  This Week
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  const next = !soundEnabled;
                  setSoundEnabled(next);
                  if (next) playTimerAlert("Test player", ensureAudio());
                }}
                title="Toggle beep & spoken voice alert when a player's planned hours finish"
                className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition ${
                  soundEnabled
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                    : "border-[#E5E7EB] bg-white text-[#6B7280] hover:border-[#C9687A]"
                }`}
              >
                {soundEnabled ? (
                  <Volume2 className="h-3.5 w-3.5" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" />
                )}
                <span>{soundEnabled ? "Sound ON" : "Muted"}</span>
              </button>

              <button
                type="button"
                onClick={() => void refreshSafely()}
                aria-label="Refresh leaderboard"
                title="Refresh"
                className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-[#E5E7EB] bg-white text-[#4B5563] transition hover:border-[#C9687A] hover:text-[#A84D5F]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                />
              </button>
            </div>
          </div>
        )}

        {/* Public Mode Minimal Sub-bar */}
        {isPublicMode && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F8FAFC] px-5 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#4B5563]">
                {weekLabel || selectedWeek}
              </p>
              <div className="inline-flex items-center rounded-lg border border-[#F0B8C2] bg-white p-0.5">
                {(
                  [
                    { id: "session", label: "Session" },
                    { id: "day", label: "Day" },
                    { id: "week", label: "Week" },
                    { id: "all", label: "All" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setLoading(true);
                      setTick(0);
                      setPeriod(opt.id);
                    }}
                    className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-bold transition ${
                      period === opt.id
                        ? "bg-[#C9687A] text-white"
                        : "text-[#A84D5F] hover:bg-[#FDF2F4]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const next = !soundEnabled;
                  setSoundEnabled(next);
                  if (next) playTimerAlert("Test player", ensureAudio());
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                  soundEnabled
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-[#E5E7EB] bg-white text-[#6B7280]"
                }`}
              >
                {soundEnabled ? (
                  <Volume2 className="h-3.5 w-3.5" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" />
                )}
                <span>{soundEnabled ? "Alert Sound ON" : "Muted"}</span>
              </button>
              <button
                type="button"
                onClick={() => void refreshSafely()}
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#A84D5F] hover:text-[#111827]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                />
                Sync
              </button>
            </div>
          </div>
        )}

        {/* Content */}
        {error ? (
          <div className="flex items-center justify-between gap-3 p-5 text-xs text-[#A84D5F]">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void refreshSafely()}
              className="cursor-pointer font-semibold underline"
            >
              Retry
            </button>
          </div>
        ) : loading ? (
          <div className="p-10 text-center text-sm text-[#6B7280]">
            Loading leaderboard…
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <span className="mx-auto grid h-11 w-11 place-items-center rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]">
              <Trophy className="h-5 w-5" />
            </span>
            <p className="mt-3 text-sm font-semibold text-[#111827]">
              {searchQuery.trim()
                ? "No players match your search"
                : isPublicMode
                  ? "No active play time recorded this week yet"
                  : "No players in this view"}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Clean Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-white text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    <th className="w-16 px-4 py-3 text-center">#</th>
                    <th className="px-4 py-3">Player</th>
                    {!isPublicMode && <th className="px-4 py-3">Table / Seat</th>}
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Call Time</th>
                    <th className="px-4 py-3 text-center">Sessions</th>
                    {!isPublicMode && (
                      <th className="px-4 py-3 text-right">Break</th>
                    )}
                    <th className="w-44 px-5 py-3 text-right">Play Time</th>
                    {!isPublicMode && <th className="w-10 pr-4" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {visibleRows.map((member) => {
                    const barPct =
                      member.liveSeconds > 0
                        ? Math.max(4, Math.round((member.liveSeconds / maxWeekSeconds) * 100))
                        : 0;
                    return (
                      <tr
                        key={member.memberId}
                        onClick={
                          isPublicMode
                            ? undefined
                            : () => setSelectedMember(member)
                        }
                        className={`transition ${rankRowBg(member.rank)} ${isPublicMode ? "" : "cursor-pointer"}`}
                      >
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`inline-grid h-7 w-7 place-items-center rounded-full text-xs font-bold tabular-nums ${rankBadgeClass(member.rank)}`}
                          >
                            {member.rank ?? "—"}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <ViewProfilePhotoButton
                              src={member.photoUrl}
                              name={member.name}
                              size="sm"
                              rounded="full"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-[#111827]">
                                {member.name}
                              </p>
                              {!publicDisplay && (
                                <p className="font-mono text-[11px] text-[#6B7280]">
                                  {member.playerId}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        {!isPublicMode && (
                          <td className="px-4 py-3 text-xs text-[#4B5563]">
                            {member.tableLabel ? (
                              <span className="inline-flex items-center gap-1.5">
                                <Armchair className="h-3.5 w-3.5 text-[#C9687A]" />
                                <span className="font-medium text-[#111827]">
                                  {member.tableLabel}
                                </span>
                                {member.seats.length > 0 && (
                                  <span className="font-mono text-[11px] text-[#6B7280]">
                                    {member.seats.join(", ")}
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="text-[#9CA3AF]">—</span>
                            )}
                          </td>
                        )}
                        <td className="px-4 py-3">
                          <StatusPill status={member.displayStatus} />
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {member.plannedMinutes && member.plannedMinutes > 0 && member.hasActiveSession ? (
                            <div>
                              <span className="font-mono font-bold text-[#111827]">
                                {formatCallTime(member.plannedMinutes)}
                              </span>
                              {member.remainingSeconds !== null && (
                                <p
                                  className={`font-mono text-[10px] font-bold tabular-nums ${
                                    member.isTimeUp
                                      ? "text-red-700"
                                      : member.displayStatus === "ON_BREAK"
                                        ? "text-amber-700"
                                        : "text-emerald-700"
                                  }`}
                                >
                                  {member.isTimeUp
                                    ? "DONE · PAUSED"
                                    : `${duration(member.remainingSeconds)} left`}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-[#9CA3AF]">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center font-mono text-xs font-semibold tabular-nums text-[#374151]">
                          {member.sessionsCount}
                        </td>
                        {!isPublicMode && (
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-[#6B7280]">
                            {member.breakSecondsInWeek > 0
                              ? duration(member.breakSecondsInWeek)
                              : "—"}
                          </td>
                        )}
                        <td className="px-5 py-3 text-right">
                          <p
                            className={`font-mono text-sm font-extrabold tabular-nums ${rankTimerColor(member.rank)}`}
                          >
                            {duration(member.liveSeconds)}
                          </p>
                          {member.remainingSeconds !== null && (
                            <p
                              className={`font-mono text-[10px] font-bold tabular-nums ${
                                member.isTimeUp
                                  ? "animate-pulse text-red-700"
                                  : member.displayStatus === "ON_BREAK"
                                    ? "text-amber-700"
                                    : "text-[#6B7280]"
                              }`}
                            >
                              {member.isTimeUp
                                ? "CALL TIME DONE · PAUSED"
                                : `${member.displayStatus === "ON_BREAK" ? "Paused · " : ""}${duration(member.remainingSeconds)} left`}
                            </p>
                          )}
                          {barPct > 0 && (
                            <div className="ml-auto mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-[#E5E7EB]">
                              <div
                                style={{ width: `${barPct}%` }}
                                className={`h-full rounded-full ${rankBarColor(member.rank)}`}
                              />
                            </div>
                          )}
                        </td>
                        {!isPublicMode && (
                          <td className="pr-4 text-right text-[#9CA3AF]">
                            <ChevronRight className="inline h-4 w-4" />
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Clean List */}
            <div className="divide-y divide-[#E5E7EB] md:hidden">
              {visibleRows.map((member) => (
                <div
                  key={member.memberId}
                  onClick={
                    isPublicMode ? undefined : () => setSelectedMember(member)
                  }
                  className={`flex items-center gap-3 px-4 py-3 ${rankRowBg(member.rank)} ${isPublicMode ? "" : "cursor-pointer"}`}
                >
                  <span
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold tabular-nums ${rankBadgeClass(member.rank)}`}
                  >
                    {member.rank ?? "—"}
                  </span>
                  <ViewProfilePhotoButton
                    src={member.photoUrl}
                    name={member.name}
                    size="sm"
                    rounded="full"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[#111827]">
                      {member.name}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#6B7280]">
                      <span>{statusMeta(member.displayStatus).label}</span>
                      {!isPublicMode && member.tableLabel && (
                        <span>· {member.tableLabel}</span>
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <p
                      className={`font-mono text-sm font-extrabold tabular-nums ${rankTimerColor(member.rank)}`}
                    >
                      {duration(member.liveSeconds)}
                    </p>
                    {member.remainingSeconds !== null && (
                      <p
                        className={`font-mono text-[10px] font-bold tabular-nums ${
                          member.isTimeUp ? "text-red-700" : "text-[#6B7280]"
                        }`}
                      >
                        {member.isTimeUp
                          ? "TIME UP"
                          : `${duration(member.remainingSeconds)} left`}
                      </p>
                    )}
                    <p className="text-[10px] text-[#6B7280]">
                      {member.sessionsCount} sess
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {!isPublicMode && selectedMember && (
        <MemberProfileDialog
          key={`${selectedMember.memberId}-${selectedWeek}`}
          member={selectedMember}
          weekKey={selectedWeek}
          onClose={closeMemberProfile}
        />
      )}

      <ExtendCallTimeModal
        target={extendTarget}
        onClose={() => setExtendTarget(null)}
        onExtended={refreshSafely}
      />

      <ReleaseSeatModal
        target={quitTarget}
        onClose={() => setQuitTarget(null)}
        onReleased={refreshSafely}
      />
    </div>
  );
}

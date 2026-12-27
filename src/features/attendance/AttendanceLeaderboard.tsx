"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  CalendarDays,
  Clock3,
  Coffee,
  Mail,
  Phone,
  RefreshCw,
  Trophy,
  UserRound,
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

type AttendanceStatus = "PLAYING" | "ON_BREAK" | "CHECKED_OUT" | "NOT_CHECKED_IN";

type AttendanceMember = {
  memberId: string;
  name: string;
  photoUrl: string | null;
  tableLabel: string;
  seats: string[];
  status: AttendanceStatus;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  secondsToday: number;
};

type AttendanceResponse = {
  serverNow: string;
  members: AttendanceMember[];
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
  breaks: Array<{
    id: string;
    startedAt: string;
    endedAt: string | null;
    startedBy: string | null;
    endedBy: string | null;
  }>;
};

type MemberAttendanceResponse = {
  member: {
    id: string;
    fullName: string;
    email: string | null;
    phone: string | null;
    employeeId: string | null;
    profilePhotoUrl: string | null;
    kycStatus: string;
    createdAt: string;
  };
  serverNow: string;
  visits: AttendanceVisit[];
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

function dateTime(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(new Date(value));
}

function statusLabel(status: AttendanceStatus) {
  if (status === "PLAYING") return "Playing now";
  if (status === "ON_BREAK") return "On break";
  if (status === "NOT_CHECKED_IN") return "Not checked in";
  return "Checked out";
}

function statusClass(status: AttendanceStatus) {
  if (status === "PLAYING") return "border-emerald-200 bg-emerald-50 text-emerald-800";
  if (status === "ON_BREAK") return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-[#E8D5CF] bg-[#FFF8F0] text-[#806C6D]";
}

function MemberProfileDialog({
  member,
  onClose,
}: {
  member: AttendanceMember & { liveSeconds: number };
  onClose: () => void;
}) {
  const [profile, setProfile] = React.useState<MemberAttendanceResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [tick, setTick] = React.useState(0);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/reception/players/${member.memberId}/attendance`, {
        cache: "no-store",
      });
      const payload = (await response.json()) as MemberAttendanceResponse & { error?: string };
      if (!response.ok) throw new Error(payload.error || "Member details could not be loaded.");
      setProfile(payload);
      setTick(0);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Member details could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [member.memberId]);

  React.useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useRealtimeRefresh(["attendance.updated", "checkin.updated"], load);

  const currentStatus = profile?.visits[0]?.status ?? member.status;
  const isPlaying = currentStatus === "PLAYING";
  React.useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  const visits = profile?.visits ?? [];
  const totalPlayed = visits.reduce((total, visit, index) =>
    total + visit.playingSeconds + (index === 0 && visit.status === "PLAYING" ? tick : 0), 0);
  const todayPlayed = member.secondsToday + (currentStatus === "PLAYING" ? tick : 0);

  return (
    <Modal
      open
      onClose={onClose}
      title="Member Profile"
      description="Contact, current booking, and complete saved attendance history"
      size="lg"
    >
      {loading && !profile ? (
        <div className="rounded-2xl border border-[#E8D5CF] bg-[#FFF8F0] p-8 text-center text-sm text-[#806C6D]">
          Loading member profile…
        </div>
      ) : error && !profile ? (
        <div className="space-y-4 rounded-2xl border border-[#E8C6BE] bg-[#FFF4EF] p-5 text-sm text-[#92505B]">
          <p>{error}</p>
          <Button variant="outline" size="sm" onClick={() => void load()} leftIcon={<RefreshCw className="h-3.5 w-3.5" />}>
            Try again
          </Button>
        </div>
      ) : profile ? (
        <div className="space-y-4">
          {error && <p className="rounded-xl border border-[#E8C6BE] bg-[#FFF4EF] px-3 py-2 text-xs text-[#92505B]">Attendance is showing its last saved details. {error}</p>}

          <section className="rounded-2xl border border-[#D9C68B]/70 bg-gradient-to-br from-[#F4F0E1] via-[#FFFCF8] to-[#F5EBDD] p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-3">
              <ViewProfilePhotoButton
                src={profile.member.profilePhotoUrl || member.photoUrl}
                name={profile.member.fullName || member.name}
                size="xl"
                rounded="xl"
                className="border-2 border-white shadow-md"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#A98342]">GT Galaxy Member</p>
                <h3 className="mt-0.5 break-words text-xl font-bold text-[#254E3C]">{profile.member.fullName || member.name}</h3>
                <p className="mt-1 text-xs text-[#806C6D]">Member ID · {profile.member.employeeId || profile.member.id}</p>
              </div>
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold ${statusClass(currentStatus)}`}>
                {currentStatus === "PLAYING" ? <Activity className="h-3.5 w-3.5" /> : currentStatus === "ON_BREAK" ? <Coffee className="h-3.5 w-3.5" /> : <Clock3 className="h-3.5 w-3.5" />}
                {statusLabel(currentStatus)}
              </span>
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-white/80 bg-white/80 px-3 py-2.5">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#806C6D]"><Phone className="h-3.5 w-3.5 text-[#B76E79]" /> Mobile number</p>
                <p className="mt-1 break-all text-sm font-semibold text-[#49363A]">{profile.member.phone ? `+91 ${profile.member.phone}` : "Not provided"}</p>
              </div>
              <div className="rounded-xl border border-white/80 bg-white/80 px-3 py-2.5">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#806C6D]"><Mail className="h-3.5 w-3.5 text-[#B76E79]" /> Email address</p>
                <p className="mt-1 break-all text-sm font-semibold text-[#49363A]">{profile.member.email || "Not provided"}</p>
              </div>
              <div className="rounded-xl border border-white/80 bg-white/80 px-3 py-2.5">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#806C6D]"><UserRound className="h-3.5 w-3.5 text-[#B76E79]" /> Profile status</p>
                <p className="mt-1 text-sm font-semibold text-[#49363A]">{profile.member.kycStatus.replaceAll("_", " ")}</p>
              </div>
              <div className="rounded-xl border border-white/80 bg-white/80 px-3 py-2.5">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#806C6D]"><CalendarDays className="h-3.5 w-3.5 text-[#B76E79]" /> Member since</p>
                <p className="mt-1 text-sm font-semibold text-[#49363A]">{dateTime(profile.member.createdAt)}</p>
              </div>
            </div>
          </section>

          <section className="grid gap-2 sm:grid-cols-3" aria-label="Playing time summary">
            <div className="rounded-xl border border-[#D9C68B] bg-[#FFF8E7] p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-[#806C6D]">Today’s playing time</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#254E3C]">{duration(todayPlayed)}</p>
            </div>
            <div className="rounded-xl border border-[#D8E7D9] bg-[#F0F8F1] p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-[#806C6D]">All recorded playing time</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#254E3C]">{duration(totalPlayed)}</p>
            </div>
            <div className="rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-[#806C6D]">Recorded visits</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-[#92505B]">{visits.length}</p>
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-[#E8D5CF] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8D5CF] bg-[#FFF8F0] px-4 py-3">
              <div>
                <h3 className="text-sm font-bold text-[#49363A]">Attendance history</h3>
                <p className="mt-0.5 text-[11px] text-[#806C6D]">Exact check-in, break, checkout, and net playing times</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => void load()} isLoading={loading} leftIcon={<RefreshCw className="h-3.5 w-3.5" />}>
                Refresh
              </Button>
            </div>
            <div className="max-h-[42vh] space-y-3 overflow-y-auto p-3 sm:p-4">
              {visits.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#E8D5CF] bg-[#FFF8F0] p-5 text-center text-xs text-[#806C6D]">No door check-ins have been recorded for this member.</p>
              ) : visits.map((visit, index) => {
                const liveSeconds = visit.playingSeconds + (index === 0 && visit.status === "PLAYING" ? tick : 0);
                return (
                  <article key={visit.id} className="rounded-xl border border-[#E8D5CF] bg-[#FFFCF8] p-3 sm:p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="break-words text-sm font-bold text-[#254E3C]">{visit.table}{visit.seats.length ? ` · ${visit.seats.join(", ")}` : ""}</p>
                        <p className="mt-1 text-[11px] text-[#806C6D]">Visit {visits.length - index} · {dateTime(visit.checkedInAt)}</p>
                      </div>
                      <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold ${statusClass(visit.status)}`}>{statusLabel(visit.status)}</span>
                    </div>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <div className="rounded-lg bg-[#F5EBDD]/55 px-3 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[#806C6D]">Checked in</p>
                        <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#49363A]">{clockTime(visit.checkedInAt)}</p>
                        {visit.checkedInBy && <p className="mt-0.5 text-[10px] text-[#806C6D]">Recorded by {visit.checkedInBy}</p>}
                      </div>
                      <div className="rounded-lg bg-[#F5EBDD]/55 px-3 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[#806C6D]">Checked out</p>
                        <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#49363A]">{visit.checkedOutAt ? clockTime(visit.checkedOutAt) : "Still checked in"}</p>
                        {visit.checkedOutBy && <p className="mt-0.5 text-[10px] text-[#806C6D]">Recorded by {visit.checkedOutBy}</p>}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D8E7D9] bg-[#F0F8F1] px-3 py-2">
                      <span className="text-xs font-semibold text-[#254E3C]">Net playing time</span>
                      <span className="font-mono text-sm font-bold tabular-nums text-[#254E3C]">{duration(liveSeconds)}</span>
                    </div>
                    {visit.breaks.length > 0 && (
                      <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
                        <p className="flex items-center gap-1.5 text-xs font-bold text-amber-900"><Coffee className="h-3.5 w-3.5" /> Breaks ({visit.breaks.length})</p>
                        <div className="mt-2 space-y-1.5">
                          {visit.breaks.map((pause, pauseIndex) => (
                            <p key={pause.id} className="text-[11px] text-amber-950/80">
                              Break {pauseIndex + 1}: <span className="font-mono tabular-nums">{clockTime(pause.startedAt)} – {pause.endedAt ? clockTime(pause.endedAt) : "In progress"}</span>
                              {pause.startedBy ? ` · started by ${pause.startedBy}` : ""}{pause.endedBy ? ` · ended by ${pause.endedBy}` : ""}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] px-3 py-2.5">
            <p className="text-[10px] text-[#806C6D]">Times are shown in India Standard Time. Playing time pauses during recorded breaks.</p>
            <Link href={`/players/${profile.member.id}`} className="inline-flex items-center gap-1.5 rounded-lg bg-[#254E3C] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#1D4031] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A98342]">
              Open full profile <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

export function AttendanceLeaderboard() {
  const [members, setMembers] = React.useState<AttendanceMember[]>([]);
  const [serverNow, setServerNow] = React.useState("");
  const [tick, setTick] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [selectedMember, setSelectedMember] = React.useState<(AttendanceMember & { liveSeconds: number }) | null>(null);
  const closeMemberProfile = React.useCallback(() => setSelectedMember(null), []);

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
      liveSeconds: member.secondsToday + (member.status === "PLAYING" ? tick : 0),
    }))
    .sort((a, b) => b.liveSeconds - a.liveSeconds || a.name.localeCompare(b.name));

  return (
    <>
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
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#D9A0A8] bg-white px-3 text-xs font-semibold text-[#92505B] transition hover:bg-[#FFF4EF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B76E79]/45"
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
                <li key={member.memberId}>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedMember(member)}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelectedMember(member);
                      }
                    }}
                    aria-label={`View full profile and attendance history for ${member.name}`}
                    className="group grid w-full grid-cols-[auto_auto_1fr_auto] items-center gap-2.5 rounded-xl border border-[#E8D5CF] bg-white px-3 py-2.5 text-left transition duration-150 hover:border-[#B76E79]/55 hover:bg-gradient-to-r hover:from-[#FFFCF8] hover:to-[#F4F0E1]/70 hover:shadow-[0_5px_16px_-10px_rgba(37,78,60,0.42)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B76E79]/45 sm:gap-3 sm:px-4"
                  >
                    <span className={`grid h-8 w-8 place-items-center rounded-full text-xs font-bold ${index === 0 ? "bg-[#D9C68B] text-[#49363A] shadow-sm ring-2 ring-[#D9C68B]/30" : "bg-[#F5EBDD] text-[#806C6D]"}`}>
                      {index + 1}
                    </span>
                    <ViewProfilePhotoButton src={member.photoUrl} name={member.name} size="md" rounded="full" className="transition group-hover:ring-2 group-hover:ring-[#D9C68B]" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#254E3C] group-hover:text-[#92505B]">{member.name}</p>
                      <p className="mt-0.5 truncate text-[11px] text-[#806C6D]">
                        {member.tableLabel}{member.seats.length ? ` · ${member.seats.join(", ")}` : ""}
                        {member.checkedInAt ? ` · In ${clockTime(member.checkedInAt)}` : ""}
                        {member.checkedOutAt ? ` · Out ${clockTime(member.checkedOutAt)}` : ""}
                      </p>
                      <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-[#92505B] opacity-80 transition group-hover:opacity-100">
                        View full profile <ArrowUpRight className="h-3 w-3" />
                      </span>
                    </div>
                    <div className="min-w-[86px] rounded-lg border border-[#D9C68B]/65 bg-[#FFF8E7] px-2.5 py-1.5 text-right shadow-[inset_0_1px_0_rgba(255,255,255,.85)]">
                      <p className="font-mono text-sm font-extrabold tabular-nums text-[#254E3C]">{duration(member.liveSeconds)}</p>
                      <p className="mt-0.5 inline-flex items-center justify-end gap-1 text-[10px] font-bold text-[#806C6D]">
                        {member.status === "PLAYING" ? <Activity className="h-3 w-3 text-emerald-700" /> : member.status === "ON_BREAK" ? <Coffee className="h-3 w-3 text-amber-700" /> : <Clock3 className="h-3 w-3" />}
                        {member.status === "PLAYING" ? "Playing" : member.status === "ON_BREAK" ? "On break" : "Checked out"}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <p className="mt-3 text-[10px] text-[#A18B8C]">Timer runs locally between saved attendance changes. This screen syncs on changes and every 30 seconds.</p>
        </CardContent>
        <span className="sr-only" aria-live="off">{tick}</span>
      </Card>
      {selectedMember && (
        <MemberProfileDialog
          key={selectedMember.memberId}
          member={selectedMember}
          onClose={closeMemberProfile}
        />
      )}
    </>
  );
}

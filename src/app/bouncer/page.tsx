"use client";

import * as React from "react";
import Image from "next/image";
import {
  Armchair,
  CheckCircle2,
  Clock3,
  DoorOpen,
  Mail,
  Phone,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { Button, Input, StatusBadge } from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useAuthStore } from "@/store";

type EntryStatus = "WAITING_CHECK_IN" | "INSIDE" | "CHECKED_OUT" | "NO_BOOKING";
type FilterTab = "ALL_ACTIVE" | "WAITING_CHECK_IN" | "INSIDE" | "CHECKED_OUT" | "ALL";

interface BouncerSummary {
  waitingEntry: number;
  insideNow: number;
  checkedOutToday: number;
  approvedMembers: number;
  totalMembers: number;
}

interface BouncerEntryRow {
  userId: string;
  playerCode: string;
  fullName: string;
  phone: string;
  email: string;
  profilePhotoUrl: string | null;
  kycStatus: "APPROVED" | "PENDING_REVIEW" | "KYC_REQUIRED" | "REJECTED";
  entryStatus: EntryStatus;
  checkedOutToday: boolean;
  totalVisits: number;
  registeredAt: string;
  bookingId: string | null;
  bookingCode: string | null;
  zone: "VIP" | "NORMAL" | null;
  tableName: string | null;
  chairs: string[];
  bookedAt: string | null;
  checkedInAt: string | null;
  seatInAt: string | null;
  checkedOutAt: string | null;
}

interface BouncerPlayerDetail {
  userId: string;
  playerCode: string;
  fullName: string;
  phone: string;
  email: string;
  profilePhotoUrl: string | null;
  kycStatus: "APPROVED" | "PENDING_REVIEW" | "KYC_REQUIRED" | "REJECTED";
  kycSubmittedAt: string | null;
  kycReviewedAt: string | null;
  registeredAt: string;
  visits: Array<{
    id: string;
    bookingCode: string;
    zone: "VIP" | "NORMAL";
    tableName: string;
    chairs: string[];
    status: "WAITING_CHECK_IN" | "INSIDE" | "CHECKED_OUT";
    bookedAt: string;
    checkedInAt: string | null;
    seatInAt: string | null;
    checkedOutAt: string | null;
  }>;
}

const EMPTY_SUMMARY: BouncerSummary = {
  waitingEntry: 0,
  insideNow: 0,
  checkedOutToday: 0,
  approvedMembers: 0,
  totalMembers: 0,
};

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") || "P"
  );
}

function formatIst(iso: string | null | undefined): string {
  if (!iso) return "—";
  return `${new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso))} IST`;
}

function kycMeta(status: BouncerEntryRow["kycStatus"]) {
  if (status === "APPROVED") {
    return { label: "KYC Verified", variant: "success" as const, icon: ShieldCheck };
  }
  if (status === "PENDING_REVIEW") {
    return { label: "KYC Pending", variant: "warning" as const, icon: ShieldAlert };
  }
  if (status === "REJECTED") {
    return { label: "KYC Rejected", variant: "danger" as const, icon: ShieldAlert };
  }
  return { label: "ID Required", variant: "neutral" as const, icon: ShieldAlert };
}

function entryMeta(status: EntryStatus) {
  if (status === "WAITING_CHECK_IN") {
    return { label: "Waiting Entry", variant: "warning" as const };
  }
  if (status === "INSIDE") {
    return { label: "Inside Now", variant: "success" as const };
  }
  if (status === "CHECKED_OUT") {
    return { label: "Checked Out", variant: "neutral" as const };
  }
  return { label: "No Seat Booked", variant: "info" as const };
}

export default function BouncerGatePage() {
  const user = useAuthStore((s) => s.user);
  const [summary, setSummary] = React.useState<BouncerSummary>(EMPTY_SUMMARY);
  const [entries, setEntries] = React.useState<BouncerEntryRow[]>([]);
  const [search, setSearch] = React.useState("");
  const [tab, setTab] = React.useState<FilterTab>("ALL_ACTIVE");
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  const [selectedProfile, setSelectedProfile] =
    React.useState<BouncerPlayerDetail | null>(null);
  const [profileLoading, setProfileLoading] = React.useState(false);
  const [profileOpen, setProfileOpen] = React.useState(false);

  const loadData = React.useCallback(async () => {
    try {
      const qs = search.trim()
        ? `?search=${encodeURIComponent(search.trim())}`
        : "";
      const res = await fetch(`/api/bouncer/entries${qs}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        summary?: BouncerSummary;
        entries?: BouncerEntryRow[];
      };
      if (data.summary) setSummary(data.summary);
      setEntries(data.entries ?? []);
    } catch {
      // Transient fetch error retried on next live event
    }
  }, [search]);

  React.useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void loadData().finally(() => {
        if (active) setLoading(false);
      });
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadData]);

  useRealtimeRefresh(
    ["booking.updated", "checkin.updated", "member.created", "players.updated"],
    loadData
  );

  const openProfile = async (userId: string) => {
    setProfileOpen(true);
    setProfileLoading(true);
    setSelectedProfile(null);
    try {
      const res = await fetch(`/api/bouncer/players/${userId}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { player?: BouncerPlayerDetail };
      setSelectedProfile(data.player ?? null);
    } finally {
      setProfileLoading(false);
    }
  };

  const visibleEntries = React.useMemo(() => {
    return entries.filter((row) => {
      if (tab === "ALL") return true;
      if (tab === "ALL_ACTIVE") {
        return row.entryStatus === "WAITING_CHECK_IN" || row.entryStatus === "INSIDE";
      }
      return row.entryStatus === tab;
    });
  }, [entries, tab]);

  if (
    user &&
    user.role !== "BOUNCER" &&
    user.role !== "SUPER_ADMIN" &&
    user.role !== "RECEPTIONIST"
  ) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-8 text-center text-sm font-semibold text-[#111827]">
        Bouncer, Reception, or Super Admin access required.
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1520px] space-y-4 pb-8">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F0B8C2] bg-white px-5 py-3.5 shadow-[0_6px_18px_-12px_rgba(15,23,42,0.12)]">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#C9687A] text-white">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[#111827]">
              Door Gate · Player Profiles
            </h1>
            <p className="text-xs text-[#6B7280]">
              Verify entering guests by face photo, Player ID, KYC status, table &amp; seat.
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          isLoading={refreshing}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          onClick={() => {
            setRefreshing(true);
            void loadData().finally(() => setRefreshing(false));
          }}
        >
          Sync Gate
        </Button>
      </div>

      {/* 4 Gate KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-900">
              Waiting Entry
            </p>
            <Clock3 className="h-4 w-4 text-amber-700" />
          </div>
          <p className="mt-1 font-mono text-2xl font-black text-amber-950 tabular-nums">
            {summary.waitingEntry}
          </p>
          <p className="text-[11px] text-amber-800">Booked &amp; arriving at door</p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-900">
              Inside Now
            </p>
            <DoorOpen className="h-4 w-4 text-emerald-700" />
          </div>
          <p className="mt-1 font-mono text-2xl font-black text-emerald-950 tabular-nums">
            {summary.insideNow}
          </p>
          <p className="text-[11px] text-emerald-800">Checked in on floor</p>
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
              Checked Out Today
            </p>
            <CheckCircle2 className="h-4 w-4 text-[#6B7280]" />
          </div>
          <p className="mt-1 font-mono text-2xl font-black text-[#111827] tabular-nums">
            {summary.checkedOutToday}
          </p>
          <p className="text-[11px] text-[#4B5563]">Exited today</p>
        </div>

        <div className="rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4]/70 p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#A84D5F]">
              KYC Verified
            </p>
            <Users className="h-4 w-4 text-[#C9687A]" />
          </div>
          <p className="mt-1 font-mono text-2xl font-black text-[#111827] tabular-nums">
            {summary.approvedMembers}
          </p>
          <p className="text-[11px] text-[#4B5563]">
            of {summary.totalMembers} total players
          </p>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E5E7EB] bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
          placeholder="Search guest name, PK-ID, phone, table, seat, or booking ID..."
          containerClassName="w-full sm:max-w-md"
        />
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              {
                id: "ALL_ACTIVE",
                label: `Entering & Inside (${summary.waitingEntry + summary.insideNow})`,
              },
              { id: "WAITING_CHECK_IN", label: `Waiting (${summary.waitingEntry})` },
              { id: "INSIDE", label: `Inside (${summary.insideNow})` },
              { id: "CHECKED_OUT", label: `Checked Out` },
              { id: "ALL", label: `All Players (${summary.totalMembers})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                tab === item.id
                  ? "border-[#C9687A] bg-[#C9687A] text-white"
                  : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563] hover:border-[#C9687A]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Big Face-Photo Player Profile Cards */}
      {loading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-44 animate-pulse rounded-2xl bg-[#FDF2F4]" />
          ))}
        </div>
      ) : visibleEntries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E5E7EB] bg-white px-6 py-12 text-center text-sm text-[#6B7280]">
          No player profiles match this filter right now.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visibleEntries.map((row) => {
            const kyc = kycMeta(row.kycStatus);
            const entry = entryMeta(row.entryStatus);
            return (
              <button
                key={row.userId}
                type="button"
                onClick={() => void openProfile(row.userId)}
                className="flex flex-col gap-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 text-left shadow-[0_6px_18px_-12px_rgba(15,23,42,0.12)] transition hover:-translate-y-0.5 hover:border-[#C9687A] cursor-pointer"
              >
                <div className="flex items-start gap-3.5">
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#F0B8C2] bg-[#C9687A] text-white">
                    {row.profilePhotoUrl ? (
                      <Image
                        src={row.profilePhotoUrl}
                        alt={row.fullName}
                        width={64}
                        height={64}
                        unoptimized
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="grid h-full w-full place-items-center text-base font-bold">
                        {initials(row.fullName)}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="truncate text-sm font-bold text-[#111827]">
                      {row.fullName}
                    </p>
                    <p className="font-mono text-[11px] font-bold text-[#A84D5F]">
                      {row.playerCode}
                    </p>
                    <p className="truncate font-mono text-[11px] text-[#4B5563]">
                      {row.phone ? `+91 ${row.phone}` : row.email || "—"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusBadge label={entry.label} variant={entry.variant} />
                  <StatusBadge label={kyc.label} variant={kyc.variant} />
                </div>

                <div className="mt-auto rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 text-[11px]">
                  <p className="flex items-center gap-1.5 font-semibold text-[#111827]">
                    <Armchair className="h-3.5 w-3.5 shrink-0 text-[#C9687A]" />
                    <span className="truncate">
                      {row.tableName
                        ? `${row.tableName}${row.chairs.length ? ` · ${row.chairs.join(", ")}` : ""}`
                        : "No table assigned"}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[10px] text-[#6B7280]">
                    {row.entryStatus === "INSIDE"
                      ? `Entered: ${formatIst(row.checkedInAt)}`
                      : row.entryStatus === "WAITING_CHECK_IN"
                        ? `Booked: ${formatIst(row.bookedAt)}`
                        : row.entryStatus === "CHECKED_OUT"
                          ? `Exited: ${formatIst(row.checkedOutAt)}`
                          : `Registered: ${formatIst(row.registeredAt)}`}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Full Door Security Profile Modal */}
      {profileOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Player door security profile"
        >
          <div
            className="fixed inset-0 bg-[#111827]/55 backdrop-blur-[2px]"
            onClick={() => setProfileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between border-b border-[#E5E7EB] bg-[#FDF2F4]/80 px-5 py-3.5 backdrop-blur-xs">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4.5 w-4.5 text-[#A84D5F]" />
                <h2 className="text-sm font-bold text-[#111827]">
                  Player Entry Profile
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close profile"
                onClick={() => setProfileOpen(false)}
                className="rounded-lg p-1.5 text-[#6B7280] hover:bg-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {profileLoading || !selectedProfile ? (
              <div className="p-8 text-center text-xs text-[#6B7280]">
                {profileLoading ? "Loading player profile..." : "Profile unavailable."}
              </div>
            ) : (
              <div className="space-y-4 p-5">
                <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
                  <div className="relative h-32 w-32 shrink-0 overflow-hidden rounded-2xl border-2 border-[#F0B8C2] bg-[#C9687A] text-white shadow-sm">
                    {selectedProfile.profilePhotoUrl ? (
                      <Image
                        src={selectedProfile.profilePhotoUrl}
                        alt={selectedProfile.fullName}
                        width={128}
                        height={128}
                        unoptimized
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="grid h-full w-full place-items-center text-3xl font-bold">
                        {initials(selectedProfile.fullName)}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-2 text-center sm:text-left">
                    <div>
                      <h3 className="text-xl font-bold text-[#111827]">
                        {selectedProfile.fullName}
                      </h3>
                      <p className="font-mono text-xs font-bold text-[#A84D5F]">
                        {selectedProfile.playerCode}
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-1.5 sm:justify-start">
                      <StatusBadge
                        label={kycMeta(selectedProfile.kycStatus).label}
                        variant={kycMeta(selectedProfile.kycStatus).variant}
                      />
                    </div>
                    <div className="space-y-1 text-xs text-[#4B5563]">
                      <p className="inline-flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 text-[#C9687A]" />
                        {selectedProfile.phone ? `+91 ${selectedProfile.phone}` : "—"}
                      </p>
                      <br />
                      <p className="inline-flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5 text-[#C9687A]" />
                        {selectedProfile.email || "—"}
                      </p>
                    </div>
                    <p className="text-[10px] text-[#6B7280]">
                      Registered: {formatIst(selectedProfile.registeredAt)}
                      {selectedProfile.kycReviewedAt
                        ? ` · KYC Approved: ${formatIst(selectedProfile.kycReviewedAt)}`
                        : ""}
                    </p>
                  </div>
                </div>

                <div className="border-t border-[#E5E7EB] pt-4">
                  <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#A84D5F]">
                    Entry &amp; Exit History ({selectedProfile.visits.length})
                  </h4>
                  {selectedProfile.visits.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] px-4 py-5 text-center text-xs text-[#6B7280]">
                      No seat bookings or club entries recorded yet.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {selectedProfile.visits.map((v) => {
                        const meta = entryMeta(v.status);
                        return (
                          <li
                            key={v.id}
                            className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-[#111827]">
                                {v.tableName} ({v.chairs.join(", ") || "—"}) ·{" "}
                                <span className="font-mono text-[#A84D5F]">
                                  {v.bookingCode}
                                </span>
                              </span>
                              <StatusBadge label={meta.label} variant={meta.variant} />
                            </div>
                            <div className="mt-1.5 grid grid-cols-1 gap-1 text-[10px] text-[#4B5563] sm:grid-cols-2">
                              <p>Booked: {formatIst(v.bookedAt)}</p>
                              <p>Check-In: {formatIst(v.checkedInAt)}</p>
                              <p>Seat-In: {formatIst(v.seatInAt)}</p>
                              <p>Check-Out: {formatIst(v.checkedOutAt)}</p>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

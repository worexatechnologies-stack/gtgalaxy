"use client";

import * as React from "react";
import Image from "next/image";
import { gsap } from "gsap";
import {
  Check,
  CheckCircle2,
  Clock3,
  Coffee,
  Coins,
  Download,
  Eye,
  FileText,
  History,
  LogOut,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Spade,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  LoadingState,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import {
  AttendanceLeaderboard,
  MemberProfileDialog,
} from "@/features/attendance/AttendanceLeaderboard";
import {
  TokenAllocationModal,
  type AllocationBookingContext,
} from "@/features/tokens/TokenAllocationModal";
import type { TokenAllocationSummary } from "@/features/tokens/types";
import { useAuthStore } from "@/store";
import { ORDER_STATUS_LABELS, type OrderItem } from "@/features/orders/types";
import {
  BookedSeatMap,
  formatChairReadable,
} from "@/features/tables/BookedSeatMap";
import type { FloorTable } from "@/features/tables/Poker3DSeatSelector";

type FoodOrderPreview = {
  id: string;
  status: "NEW" | "PREPARING" | "SERVED" | "COMPLETED";
  total: number;
  note: string | null;
  createdAt: string;
  items: OrderItem[];
};

type WaitlistEntry = {
  id: string;
  tableId: string;
  tableLabel: string;
  zone: "VIP" | "NORMAL";
  queuePosition: number;
  totalWaiting: number;
  memberId: string;
  memberName: string;
  memberPhone: string;
  profilePhotoUrl: string | null;
  playerId: string;
  createdAt: string;
};

type GuestDocument = {
  field: string;
  label: string;
  fileName: string;
  mimeType: string;
  size: number;
  url: string;
};

type ReceptionBooking = {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  email: string;
  kycStatus: string;
  panNumber?: string;
  address?: string;
  documents?: GuestDocument[];
  profilePhotoUrl: string | null;
  zone: "VIP" | "NORMAL";
  tableId: string;
  tableNumber: string;
  tableName: string;
  game: string;
  stakes: string;
  tableLabel: string;
  chairs: string[];
  bookingStatus: "PENDING_REVIEW" | "APPROVED";
  requestedAt: string;
  reviewedAt: string | null;
  checkedInAt: string | null;
  checkedInByName: string | null;
  checkedOutAt?: string | null;
  checkedOutByName?: string | null;
  priorWeekPlayingSeconds?: number;
  weekStartsAt?: string;
  checkInStatus: "PENDING" | "CHECKED_IN" | "ON_BREAK" | "CHECKED_OUT";
  breaks?: Array<{ id: string; startedAt: string; endedAt: string | null }>;
  foodOrders: FoodOrderPreview[];
};

type AuditLogEntry = {
  id: string;
  action: string;
  actorName: string;
  details: string | null;
  createdAt: string;
};

type ReceptionStats = {
  totalBookings: number;
  pendingCheckIn: number;
  checkedIn: number;
  checkedOut?: number;
  awaitingTableApproval: number;
  withFoodOrders: number;
};

type StatusFilter =
  | "ALL"
  | "PENDING_CHECKIN"
  | "CHECKED_IN"
  | "WITH_FOOD"
  | "CHECKED_OUT";

function getInitials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "M"
  );
}

function formatDuration(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  return [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

function elapsedPlaySeconds(
  booking: ReceptionBooking,
  now: number,
  clipStartIso?: string
) {
  if (!booking.checkedInAt || now <= 0) return 0;
  const rawStart = new Date(booking.checkedInAt).getTime();
  const clipStart = clipStartIso ? new Date(clipStartIso).getTime() : 0;
  const start = Math.max(rawStart, clipStart);
  const end = booking.checkedOutAt ? new Date(booking.checkedOutAt).getTime() : now;
  if (end <= start) return 0;
  const elapsed = end - start;
  const pauseMs = (booking.breaks ?? []).reduce((sum, pause) => {
    const pauseStart = new Date(pause.startedAt).getTime();
    const pauseEnd = pause.endedAt ? new Date(pause.endedAt).getTime() : end;
    return sum + Math.max(0, Math.min(end, pauseEnd) - Math.max(start, pauseStart));
  }, 0);
  return Math.floor(Math.max(0, elapsed - pauseMs) / 1000);
}

function formatClubTime(value: string | null | undefined) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(value));
}

function BookingPlayTimer({ booking }: { booking: ReceptionBooking }) {
  const [now, setNow] = React.useState(0);
  React.useEffect(() => {
    const immediate = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(timer);
    };
  }, []);
  const priorSeconds = booking.priorWeekPlayingSeconds ?? 0;
  const currentSessionSeconds = elapsedPlaySeconds(
    booking,
    now,
    booking.weekStartsAt
  );
  const totalSeconds = priorSeconds + currentSessionSeconds;
  return (
    <div className="text-right">
      <span className="font-mono font-bold tabular-nums text-[#A84D5F]">
        {formatDuration(totalSeconds)}
      </span>
      {priorSeconds > 0 && (
        <p className="font-mono text-[10px] tabular-nums text-[#4B5563]">
          This seat: {formatDuration(currentSessionSeconds)}
        </p>
      )}
    </div>
  );
}

export function ReceptionDashboardView() {
  const user = useAuthStore((state) => state.user);
  const hydrated = useAuthStore((state) => state.hasHydrated);

  const isReceptionist = user?.role === "RECEPTIONIST";
  const isSuperAdmin = user?.role === "SUPER_ADMIN";
  const canView = isReceptionist || isSuperAdmin;

  const [bookings, setBookings] = React.useState<ReceptionBooking[]>([]);
  const [waitlist, setWaitlist] = React.useState<WaitlistEntry[]>([]);
  const [auditLogs, setAuditLogs] = React.useState<AuditLogEntry[]>([]);
  const [stats, setStats] = React.useState<ReceptionStats>({
    totalBookings: 0,
    pendingCheckIn: 0,
    checkedIn: 0,
    awaitingTableApproval: 0,
    withFoodOrders: 0,
  });
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [actingId, setActingId] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [filter, setFilter] = React.useState<StatusFilter>("ALL");
  const [zoomBooking, setZoomBooking] = React.useState<ReceptionBooking | null>(
    null
  );
  const [checkOutTarget, setCheckOutTarget] =
    React.useState<ReceptionBooking | null>(null);
  const [docPreview, setDocPreview] = React.useState<{
    guestName: string;
    doc: GuestDocument;
  } | null>(null);
  const [seatPreview, setSeatPreview] = React.useState<ReceptionBooking | null>(
    null
  );
  const [historyMember, setHistoryMember] = React.useState<ReceptionBooking | null>(
    null
  );
  const [floorTables, setFloorTables] = React.useState<FloorTable[]>([]);
  const [tokenAllocations, setTokenAllocations] = React.useState<
    Record<string, TokenAllocationSummary>
  >({});
  const [tokenModalBooking, setTokenModalBooking] =
    React.useState<AllocationBookingContext | null>(null);
  const cardsGridRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const grid = cardsGridRef.current;
    if (!grid) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const cards = grid.querySelectorAll(".reception-guest-card");
    if (!cards.length) return;
    const tween = gsap.fromTo(
      cards,
      { opacity: 0, y: 14 },
      {
        opacity: 1,
        y: 0,
        duration: 0.38,
        stagger: 0.055,
        ease: "power2.out",
        clearProps: "transform,opacity",
      }
    );
    return () => {
      tween.kill();
    };
  }, [filter]);

  const loadFloorTables = React.useCallback(async () => {
    try {
      const response = await fetch("/api/bookings/floor-plan", {
        cache: "no-store",
      });
      if (!response.ok) return;
      const result = (await response.json()) as {
        vipTables?: FloorTable[];
        normalTables?: FloorTable[];
      };
      setFloorTables([
        ...(result.vipTables ?? []),
        ...(result.normalTables ?? []),
      ]);
    } catch {
      // Seat map gracefully falls back to 7-chair diagram
    }
  }, []);

  const loadBookings = React.useCallback(async () => {
    const response = await fetch("/api/reception/bookings", {
      cache: "no-store",
    });
    const result = (await response.json()) as {
      bookings?: ReceptionBooking[];
      auditLogs?: AuditLogEntry[];
      stats?: ReceptionStats;
      error?: string;
    };
    if (!response.ok) {
      throw new Error(result.error || "Could not load reception bookings.");
    }
    setBookings(result.bookings ?? []);
    setAuditLogs(result.auditLogs ?? []);
    if (result.stats) setStats(result.stats);
  }, []);

  const loadWaitlist = React.useCallback(async () => {
    try {
      const response = await fetch("/api/bookings/waitlist", {
        cache: "no-store",
      });
      if (!response.ok) return;
      const result = (await response.json()) as { entries?: WaitlistEntry[] };
      setWaitlist(result.entries ?? []);
    } catch {
      // Non-blocking waitlist fetch
    }
  }, []);

  const loadTokenAllocations = React.useCallback(async () => {
    try {
      const response = await fetch("/api/tokens/reception", {
        cache: "no-store",
      });
      if (!response.ok) return;
      const result = (await response.json()) as {
        byBookingId?: Record<string, TokenAllocationSummary>;
      };
      setTokenAllocations(result.byBookingId ?? {});
    } catch {
      // Non-blocking token status fetch
    }
  }, []);

  const refreshAll = React.useCallback(async () => {
    await Promise.all([
      loadBookings(),
      loadFloorTables(),
      loadWaitlist(),
      loadTokenAllocations(),
    ]);
  }, [loadBookings, loadFloorTables, loadWaitlist, loadTokenAllocations]);

  useRealtimeRefresh(
    [
      "seat.updated",
      "booking.updated",
      "waitlist.updated",
      "checkin.updated",
      "tokens.updated",
      "profile.photo.updated",
      "table.requests.updated",
      "orders.updated",
    ],
    refreshAll
  );

  React.useEffect(() => {
    if (!hydrated || !canView) return;
    let active = true;
    void Promise.resolve()
      .then(refreshAll)
      .catch((error: unknown) => {
        console.error("Failed to load reception dashboard.", error);
        if (active) toast.error("Could not load guest bookings.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const timer = window.setInterval(() => {
      void loadBookings().catch(() => undefined);
    }, 15_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [canView, hydrated, loadBookings, refreshAll]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAll();
      toast.success("Reception bookings refreshed.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not refresh bookings."
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleCheckIn = async (booking: ReceptionBooking) => {
    if (!isReceptionist) return;
    setActingId(booking.id);
    try {
      const response = await fetch(
        `/api/reception/bookings/${booking.id}/check-in`,
        { method: "POST" }
      );
      const result = (await response.json()) as {
        checkedInAt?: string;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(result.error || "Check-in failed.");
      }
      await Promise.all([loadBookings(), loadTokenAllocations()]);
      toast.success(`${booking.fullName} marked as Checked-In.`);
      // Automatically open mandatory token allocation popup immediately after successful check-in
      if (!tokenAllocations[booking.id]) {
        setTokenModalBooking({
          bookingId: booking.id,
          playerName: booking.fullName,
          tableLabel: booking.tableName,
          zone: booking.zone,
          chairs: booking.chairs,
          checkedInAt: result.checkedInAt || new Date().toISOString(),
        });
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not check in guest."
      );
      await loadBookings().catch(() => undefined);
    } finally {
      setActingId("");
    }
  };

  const handleCheckOut = async (booking: ReceptionBooking) => {
    if (!isReceptionist) return;
    setActingId(booking.id);
    try {
      const response = await fetch(
        `/api/reception/bookings/${booking.id}/check-out`,
        { method: "POST" }
      );
      const result = (await response.json()) as {
        checkedOutAt?: string;
        releasedChairs?: string[];
        promotedWaitlist?: Array<{
          memberName: string;
          chairLabel: string;
          tableLabel: string;
        }>;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(result.error || "Check-out failed.");
      }
      setCheckOutTarget(null);
      await Promise.all([loadBookings(), loadWaitlist()]);
      const released = result.releasedChairs?.length
        ? ` and released ${result.releasedChairs.join(", ")}`
        : "";
      const promoted = result.promotedWaitlist?.[0];
      if (promoted) {
        toast.success(
          `Checked out ${booking.fullName}. Queue #1 (${promoted.memberName}) automatically got ${promoted.chairLabel} on ${promoted.tableLabel}!`
        );
      } else {
        toast.success(`Checked out ${booking.fullName}${released}.`);
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not check out guest."
      );
      await loadBookings().catch(() => undefined);
    } finally {
      setActingId("");
    }
  };

  const handleBreakToggle = async (booking: ReceptionBooking, resume: boolean) => {
    if (!isReceptionist) return;
    setActingId(booking.id);
    try {
      const action = resume ? "end" : "start";
      const response = await fetch(
        `/api/reception/bookings/${booking.id}/break/${action}`,
        { method: "POST" }
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Attendance update failed.");
      await loadBookings();
      toast.success(resume ? `Play resumed for ${booking.fullName}.` : `Break started for ${booking.fullName}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update attendance.");
      await loadBookings().catch(() => undefined);
    } finally {
      setActingId("");
    }
  };

  const handleReviewBooking = async (
    booking: ReceptionBooking,
    status: "APPROVED" | "REJECTED"
  ) => {
    if (!isReceptionist) return;
    setActingId(booking.id);
    try {
      const response = await fetch(`/api/table-requests/${booking.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || "Could not update table booking.");
      }
      await loadBookings();
      toast.success(
        status === "APPROVED"
          ? `Approved Table ${booking.tableNumber} for ${booking.fullName}.`
          : `Declined request for ${booking.fullName}.`
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not update booking."
      );
    } finally {
      setActingId("");
    }
  };

  const checkedOutStats = React.useMemo(() => {
    const counts = new Map<string, number>();
    const latestByUser = new Map<string, ReceptionBooking>();
    const toTime = (b: ReceptionBooking) =>
      new Date(b.checkedOutAt ?? b.checkedInAt ?? b.requestedAt).getTime();

    for (const b of bookings) {
      if (b.checkInStatus !== "CHECKED_OUT") continue;
      counts.set(b.userId, (counts.get(b.userId) ?? 0) + 1);
      const prev = latestByUser.get(b.userId);
      if (!prev || toTime(b) > toTime(prev)) {
        latestByUser.set(b.userId, b);
      }
    }
    return {
      counts,
      uniqueCheckedOut: Array.from(latestByUser.values()),
    };
  }, [bookings]);

  const filteredBookings = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const source =
      filter === "CHECKED_OUT" ? checkedOutStats.uniqueCheckedOut : bookings;

    return source.filter((b) => {
      const matchesFilter =
        (filter === "ALL" && b.checkInStatus !== "CHECKED_OUT") ||
        (filter === "PENDING_CHECKIN" &&
          b.bookingStatus === "APPROVED" &&
          b.checkInStatus === "PENDING") ||
        (filter === "CHECKED_IN" && (b.checkInStatus === "CHECKED_IN" || b.checkInStatus === "ON_BREAK")) ||
        (filter === "WITH_FOOD" &&
          b.checkInStatus !== "CHECKED_OUT" &&
          b.foodOrders.length > 0) ||
        (filter === "CHECKED_OUT" && b.checkInStatus === "CHECKED_OUT");

      const matchesSearch =
        !q ||
        b.fullName.toLowerCase().includes(q) ||
        b.phone.toLowerCase().includes(q) ||
        b.email.toLowerCase().includes(q) ||
        (b.panNumber ?? "").toLowerCase().includes(q) ||
        b.tableNumber.toLowerCase().includes(q) ||
        b.tableName.toLowerCase().includes(q) ||
        b.zone.toLowerCase().includes(q) ||
        b.chairs.some((c) => c.toLowerCase().includes(q));

      return matchesFilter && matchesSearch;
    });
  }, [bookings, checkedOutStats.uniqueCheckedOut, filter, search]);

  if (!hydrated || !canView) return null;

  if (loading) {
    return (
      <LoadingState
        title="Loading Reception Check-In Dashboard"
        description="Fetching live bookings, profile photos, and pre-orders..."
      />
    );
  }

  return (
    <main className="mx-auto w-full max-w-[1440px] space-y-6 pb-8">
      {/* Luxury Rose Gold & Cream Reception Header */}
      <header className="relative isolate overflow-hidden rounded-2xl border border-[#F6D8DD] bg-gradient-to-br from-[#FFFCF8] via-[#F8FAFC] to-[#FDF2F4] px-5 py-6 text-[#111827] shadow-[0_10px_28px_-8px_rgba(15,23,42,0.12)] sm:rounded-3xl sm:px-7">
        <div
          aria-hidden="true"
          className="absolute -right-20 -top-24 -z-10 h-64 w-64 rounded-full bg-[#F6D8DD]/35 blur-3xl"
        />
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#F0B8C2] bg-[#C9687A] text-white">
              <UserCheck className="h-6 w-6" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#A84D5F]">
                  Door Verification &amp; Check-In
                </p>
                {isSuperAdmin && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-2.5 py-0.5 text-[11px] font-semibold text-[#A84D5F]">
                    <Eye className="h-3 w-3" />
                    Super Admin · View Only
                  </span>
                )}
              </div>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#111827] sm:text-3xl">
                Receptionist Check-In Dashboard
              </h1>
              <p className="mt-1 text-sm text-[#4B5563]">
                Verify guest profile photos, table assignments, and pre-booked
                food orders at the door.
              </p>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            className="min-h-10 self-start lg:self-auto"
            isLoading={refreshing}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => void handleManualRefresh()}
          >
            Refresh
          </Button>
        </div>
      </header>

      {/* Summary KPIs */}
      <section
        aria-label="Reception check-in metrics"
        className="grid grid-cols-2 gap-3 xl:grid-cols-4"
      >
        <SummaryCard
          title="Active Bookings"
          value={stats.totalBookings}
          subtitle="All booked tables & guests"
          icon={<Users className="h-4 w-4" />}
        />
        <SummaryCard
          title="Pending Check-In"
          value={stats.pendingCheckIn}
          subtitle="Ready for door verification"
          icon={<Clock3 className="h-4 w-4" />}
          accent="gold"
        />
        <SummaryCard
          title="Checked In"
          value={stats.checkedIn}
          subtitle="Guests verified & entered"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <SummaryCard
          title="Food Orders"
          value={stats.withFoodOrders}
          subtitle="Guests with free food orders"
          icon={<Coffee className="h-4 w-4" />}
          accent="gold"
        />
      </section>

      {/* Search & Filter Bar */}
      <Card className="border-[#E5E7EB] bg-white shadow-xs">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
            placeholder="Search by guest name, mobile, email, or table #..."
            containerClassName="w-full sm:max-w-sm"
          />

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "ALL", label: `All (${stats.totalBookings})` },
                {
                  id: "PENDING_CHECKIN",
                  label: `Pending Check-In (${stats.pendingCheckIn})`,
                },
                { id: "CHECKED_IN", label: `Checked In (${stats.checkedIn})` },
                {
                  id: "WITH_FOOD",
                  label: `With Food (${stats.withFoodOrders})`,
                },
                {
                  id: "CHECKED_OUT",
                  label: `Checked Out (${checkedOutStats.uniqueCheckedOut.length})`,
                },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  filter === item.id
                    ? "border-[#C9687A] bg-[#C9687A] text-white"
                    : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563] hover:bg-[#FDF2F4] hover:text-[#111827]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Guest Bookings Grid */}
      {filteredBookings.length === 0 ? (
        <Card className="border-[#E5E7EB] bg-white">
          <CardContent className="flex flex-col items-center px-5 py-7 text-center sm:py-8">
            <span className="grid h-11 w-11 place-items-center rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]">
              <UserCheck className="h-5 w-5" />
            </span>
            <h2 className="mt-3 text-base font-semibold text-[#111827]">
              {filter === "ALL" && !search.trim()
                ? "No active bookings right now"
                : search.trim()
                  ? "No guests match your search"
                  : filter === "CHECKED_OUT"
                    ? "No checked-out visits yet"
                    : "No guests in this view"}
            </h2>
            <p className="mt-1 max-w-lg text-sm text-[#4B5563]">
              {filter === "ALL" && !search.trim()
                ? checkedOutStats.uniqueCheckedOut.length > 0
                  ? `${checkedOutStats.uniqueCheckedOut.length} guest${checkedOutStats.uniqueCheckedOut.length === 1 ? " is" : "s are"} checked out. Open the latest visits below.`
                  : "New table requests and check-in updates will appear here as they arrive."
                : "Try another search or clear the filters to see all current visits."}
            </p>
            {filter === "ALL" && !search.trim() &&
            checkedOutStats.uniqueCheckedOut.length > 0 ? (
              <button
                type="button"
                onClick={() => setFilter("CHECKED_OUT")}
                className="mt-4 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-[#A84D5F] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#873C4B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A84D5F]/50 focus-visible:ring-offset-2"
              >
                <Eye className="h-4 w-4" />
                View checked-out guests
              </button>
            ) : (filter !== "ALL" || search.trim()) ? (
              <button
                type="button"
                onClick={() => {
                  setFilter("ALL");
                  setSearch("");
                }}
                className="mt-4 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 text-sm font-semibold text-[#374151] transition hover:border-[#F0B8C2] hover:bg-[#FDF2F4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A84D5F]/40 focus-visible:ring-offset-2"
              >
                <X className="h-4 w-4" />
                Clear search and filters
              </button>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <div ref={cardsGridRef} className="grid items-stretch gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredBookings.map((booking) => {
            const isOnBreak = booking.checkInStatus === "ON_BREAK";
            const isCheckedIn = booking.checkInStatus === "CHECKED_IN" || isOnBreak;
            const isCheckedOut = booking.checkInStatus === "CHECKED_OUT";
            const isPendingTable = booking.bookingStatus === "PENDING_REVIEW";
            const isBusy = actingId === booking.id;

            return (
              <article
                key={booking.id}
                className={`reception-guest-card flex h-full flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] border-t-[3px] bg-white shadow-[0_6px_22px_-10px_rgba(15,23,42,0.10)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-12px_rgba(15,23,42,0.16)] ${
                  isCheckedOut
                    ? "border-t-[#9CA3AF] opacity-90"
                    : isOnBreak
                      ? "border-t-[#D97706]"
                      : isCheckedIn
                        ? "border-t-[#C9687A]"
                        : "border-t-[#EAB308]"
                }`}
              >
                <div className="flex flex-1 flex-col gap-3.5 p-4 sm:p-5">
                  {/* Guest Photo + Identity */}
                  <div className="flex items-start gap-3.5">
                    <button
                      type="button"
                      onClick={() => setZoomBooking(booking)}
                      title="Inspect profile photo"
                      className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-[#F0B8C2] bg-[#C9687A] text-white shadow-2xs transition hover:ring-2 hover:ring-[#C9687A] cursor-pointer"
                    >
                      {booking.profilePhotoUrl ? (
                        <Image
                          src={booking.profilePhotoUrl}
                          alt={booking.fullName}
                          width={64}
                          height={64}
                          unoptimized
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="grid h-full w-full place-items-center text-lg font-bold">
                          {getInitials(booking.fullName)}
                        </span>
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setHistoryMember(booking)}
                          className="cursor-pointer truncate text-left text-base font-semibold text-[#111827] transition hover:text-[#A84D5F] hover:underline"
                          title="View all check-in & check-out times"
                        >
                          {booking.fullName}
                        </button>
                        <StatusBadge
                          label={
                            isCheckedOut
                              ? "Checked Out"
                              : isCheckedIn
                                ? isOnBreak ? "On Break" : "Checked-In"
                                : isPendingTable
                                  ? "Awaiting Table"
                                  : "Pending Check-In"
                          }
                          variant={
                            isCheckedOut
                              ? "neutral"
                              : isCheckedIn
                                ? isOnBreak ? "warning" : "success"
                                : "warning"
                          }
                        />
                      </div>

                      <div className="mt-1 space-y-0.5 text-xs text-[#4B5563]">
                        <p className="flex items-center gap-1.5 truncate">
                          <Phone className="h-3 w-3 shrink-0 text-[#C9687A]" />
                          <span>+91 {booking.phone || "No phone"}</span>
                        </p>
                        {booking.email && (
                          <p className="flex items-center gap-1.5 truncate">
                            <Mail className="h-3 w-3 shrink-0 text-[#C9687A]" />
                            <span className="truncate">{booking.email}</span>
                          </p>
                        )}
                        {booking.address && (
                          <p className="flex items-center gap-1.5 truncate">
                            <MapPin className="h-3 w-3 shrink-0 text-[#C9687A]" />
                            <span className="truncate">{booking.address}</span>
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Guest Identity Documents — Super Admin only */}
                  {isSuperAdmin && (
                    <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#A84D5F]">
                          <ShieldCheck className="h-3.5 w-3.5 text-[#A84D5F]" />
                          ID Documents ({booking.documents?.length ?? 0})
                        </span>
                        {booking.panNumber && (
                          <span className="font-mono text-[11px] font-semibold text-[#111827]">
                            PAN: {booking.panNumber}
                          </span>
                        )}
                      </div>
                      {booking.documents && booking.documents.length > 0 ? (
                        <div className="space-y-2">
                          {booking.documents.map((doc) => (
                            <button
                              key={doc.field}
                              type="button"
                              onClick={() =>
                                setDocPreview({
                                  guestName: booking.fullName,
                                  doc,
                                })
                              }
                              className="block w-full overflow-hidden rounded-xl border border-[#F0B8C2] bg-white text-left transition hover:border-[#C9687A] hover:shadow-xs cursor-pointer"
                            >
                              {doc.mimeType.startsWith("image/") && (
                                <div className="border-b border-[#E5E7EB] bg-[#FDF2F4]/50 p-1.5">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={doc.url}
                                    alt={`${doc.label} for ${booking.fullName}`}
                                    className="mx-auto max-h-28 w-full rounded-lg object-cover"
                                  />
                                </div>
                              )}
                              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]">
                                <span className="flex min-w-0 items-center gap-1.5">
                                  <FileText className="h-3.5 w-3.5 shrink-0 text-[#C9687A]" />
                                  <span className="shrink-0 font-semibold text-[#A84D5F]">
                                    {doc.label}
                                  </span>
                                  <span className="truncate text-[#4B5563]">
                                    · {doc.fileName}
                                  </span>
                                </span>
                                <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#A84D5F]">
                                  <Eye className="h-3.5 w-3.5 text-[#C9687A]" />
                                  View
                                </span>
                              </div>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-[#4B5563]">
                          No document files attached.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Booked Table & Chairs Box */}
                  <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#111827]">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                            booking.zone === "VIP"
                              ? "bg-[#A84D5F] text-white"
                              : "bg-[#C9687A] text-white"
                          }`}
                        >
                          {booking.zone}
                        </span>
                        <Spade className="h-3.5 w-3.5 shrink-0 text-[#C9687A]" />
                        <span>{booking.tableName}</span>
                      </span>
                      <span className="text-[11px] font-mono text-[#4B5563]">
                        {new Date(booking.requestedAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    {booking.chairs && booking.chairs.length > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1.5">
                          {booking.chairs.map((chair) => (
                            <button
                              key={chair}
                              type="button"
                              onClick={() => setSeatPreview(booking)}
                              title="View seat position on table"
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                                isCheckedOut
                                  ? "border-[#E5E7EB] bg-[#FDF2F4] text-[#4B5563] line-through hover:bg-[#E5E7EB]"
                                  : "border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F] hover:bg-[#F6D8DD]"
                              }`}
                            >
                              {formatChairReadable(chair)}{" "}
                              <span className="font-mono text-[10px] opacity-80">
                                ({chair})
                              </span>
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => setSeatPreview(booking)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#F0B8C2] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#A84D5F] transition hover:bg-[#FDF2F4] cursor-pointer"
                        >
                          <Eye className="h-3 w-3" />
                          See seat
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Pre-Booked Food & Drink Orders */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-[#111827]">
                        <Coffee className="h-3.5 w-3.5 text-[#C9687A]" />
                        Pre-Booked Food &amp; Drinks ({booking.foodOrders.length})
                      </p>
                      {booking.foodOrders.length > 0 && (
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          Free
                        </span>
                      )}
                    </div>
                    {booking.foodOrders.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2.5 text-xs text-[#6B7280]">
                        No pre-booked food orders yet.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {booking.foodOrders.map((order) => (
                          <div
                            key={order.id}
                            className="space-y-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2.5 text-xs"
                          >
                            <div className="flex flex-wrap gap-1.5">
                              {order.items.map((item, idx) => (
                                <span
                                  key={`${order.id}-${idx}`}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2 py-0.5 text-[11px] font-medium text-[#111827] shadow-2xs"
                                >
                                  <span className="font-mono font-bold text-[#C9687A]">
                                    {item.quantity}×
                                  </span>
                                  <span>{item.item_name}</span>
                                </span>
                              ))}
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#4B5563]">
                              <span className="font-medium text-[#A84D5F]">
                                {ORDER_STATUS_LABELS[order.status]}
                              </span>
                              {order.note && (
                                <span className="truncate text-[#6B7280]">
                                  Note: {order.note}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Footer / Check-In & Check-Out Actions */}
                <div className="mt-auto border-t border-[#E5E7EB] bg-[#F8FAFC]/80 px-4 py-3.5 sm:px-5">
                  {isCheckedOut ? (
                    <div className="space-y-2 text-xs text-[#4B5563]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#111827]">
                          <LogOut className="h-3.5 w-3.5 text-[#C9687A]" />
                          Latest out{" "}
                          {booking.checkedOutAt
                            ? formatClubTime(booking.checkedOutAt)
                            : ""}
                        </span>
                        {booking.checkedOutByName && (
                          <span className="text-[11px]">
                            by {booking.checkedOutByName}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] text-[#6B7280]">
                          {booking.checkedInAt
                            ? `Entered at ${formatClubTime(booking.checkedInAt)}`
                            : "Visit recorded"}
                          {(checkedOutStats.counts.get(booking.userId) ?? 1) > 1
                            ? ` · ${checkedOutStats.counts.get(booking.userId)} total visits`
                            : ""}
                        </p>
                        <button
                          type="button"
                          onClick={() => setHistoryMember(booking)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#F0B8C2] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-semibold text-[#A84D5F] transition hover:bg-[#FDF2F4]"
                        >
                          <History className="h-3 w-3" />
                          View all times
                        </button>
                      </div>
                    </div>
                  ) : isCheckedIn ? (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#A84D5F]">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          {isOnBreak ? <Coffee className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                          {isOnBreak ? "Break started" : "Checked in"} {formatClubTime(isOnBreak ? booking.breaks?.find((pause) => !pause.endedAt)?.startedAt : booking.checkedInAt)}
                        </span>
                        {booking.checkedInByName && (
                          <span className="text-[11px] text-[#4B5563]">
                            by {booking.checkedInByName}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-xs shadow-2xs">
                        <span className="font-medium text-[#4B5563]">
                          {isOnBreak
                            ? "Play timer paused"
                            : "Total playing time"}
                        </span>
                        <BookingPlayTimer booking={booking} />
                      </div>
                      {(booking.breaks?.length ?? 0) > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {booking.breaks?.map((pause, index) => (
                            <span
                              key={pause.id}
                              className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-medium text-amber-800"
                            >
                              <Coffee className="h-2.5 w-2.5 shrink-0" />
                              B{index + 1}: {formatClubTime(pause.startedAt)} – {pause.endedAt ? formatClubTime(pause.endedAt) : "now"}
                            </span>
                          ))}
                        </div>
                      )}
                      {(() => {
                        const alloc = tokenAllocations[booking.id];
                        if (alloc) {
                          return (
                            <div className="flex items-center justify-between rounded-lg border border-[#F0B8C2] bg-[#FDF2F4] px-2.5 py-1.5 text-[11px]">
                              <span className="inline-flex items-center gap-1 font-semibold text-[#A84D5F]">
                                <Coins className="h-3.5 w-3.5" />
                                {alloc.tokensAllocated} tokens allocated
                              </span>
                              <span className="font-mono font-semibold text-[#111827]">
                                ₹{alloc.amountInr.toLocaleString("en-IN")}
                              </span>
                            </div>
                          );
                        }
                        if (isReceptionist) {
                          return (
                            <Button
                              variant="outline"
                              size="sm"
                              className="w-full border-[#F0B8C2] bg-[#F8FAFC] text-[#A84D5F]"
                              leftIcon={<Coins className="h-3.5 w-3.5" />}
                              onClick={() =>
                                setTokenModalBooking({
                                  bookingId: booking.id,
                                  playerName: booking.fullName,
                                  tableLabel: booking.tableName,
                                  zone: booking.zone,
                                  chairs: booking.chairs,
                                  checkedInAt:
                                    booking.checkedInAt ||
                                    new Date().toISOString(),
                                })
                              }
                            >
                              Allocate Tokens (₹100 = 1)
                            </Button>
                          );
                        }
                        return null;
                      })()}
                      {isReceptionist && (
                        <div className="grid grid-cols-2 gap-2 pt-0.5">
                          <Button
                            variant="outline"
                            size="sm"
                            className="w-full"
                            isLoading={isBusy}
                            disabled={Boolean(actingId)}
                            leftIcon={<Coffee className="h-3.5 w-3.5" />}
                            onClick={() => void handleBreakToggle(booking, isOnBreak)}
                          >
                            {isOnBreak ? "Resume Play" : "Start Break"}
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            className="w-full"
                            isLoading={isBusy}
                            disabled={Boolean(actingId)}
                            leftIcon={<LogOut className="h-3.5 w-3.5" />}
                            onClick={() => setCheckOutTarget(booking)}
                          >
                            Check Out
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : isSuperAdmin ? (
                    <p className="text-center text-xs font-medium text-[#4B5563]">
                      {isPendingTable
                        ? "Awaiting Receptionist table approval"
                        : "Ready for Receptionist door check-in"}
                    </p>
                  ) : isPendingTable ? (
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="gold"
                        className="flex-1"
                        isLoading={isBusy}
                        disabled={Boolean(actingId)}
                        leftIcon={<Check className="h-3.5 w-3.5" />}
                        onClick={() => void handleReviewBooking(booking, "APPROVED")}
                      >
                        Approve Table
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={Boolean(actingId)}
                        leftIcon={<X className="h-3.5 w-3.5 text-[#C9687A]" />}
                        onClick={() => void handleReviewBooking(booking, "REJECTED")}
                      >
                        Decline
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="gold"
                      size="sm"
                      className="w-full"
                      isLoading={isBusy}
                      disabled={Boolean(actingId)}
                      leftIcon={<UserCheck className="h-4 w-4" />}
                      onClick={() => void handleCheckIn(booking)}
                    >
                      Mark Checked-In / Entered
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <AttendanceLeaderboard compact={isSuperAdmin} />

      {/* Table Waiting List Queue */}
      {waitlist.length > 0 && (
        <Card className="border-[#F0B8C2] bg-white shadow-xs">
          <CardHeader className="border-b border-[#E5E7EB] bg-[#F8FAFC] py-3.5">
            <CardTitle className="flex items-center gap-2 text-base text-[#111827]">
              <Clock3 className="h-4 w-4 text-[#A84D5F]" />
              Table Waiting List ({waitlist.length})
            </CardTitle>
            <CardDescription>
              Queue #1 automatically receives the next seat released at checkout on their table.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2.5 p-4 sm:grid-cols-2 lg:grid-cols-3">
            {waitlist.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#F6D8DD] bg-[#F8FAFC] px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#C9687A] font-mono text-xs font-bold text-white">
                    #{entry.queuePosition}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#111827]">
                      {entry.memberName}
                    </p>
                    <p className="truncate text-[11px] text-[#4B5563]">
                      {entry.tableLabel} · {entry.zone}
                      {entry.memberPhone ? ` · +91 ${entry.memberPhone}` : ""}
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={Boolean(actingId)}
                  onClick={() => {
                    setActingId(entry.id);
                    void fetch(`/api/bookings/waitlist/${entry.id}`, {
                      method: "DELETE",
                    })
                      .then(async (res) => {
                        if (!res.ok) {
                          const data = (await res.json().catch(() => ({}))) as { error?: string };
                          throw new Error(data.error || "Could not remove from queue.");
                        }
                        toast.info(`Removed ${entry.memberName} from ${entry.tableLabel} waiting list.`);
                        await loadWaitlist();
                      })
                      .catch((err) => {
                        toast.error(err instanceof Error ? err.message : "Could not remove from queue.");
                      })
                      .finally(() => setActingId(""));
                  }}
                >
                  Remove
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Check-In Audit Log */}
      <Card className="border-[#E5E7EB] bg-white shadow-xs">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4 text-[#A84D5F]" />
            Recent Door &amp; Check-In Activity
          </CardTitle>
          <CardDescription>
            Recent door check-ins and guest confirmations.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-[#4B5563]">
              Check-in and booking approval timestamps will appear here.
            </p>
          ) : (
            <ul className="divide-y divide-[#FDF2F4]">
              {auditLogs.map((log) => (
                <li
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#C9687A]" />
                    <span className="font-semibold text-[#111827]">
                      {log.action.replaceAll("_", " ")}
                    </span>
                    <span className="text-[#4B5563]">{log.details}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[#6B7280]">
                    {log.actorName} ·{" "}
                    {new Date(log.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Seat Position Map Modal */}
      {seatPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Seat map for ${seatPreview.fullName}`}
        >
          <div
            className="fixed inset-0 bg-[#111827]/45 backdrop-blur-[2px]"
            onClick={() => setSeatPreview(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#111827]">
                  {seatPreview.fullName} — {seatPreview.tableName}
                </h3>
                <p className="mt-0.5 text-xs text-[#4B5563]">
                  {seatPreview.chairs
                    .map((c) => `${formatChairReadable(c)} (${c})`)
                    .join(", ")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSeatPreview(null)}
                aria-label="Close seat map"
                className="rounded-lg p-1.5 text-[#4B5563] hover:bg-[#FDF2F4] hover:text-[#111827] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <BookedSeatMap
              tableName={seatPreview.tableName}
              zone={seatPreview.zone}
              highlightedChairLabels={seatPreview.chairs}
              table={
                floorTables.find((t) => t.id === seatPreview.tableId) ?? null
              }
              highlightLegendLabel={`${seatPreview.fullName.split(/\s+/)[0]}'s Seat`}
            />
          </div>
        </div>
      )}

      {/* Check-Out Confirmation Modal */}
      {checkOutTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm guest check-out"
        >
          <div
            className="fixed inset-0 bg-[#111827]/45 backdrop-blur-[2px]"
            onClick={() => {
              if (!actingId) setCheckOutTarget(null);
            }}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#111827]">
                  Check out {checkOutTarget.fullName}?
                </h3>
                <p className="mt-1 text-xs text-[#4B5563]">
                  This will mark the visit completed and immediately reopen{" "}
                  <span className="font-semibold text-[#111827]">
                    {checkOutTarget.tableName}
                    {checkOutTarget.chairs.length > 0
                      ? ` (${checkOutTarget.chairs.join(", ")})`
                      : ""}
                  </span>{" "}
                  for other guests.
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(actingId)}
                onClick={() => setCheckOutTarget(null)}
                aria-label="Close check-out dialog"
                className="rounded-lg p-1.5 text-[#4B5563] hover:bg-[#FDF2F4] hover:text-[#111827] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={Boolean(actingId)}
                onClick={() => setCheckOutTarget(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                isLoading={actingId === checkOutTarget.id}
                disabled={Boolean(actingId)}
                leftIcon={<LogOut className="h-3.5 w-3.5" />}
                onClick={() => void handleCheckOut(checkOutTarget)}
              >
                Confirm Check-Out
              </Button>
            </div>
          </div>
        </div>
      )}

      {historyMember && (
        <MemberProfileDialog
          key={historyMember.userId}
          member={{
            memberId: historyMember.userId,
            name: historyMember.fullName,
            photoUrl: historyMember.profilePhotoUrl,
          }}
          defaultTab="ALL"
          onClose={() => setHistoryMember(null)}
        />
      )}

      {/* Photo Verification Zoom Modal */}
      {zoomBooking && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Guest door verification photo"
        >
          <div
            className="fixed inset-0 bg-[#111827]/40 backdrop-blur-[2px]"
            onClick={() => setZoomBooking(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-sm overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#111827]">
                  {zoomBooking.fullName}
                </h3>
                <p className="text-xs text-[#4B5563]">
                  {zoomBooking.tableName} · +91 {zoomBooking.phone}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setZoomBooking(null)}
                className="rounded-lg p-1.5 text-[#6B7280] hover:bg-[#FDF2F4] hover:text-[#111827] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="aspect-square overflow-hidden rounded-2xl border border-[#E5E7EB] bg-[#C9687A] text-white">
              {zoomBooking.profilePhotoUrl ? (
                <Image
                  src={zoomBooking.profilePhotoUrl}
                  alt={zoomBooking.fullName}
                  width={720}
                  height={720}
                  unoptimized
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="grid h-full w-full place-items-center text-4xl font-bold">
                  {getInitials(zoomBooking.fullName)}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Document Inline Preview Modal — Super Admin only */}
      {isSuperAdmin && docPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${docPreview.doc.label} for ${docPreview.guestName}`}
        >
          <div
            className="fixed inset-0 bg-[#111827]/60 backdrop-blur-xs"
            onClick={() => setDocPreview(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-2xl overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F8FAFC] px-5 py-3.5">
              <div className="min-w-0">
                <h3 className="truncate text-base font-semibold text-[#111827]">
                  {docPreview.doc.label} — {docPreview.guestName}
                </h3>
                <p className="truncate text-xs text-[#4B5563]">
                  {docPreview.doc.fileName}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <a
                  href={docPreview.doc.url.replace("?inline=1", "")}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#F0B8C2] bg-white px-2.5 text-xs font-medium text-[#A84D5F] hover:bg-[#FDF2F4]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setDocPreview(null)}
                  aria-label="Close document preview"
                  className="rounded-lg p-1.5 text-[#4B5563] hover:bg-[#FDF2F4] hover:text-[#111827] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="max-h-[75vh] overflow-auto bg-[#FDF2F4]/50 p-4">
              {docPreview.doc.mimeType.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={docPreview.doc.url}
                  alt={docPreview.doc.label}
                  className="mx-auto max-h-[68vh] rounded-xl border border-[#E5E7EB] bg-white object-contain"
                />
              ) : docPreview.doc.mimeType === "application/pdf" ? (
                <iframe
                  title={docPreview.doc.label}
                  src={docPreview.doc.url}
                  className="h-[68vh] w-full rounded-xl border border-[#E5E7EB] bg-white"
                />
              ) : (
                <p className="py-10 text-center text-sm text-[#4B5563]">
                  Preview unavailable for this file type.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      <TokenAllocationModal
        booking={tokenModalBooking}
        onClose={() => setTokenModalBooking(null)}
        onAllocated={async () => {
          await Promise.all([loadBookings(), loadTokenAllocations()]);
        }}
      />
    </main>
  );
}

"use client";

import * as React from "react";
import Image from "next/image";
import { gsap } from "gsap";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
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
import Link from "next/link";
import { MemberProfileDialog } from "@/features/attendance/AttendanceLeaderboard";
import { activityVisualMeta } from "./CheckInActivityView";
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

function getIstDayKey(value: string | null | undefined): string {
  if (!value) return "";
  const ist = new Date(new Date(value).getTime() + 330 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
}

function shiftIstDayKey(dayKey: string, deltaDays: number): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays, 12));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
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
  const canManageCheckIn = isReceptionist;
  const canViewDocuments = isReceptionist || isSuperAdmin;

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
  const todayIstKey = React.useMemo(() => getIstDayKey(new Date().toISOString()), []);
  const yesterdayIstKey = React.useMemo(
    () => shiftIstDayKey(todayIstKey, -1),
    [todayIstKey]
  );
  const [selectedDate, setSelectedDate] = React.useState("");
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
      { opacity: 0 },
      {
        opacity: 1,
        duration: 0.25,
        stagger: 0.03,
        ease: "power2.out",
        clearProps: "opacity",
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
    if (!canManageCheckIn) return;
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
    if (!canManageCheckIn) return;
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
    if (!canManageCheckIn) return;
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
    if (!canManageCheckIn) return;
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
      filter === "CHECKED_OUT"
        ? selectedDate
          ? bookings.filter((b) => b.checkInStatus === "CHECKED_OUT")
          : checkedOutStats.uniqueCheckedOut
        : bookings;

    return source.filter((b) => {
      const matchesFilter =
        (filter === "ALL" && b.checkInStatus !== "CHECKED_OUT") ||
        (filter === "PENDING_CHECKIN" &&
          b.bookingStatus === "APPROVED" &&
          b.checkInStatus === "PENDING") ||
        (filter === "CHECKED_IN" &&
          (b.checkInStatus === "CHECKED_IN" ||
            b.checkInStatus === "ON_BREAK")) ||
        (filter === "WITH_FOOD" &&
          b.checkInStatus !== "CHECKED_OUT" &&
          b.foodOrders.length > 0) ||
        (filter === "CHECKED_OUT" && b.checkInStatus === "CHECKED_OUT");

      const matchesDate =
        !selectedDate ||
        (filter === "CHECKED_OUT"
          ? getIstDayKey(b.checkedOutAt) === selectedDate
          : filter === "CHECKED_IN"
            ? getIstDayKey(b.checkedInAt) === selectedDate
            : getIstDayKey(b.requestedAt) === selectedDate ||
              getIstDayKey(b.checkedInAt) === selectedDate ||
              getIstDayKey(b.checkedOutAt) === selectedDate);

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

      return matchesFilter && matchesDate && matchesSearch;
    });
  }, [bookings, checkedOutStats.uniqueCheckedOut, filter, search, selectedDate]);

  if (!hydrated || !canView) return null;

  if (loading) {
    return (
      <LoadingState
        title="Loading Reception Check-In Dashboard"
        description="Fetching live bookings, profile photos, and food orders..."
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
                {isSuperAdmin && null}
              </div>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#111827] sm:text-3xl">
                Receptionist Check-In Dashboard
              </h1>
              <p className="mt-1 text-sm text-[#4B5563]">
                Verify guest profile photos, table assignments, and food orders
                at the door.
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

      {/* Search, Status Tabs & Calendar Filter */}
      <Card className="border-[#E5E7EB] bg-white shadow-xs">
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#F6D8DD] bg-[#FDF2F4]/45 p-2.5">
            <span className="inline-flex items-center gap-1.5 px-1 text-[11px] font-bold uppercase tracking-wider text-[#A84D5F]">
              <CalendarDays className="h-3.5 w-3.5 text-[#C9687A]" />
              Day Filter
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedDate("")}
                className={`h-8 rounded-lg border px-2.5 text-xs font-semibold transition cursor-pointer ${
                  selectedDate === ""
                    ? "border-[#C9687A] bg-[#C9687A] text-white"
                    : "border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#C9687A]"
                }`}
              >
                All Dates
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(todayIstKey)}
                className={`h-8 rounded-lg border px-2.5 text-xs font-semibold transition cursor-pointer ${
                  selectedDate === todayIstKey
                    ? "border-[#C9687A] bg-[#C9687A] text-white"
                    : "border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#C9687A]"
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(yesterdayIstKey)}
                className={`h-8 rounded-lg border px-2.5 text-xs font-semibold transition cursor-pointer ${
                  selectedDate === yesterdayIstKey
                    ? "border-[#C9687A] bg-[#C9687A] text-white"
                    : "border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#C9687A]"
                }`}
              >
                Yesterday
              </button>
            </div>

            <div className="flex items-center gap-1 sm:ml-auto">
              <button
                type="button"
                title="Previous day"
                aria-label="Previous day"
                onClick={() =>
                  setSelectedDate(shiftIstDayKey(selectedDate || todayIstKey, -1))
                }
                className="grid h-8 w-8 place-items-center rounded-lg border border-[#E5E7EB] bg-white text-[#4B5563] transition hover:border-[#C9687A] hover:text-[#A84D5F] cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <input
                type="date"
                max={todayIstKey}
                value={selectedDate}
                aria-label="Filter check-in and check-out by date"
                onChange={(e) => setSelectedDate(e.target.value)}
                className="h-8 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-semibold text-[#111827] outline-none transition focus:border-[#C9687A]"
              />
              <button
                type="button"
                title="Next day"
                aria-label="Next day"
                disabled={!selectedDate || selectedDate >= todayIstKey}
                onClick={() => {
                  const next = shiftIstDayKey(selectedDate || todayIstKey, 1);
                  if (next <= todayIstKey) setSelectedDate(next);
                }}
                className="grid h-8 w-8 place-items-center rounded-lg border border-[#E5E7EB] bg-white text-[#4B5563] transition hover:border-[#C9687A] hover:text-[#A84D5F] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              {selectedDate && (
                <button
                  type="button"
                  onClick={() => setSelectedDate("")}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#F0B8C2] bg-white px-2 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#FDF2F4] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Guest Bookings — Aligned Table Format */}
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
            ) : (filter !== "ALL" || search.trim() || selectedDate) ? (
              <button
                type="button"
                onClick={() => {
                  setFilter("ALL");
                  setSearch("");
                  setSelectedDate("");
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
        <div
          ref={cardsGridRef}
          className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-[0_6px_24px_-6px_rgba(15,23,42,0.10)]"
        >
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#FDF2F4]/70 text-xs font-semibold uppercase tracking-wider text-[#A84D5F]">
                  <th className="px-4 py-3 whitespace-nowrap">Member</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Mobile</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Booked Table</th>
                  {canViewDocuments && (
                    <th className="px-3.5 py-3 whitespace-nowrap">Documents</th>
                  )}
                  <th className="px-3.5 py-3 whitespace-nowrap">Food Orders</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Time / Visits</th>
                  {(canManageCheckIn || filter === "CHECKED_OUT") && (
                    <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] bg-white">
                {filteredBookings.map((booking) => {
                  const isOnBreak = booking.checkInStatus === "ON_BREAK";
                  const isCheckedIn =
                    booking.checkInStatus === "CHECKED_IN" || isOnBreak;
                  const isCheckedOut = booking.checkInStatus === "CHECKED_OUT";
                  const isPendingTable = booking.bookingStatus === "PENDING_REVIEW";
                  const isBusy = actingId === booking.id;
                  const alloc = tokenAllocations[booking.id];
                  const totalVisits = checkedOutStats.counts.get(booking.userId) ?? 1;

                  return (
                    <tr
                      key={booking.id}
                      className="reception-guest-card align-middle transition-colors hover:bg-[#FDF2F4]/35"
                    >
                      {/* Member Photo + Name + Email */}
                      <td className="px-4 py-3">
                        <div className="flex min-w-[200px] max-w-[260px] items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => setZoomBooking(booking)}
                            title="Inspect profile photo"
                            className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-[#F0B8C2] bg-[#C9687A] text-white transition hover:ring-2 hover:ring-[#C9687A] cursor-pointer"
                          >
                            {booking.profilePhotoUrl ? (
                              <Image
                                src={booking.profilePhotoUrl}
                                alt={booking.fullName}
                                width={36}
                                height={36}
                                unoptimized
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="grid h-full w-full place-items-center text-xs font-bold">
                                {getInitials(booking.fullName)}
                              </span>
                            )}
                          </button>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => setHistoryMember(booking)}
                              title="View all check-in & check-out times"
                              className="block max-w-full cursor-pointer truncate text-left text-sm font-semibold text-[#111827] transition hover:text-[#A84D5F] hover:underline"
                            >
                              {booking.fullName}
                            </button>
                            <p className="truncate text-xs text-[#4B5563]">
                              {booking.email || booking.address || "—"}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Mobile */}
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span className="font-mono text-xs text-[#111827]">
                          +91 {booking.phone || "—"}
                        </span>
                      </td>

                      {/* Booked Table + Status + Seat */}
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-[#111827]">
                              {booking.tableName}
                            </span>
                            <StatusBadge
                              label={
                                isCheckedOut
                                  ? "Checked Out"
                                  : isCheckedIn
                                    ? isOnBreak
                                      ? "On Break"
                                      : "Checked In"
                                    : isPendingTable
                                      ? "Awaiting Table"
                                      : "Pending"
                              }
                              variant={
                                isCheckedOut
                                  ? "neutral"
                                  : isCheckedIn
                                    ? isOnBreak
                                      ? "warning"
                                      : "success"
                                    : "warning"
                              }
                            />
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px]">
                            <span className="rounded bg-[#FDF2F4] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#A84D5F]">
                              {booking.zone}
                            </span>
                            {booking.chairs && booking.chairs.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => setSeatPreview(booking)}
                                title="View seat position on table"
                                className={`inline-flex cursor-pointer items-center gap-1 font-mono text-[11px] hover:underline ${
                                  isCheckedOut
                                    ? "text-[#6B7280] line-through"
                                    : "font-semibold text-[#4B5563]"
                                }`}
                              >
                                {booking.chairs.join(", ")}
                                <Eye className="h-3 w-3 text-[#C9687A]" />
                              </button>
                            ) : (
                              <span className="text-[#6B7280]">No seat</span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Compact Document Pills (Reception & Super Admin, view-only) */}
                      {canViewDocuments && (
                        <td className="px-3.5 py-3">
                          {booking.documents && booking.documents.length > 0 ? (
                            <div className="flex flex-wrap gap-1 min-w-[130px]">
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
                                  title={`View ${doc.label} (${doc.fileName})`}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#E5E7EB] bg-[#F8FAFC] px-2 py-1 text-[11px] font-medium text-[#A84D5F] transition hover:border-[#C9687A] hover:bg-[#FDF2F4] whitespace-nowrap"
                                >
                                  <FileText className="h-3 w-3 shrink-0" />
                                  {doc.label}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-[#6B7280]">None</span>
                          )}
                        </td>
                      )}

                      {/* Compact Food Orders Summary */}
                      <td className="px-3.5 py-3">
                        {booking.foodOrders.length === 0 ? (
                          <span className="text-xs text-[#6B7280] whitespace-nowrap">
                            No orders
                          </span>
                        ) : (
                          <div className="min-w-[150px] max-w-[220px] space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 rounded-md border border-[#F0B8C2] bg-[#FDF2F4] px-2 py-0.5 text-[11px] font-semibold text-[#A84D5F]">
                                <Coffee className="h-3 w-3" />
                                {booking.foodOrders.length}{" "}
                                {booking.foodOrders.length === 1 ? "order" : "orders"}
                              </span>
                              <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                Free
                              </span>
                            </div>
                            <p className="truncate text-[11px] text-[#4B5563]">
                              {booking.foodOrders
                                .flatMap((o) =>
                                  o.items.map((i) => `${i.quantity}× ${i.item_name}`)
                                )
                                .join(", ")}
                            </p>
                          </div>
                        )}
                      </td>

                      {/* Time / Timer / Visits */}
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        {isCheckedOut ? (
                          <div className="space-y-0.5 text-xs">
                            <p className="font-mono font-semibold text-[#111827]">
                              Out{" "}
                              {booking.checkedOutAt
                                ? formatClubTime(booking.checkedOutAt)
                                : "—"}
                            </p>
                            <p className="text-[11px] text-[#6B7280]">
                              {booking.checkedInAt
                                ? `In ${formatClubTime(booking.checkedInAt)}`
                                : "Recorded"}
                              {totalVisits > 1 ? ` · ${totalVisits} visits` : ""}
                            </p>
                          </div>
                        ) : isCheckedIn ? (
                          <div className="space-y-0.5 text-xs">
                            <div className="flex items-center gap-1.5">
                              <BookingPlayTimer booking={booking} />
                            </div>
                            <p className="text-[11px] text-[#6B7280]">
                              {isOnBreak ? "Paused · " : "In "}
                              {formatClubTime(booking.checkedInAt)}
                            </p>
                            {alloc && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#A84D5F]">
                                <Coins className="h-3 w-3" />
                                {alloc.tokensAllocated} chips · ₹
                                {alloc.amountInr.toLocaleString("en-IN")}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-0.5 text-xs">
                            <p className="font-mono text-[#111827]">
                              {new Date(booking.requestedAt).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </p>
                            <p className="text-[11px] text-[#6B7280]">Requested</p>
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      {(canManageCheckIn || filter === "CHECKED_OUT") && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {isCheckedOut ? (
                            <button
                              type="button"
                              onClick={() => setHistoryMember(booking)}
                              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#F0B8C2] bg-white px-2.5 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#FDF2F4]"
                            >
                              <History className="h-3.5 w-3.5" />
                              View all times
                            </button>
                          ) : isCheckedIn ? (
                            <>
                              {!alloc && canManageCheckIn && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="border-[#F0B8C2] px-2.5 text-[#A84D5F]"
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
                                  Chips
                                </Button>
                              )}
                              {canManageCheckIn && (
                                <>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="px-2.5"
                                    isLoading={isBusy}
                                    disabled={Boolean(actingId)}
                                    leftIcon={<Coffee className="h-3.5 w-3.5" />}
                                    onClick={() =>
                                      void handleBreakToggle(booking, isOnBreak)
                                    }
                                  >
                                    {isOnBreak ? "Resume" : "Break"}
                                  </Button>
                                  <Button
                                    variant="primary"
                                    size="sm"
                                    className="px-2.5"
                                    isLoading={isBusy}
                                    disabled={Boolean(actingId)}
                                    leftIcon={<LogOut className="h-3.5 w-3.5" />}
                                    onClick={() => setCheckOutTarget(booking)}
                                  >
                                    Check Out
                                  </Button>
                                </>
                              )}
                            </>
                          ) : isPendingTable ? (
                            <>
                              <Button
                                size="sm"
                                variant="gold"
                                className="px-2.5"
                                isLoading={isBusy}
                                disabled={Boolean(actingId)}
                                leftIcon={<Check className="h-3.5 w-3.5" />}
                                onClick={() =>
                                  void handleReviewBooking(booking, "APPROVED")
                                }
                              >
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="px-2.5"
                                disabled={Boolean(actingId)}
                                leftIcon={<X className="h-3.5 w-3.5 text-[#C9687A]" />}
                                onClick={() =>
                                  void handleReviewBooking(booking, "REJECTED")
                                }
                              >
                                Decline
                              </Button>
                            </>
                          ) : (
                            <Button
                              variant="gold"
                              size="sm"
                              className="px-3"
                              isLoading={isBusy}
                              disabled={Boolean(actingId)}
                              leftIcon={<UserCheck className="h-3.5 w-3.5" />}
                              onClick={() => void handleCheckIn(booking)}
                            >
                              Check In
                            </Button>
                          )}
                        </div>
                      </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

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

      {/* Compact Check-In & Check-Out Notifications Preview */}
      <Card className="border-[#F6D8DD] bg-white shadow-xs">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F8FAFC] py-3.5">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-[#A84D5F]" />
              Check-In &amp; Check-Out Notifications
            </CardTitle>
            <CardDescription>
              Latest door check-ins and check-outs with exact IST date &amp; time.
            </CardDescription>
          </div>
          <Link
            href="/reception/activity"
            className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-[#F0B8C2] bg-white px-3 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#C9687A] hover:text-white"
          >
            View Full Log ({auditLogs.length})
          </Link>
        </CardHeader>
        <CardContent className="p-3 sm:p-4">
          {auditLogs.length === 0 ? (
            <p className="py-4 text-center text-xs text-[#4B5563]">
              Check-in and check-out notifications will appear here live.
            </p>
          ) : (
            <ul className="space-y-2">
              {auditLogs.slice(0, 6).map((log) => {
                const meta = activityVisualMeta(log.action);
                const Icon = meta.icon;
                return (
                  <li
                    key={log.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-xs ${meta.rowAccent}`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border ${meta.iconClass}`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          <span className="truncate font-medium text-[#111827]">
                            {log.details}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#6B7280]">
                          by {log.actorName}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 font-sans text-[11px] font-bold tabular-nums ${meta.timeClass}`}
                    >
                      <Clock3 className="h-3 w-3" />
                      {new Intl.DateTimeFormat("en-IN", {
                        timeZone: "Asia/Kolkata",
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: true,
                      }).format(new Date(log.createdAt))}
                    </span>
                  </li>
                );
              })}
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
      {canViewDocuments && docPreview && (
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

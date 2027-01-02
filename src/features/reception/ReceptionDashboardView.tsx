"use client";

import * as React from "react";
import Image from "next/image";
import {
  Bell,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock3,
  Coffee,
  Coins,
  Download,
  Eye,
  FileText,
  History,
  LogOut,
  RefreshCw,
  Search,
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
import { useMarkSidebarViewed } from "@/hooks/useMarkSidebarViewed";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import Link from "next/link";
import { MemberProfileDialog } from "@/features/attendance/AttendanceLeaderboard";
import { activityVisualMeta } from "./CheckInActivityView";
import { CheckInVerifyModal } from "./CheckInVerifyModal";
import { CheckoutChecklistModal } from "./CheckoutChecklistModal";
import type { TokenAllocationSummary } from "@/features/tokens/types";
import { useAuthStore } from "@/store";
import type { OrderItem } from "@/features/orders/types";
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
  chairId?: string | null;
  chairLabel?: string | null;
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
  bookingCode?: string;
  playerCode?: string;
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
  bookingStatus: "PENDING_REVIEW" | "APPROVED" | "REJECTED";
  bookingState?:
    | "PENDING"
    | "CONFIRMED"
    | "PLAYING"
    | "ON_BREAK"
    | "CHECKED_OUT"
    | "CANCELLED"
    | "EXPIRED";
  tokenSummary?: {
    amountInr: number;
    tokensAllocated: number;
    givenAt: string;
    givenByName: string;
    reconciledAt: string | null;
    paymentReference: string | null;
  } | null;
  physicalChipSummary?: {
    pendingReqCount: number;
    unissuedVerifiedCount: number;
    unconfirmedIssueCount: number;
    openReturnCount: number;
    discrepancyHoldCount: number;
    issuedInr: number;
    returnedInr: number;
    expectedInPlayInr: number;
  } | null;
  outstandingFoodOrdersCount?: number;
  totalVisits?: number;
  requestedAt: string;
  reviewedAt: string | null;
  checkedInAt: string | null;
  seatInAt?: string | null;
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
  cancelled?: number;
  expired?: number;
  awaitingTableApproval: number;
  withFoodOrders: number;
};

type PaginationMeta = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
};

type StatusFilter =
  | "CHECK_IN"
  | "CHECK_OUT"
  | "WITH_FOOD"
  | "CHECKED_OUT"
  | "CANCELLED"
  | "EXPIRED"
  | "ALL";

function getPageNumbers(current: number, total: number): Array<number | "ELLIPSIS"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  const pages: Array<number | "ELLIPSIS"> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);
  if (left > 2) pages.push("ELLIPSIS");
  for (let i = left; i <= right; i += 1) pages.push(i);
  if (right < total - 1) pages.push("ELLIPSIS");
  pages.push(total);
  return pages;
}

function ReceptionPaginationBar({
  pagination,
  pageSize,
  loading,
  onPageChange,
  onPageSizeChange,
  label = "guests",
  showPageSizeSelector = true,
}: {
  pagination: PaginationMeta;
  pageSize: number;
  loading: boolean;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
  label?: string;
  showPageSizeSelector?: boolean;
}) {
  const safeTotal = Math.max(0, pagination.total);
  const safeTotalPages = Math.max(1, pagination.totalPages);
  const safePage = Math.min(Math.max(1, pagination.page), safeTotalPages);
  const start = safeTotal === 0 ? 0 : (safePage - 1) * pagination.limit + 1;
  const end = Math.min(safeTotal, safePage * pagination.limit);
  const pages = getPageNumbers(safePage, safeTotalPages);

  return (
    <div className="flex flex-col gap-3 border-t border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-3 text-xs text-[#4B5563]">
        <span>
          Showing{" "}
          <strong className="font-semibold text-[#111827] tabular-nums">
            {start}–{end}
          </strong>{" "}
          of{" "}
          <strong className="font-semibold text-[#111827] tabular-nums">
            {safeTotal}
          </strong>{" "}
          {label}
        </span>

        {showPageSizeSelector && (
          <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#6B7280]">
            <span>Rows:</span>
            <select
              value={pageSize}
              disabled={loading}
              onChange={(e) => {
                const parsed = Number.parseInt(e.target.value, 10);
                if (Number.isFinite(parsed) && parsed > 0) {
                  onPageSizeChange(parsed);
                }
              }}
              className="h-7 rounded-lg border border-[#E5E7EB] bg-white px-2 text-xs font-semibold text-[#111827] outline-none focus:border-[#C9687A] cursor-pointer disabled:opacity-50"
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </label>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          disabled={loading || safePage <= 1}
          onClick={() => onPageChange(1)}
          aria-label="First page"
          className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg border border-[#E5E7EB] bg-white text-[#4B5563] transition hover:border-[#C9687A] hover:text-[#A84D5F] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronsLeft className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={loading || safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          aria-label="Previous page"
          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-semibold text-[#4B5563] transition hover:border-[#C9687A] hover:text-[#A84D5F] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Prev</span>
        </button>

        {pages.map((p, idx) =>
          p === "ELLIPSIS" ? (
            <span
              key={`el-${idx}`}
              className="px-1.5 text-xs font-semibold text-[#9CA3AF]"
            >
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              disabled={loading}
              onClick={() => onPageChange(p)}
              aria-current={p === safePage ? "page" : undefined}
              className={`grid h-8 min-w-8 cursor-pointer place-items-center rounded-lg border px-2 text-xs font-semibold tabular-nums transition ${
                p === safePage
                  ? "border-[#C9687A] bg-[#C9687A] text-white"
                  : "border-[#E5E7EB] bg-white text-[#374151] hover:border-[#C9687A] hover:text-[#A84D5F]"
              } disabled:opacity-60`}
            >
              {p}
            </button>
          )
        )}

        <button
          type="button"
          disabled={loading || safePage >= safeTotalPages}
          onClick={() => onPageChange(safePage + 1)}
          aria-label="Next page"
          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-semibold text-[#4B5563] transition hover:border-[#C9687A] hover:text-[#A84D5F] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={loading || safePage >= safeTotalPages}
          onClick={() => onPageChange(safeTotalPages)}
          aria-label="Last page"
          className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg border border-[#E5E7EB] bg-white text-[#4B5563] transition hover:border-[#C9687A] hover:text-[#A84D5F] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronsRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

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
  // Play timer strictly starts at seatInAt (when GR hands coins to member)
  if (!booking.seatInAt || now <= 0) return 0;
  const rawStart = new Date(booking.seatInAt).getTime();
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
  const hasTimer = Boolean(booking.seatInAt);
  React.useEffect(() => {
    if (!hasTimer) return;
    const immediate = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(timer);
    };
  }, [hasTimer]);
  if (!hasTimer) {
    return (
      <span className="font-mono text-xs font-semibold tabular-nums text-[#6B7280]">
        00:00:00
      </span>
    );
  }
  const priorSeconds = booking.priorWeekPlayingSeconds ?? 0;
  const currentSessionSeconds = elapsedPlaySeconds(
    booking,
    now,
    booking.weekStartsAt
  );
  const totalSeconds = priorSeconds + currentSessionSeconds;
  return (
    <div className="text-left">
      <span className="font-mono text-xs font-bold tabular-nums text-emerald-700">
        {formatDuration(totalSeconds)}
      </span>
      {priorSeconds > 0 && (
        <p className="font-mono text-[10px] tabular-nums text-[#4B5563]">
          Seat: {formatDuration(currentSessionSeconds)}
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
  const canManageCheckIn = isReceptionist || isSuperAdmin;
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
  useMarkSidebarViewed("reception", !loading && canView);
  const [tableLoading, setTableLoading] = React.useState(false);
  const [fetchError, setFetchError] = React.useState("");
  const [refreshing, setRefreshing] = React.useState(false);
  const [actingId, setActingId] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  // First priority: Check-In Queue! Check-Out Queue is cleanly separated.
  const [filter, setFilter] = React.useState<StatusFilter>("CHECK_IN");
  const [showNotifications, setShowNotifications] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);
  const [pagination, setPagination] = React.useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
    hasNext: false,
    hasPrev: false,
  });
  const [waitlistPage, setWaitlistPage] = React.useState(1);
  const todayIstKey = React.useMemo(() => getIstDayKey(new Date().toISOString()), []);
  const yesterdayIstKey = React.useMemo(
    () => shiftIstDayKey(todayIstKey, -1),
    [todayIstKey]
  );
  const [selectedDate, setSelectedDate] = React.useState("");
  const bookingsAbortRef = React.useRef<AbortController | null>(null);
  const bookingsReqIdRef = React.useRef(0);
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
  const [verifyCheckInTarget, setVerifyCheckInTarget] =
    React.useState<ReceptionBooking | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  React.useEffect(() => {
    setPage(1);
  }, [filter, debouncedSearch, selectedDate, pageSize]);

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

  const loadBookings = React.useCallback(
    async (opts?: { showTableSpinner?: boolean }) => {
      bookingsAbortRef.current?.abort();
      const controller = new AbortController();
      bookingsAbortRef.current = controller;
      const reqId = ++bookingsReqIdRef.current;

      if (opts?.showTableSpinner) setTableLoading(true);
      try {
        const params = new URLSearchParams({
          tab: filter,
          page: String(Math.max(1, page)),
          limit: String(Math.max(1, Math.min(50, pageSize))),
        });
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (selectedDate) params.set("date", selectedDate);

        const response = await fetch(`/api/reception/bookings?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = (await response.json().catch(() => ({}))) as {
          bookings?: ReceptionBooking[];
          auditLogs?: AuditLogEntry[];
          stats?: ReceptionStats;
          pagination?: PaginationMeta;
          error?: string;
        };
        if (reqId !== bookingsReqIdRef.current) return;
        if (!response.ok) {
          throw new Error(result.error || "Could not load reception bookings.");
        }
        const safeRows = Array.isArray(result.bookings) ? result.bookings : [];
        setBookings(safeRows);
        setAuditLogs(Array.isArray(result.auditLogs) ? result.auditLogs : []);
        if (result.stats) setStats(result.stats);
        if (result.pagination) {
          const safeTotal = Math.max(0, result.pagination.total || 0);
          const safeLimit = Math.max(1, result.pagination.limit || pageSize);
          const safeTotalPages = Math.max(1, result.pagination.totalPages || Math.ceil(safeTotal / safeLimit));
          const safePage = Math.min(Math.max(1, result.pagination.page || 1), safeTotalPages);
          setPagination({
            page: safePage,
            limit: safeLimit,
            total: safeTotal,
            totalPages: safeTotalPages,
            hasNext: safePage < safeTotalPages,
            hasPrev: safePage > 1,
          });
          if (safePage !== page) setPage(safePage);
        } else {
          setPagination({
            page: 1,
            limit: pageSize,
            total: safeRows.length,
            totalPages: 1,
            hasNext: false,
            hasPrev: false,
          });
        }
        setFetchError("");
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        if (reqId !== bookingsReqIdRef.current) return;
        const msg = err instanceof Error ? err.message : "Could not load reception bookings.";
        setFetchError(msg);
      } finally {
        if (reqId === bookingsReqIdRef.current) {
          setTableLoading(false);
        }
      }
    },
    [debouncedSearch, filter, page, pageSize, selectedDate]
  );

  React.useEffect(() => {
    return () => {
      bookingsAbortRef.current?.abort();
    };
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
      "chip-requests.updated",
      "chip-custody.updated",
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
      .then(() =>
        Promise.all([loadFloorTables(), loadWaitlist(), loadTokenAllocations()])
      )
      .catch(() => undefined);

    const timer = window.setInterval(() => {
      void loadBookings().catch(() => undefined);
    }, 15_000);
    return () => {
      active = false;
      window.clearInterval(timer);
      void active;
    };
  }, [canView, hydrated, loadBookings, loadFloorTables, loadTokenAllocations, loadWaitlist]);

  React.useEffect(() => {
    if (!hydrated || !canView) return;
    let active = true;
    void loadBookings({ showTableSpinner: !loading }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView, hydrated, filter, page, pageSize, debouncedSearch, selectedDate]);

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
      setVerifyCheckInTarget(null);
      await Promise.all([loadBookings(), loadTokenAllocations()]);
      toast.success(
        `${booking.fullName} checked in. GR can now give chips & record the time on /gr.`
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not check in guest."
      );
      await loadBookings().catch(() => undefined);
    } finally {
      setActingId("");
    }
  };

  const handleCheckOut = async (
    booking: ReceptionBooking,
    overrideReason?: string
  ) => {
    if (!canManageCheckIn) return;
    setActingId(booking.id);
    try {
      const response = await fetch(
        `/api/reception/bookings/${booking.id}/check-out`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            confirmed: true,
            ...(overrideReason?.trim()
              ? { overrideReason: overrideReason.trim() }
              : {}),
          }),
        }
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

  // Bookings are now paginated & filtered on the server (crash-proof at any scale)
  const filteredBookings = bookings;
  const waitlistPageSize = 6;
  const waitlistTotalPages = Math.max(1, Math.ceil(waitlist.length / waitlistPageSize));
  const safeWaitlistPage = Math.min(waitlistPage, waitlistTotalPages);
  const pagedWaitlist = React.useMemo(
    () =>
      waitlist.slice(
        (safeWaitlistPage - 1) * waitlistPageSize,
        safeWaitlistPage * waitlistPageSize
      ),
    [waitlist, safeWaitlistPage]
  );

  React.useEffect(() => {
    if (waitlistPage > waitlistTotalPages) setWaitlistPage(waitlistTotalPages);
  }, [waitlistPage, waitlistTotalPages]);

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
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5"
      >
        <SummaryCard
          title="Active Bookings"
          value={stats.totalBookings}
          subtitle="All live tables & guests"
          icon={<Users className="h-4 w-4" />}
        />
        <SummaryCard
          title="Pending Check-In"
          value={stats.pendingCheckIn}
          subtitle="Ready for verification"
          icon={<Clock3 className="h-4 w-4" />}
          accent="gold"
        />
        <SummaryCard
          title="Playing Now"
          value={stats.checkedIn}
          subtitle="Checked in & live timer"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <SummaryCard
          title="Food Orders"
          value={stats.withFoodOrders}
          subtitle="Active guest orders"
          icon={<Coffee className="h-4 w-4" />}
          accent="gold"
        />
        <SummaryCard
          title="Cancel / Expired"
          value={(stats.cancelled ?? 0) + (stats.expired ?? 0)}
          subtitle={`${stats.cancelled ?? 0} cancelled · ${stats.expired ?? 0} expired`}
          icon={<X className="h-4 w-4" />}
        />
      </section>

      {/* Primary Separated Queues: Check-In (Priority #1) vs Check-Out */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => {
            setShowNotifications(false);
            setFilter("CHECK_IN");
          }}
          className={`flex cursor-pointer items-center justify-between gap-4 rounded-2xl border-2 p-4 text-left transition ${
            !showNotifications && filter === "CHECK_IN"
              ? "border-[#C9687A] bg-[#FDF2F4] shadow-[0_8px_22px_-12px_rgba(201,104,122,0.5)]"
              : "border-[#E5E7EB] bg-white hover:border-[#F0B8C2] hover:bg-[#FDF2F4]/40"
          }`}
        >
          <div className="flex items-center gap-3.5">
            <span
              className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${
                !showNotifications && filter === "CHECK_IN"
                  ? "bg-[#C9687A] text-white"
                  : "bg-[#FDF2F4] text-[#A84D5F]"
              }`}
            >
              <UserCheck className="h-5 w-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <p className="text-sm font-bold text-[#111827]">
                  1. Check-In Queue
                </p>
                <span className="rounded-full bg-[#C9687A]/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#A84D5F]">
                  Priority
                </span>
              </div>
              <p className="text-xs text-[#6B7280]">
                Verify arriving guests &amp; approve tables first
              </p>
            </div>
          </div>
          <span className="font-mono text-3xl font-extrabold tabular-nums text-[#A84D5F]">
            {stats.pendingCheckIn}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setShowNotifications(false);
            setFilter("CHECK_OUT");
          }}
          className={`flex cursor-pointer items-center justify-between gap-4 rounded-2xl border-2 p-4 text-left transition ${
            !showNotifications && filter === "CHECK_OUT"
              ? "border-emerald-500 bg-emerald-50/75 shadow-[0_8px_22px_-12px_rgba(5,150,105,0.4)]"
              : "border-[#E5E7EB] bg-white hover:border-emerald-300 hover:bg-emerald-50/30"
          }`}
        >
          <div className="flex items-center gap-3.5">
            <span
              className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${
                !showNotifications && filter === "CHECK_OUT"
                  ? "bg-emerald-600 text-white"
                  : "bg-emerald-50 text-emerald-700"
              }`}
            >
              <LogOut className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-[#111827]">
                2. Check-Out Queue
              </p>
              <p className="text-xs text-[#6B7280]">
                Manage breaks &amp; depart seated players
              </p>
            </div>
          </div>
          <span className="font-mono text-3xl font-extrabold tabular-nums text-emerald-700">
            {stats.checkedIn}
          </span>
        </button>
      </div>

      {/* Priority alert when Reception is on another tab and someone arrives */}
      {filter !== "CHECK_IN" && stats.pendingCheckIn > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] px-4 py-2.5 text-xs">
          <span className="inline-flex items-center gap-2 font-semibold text-[#A84D5F]">
            <Clock3 className="h-4 w-4 text-[#C9687A]" />
            {stats.pendingCheckIn} guest{stats.pendingCheckIn === 1 ? " is" : "s are"} waiting in the Check-In Queue.
          </span>
          <button
            type="button"
            onClick={() => setFilter("CHECK_IN")}
            className="cursor-pointer rounded-lg bg-[#C9687A] px-3 py-1 text-xs font-semibold text-white transition hover:bg-[#A84D5F]"
          >
            Go to Check-In →
          </button>
        </div>
      )}

      {/* Search, Secondary Tabs (+ Notifications Button) & Calendar Filter */}
      <Card className="border-[#E5E7EB] bg-white shadow-xs">
        <CardContent className="space-y-3 p-3.5 sm:p-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
              placeholder={
                showNotifications
                  ? "Search notifications by player, action, or staff..."
                  : "Search name, Player ID, Booking ID, mobile, or table..."
              }
              containerClassName="w-full xl:max-w-sm"
            />

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "CHECK_IN", label: `Check-In (${stats.pendingCheckIn})` },
                  { id: "CHECK_OUT", label: `Check-Out (${stats.checkedIn})` },
                  { id: "WITH_FOOD", label: `Food (${stats.withFoodOrders})` },
                  { id: "CHECKED_OUT", label: `Departed (${stats.checkedOut ?? 0})` },
                  { id: "CANCELLED", label: `Cancelled (${stats.cancelled ?? 0})` },
                  { id: "EXPIRED", label: `Expired (${stats.expired ?? 0})` },
                  { id: "ALL", label: `All Active (${stats.totalBookings})` },
                ] as const
              ).map((item) => {
                const isActive = !showNotifications && filter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setShowNotifications(false);
                      setFilter(item.id);
                    }}
                    className={`min-h-9 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      isActive
                        ? item.id === "CHECK_OUT"
                          ? "border-emerald-600 bg-emerald-600 text-white shadow-xs"
                          : "border-[#C9687A] bg-[#C9687A] text-white shadow-xs"
                        : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563] hover:bg-[#FDF2F4] hover:text-[#111827]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}

              <span
                aria-hidden="true"
                className="mx-0.5 hidden h-5 w-px bg-[#E5E7EB] sm:inline-block"
              />

              <button
                type="button"
                aria-pressed={showNotifications}
                onClick={() => setShowNotifications((prev) => !prev)}
                className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  showNotifications
                    ? "border-[#111827] bg-[#111827] text-white shadow-xs"
                    : "border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F] hover:border-[#C9687A] hover:bg-[#C9687A] hover:text-white"
                }`}
              >
                <Bell className="h-3.5 w-3.5 shrink-0" />
                <span>Notifications ({auditLogs.length})</span>
              </button>
            </div>
          </div>

          {!showNotifications && (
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
          )}
        </CardContent>
      </Card>

      {/* Inline Notifications Panel (shown when Notifications button is clicked) */}
      {showNotifications ? (
        <Card className="overflow-hidden border-[#F6D8DD] bg-white shadow-[0_6px_24px_-6px_rgba(15,23,42,0.10)]">
          <CardHeader className="flex flex-col gap-3 border-b border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Bell className="h-4 w-4 text-[#A84D5F]" />
                Check-In &amp; Check-Out Notifications
                <span className="rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-2 py-0.5 font-mono text-[11px] font-bold text-[#A84D5F] tabular-nums">
                  {auditLogs.length}
                </span>
              </CardTitle>
              <CardDescription className="text-xs">
                Latest door check-ins, check-outs, bookings, and chip events with exact IST date &amp; time.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowNotifications(false)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-[#374151] transition hover:border-[#C9687A] hover:text-[#A84D5F] cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Back to Queue
              </button>
              <Link
                href="/reception/activity"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F0B8C2] bg-white px-3 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#C9687A] hover:text-white"
              >
                <History className="h-3.5 w-3.5" />
                View Full Log ({auditLogs.length})
              </Link>
            </div>
          </CardHeader>
          <CardContent className="p-3 sm:p-4">
            {(() => {
              const q = search.trim().toLowerCase();
              const visibleLogs = q
                ? auditLogs.filter(
                    (log) =>
                      (log.details ?? "").toLowerCase().includes(q) ||
                      log.actorName.toLowerCase().includes(q) ||
                      log.action.toLowerCase().includes(q)
                  )
                : auditLogs;

              if (visibleLogs.length === 0) {
                return (
                  <p className="py-10 text-center text-xs text-[#4B5563]">
                    {q
                      ? "No notifications match your search."
                      : "Check-in and check-out notifications will appear here live."}
                  </p>
                );
              }

              return (
                <ul className="space-y-2">
                  {visibleLogs.map((log) => {
                    const meta = activityVisualMeta(log.action);
                    const Icon = meta.icon;
                    return (
                      <li
                        key={log.id}
                        className={`flex flex-col gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-3 text-xs transition hover:bg-[#F8FAFC] sm:flex-row sm:items-center sm:justify-between ${meta.rowAccent}`}
                      >
                        <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
                          <span
                            className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border sm:mt-0 ${meta.iconClass}`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                              >
                                {meta.label}
                              </span>
                              <span className="break-words font-medium text-[#111827]">
                                {log.details}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-[#6B7280]">
                              by {log.actorName}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 self-start rounded-lg border px-2.5 py-1 font-sans text-[11px] font-bold tabular-nums sm:self-center ${meta.timeClass}`}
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
              );
            })()}
          </CardContent>
        </Card>
      ) : (
      <>

      {/* Fetch Error Banner (never crashes UI) */}
      {fetchError && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F0B8C2] bg-[#FEF2F2] px-4 py-3 text-xs text-[#A84D5F]">
          <span>{fetchError}</span>
          <button
            type="button"
            onClick={() => void loadBookings({ showTableSpinner: true })}
            className="cursor-pointer rounded-lg border border-[#F0B8C2] bg-white px-3 py-1 font-semibold hover:bg-[#FDF2F4]"
          >
            Retry
          </button>
        </div>
      )}

      {/* Guest Bookings — Separated Queues & Server+Client Paginated Table */}
      {filteredBookings.length === 0 && !tableLoading ? (
        <Card className="border-[#E5E7EB] bg-white">
          <CardContent className="flex flex-col items-center px-5 py-8 text-center">
            <span className="grid h-11 w-11 place-items-center rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]">
              {filter === "CHECK_OUT" ? (
                <LogOut className="h-5 w-5" />
              ) : (
                <UserCheck className="h-5 w-5" />
              )}
            </span>
            <h2 className="mt-3 text-base font-semibold text-[#111827]">
              {search.trim() || selectedDate
                ? "No guests match your search or date filter"
                : filter === "CHECK_IN"
                  ? "No guests waiting to check in"
                  : filter === "CHECK_OUT"
                    ? "No guests currently checked in"
                    : filter === "CHECKED_OUT"
                      ? "No departed visits recorded yet"
                      : "No guests in this view"}
            </h2>
            <p className="mt-1 max-w-lg text-sm text-[#4B5563]">
              {search.trim() || selectedDate
                ? "Try clearing the search box or switching to All Dates."
                : filter === "CHECK_IN" && stats.checkedIn > 0
                  ? `${stats.checkedIn} guest${stats.checkedIn === 1 ? " is" : "s are"} currently inside the club in the Check-Out Queue.`
                  : "New bookings and door updates appear here automatically."}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {filter === "CHECK_IN" && !search.trim() && !selectedDate && stats.checkedIn > 0 && (
                <button
                  type="button"
                  onClick={() => setFilter("CHECK_OUT")}
                  className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700"
                >
                  <LogOut className="h-4 w-4" />
                  Open Check-Out Queue ({stats.checkedIn})
                </button>
              )}
              {(search.trim() || selectedDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setSelectedDate("");
                  }}
                  className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 text-sm font-semibold text-[#374151] transition hover:border-[#F0B8C2] hover:bg-[#FDF2F4]"
                >
                  <X className="h-4 w-4" />
                  Clear search &amp; date
                </button>
              )}
            </div>
          </CardContent>
        </Card>
      ) : (
        <div
          className={`overflow-hidden rounded-xl border bg-white shadow-[0_6px_24px_-6px_rgba(15,23,42,0.10)] ${
            filter === "CHECK_OUT" ? "border-emerald-200" : "border-[#E5E7EB]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F8FAFC] px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[#111827]">
              <span
                className={`h-2 w-2 rounded-full ${
                  filter === "CHECK_OUT"
                    ? "bg-emerald-500"
                    : filter === "CHECK_IN"
                      ? "bg-[#C9687A]"
                      : "bg-[#6B7280]"
                }`}
              />
              <span>
                {filter === "CHECK_IN"
                  ? "Check-In Queue · First-come, first-served"
                  : filter === "CHECK_OUT"
                    ? "Check-Out Queue · Currently inside club"
                    : filter === "CHECKED_OUT"
                      ? "Departed Visits History"
                      : filter === "WITH_FOOD"
                        ? "Active Guests with Food Orders"
                        : filter === "CANCELLED"
                          ? "Cancelled Bookings"
                          : filter === "EXPIRED"
                            ? "Expired Bookings"
                            : "All Active Bookings (Check-In First)"}
              </span>
            </div>
            {tableLoading && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#A84D5F]">
                <RefreshCw className="h-3 w-3 animate-spin" />
                Updating page…
              </span>
            )}
          </div>

          <div className={`overflow-x-auto transition-opacity ${tableLoading ? "opacity-60" : "opacity-100"}`}>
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
                  const isCancelled = booking.bookingState === "CANCELLED";
                  const isExpired = booking.bookingState === "EXPIRED";
                  const isClosed = isCancelled || isExpired;
                  const isPendingTable =
                    !isClosed && booking.bookingStatus === "PENDING_REVIEW";
                  const isKycApproved = booking.kycStatus === "APPROVED";
                  const playerCode =
                    booking.playerCode ||
                    `PK-${booking.userId.slice(0, 6).toUpperCase()}`;
                  const bookingCode =
                    booking.bookingCode || booking.id.slice(0, 8).toUpperCase();
                  const isBusy = actingId === booking.id;
                  const alloc =
                    booking.tokenSummary ?? tokenAllocations[booking.id];
                  const totalVisits = booking.totalVisits ?? 1;

                  return (
                    <tr
                      key={booking.id}
                      className="reception-guest-card align-middle transition-colors hover:bg-[#FDF2F4]/35"
                    >
                      {/* Member Photo + Name + Player ID + Booking ID + KYC */}
                      <td className="px-4 py-3">
                        <div className="flex min-w-[220px] max-w-[280px] items-center gap-2.5">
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
                            <div className="mt-0.5 flex flex-wrap items-center gap-1 font-mono text-[10px]">
                              <span className="rounded bg-[#FDF2F4] px-1.5 py-0.5 font-semibold text-[#A84D5F]">
                                {playerCode}
                              </span>
                              <span className="rounded border border-[#E5E7EB] bg-[#F8FAFC] px-1.5 py-0.5 font-medium text-[#4B5563]">
                                #{bookingCode}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 font-sans font-semibold ${
                                  isKycApproved
                                    ? "bg-emerald-50 text-emerald-700"
                                    : "bg-amber-50 text-amber-800"
                                }`}
                              >
                                {isKycApproved ? "KYC OK" : booking.kycStatus}
                              </span>
                            </div>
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
                                isCancelled
                                  ? "Cancelled"
                                  : isExpired
                                    ? "Expired"
                                    : isCheckedOut
                                      ? "Checked Out"
                                      : isCheckedIn
                                        ? isOnBreak
                                          ? "On Break"
                                          : "Playing"
                                        : isPendingTable
                                          ? "Awaiting Table"
                                          : "Confirmed"
                              }
                              variant={
                                isClosed || isCheckedOut
                                  ? "neutral"
                                  : isCheckedIn
                                    ? isOnBreak
                                      ? "warning"
                                      : "success"
                                    : isPendingTable
                                      ? "warning"
                                      : "info"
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
                              {booking.seatInAt ? (
                                <BookingPlayTimer booking={booking} />
                              ) : (
                                <span className="rounded bg-[#FDF2F4] px-1.5 py-0.5 text-[10px] font-semibold text-[#A84D5F]">
                                  Awaiting GR chips
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#6B7280]">
                              {isOnBreak ? "Paused · " : "In "}
                              {formatClubTime(booking.checkedInAt)}
                            </p>
                            {alloc ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#A84D5F]">
                                <Coins className="h-3 w-3" />
                                {alloc.tokensAllocated} chips · {alloc.amountInr.toLocaleString("en-IN")}
                                {alloc.givenAt
                                  ? ` · GR ${formatClubTime(alloc.givenAt)}`
                                  : ""}
                              </span>
                            ) : booking.seatInAt ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700">
                                Chips handed · Timer live
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <div className="space-y-0.5 text-xs">
                            <p className="font-mono text-[#111827]">
                              {new Date(booking.requestedAt).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </p>
                            <p className="text-[11px] text-[#6B7280]">
                              {isCancelled
                                ? "Cancelled"
                                : isExpired
                                  ? "Expired"
                                  : "Booked"}
                            </p>
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      {(canManageCheckIn || filter === "CHECKED_OUT") && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {isClosed ? (
                            <span className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#6B7280]">
                              Closed
                            </span>
                          ) : isCheckedOut ? (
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
                              onClick={() => setVerifyCheckInTarget(booking)}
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
          <ReceptionPaginationBar
            pagination={pagination}
            pageSize={pageSize}
            loading={tableLoading}
            onPageChange={(next) => setPage(next)}
            onPageSizeChange={(nextSize) => setPageSize(nextSize)}
            label={
              filter === "CHECK_IN"
                ? "waiting check-in"
                : filter === "CHECK_OUT"
                  ? "inside club"
                  : filter === "CHECKED_OUT"
                    ? "departed visits"
                    : "bookings"
            }
          />
        </div>
      )}

      {/* Table Waiting List Queue (client-side paginated) */}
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
            {pagedWaitlist.map((entry) => (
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
                      {entry.tableLabel}
                      {entry.chairLabel ? ` · ${entry.chairLabel}` : " · Any Seat"} ·{" "}
                      {entry.zone}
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
          {waitlist.length > waitlistPageSize && (
            <ReceptionPaginationBar
              pagination={{
                page: safeWaitlistPage,
                limit: waitlistPageSize,
                total: waitlist.length,
                totalPages: waitlistTotalPages,
                hasNext: safeWaitlistPage < waitlistTotalPages,
                hasPrev: safeWaitlistPage > 1,
              }}
              pageSize={waitlistPageSize}
              loading={false}
              onPageChange={(next) => setWaitlistPage(next)}
              onPageSizeChange={() => undefined}
              showPageSizeSelector={false}
              label="waiting"
            />
          )}
        </Card>
      )}
      </>
      )}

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

      {/* Verify Guest & Check-In Modal */}
      <CheckInVerifyModal
        booking={verifyCheckInTarget}
        busy={Boolean(
          verifyCheckInTarget && actingId === verifyCheckInTarget.id
        )}
        onClose={() => {
          if (!actingId) setVerifyCheckInTarget(null);
        }}
        onConfirm={() => {
          if (verifyCheckInTarget) {
            void handleCheckIn(verifyCheckInTarget);
          }
        }}
        onPreviewDoc={(guestName, doc) => {
          const fullDoc = verifyCheckInTarget?.documents?.find(
            (d) => d.field === doc.field
          );
          if (fullDoc) setDocPreview({ guestName, doc: fullDoc });
        }}
      />

      {/* Check-Out Checklist & Authorization Modal */}
      <CheckoutChecklistModal
        booking={checkOutTarget}
        nextWaiterName={
          checkOutTarget
            ? (waitlist.find(
                (w) =>
                  w.tableId === checkOutTarget.tableId &&
                  (!w.chairLabel ||
                    checkOutTarget.chairs.includes(w.chairLabel)) &&
                  w.queuePosition === 1
              )?.memberName ?? null)
            : null
        }
        busy={Boolean(checkOutTarget && actingId === checkOutTarget.id)}
        onClose={() => {
          if (!actingId) setCheckOutTarget(null);
        }}
        onConfirm={(_bookingId, overrideReason) => {
          if (checkOutTarget) {
            void handleCheckOut(checkOutTarget, overrideReason);
          }
        }}
      />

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

      {/* Chip & amount allocation moved to GR Dashboard (/gr) with given-time picker */}
    </main>
  );
}

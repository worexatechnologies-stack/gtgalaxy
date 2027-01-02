"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Coins,
  LogIn,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  Spade,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  ErrorBanner,
  LoadingState,
  PageHeader,
  Pagination,
} from "@/components/ui";
import { useMarkSidebarViewed } from "@/hooks/useMarkSidebarViewed";
import { usePagination } from "@/hooks/usePagination";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { cn } from "@/utils";

type AuditLogEntry = {
  id: string;
  action: string;
  details: string | null;
  actorName: string;
  createdAt: string;
};

type LogFilter = "ALL" | "CHECKED_IN" | "CHECKED_OUT" | "BOOKINGS" | "TOKENS" | "OTHER";

function currentIstDayKey(): string {
  const nowIst = new Date(Date.now() + 330 * 60 * 1000);
  return `${nowIst.getUTCFullYear()}-${String(nowIst.getUTCMonth() + 1).padStart(2, "0")}-${String(nowIst.getUTCDate()).padStart(2, "0")}`;
}

function shiftIstDayKey(dayKey: string, deltaDays: number): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays, 12));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
}

function istDayKey(iso: string): string {
  const ist = new Date(new Date(iso).getTime() + 330 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
}

function formatDayHeading(dayKey: string): string {
  const nowIst = new Date(Date.now() + 330 * 60 * 1000);
  const todayKey = `${nowIst.getUTCFullYear()}-${String(nowIst.getUTCMonth() + 1).padStart(2, "0")}-${String(nowIst.getUTCDate()).padStart(2, "0")}`;
  const yIst = new Date(Date.now() + 330 * 60 * 1000 - 24 * 60 * 60 * 1000);
  const yesterdayKey = `${yIst.getUTCFullYear()}-${String(yIst.getUTCMonth() + 1).padStart(2, "0")}-${String(yIst.getUTCDate()).padStart(2, "0")}`;

  const [y, m, d] = dayKey.split("-").map(Number);
  const readable = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, d, 12)));

  if (dayKey === todayKey) return `Today · ${readable}`;
  if (dayKey === yesterdayKey) return `Yesterday · ${readable}`;
  return readable;
}

function formatIstTime(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

function classifyLog(action: string): Exclude<LogFilter, "ALL"> {
  if (action === "CHECKED_IN") return "CHECKED_IN";
  if (action === "CHECKED_OUT" || action === "CHECKED_OUT_OVERRIDE") return "CHECKED_OUT";
  if (action.startsWith("BOOKING_")) return "BOOKINGS";
  if (
    action.startsWith("TOKEN_") ||
    action.startsWith("CHIP_REQUEST_") ||
    action.startsWith("CHIP_ISSUE") ||
    action.startsWith("CHIP_RETURN") ||
    action.startsWith("CHIP_DEALER")
  ) return "TOKENS";
  return "OTHER";
}

const FRIENDLY_ACTION_LABELS: Record<string, string> = {
  CHECKED_IN: "Checked In",
  CHECKED_OUT: "Checked Out",
  CHECKED_OUT_OVERRIDE: "Checked Out (Override)",
  SEAT_CHANGED: "Seat Changed",
  SEAT_IN_TIMER_STARTED: "Timer Started",
  PLAYER_PAUSED_OUT_OF_CHIPS: "Paused · 0 Chips",
  PLAYER_GAME_ROUND_RECORDED: "Round Result",
  CHIP_REQUEST_CREATED: "Chip Request",
  CHIP_REQUEST_EXTRA: "Extra Chip Request",
  CHIP_REQUEST_VERIFIED: "Payment Verified",
  CHIP_REQUEST_REJECTED: "Payment Rejected",
  CHIP_REQUEST_CANCELLED: "Request Cancelled",
  CHIP_ISSUED: "Coins Issued",
  CHIP_GR_HANDED_TO_MEMBER: "Coins Handed to Player",
  CHIP_RETURN_SUBMITTED: "Off Loading Sent",
  CHIP_RETURN_RECONCILED: "Off Loading Settled",
};

function formatReadableDetails(action: string, raw: string | null): string {
  if (!raw) return "Activity recorded.";
  const text = raw
    .replace(/\s*·\s*Time:\s*[^·]+IST/gi, "")
    .replace(/\s*·\s*Forwarded to Cashier \(Pending\)/gi, "")
    .replace(/\s*·\s*Physical count confirmed\s*·\s*Vault updated/gi, "")
    .replace(/\(CASH\s+Ref:\s*cash\)/gi, "(Cash)")
    .replace(/\(UPI\s+Ref:\s*([^)]+)\)/gi, "(UPI · $1)")
    .replace(/\s*·\s*cash\s*$/i, "")
    .replace(/\s*\[EXTRA\]/gi, "")
    .trim();

  if (action === "CHIP_REQUEST_CREATED" || action === "CHIP_REQUEST_EXTRA") {
    const m = /^(\S+)\s*·\s*([^·]+?)\s*·\s*Invested\s+([\d,]+)\s*→\s*([\d,]+)\s*chips?\s*\(([^)]+)\)\s*·\s*(\w+)/i.exec(text);
    if (m) {
      const [, code, player, cash, chips, coins, method] = m;
      const verb = action === "CHIP_REQUEST_EXTRA" ? "requested extra" : "requested";
      return `${player.trim()} ${verb} ${chips} chips (${coins}) for ${cash} (${method}) · ${code}`;
    }
  }

  if (action === "CHIP_REQUEST_VERIFIED") {
    const m = /^(\S+)\s*·\s*([^·]+?)\s*·\s*Invested\s+([\d,]+)\s*→\s*([\d,]+)\s*chips?\s*\(([^)]+)\)\s*marked Payment Verified/i.exec(text);
    if (m) {
      const [, code, player, cash, chips, method] = m;
      return `Verified ${cash} (${method}) for ${player.trim()} → ${chips} chips · ${code}`;
    }
  }

  if (action === "CHIP_ISSUED") {
    const m = /^(\S+)\s*\(from\s+([^)]+)\)\s*·\s*([^·]+?)\s*·\s*([\d,]+)\s*\(([^)]+)\)/i.exec(text);
    if (m) {
      const [, ci, cr, player, chips, coins] = m;
      return `Issued ${chips} chips (${coins}) to GR for ${player.trim()} · ${ci} / ${cr}`;
    }
  }

  if (action === "SEAT_IN_TIMER_STARTED" || action === "CHIP_GR_HANDED_TO_MEMBER") {
    const m = /^(\S+)\s*·\s*([^·]+?)\s+at\s+([^·]+?)\s*·\s*GR handed\s+([\d,]+)\s*\(([^)]+)\)/i.exec(text);
    if (m) {
      const [, ci, player, table, chips, coins] = m;
      const suffix = action === "SEAT_IN_TIMER_STARTED" ? " · timer started" : "";
      return `GR handed ${chips} chips (${coins}) to ${player.trim()} at ${table.trim()}${suffix} · ${ci}`;
    }
  }

  if (action === "CHIP_REQUEST_REJECTED") {
    return text.replace(/marked Payment Rejected/i, "— payment rejected");
  }

  return text
    .replace(/\s*·\s*·\s*/g, " · ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function activityVisualMeta(action: string) {
  const friendlyLabel =
    FRIENDLY_ACTION_LABELS[action] ??
    action
      .toLowerCase()
      .replaceAll("_", " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());

  if (action === "CHECKED_IN" || action === "SEAT_IN_TIMER_STARTED") {
    return {
      label: friendlyLabel,
      icon: LogIn,
      iconClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
      badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-800",
      rowAccent: "border-l-4 border-l-emerald-500",
      timeClass: "text-emerald-700 bg-emerald-50 border-emerald-200",
    };
  }
  if (action === "CHECKED_OUT" || action === "CHECKED_OUT_OVERRIDE") {
    return {
      label: friendlyLabel,
      icon: LogOut,
      iconClass: "border-orange-200 bg-orange-50 text-orange-700",
      badgeClass: "border-orange-200 bg-orange-50 text-orange-800",
      rowAccent: "border-l-4 border-l-orange-500",
      timeClass: "text-orange-700 bg-orange-50 border-orange-200",
    };
  }
  if (action.startsWith("BOOKING_") || action === "SEAT_CHANGED") {
    return {
      label: friendlyLabel,
      icon: Spade,
      iconClass: "border-blue-200 bg-blue-50 text-blue-700",
      badgeClass: "border-blue-200 bg-blue-50 text-blue-800",
      rowAccent: "border-l-4 border-l-blue-500",
      timeClass: "text-blue-700 bg-blue-50 border-blue-200",
    };
  }
  if (
    action.startsWith("TOKEN_") ||
    action.startsWith("CHIP_REQUEST_") ||
    action.startsWith("CHIP_ISSUE") ||
    action.startsWith("CHIP_RETURN") ||
    action.startsWith("CHIP_DEALER") ||
    action === "CHIP_GR_HANDED_TO_MEMBER"
  ) {
    return {
      label: friendlyLabel,
      icon: Coins,
      iconClass: "border-amber-200 bg-amber-50 text-amber-700",
      badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
      rowAccent: "border-l-4 border-l-amber-500",
      timeClass: "text-amber-800 bg-amber-50 border-amber-200",
    };
  }
  return {
    label: friendlyLabel,
    icon: ShieldCheck,
    iconClass: "border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]",
    badgeClass: "border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]",
    rowAccent: "border-l-4 border-l-[#C9687A]",
    timeClass: "text-[#A84D5F] bg-[#FDF2F4] border-[#F0B8C2]",
  };
}

export function CheckInActivityView() {
  const todayKey = React.useMemo(() => currentIstDayKey(), []);
  const yesterdayKey = React.useMemo(
    () => shiftIstDayKey(todayKey, -1),
    [todayKey]
  );

  const [logs, setLogs] = React.useState<AuditLogEntry[]>([]);
  const [availableDates, setAvailableDates] = React.useState<string[]>([]);
  const [selectedDate, setSelectedDate] = React.useState<string>("");
  const [loading, setLoading] = React.useState(true);
  useMarkSidebarViewed("reception-activity", !loading);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const [filter, setFilter] = React.useState<LogFilter>("ALL");
  const [search, setSearch] = React.useState("");
  const seenIdsRef = React.useRef<Set<string> | null>(null);

  const loadLogs = React.useCallback(
    async (isManual = false, dateOverride?: string) => {
      if (isManual) setRefreshing(true);
      const activeDate = dateOverride !== undefined ? dateOverride : selectedDate;
      try {
        const query = activeDate
          ? `?date=${encodeURIComponent(activeDate)}`
          : "";
        const response = await fetch(`/api/reception/audit-logs${query}`, {
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error(`Could not load activity log (${response.status}).`);
        }
        const data = (await response.json()) as {
          auditLogs?: AuditLogEntry[];
          availableDates?: string[];
        };
        const next = data.auditLogs ?? [];
        setLogs(next);
        setError(null);
        if (Array.isArray(data.availableDates)) {
          setAvailableDates(data.availableDates);
        }

        if (seenIdsRef.current === null) {
          seenIdsRef.current = new Set(next.map((entry) => entry.id));
        } else if (!activeDate || activeDate === todayKey) {
          const fresh = next.filter((entry) => !seenIdsRef.current!.has(entry.id));
          for (const entry of next) seenIdsRef.current.add(entry.id);
          const latestDoor = fresh.find(
            (entry) =>
              entry.action === "CHECKED_IN" || entry.action === "CHECKED_OUT"
          );
          if (latestDoor) {
            toast.info(
              latestDoor.action === "CHECKED_IN"
                ? `Checked In · ${formatIstTime(latestDoor.createdAt)}`
                : `Checked Out · ${formatIstTime(latestDoor.createdAt)}`,
              {
                id: `door-${latestDoor.id}`,
                description: latestDoor.details ?? latestDoor.actorName,
              }
            );
          }
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Could not load activity log."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedDate, todayKey]
  );

  React.useEffect(() => {
    void loadLogs(false, selectedDate);
  }, [selectedDate, loadLogs]);

  React.useEffect(() => {
    const timer = window.setInterval(() => void loadLogs(false), 20_000);
    return () => window.clearInterval(timer);
  }, [loadLogs]);

  const applyDate = (nextDate: string) => {
    setSelectedDate(nextDate);
  };

  useRealtimeRefresh(
    [
      "checkin.updated",
      "attendance.updated",
      "booking.updated",
      "tokens.updated",
      "waitlist.updated",
    ],
    React.useCallback(() => {
      void loadLogs(false);
    }, [loadLogs])
  );

  const counts = React.useMemo(() => {
    let checkedIn = 0;
    let checkedOut = 0;
    let bookings = 0;
    let tokens = 0;
    for (const log of logs) {
      const cat = classifyLog(log.action);
      if (cat === "CHECKED_IN") checkedIn += 1;
      else if (cat === "CHECKED_OUT") checkedOut += 1;
      else if (cat === "BOOKINGS") bookings += 1;
      else if (cat === "TOKENS") tokens += 1;
    }
    return { total: logs.length, checkedIn, checkedOut, bookings, tokens };
  }, [logs]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (filter !== "ALL" && classifyLog(log.action) !== filter) return false;
      if (!q) return true;
      return (
        log.action.toLowerCase().includes(q) ||
        (log.details ?? "").toLowerCase().includes(q) ||
        log.actorName.toLowerCase().includes(q)
      );
    });
  }, [logs, filter, search]);

  const logsPg = usePagination(filtered, {
    initialPageSize: 25,
    resetKey: `${selectedDate}|${filter}|${search}`,
  });

  const grouped = React.useMemo(() => {
    const map = new Map<string, AuditLogEntry[]>();
    for (const log of logsPg.pageItems) {
      const key = istDayKey(log.createdAt);
      const list = map.get(key) ?? [];
      list.push(log);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [logsPg.pageItems]);

  if (loading) {
    return (
      <LoadingState
        title="Loading Check-In / Out Log"
        description="Fetching live door notifications & IST timestamps..."
      />
    );
  }

  const tabs: Array<{ id: LogFilter; label: string; count: number }> = [
    { id: "ALL", label: "All", count: counts.total },
    { id: "CHECKED_IN", label: "Checked In", count: counts.checkedIn },
    { id: "CHECKED_OUT", label: "Checked Out", count: counts.checkedOut },
    { id: "BOOKINGS", label: "Bookings", count: counts.bookings },
    { id: "TOKENS", label: "Tokens", count: counts.tokens },
    {
      id: "OTHER",
      label: "Waitlist & Other",
      count: Math.max(
        0,
        counts.total -
          counts.checkedIn -
          counts.checkedOut -
          counts.bookings -
          counts.tokens
      ),
    },
  ];

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Check-In & Check-Out Log"
        description="Live door notification stream with exact IST check-in, check-out, booking, and chip token timestamps."
        breadcrumbs={[
          { label: "Front Desk & Floor" },
          { label: "Check-In / Out Log" },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/reception">
              <Button
                variant="outline"
                size="sm"
                leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
              >
                Reception Desk
              </Button>
            </Link>
            <Button
              variant="primary"
              size="sm"
              isLoading={refreshing}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void loadLogs(true)}
            >
              Refresh
            </Button>
          </div>
        }
      />

      {/* KPI Strip */}
      {error && (
        <ErrorBanner
          title="Could not refresh activity log"
          message={error}
          onRetry={() => void loadLogs(true)}
          isRetrying={refreshing}
        />
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_6px_18px_-10px_rgba(15,23,42,0.08)]">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            Total Events
          </p>
          <p className="mt-1 font-sans text-2xl font-extrabold text-[#111827] tabular-nums">
            {counts.total}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-[0_6px_18px_-10px_rgba(15,23,42,0.08)]">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
            Checked In
          </p>
          <p className="mt-1 font-sans text-2xl font-extrabold text-emerald-700 tabular-nums">
            {counts.checkedIn}
          </p>
        </div>
        <div className="rounded-2xl border border-orange-200 bg-orange-50/70 p-4 shadow-[0_6px_18px_-10px_rgba(15,23,42,0.08)]">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-orange-700">
            Checked Out
          </p>
          <p className="mt-1 font-sans text-2xl font-extrabold text-orange-700 tabular-nums">
            {counts.checkedOut}
          </p>
        </div>
        <div className="rounded-2xl border border-[#F6D8DD] bg-[#FDF2F4]/70 p-4 shadow-[0_6px_18px_-10px_rgba(15,23,42,0.08)]">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A84D5F]">
            Bookings &amp; Tokens
          </p>
          <p className="mt-1 font-sans text-2xl font-extrabold text-[#A84D5F] tabular-nums">
            {counts.bookings + counts.tokens}
          </p>
        </div>
      </div>

      {/* Filters, Calendar Date Picker & Search */}
      <Card className="border-[#E5E7EB] bg-white shadow-xs">
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                }}
                placeholder="Search guest, table, seat, or staff..."
                className="h-9.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] pl-9 pr-3 text-sm text-[#111827] placeholder:text-[#6B7280] outline-none transition focus:border-[#C9687A] focus:bg-white focus:ring-2 focus:ring-[#C9687A]/15"
              />
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700 self-start sm:self-auto">
              <Bell className="h-3.5 w-3.5" />
              Live Auto-Updated (IST)
            </span>
          </div>

          {/* Day-by-Day Calendar Filter */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#F6D8DD] bg-[#FDF2F4]/45 p-2.5">
            <span className="inline-flex items-center gap-1.5 px-1 text-[11px] font-bold uppercase tracking-wider text-[#A84D5F]">
              <CalendarDays className="h-3.5 w-3.5 text-[#C9687A]" />
              Day Filter
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyDate("")}
                className={cn(
                  "h-8 rounded-lg border px-2.5 text-xs font-semibold transition cursor-pointer",
                  selectedDate === ""
                    ? "border-[#C9687A] bg-[#C9687A] text-white"
                    : "border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#C9687A] hover:text-[#111827]"
                )}
              >
                All Dates
              </button>
              <button
                type="button"
                onClick={() => applyDate(todayKey)}
                className={cn(
                  "h-8 rounded-lg border px-2.5 text-xs font-semibold transition cursor-pointer",
                  selectedDate === todayKey
                    ? "border-[#C9687A] bg-[#C9687A] text-white"
                    : "border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#C9687A] hover:text-[#111827]"
                )}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => applyDate(yesterdayKey)}
                className={cn(
                  "h-8 rounded-lg border px-2.5 text-xs font-semibold transition cursor-pointer",
                  selectedDate === yesterdayKey
                    ? "border-[#C9687A] bg-[#C9687A] text-white"
                    : "border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#C9687A] hover:text-[#111827]"
                )}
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
                  applyDate(shiftIstDayKey(selectedDate || todayKey, -1))
                }
                className="grid h-8 w-8 place-items-center rounded-lg border border-[#E5E7EB] bg-white text-[#4B5563] transition hover:border-[#C9687A] hover:text-[#A84D5F] cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <input
                type="date"
                max={todayKey}
                value={selectedDate}
                aria-label="Select date to filter check-in and check-out logs"
                onChange={(e) => applyDate(e.target.value)}
                className="h-8 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-semibold text-[#111827] outline-none transition focus:border-[#C9687A] focus:ring-2 focus:ring-[#C9687A]/15"
              />
              <button
                type="button"
                title="Next day"
                aria-label="Next day"
                disabled={!selectedDate || selectedDate >= todayKey}
                onClick={() => {
                  const next = shiftIstDayKey(selectedDate || todayKey, 1);
                  if (next <= todayKey) applyDate(next);
                }}
                className="grid h-8 w-8 place-items-center rounded-lg border border-[#E5E7EB] bg-white text-[#4B5563] transition hover:border-[#C9687A] hover:text-[#A84D5F] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              {selectedDate && (
                <button
                  type="button"
                  onClick={() => applyDate("")}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#F0B8C2] bg-white px-2 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#FDF2F4] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </div>
          </div>

          {availableDates.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#6B7280]">
              <span className="font-semibold">Recent active days:</span>
              {availableDates.slice(0, 7).map((dateKey) => (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => applyDate(dateKey)}
                  className={cn(
                    "rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold transition cursor-pointer",
                    selectedDate === dateKey
                      ? "border-[#C9687A] bg-[#C9687A] text-white"
                      : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563] hover:border-[#C9687A] hover:text-[#A84D5F]"
                  )}
                >
                  {dateKey}
                </button>
              ))}
            </div>
          )}

          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFilter(tab.id);
                }}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition cursor-pointer",
                  filter === tab.id
                    ? "border-[#C9687A] bg-[#C9687A] text-white"
                    : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563] hover:border-[#F0B8C2] hover:bg-[#FDF2F4] hover:text-[#111827]"
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.2 font-sans text-[10px] font-bold tabular-nums",
                    filter === tab.id
                      ? "bg-white text-[#A84D5F]"
                      : "bg-white text-[#4B5563]"
                  )}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Grouped Timeline List */}
      {grouped.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D1D5DB] bg-[#F8FAFC] px-6 py-14 text-center">
          <Clock3 className="mx-auto h-7 w-7 text-[#C9687A]" />
          <p className="mt-3 text-sm font-semibold text-[#111827]">
            {selectedDate
              ? `No check-in or check-out logs on ${formatDayHeading(selectedDate)}`
              : "No matching check-in or check-out logs"}
          </p>
          <p className="mt-1 text-xs text-[#4B5563]">
            {selectedDate
              ? "Pick another day from the calendar above or switch back to All Dates."
              : "Try switching filter tabs or clearing your search."}
          </p>
        </div>
      ) : (
        <div ref={listRef} className="space-y-4">
          {grouped.map(([dayKey, entries]) => (
            <section key={dayKey} className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#A84D5F]">
                  {formatDayHeading(dayKey)}
                </h2>
                <span className="text-[11px] font-medium text-[#6B7280] tabular-nums">
                  {entries.length} event{entries.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="space-y-2">
                {entries.map((log) => {
                  const meta = activityVisualMeta(log.action);
                  const Icon = meta.icon;
                  return (
                    <article
                      key={log.id}
                      className={cn(
                        "flex flex-col gap-2.5 rounded-xl border border-[#E5E7EB] bg-white px-4 py-3 shadow-2xs transition hover:bg-[#F8FAFC] sm:flex-row sm:items-center sm:justify-between",
                        meta.rowAccent
                      )}
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <span
                          className={cn(
                            "mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl border",
                            meta.iconClass
                          )}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wide",
                                meta.badgeClass
                              )}
                            >
                              {meta.label}
                            </span>
                            <span className="text-[11px] font-medium text-[#6B7280]">
                              by{" "}
                              <strong className="font-semibold text-[#111827]">
                                {log.actorName}
                              </strong>
                            </span>
                          </div>
                          <p className="text-sm font-medium leading-snug text-[#111827]">
                            {formatReadableDetails(log.action, log.details)}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center justify-end gap-2 pl-12 sm:pl-0">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-sans text-xs font-bold tabular-nums",
                            meta.timeClass
                          )}
                        >
                          <Clock3 className="h-3.5 w-3.5" />
                          {formatIstTime(log.createdAt)}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}

          <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
            <Pagination
              page={logsPg.page}
              pageSize={logsPg.pageSize}
              totalItems={logsPg.totalItems}
              totalPages={logsPg.totalPages}
              onPageChange={logsPg.setPage}
              onPageSizeChange={logsPg.setPageSize}
              pageSizeOptions={[15, 25, 50]}
              itemLabel="events"
              scrollTargetRef={listRef}
              className="border-t-0"
            />
          </div>
        </div>
      )}
    </div>
  );
}

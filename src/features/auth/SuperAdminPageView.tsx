"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Coffee,
  Coins,
  Grid2x2,
  RefreshCw,
  Search,
  Spade,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  StatusBadge,
  SummaryCard,
  ViewProfilePhotoButton,
} from "@/components/ui";
import { useAuthStore } from "@/store";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { AttendanceLeaderboard } from "@/features/attendance/AttendanceLeaderboard";
import type { TokenAllocationSummary } from "@/features/tokens/types";

interface AdminOverview {
  members: number;
  openOrders: number;
}

interface ReceptionStats {
  totalBookings: number;
  checkedIn: number;
  pendingCheckIn?: number;
  withFoodOrders: number;
}

interface AdminBookingRow {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  profilePhotoUrl: string | null;
  zone: "VIP" | "NORMAL";
  tableName: string;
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
  checkedInAt: string | null;
  checkedOutAt?: string | null;
  checkInStatus: "PENDING" | "CHECKED_IN" | "ON_BREAK" | "CHECKED_OUT";
}

type CheckInFilter = "ALL" | "PENDING" | "CHECKED_IN";

function formatTimeIst(value: string | null | undefined) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function SuperAdminPageView() {
  const user = useAuthStore((state) => state.user);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);

  const [members, setMembers] = React.useState(0);
  const [openOrders, setOpenOrders] = React.useState(0);
  const [bookingsCount, setBookingsCount] = React.useState(0);
  const [checkedIn, setCheckedIn] = React.useState(0);
  const [bookingRows, setBookingRows] = React.useState<AdminBookingRow[]>([]);
  const [tokenByBooking, setTokenByBooking] = React.useState<
    Record<string, TokenAllocationSummary>
  >({});
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  const [checkInFilter, setCheckInFilter] =
    React.useState<CheckInFilter>("ALL");
  const [checkInSearch, setCheckInSearch] = React.useState("");

  const loadStats = React.useCallback(async () => {
    const [overviewRes, receptionRes, tokensRes] = await Promise.all([
      fetch("/api/admin/overview", { cache: "no-store" }),
      fetch("/api/reception/bookings", { cache: "no-store" }),
      fetch("/api/tokens/reception", { cache: "no-store" }),
    ]);
    if (overviewRes.ok) {
      const overview = (await overviewRes.json()) as AdminOverview;
      setMembers(overview.members ?? 0);
      setOpenOrders(overview.openOrders ?? 0);
    }
    if (receptionRes.ok) {
      const rec = (await receptionRes.json()) as {
        stats?: ReceptionStats;
        bookings?: AdminBookingRow[];
      };
      setBookingsCount(rec.stats?.totalBookings ?? 0);
      setCheckedIn(rec.stats?.checkedIn ?? 0);
      setBookingRows(rec.bookings ?? []);
    }
    if (tokensRes.ok) {
      const tok = (await tokensRes.json()) as {
        byBookingId?: Record<string, TokenAllocationSummary>;
      };
      setTokenByBooking(tok.byBookingId ?? {});
    }
  }, []);

  useRealtimeRefresh(
    [
      "member.kyc.updated",
      "booking.updated",
      "checkin.updated",
      "attendance.updated",
      "orders.updated",
      "tokens.updated",
    ],
    loadStats
  );

  React.useEffect(() => {
    if (!hasHydrated || user?.role !== "SUPER_ADMIN") return;
    let active = true;
    void Promise.resolve()
      .then(loadStats)
      .catch(() => {
        if (active) toast.error("Summary could not be loaded.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hasHydrated, loadStats, user?.role]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadStats();
      toast.success("Overview refreshed.");
    } catch {
      toast.error("Could not refresh overview.");
    } finally {
      setRefreshing(false);
    }
  };

  const activeBookings = React.useMemo(
    () =>
      bookingRows.filter(
        (b) =>
          b.checkInStatus !== "CHECKED_OUT" &&
          b.bookingState !== "CANCELLED" &&
          b.bookingState !== "EXPIRED" &&
          b.bookingStatus !== "REJECTED"
      ),
    [bookingRows]
  );

  const pendingCount = React.useMemo(
    () => activeBookings.filter((b) => b.checkInStatus === "PENDING").length,
    [activeBookings]
  );
  const enteredCount = React.useMemo(
    () =>
      activeBookings.filter(
        (b) =>
          b.checkInStatus === "CHECKED_IN" || b.checkInStatus === "ON_BREAK"
      ).length,
    [activeBookings]
  );

  const visibleBookings = React.useMemo(() => {
    const q = checkInSearch.trim().toLowerCase();
    return activeBookings.filter((b) => {
      if (checkInFilter === "PENDING" && b.checkInStatus !== "PENDING") {
        return false;
      }
      if (
        checkInFilter === "CHECKED_IN" &&
        b.checkInStatus !== "CHECKED_IN" &&
        b.checkInStatus !== "ON_BREAK"
      ) {
        return false;
      }
      if (!q) return true;
      return (
        b.fullName.toLowerCase().includes(q) ||
        b.phone.toLowerCase().includes(q) ||
        (b.tableName || b.tableLabel).toLowerCase().includes(q) ||
        b.chairs.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [activeBookings, checkInFilter, checkInSearch]);

  const shortcuts = [
    {
      href: "/superadmin/sheet",
      title: "Player Excel Sheet (.xlsx)",
      description:
        "Live auto-updating workbook with Player ID, User UUID, total paid, chips taken per color, returns, balance, bonus & download.",
      icon: Coins,
    },
    {
      href: "/bouncer",
      title: "Bouncer Door Gate",
      description:
        "Entrance security screen with player face photos, KYC badges, tables, seats & entry times.",
      icon: UserCheck,
    },
    {
      href: "/reception",
      title: "Reception Check-In",
      description:
        "Inspect guest photos, uploaded ID documents, booked tables, and food orders.",
      icon: UserCheck,
    },
    {
      href: "/players",
      title: "Players Directory",
      description:
        "View every registered member, their documents, booked table, and food history.",
      icon: Users,
    },
    {
      href: "/tables",
      title: "Tables & Seats",
      description: "Manage VIP Table 1 and normal tables live occupancy.",
      icon: Grid2x2,
    },
    {
      href: "/kitchen",
      title: "Kitchen Dashboard",
      description:
        "Track complimentary food & drink orders and upload dish photos.",
      icon: Coffee,
    },
    /* Dealer paused/commented out — Super Admin monitors live GR & Cashier dashboards directly
    {
      href: "/dealer",
      title: "Dealer Dashboard",
      description:
        "Monitor live table chip play, seated player balances, and chip movements.",
      icon: Spade,
    },
    */
    {
      href: "/dealer-rounds",
      title: "Dealer Rounds (Live Buzzer)",
      description:
        "See every dealer's game round count with exact day, date, seconds, table & gaps live.",
      icon: Spade,
    },
    {
      href: "/gr",
      title: "Live GR Dashboard",
      description:
        "New chip requests, handover queue (timer start), and leftover returns.",
      icon: UserCheck,
    },
    {
      href: "/gr/handover",
      title: "GR Handover Queue",
      description:
        "Live coins issued by Cashier waiting to be handed to members to start timers.",
      icon: CheckCircle2,
    },
    {
      href: "/cashier",
      title: "Live Cashier Dashboard",
      description:
        "Monitor requests, issue to GR, leftover returns, Amount, Reference Sheet, Bonus, Remark & Balance.",
      icon: Coins,
    },
    {
      href: "/cashier/amount",
      title: "Amount (Buy-In Rounds)",
      description:
        "Every player's round-by-round buy-ins with seat, date, coin mix & timestamps.",
      icon: Coins,
    },
    {
      href: "/cashier/remarks",
      title: "Withdrawal Remarks",
      description:
        "Mid-session cancellations with exact player photo, full profile & reason.",
      icon: Spade,
    },
    {
      href: "/cashier/reference",
      title: "Daily Reference Sheet",
      description:
        "Complete daily reconciliation across Check-In, Seat-In, Buy-Ins, Leftovers & Balances.",
      icon: Grid2x2,
    },
  ];

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 pb-8">
      <div className="flex flex-col gap-3 border-b border-[#E5E7EB] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#111827] sm:text-2xl">
            Super Admin Overview
          </h1>
          <p className="mt-1 text-sm text-[#4B5563]">
            Read-only overview of players, check-ins, tables, kitchen &amp; chips. Manage staff accounts in Employees.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/superadmin/sheet"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#C9687A] bg-[#C9687A] px-3 text-xs font-semibold text-white transition hover:bg-[#A84D5F]"
          >
            <Coins className="h-3.5 w-3.5" />
            <span>Player Excel Sheet (.xlsx)</span>
          </Link>
          <Button
            variant="outline"
            size="sm"
            isLoading={refreshing}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => void handleRefresh()}
          >
            Refresh
          </Button>
        </div>
      </div>

      <section
        aria-label="Club summary metrics"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <SummaryCard
          title="Members"
          value={members}
          subtitle="Registered guests"
          icon={<Users className="h-4 w-4" />}
          loading={loading}
        />
        <SummaryCard
          title="Active Bookings"
          value={bookingsCount}
          subtitle="Booked tables"
          icon={<Grid2x2 className="h-4 w-4" />}
          accent="gold"
          loading={loading}
        />
        <SummaryCard
          title="Checked In"
          value={checkedIn}
          subtitle="Guests entered"
          icon={<CheckCircle2 className="h-4 w-4" />}
          loading={loading}
        />
        <SummaryCard
          title="Open Food Orders"
          value={openOrders}
          subtitle="Active kitchen tickets"
          icon={<Coffee className="h-4 w-4" />}
          accent="gold"
          loading={loading}
        />
      </section>

      {/* Live Players Check-In / Check-Out Panel */}
      <section
        aria-label="Players check-in and check-out"
        className="overflow-hidden rounded-2xl border border-[#F6D8DD] bg-white shadow-[0_8px_24px_-12px_rgba(15,23,42,0.12)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#C9687A] text-white">
              <UserCheck className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-[#111827] sm:text-base">
                Players Check-In &amp; Check-Out
              </h2>
              <p className="text-[11px] text-[#4B5563]">
                Live status of booked players, check-ins, and chip allocations.
              </p>
            </div>
          </div>

          <Link
            href="/reception"
            className="inline-flex h-8 items-center gap-1 rounded-full border border-[#F0B8C2] bg-white px-3 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#FDF2F4]"
          >
            <span>Full Reception</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E5E7EB] bg-white px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: `All Active (${activeBookings.length})` },
                { id: "PENDING", label: `Pending Check-In (${pendingCount})` },
                { id: "CHECKED_IN", label: `Checked In (${enteredCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCheckInFilter(tab.id)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                  checkInFilter === tab.id
                    ? "border-[#C9687A] bg-[#C9687A] text-white"
                    : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563] hover:border-[#C9687A]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7280]" />
            <input
              type="search"
              value={checkInSearch}
              onChange={(e) => setCheckInSearch(e.target.value)}
              placeholder="Search player, phone, table…"
              className="h-8.5 w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] pl-8 pr-3 text-xs text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white"
            />
          </div>
        </div>

        <div className="p-0">
          {loading ? (
            <div className="space-y-2 p-4">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-12 animate-pulse rounded-lg bg-[#FDF2F4]" />
              ))}
            </div>
          ) : visibleBookings.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <UserCheck className="mx-auto h-6 w-6 text-[#C9687A]" />
              <p className="mt-2 text-sm font-semibold text-[#111827]">
                {activeBookings.length === 0
                  ? "No active booked players right now"
                  : "No players match this filter"}
              </p>
              <p className="mt-1 text-xs text-[#4B5563]">
                New seat bookings appear here live for instant Check-In &amp; Check-Out.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#FDF2F4]/70 text-xs font-semibold uppercase tracking-wider text-[#A84D5F]">
                    <th className="px-4 py-3 whitespace-nowrap">Member</th>
                    <th className="px-3.5 py-3 whitespace-nowrap">Mobile</th>
                    <th className="px-3.5 py-3 whitespace-nowrap">Booked Table</th>
                    <th className="px-4 py-3 whitespace-nowrap">Check-In / Chips</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] bg-white">
                  {visibleBookings.map((row) => {
                    const isEntered =
                      row.checkInStatus === "CHECKED_IN" ||
                      row.checkInStatus === "ON_BREAK";
                    const isOnBreak = row.checkInStatus === "ON_BREAK";
                    const alloc = tokenByBooking[row.id];

                    return (
                      <tr
                        key={row.id}
                        className="align-middle transition-colors hover:bg-[#FDF2F4]/35"
                      >
                        <td className="px-4 py-3">
                          <div className="flex min-w-[180px] items-center gap-2.5">
                            <ViewProfilePhotoButton
                              src={row.profilePhotoUrl}
                              name={row.fullName}
                              size="sm"
                              rounded="lg"
                            />
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-[#111827]">
                                {row.fullName}
                              </p>
                              <p className="truncate text-xs text-[#4B5563]">
                                {row.zone} Zone
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          <span className="font-mono text-xs text-[#111827]">
                            +91 {row.phone || "—"}
                          </span>
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold text-[#111827]">
                                {row.tableName || row.tableLabel}
                              </span>
                              <StatusBadge
                                label={
                                  isOnBreak
                                    ? "On Break"
                                    : isEntered
                                      ? "Checked In"
                                      : "Pending"
                                }
                                variant={
                                  isOnBreak
                                    ? "warning"
                                    : isEntered
                                      ? "success"
                                      : "neutral"
                                }
                              />
                            </div>
                            <p className="font-mono text-[11px] text-[#4B5563]">
                              {row.chairs.join(", ") || "Seat assigned"}
                            </p>
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {isEntered ? (
                            <div className="space-y-0.5 text-xs">
                              <p className="text-[#4B5563]">
                                In{" "}
                                <strong className="font-mono text-[#111827]">
                                  {formatTimeIst(row.checkedInAt)}
                                </strong>
                              </p>
                              {alloc ? (
                                <span className="inline-flex items-center gap-1 rounded-md border border-[#F0B8C2] bg-[#FDF2F4] px-2 py-0.5 text-[11px] font-semibold text-[#A84D5F] tabular-nums">
                                  <Coins className="h-3 w-3" />
                                  {alloc.tokensAllocated} chips · {alloc.amountInr.toLocaleString("en-IN")}
                                </span>
                              ) : (
                                <span className="text-xs text-[#6B7280]">
                                  No chips allocated
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-[#6B7280]">
                              Awaiting check-in
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <AttendanceLeaderboard compact />

      <section className="grid gap-4 sm:grid-cols-2">
        {shortcuts.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group flex items-start justify-between gap-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_6px_22px_-10px_rgba(15,23,42,0.12)] transition hover:-translate-y-0.5 hover:border-[#C9687A]"
            >
              <div className="flex items-start gap-3.5">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#FDF2F4] text-[#A84D5F] transition group-hover:bg-[#C9687A] group-hover:text-white">
                  <Icon className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-[#111827]">
                    {item.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#4B5563]">
                    {item.description}
                  </p>
                </div>
              </div>
              <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[#C9687A] transition-transform group-hover:translate-x-0.5" />
            </Link>
          );
        })}
      </section>

    </main>
  );
}

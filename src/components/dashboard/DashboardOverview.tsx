"use client";

import * as React from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  Bell,
  Clock,
  Coins,
  DoorOpen,
  Grid2x2,
  RefreshCw,
  Scale,
  ShieldCheck,
  Spade,
  Users,
} from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  type DataTableColumn,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useAuthStore } from "@/store";

interface AdminOverviewRes {
  members: number;
  pendingKyc: number;
  pendingTableRequests: number;
  openOrders: number;
}

interface ReceptionBookingRow {
  id: string;
  checkInStatus?: "PENDING" | "CHECKED_IN" | "ON_BREAK" | "CHECKED_OUT";
  bookingState?: string;
  bookingStatus?: string;
}

interface ReceptionBookingsRes {
  stats?: {
    totalBookings?: number;
    checkedIn?: number;
    pendingCheckIn?: number;
    withFoodOrders?: number;
  };
  bookings?: ReceptionBookingRow[];
}

interface LiveSeatChair {
  id: string;
  chairNumber: number;
  label: string;
  occupied: boolean;
  occupiedBy: {
    bookingId: string;
    playerCode: string;
    playerName: string;
    checkedIn: boolean;
  } | null;
}

interface LiveTableRow {
  id: string;
  number: string;
  name: string;
  zone: string;
  game: string;
  stakes: string;
  seats: number;
  openCount: number;
  chairs: LiveSeatChair[];
}

interface ChipRequestsRes {
  summary?: {
    total?: number;
    pending?: number;
    verified?: number;
    pendingValueInr?: number;
    verifiedValueInr?: number;
    pendingCashInr?: number;
    verifiedCashInr?: number;
  };
  requests?: Array<{
    id: string;
    requestCode: string;
    playerName: string;
    playerCode: string;
    tableName: string;
    requestedAmountInr: number;
    totalChipValueInr: number;
    status: string;
    createdAt: string;
  }>;
}

interface ChipCustodyRes {
  summary?: {
    totalIssuedCount?: number;
    totalIssuedValueInr?: number;
    totalIssuedCashInr?: number;
    pendingReturns?: number;
    discrepancyHolds?: number;
    closedReturns?: number;
    closedReturnValueInr?: number;
  };
  inventory?: Array<{
    denomination: number;
    availableQty: number;
    availableValueInr: number;
  }>;
}

interface WithdrawalsRes {
  summary?: {
    pendingCount?: number;
    approvedCount?: number;
    paidCashCount?: number;
    walletCreditedCount?: number;
    paidSplitCount?: number;
    pendingAmountInr?: number;
    paidCashAmountInr?: number;
    walletCreditedAmountInr?: number;
    paidAmountInr?: number;
  };
  withdrawals?: Array<{
    id: string;
    settlementCode: string;
    playerName: string;
    playerCode: string;
    amountInr: number;
    paymentMethod: string;
    status: string;
    createdAt: string;
  }>;
}

interface GameSessionsRes {
  bookings?: Array<{ seatBookingId: string }>;
}

interface ActivityItem {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  href: string;
  createdAtMs: number;
}

function fmt(n: number): string {
  return Math.round(n || 0).toLocaleString("en-IN");
}

function formatIstShort(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function DashboardOverview() {
  const user = useAuthStore((s) => s.user);
  const hasHydrated = useAuthStore((s) => s.hasHydrated);

  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [adminOverview, setAdminOverview] = React.useState<AdminOverviewRes>({
    members: 0,
    pendingKyc: 0,
    pendingTableRequests: 0,
    openOrders: 0,
  });
  const [reception, setReception] = React.useState<ReceptionBookingsRes>({});
  const [tables, setTables] = React.useState<LiveTableRow[]>([]);
  const [chipReqs, setChipReqs] = React.useState<ChipRequestsRes>({});
  const [custody, setCustody] = React.useState<ChipCustodyRes>({});
  const [withdrawals, setWithdrawals] = React.useState<WithdrawalsRes>({});
  const [activeSessionsCount, setActiveSessionsCount] = React.useState(0);

  const loadAll = React.useCallback(async () => {
    const [ovR, recR, mapR, reqR, cusR, wdR, sesR] = await Promise.allSettled([
      fetch("/api/admin/overview", { cache: "no-store" }),
      fetch("/api/reception/bookings", { cache: "no-store" }),
      fetch("/api/reception/seat-map", { cache: "no-store" }),
      fetch("/api/chip-requests", { cache: "no-store" }),
      fetch("/api/chip-custody", { cache: "no-store" }),
      fetch("/api/accounting/withdrawals", { cache: "no-store" }),
      fetch("/api/accounting/game-sessions", { cache: "no-store" }),
    ]);

    const failed: string[] = [];

    if (ovR.status === "fulfilled" && ovR.value.ok) {
      setAdminOverview((await ovR.value.json()) as AdminOverviewRes);
    } else {
      failed.push("overview");
    }

    if (recR.status === "fulfilled" && recR.value.ok) {
      setReception((await recR.value.json()) as ReceptionBookingsRes);
    } else {
      failed.push("bookings");
    }

    if (mapR.status === "fulfilled" && mapR.value.ok) {
      const data = (await mapR.value.json()) as { tables?: LiveTableRow[] };
      setTables(data.tables ?? []);
    } else {
      failed.push("tables");
    }

    if (reqR.status === "fulfilled" && reqR.value.ok) {
      setChipReqs((await reqR.value.json()) as ChipRequestsRes);
    } else {
      failed.push("chip requests");
    }

    if (cusR.status === "fulfilled" && cusR.value.ok) {
      setCustody((await cusR.value.json()) as ChipCustodyRes);
    } else {
      failed.push("vault");
    }

    if (wdR.status === "fulfilled" && wdR.value.ok) {
      setWithdrawals((await wdR.value.json()) as WithdrawalsRes);
    } else {
      failed.push("settlements");
    }

    if (sesR.status === "fulfilled" && sesR.value.ok) {
      const data = (await sesR.value.json()) as GameSessionsRes;
      setActiveSessionsCount((data.bookings ?? []).length);
    } else {
      failed.push("sessions");
    }

    setError(
      failed.length > 0
        ? `Some modules could not be loaded: ${failed.join(", ")}.`
        : null
    );
  }, []);

  React.useEffect(() => {
    if (!hasHydrated || !user) return;
    let active = true;
    void loadAll().finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [hasHydrated, loadAll, user]);

  useRealtimeRefresh(
    [
      "member.kyc.updated",
      "booking.updated",
      "checkin.updated",
      "attendance.updated",
      "orders.updated",
      "tokens.updated",
      "chip-requests.updated",
      "chip-custody.updated",
      "chip-vault.updated",
      "accounting.updated",
      "cashier.updated",
    ],
    loadAll
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadAll();
    } finally {
      setRefreshing(false);
    }
  };

  const analytics = React.useMemo(() => {
    const activeRows = (reception.bookings ?? []).filter(
      (b) =>
        b.checkInStatus !== "CHECKED_OUT" &&
        b.bookingState !== "CANCELLED" &&
        b.bookingState !== "EXPIRED" &&
        b.bookingStatus !== "REJECTED"
    );
    const insideClub =
      reception.stats?.checkedIn ??
      activeRows.filter(
        (b) => b.checkInStatus === "CHECKED_IN" || b.checkInStatus === "ON_BREAK"
      ).length;
    const waitingLounge =
      reception.stats?.pendingCheckIn ??
      activeRows.filter((b) => b.checkInStatus === "PENDING").length;

    let totalSeats = 0;
    let occupiedSeats = 0;
    let availableSeats = 0;
    for (const t of tables) {
      const occ = t.chairs.filter((c) => c.occupied).length;
      totalSeats += t.seats;
      occupiedSeats += occ;
      availableSeats += Math.max(0, t.openCount ?? t.seats - occ);
    }

    const pendingChipApprovals = chipReqs.summary?.pending ?? 0;
    const pendingKyc = adminOverview.pendingKyc ?? 0;
    const pendingApprovals = pendingChipApprovals + pendingKyc;

    const pendingSettlements =
      (withdrawals.summary?.pendingCount ?? 0) +
      (withdrawals.summary?.approvedCount ?? 0);

    const vaultChips = (custody.inventory ?? []).reduce(
      (sum, row) => sum + (row.availableQty * row.denomination),
      0
    );

    const verifiedCashInr =
      chipReqs.summary?.verifiedCashInr ??
      (chipReqs.summary?.verifiedValueInr ?? 0) * 100;
    const pendingCashInr =
      chipReqs.summary?.pendingCashInr ??
      (chipReqs.summary?.pendingValueInr ?? 0) * 100;
    const paidOutInr = withdrawals.summary?.paidAmountInr ?? 0;
    const paidCashInr = withdrawals.summary?.paidCashAmountInr ?? 0;
    const paidWalletInr = withdrawals.summary?.walletCreditedAmountInr ?? 0;

    return {
      totalPlayers: adminOverview.members ?? 0,
      openOrders: adminOverview.openOrders ?? 0,
      insideClub,
      waitingLounge,
      activeSessions: activeSessionsCount,
      activeTables: tables.length,
      totalSeats,
      occupiedSeats,
      availableSeats,
      pendingKyc,
      pendingChipApprovals,
      pendingApprovals,
      pendingSettlements,
      vaultChips,
      verifiedCashInr,
      pendingCashInr,
      paidOutInr,
      paidCashInr,
      paidWalletInr,
      issuedChips: custody.summary?.totalIssuedValueInr ?? 0,
    };
  }, [activeSessionsCount, adminOverview, chipReqs, custody, reception, tables, withdrawals]);

  const tableChartData = React.useMemo(
    () =>
      tables.map((t) => {
        const occ = t.chairs.filter((c) => c.occupied).length;
        return {
          name: `T#${t.number}`,
          Occupied: occ,
          Available: Math.max(0, t.openCount ?? t.seats - occ),
        };
      }),
    [tables]
  );

  const recentActivity = React.useMemo<ActivityItem[]>(() => {
    const items: ActivityItem[] = [];
    for (const r of (chipReqs.requests ?? []).slice(0, 6)) {
      items.push({
        id: `cr-${r.id}`,
        title: `${r.requestCode} · ${r.status.replaceAll("_", " ")}`,
        message: `${r.playerName} (${r.playerCode}) · ${r.tableName} · ${fmt(r.requestedAmountInr)} INR (${fmt(r.totalChipValueInr)} chips)`,
        timestamp: formatIstShort(r.createdAt),
        href: r.status === "PENDING" ? "/cashier/requests" : "/cashier/issue",
        createdAtMs: new Date(r.createdAt).getTime(),
      });
    }
    for (const w of (withdrawals.withdrawals ?? []).slice(0, 6)) {
      items.push({
        id: `wd-${w.id}`,
        title: `${w.settlementCode} · ${w.status.replaceAll("_", " ")}`,
        message: `${w.playerName} (${w.playerCode}) · ${fmt(w.amountInr)} INR · ${w.paymentMethod}`,
        timestamp: formatIstShort(w.createdAt),
        href: "/cashier/statements",
        createdAtMs: new Date(w.createdAt).getTime(),
      });
    }
    return items.sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 6);
  }, [chipReqs.requests, withdrawals.withdrawals]);

  const tableColumns: DataTableColumn<LiveTableRow>[] = [
    {
      key: "name",
      header: "Table",
      render: (row) => (
        <Link
          href={`/tables/${row.id}`}
          className="font-medium text-[#A84D5F] hover:text-[#C9687A] hover:underline"
        >
          Table #{row.number} · {row.name}
        </Link>
      ),
    },
    {
      key: "game",
      header: "Game & Stakes",
      render: (row) => (
        <span className="text-xs text-[#111827]">
          {row.game} · <span className="font-mono">{row.stakes}</span>
        </span>
      ),
    },
    {
      key: "occupancy",
      header: "Seats (Occ / Avail)",
      align: "center",
      render: (row) => {
        const occ = row.chairs.filter((c) => c.occupied).length;
        const open = Math.max(0, row.openCount ?? row.seats - occ);
        return (
          <span className="font-mono text-xs font-semibold tabular-nums">
            {occ} / {row.seats}{" "}
            <span className="text-[#C9687A]">({open} open)</span>
          </span>
        );
      },
    },
    {
      key: "zone",
      header: "Zone",
      render: (row) => (
        <StatusBadge
          label={row.zone}
          variant={row.zone === "VIP" ? "gold" : "neutral"}
          dot={false}
        />
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => {
        const occ = row.chairs.filter((c) => c.occupied).length;
        return (
          <StatusBadge
            label={occ >= row.seats ? "Full" : occ > 0 ? "Active" : "Open"}
            variant={occ >= row.seats ? "warning" : occ > 0 ? "success" : "info"}
          />
        );
      },
    },
  ];

  if (!hasHydrated || loading) {
    return (
      <LoadingState
        title="Loading Super Admin Analytics"
        description="Fetching live club metrics from PostgreSQL..."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive Club Operations Dashboard"
        description="Live Super Admin analytics synchronized across Players, KYC, Check-In, Tables, Vault Chips, Cashier, Game Runner (GR), and Settlements."
        breadcrumbs={[{ label: "Overview" }, { label: "Dashboard" }]}
        badge={
          <StatusBadge
            label={error ? "Partial Sync" : "Live DB Synced"}
            variant={error ? "warning" : "gold"}
          />
        }
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              isLoading={refreshing}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void handleRefresh()}
            >
              Refresh
            </Button>
            <Link href="/superadmin/sheet">
              <Button variant="outline" size="sm">
                Excel Report
              </Button>
            </Link>
            <Link href="/tables">
              <Button
                variant="gold"
                size="sm"
                rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
              >
                Floor Tables
              </Button>
            </Link>
          </>
        }
      />

      {error && (
        <ErrorBanner
          title="Some live metrics failed to load"
          message={error}
          onRetry={() => void handleRefresh()}
          isRetrying={refreshing}
        />
      )}

      {/* Primary 8 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          title="Total Players"
          value={analytics.totalPlayers}
          subtitle={`${analytics.pendingKyc} KYC reviews pending`}
          icon={<Users className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Players Inside Club"
          value={analytics.insideClub}
          subtitle={`${analytics.waitingLounge} awaiting check-in`}
          icon={<DoorOpen className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Active Sessions"
          value={analytics.activeSessions}
          subtitle={`${analytics.openOrders} open kitchen orders`}
          icon={<Spade className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Active Tables"
          value={analytics.activeTables}
          subtitle={`${analytics.occupiedSeats} / ${analytics.totalSeats} seats occupied`}
          icon={<Grid2x2 className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Available Seats"
          value={analytics.availableSeats}
          subtitle="Open across floor pits"
          icon={<Grid2x2 className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Pending Approvals"
          value={analytics.pendingApprovals}
          subtitle={`${analytics.pendingChipApprovals} cashier · ${analytics.pendingKyc} KYC`}
          icon={<Clock className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Pending Settlements"
          value={analytics.pendingSettlements}
          subtitle="Off loading awaiting payout"
          icon={<Scale className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Verified Buy-Ins"
          value={`${fmt(analytics.verifiedCashInr)} INR`}
          subtitle={`Vault: ${fmt(analytics.vaultChips)} chips`}
          icon={<Coins className="h-4.5 w-4.5" />}
          accent="gold"
        />
      </div>

      {/* Transaction Summaries Strip + Table Occupancy Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Live Table Seat Occupancy</CardTitle>
            <CardDescription>
              Occupied vs available seats across all {analytics.activeTables} active poker tables
            </CardDescription>
          </CardHeader>
          <CardContent>
            {tableChartData.length === 0 ? (
              <div className="grid h-64 place-items-center text-xs text-[#6B7280]">
                No active tables found.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={tableChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: "#4B5563" }}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: "#4B5563" }}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: "10px",
                        borderColor: "#E5E7EB",
                        fontSize: "12px",
                      }}
                    />
                    <Bar
                      dataKey="Occupied"
                      fill="#A84D5F"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="Available"
                      fill="#F0B8C2"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Transaction &amp; Financial Summary</CardTitle>
              <CardDescription>
                Live Vault, Cashier, and Settlement totals
              </CardDescription>
            </div>
            <ShieldCheck className="hidden h-5 w-5 text-[#C9687A] sm:block" />
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
              <span className="text-[#4B5563]">Vault Chip Stock</span>
              <span className="font-mono text-sm font-bold text-[#111827] tabular-nums">
                {fmt(analytics.vaultChips)} chips
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
              <span className="text-[#4B5563]">Verified Buy-Ins (Cash + UPI)</span>
              <span className="font-mono text-sm font-bold text-[#A84D5F] tabular-nums">
                {fmt(analytics.verifiedCashInr)} INR
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[#F6D8DD] bg-[#FDF2F4]/60 px-4 py-3">
              <span className="text-[#4B5563]">Pending Cashier Approval</span>
              <span className="font-mono text-sm font-bold text-[#A84D5F] tabular-nums">
                {fmt(analytics.pendingCashInr)} INR
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] px-4 py-3">
              <div>
                <p className="text-[#111827]">Completed Payouts</p>
                <p className="text-[10px] text-[#6B7280]">
                  Cash: {fmt(analytics.paidCashInr)} · Wallet: {fmt(analytics.paidWalletInr)}
                </p>
              </div>
              <span className="font-mono text-sm font-bold text-[#A84D5F] tabular-nums">
                {fmt(analytics.paidOutInr)} INR
              </span>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <Link href="/cashier">
                <Button variant="outline" size="sm">
                  Cashier Cage
                </Button>
              </Link>
              <Link href="/cashier/statements">
                <Button variant="outline" size="sm">
                  Settlements
                </Button>
              </Link>
              <Link href="/employees">
                <Button variant="outline" size="sm">
                  Employees
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Live Tables & Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <DataTable
            data={tables}
            columns={tableColumns}
            keyExtractor={(r) => r.id}
            toolbar={
              <div className="flex w-full items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[#111827]">
                    Active Tables Overview
                  </h2>
                  <p className="text-xs text-[#4B5563]">
                    Click any table to open its live seat map
                  </p>
                </div>
                <Link href="/tables">
                  <Button variant="outline" size="sm">
                    Manage Tables
                  </Button>
                </Link>
              </div>
            }
          />
        </div>

        <Card className="lg:col-span-4">
          <CardHeader className="sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#C9687A]" />
                Recent Activity
              </CardTitle>
              <CardDescription>Live requests &amp; settlements</CardDescription>
            </div>
            <Link href="/cashier/requests">
              <Button variant="ghost" size="sm">
                View All
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {recentActivity.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-[#6B7280]">
                No recent requests or settlements yet.
              </p>
            ) : (
              <ul className="divide-y divide-[#FDF2F4]">
                {recentActivity.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      className="block px-5 py-3 transition-colors hover:bg-[#F8FAFC]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-[#111827]">
                          {item.title}
                        </p>
                        <span className="shrink-0 font-mono text-[10px] text-[#6B7280]">
                          {item.timestamp}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-xs text-[#4B5563]">
                        {item.message}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

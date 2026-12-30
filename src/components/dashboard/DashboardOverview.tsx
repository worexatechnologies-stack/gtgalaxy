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
  LoadingState,
  PageHeader,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import { TABLE_STATUS_META } from "@/features/tables/constants";
import { getTableOccupancyStats } from "@/store/useClubOperationsStore";
import {
  useChipsCashierStore,
  useClubOperationsStore,
  useDealerRunnerStore,
  useNotificationsStore,
  usePlayersStore,
  useSettlementsStore,
} from "@/store";
import type { PokerTableSeatMap } from "@/types";
import { formatINR } from "@/utils";

export function DashboardOverview() {
  const players = usePlayersStore((s) => s.players);
  const playersHydrated = usePlayersStore((s) => s.hasHydrated);

  const entries = useClubOperationsStore((s) => s.entries);
  const tables = useClubOperationsStore((s) => s.tables);
  const opsHydrated = useClubOperationsStore((s) => s.hasHydrated);

  const transactions = useChipsCashierStore((s) => s.transactions);
  const inventory = useChipsCashierStore((s) => s.inventory);
  const ccHydrated = useChipsCashierStore((s) => s.hasHydrated);

  const sessions = useDealerRunnerStore((s) => s.sessions);
  const drHydrated = useDealerRunnerStore((s) => s.hasHydrated);

  const settlements = useSettlementsStore((s) => s.settlements);
  const stHydrated = useSettlementsStore((s) => s.hasHydrated);

  const notifications = useNotificationsStore((s) => s.notifications);

  const analytics = React.useMemo(() => {
    const totalPlayers = players.length;
    const insideClub = entries.filter(
      (e) => e.loungeStatus !== "CHECKED_OUT"
    ).length;
    const waitingLounge = entries.filter(
      (e) => e.loungeStatus === "WAITING"
    ).length;
    const activeSessions = sessions.filter((s) => s.status === "ACTIVE").length;
    const activeTables = tables.filter((t) => t.status !== "Paused").length;

    let totalSeats = 0;
    let occupiedSeats = 0;
    let availableSeats = 0;
    for (const t of tables) {
      const st = getTableOccupancyStats(t);
      totalSeats += t.maxSeats;
      occupiedSeats += st.occupiedCount;
      availableSeats += st.availableCount;
    }

    const pendingKyc = players.filter(
      (p) => p.kycStatus === "PENDING" || p.kycStatus === "UNDER_REVIEW"
    ).length;
    const pendingChipApprovals = transactions.filter(
      (tx) => tx.status === "PENDING_CASHIER"
    ).length;
    const pendingApprovals = pendingKyc + pendingChipApprovals;

    const pendingSettlements = settlements.filter(
      (s) => s.status !== "COMPLETED"
    ).length;

    const completedChipVolume = transactions
      .filter((tx) => tx.status === "COMPLETED")
      .reduce((sum, tx) => sum + tx.totalValue, 0);

    const pendingChipVolume = transactions
      .filter((tx) => tx.status !== "COMPLETED" && tx.status !== "REJECTED")
      .reduce((sum, tx) => sum + tx.totalValue, 0);

    const settledCashOutVolume = settlements
      .filter((s) => s.status === "COMPLETED")
      .reduce((sum, s) => sum + s.finalChipValue, 0);

    const vaultTotalValue = inventory.reduce(
      (sum, item) => sum + item.availableQty * item.denomination,
      0
    );

    return {
      totalPlayers,
      insideClub,
      waitingLounge,
      activeSessions,
      activeTables,
      totalSeats,
      occupiedSeats,
      availableSeats,
      pendingKyc,
      pendingChipApprovals,
      pendingApprovals,
      pendingSettlements,
      completedChipVolume,
      pendingChipVolume,
      settledCashOutVolume,
      vaultTotalValue,
    };
  }, [players, entries, sessions, tables, transactions, settlements, inventory]);

  const tableChartData = React.useMemo(
    () =>
      tables.map((t) => {
        const st = getTableOccupancyStats(t);
        return {
          name: `T#${t.tableNumber}`,
          Occupied: st.occupiedCount,
          Available: st.availableCount,
        };
      }),
    [tables]
  );

  const tableColumns: DataTableColumn<PokerTableSeatMap>[] = [
    {
      key: "tableName",
      header: "Table",
      render: (row) => (
        <Link
          href={`/tables/${row.id}`}
          className="font-medium text-[#A84D5F] hover:text-[#C9687A] hover:underline"
        >
          Table #{row.tableNumber} · {row.tableName}
        </Link>
      ),
    },
    {
      key: "gameType",
      header: "Game & Stakes",
      render: (row) => (
        <span className="text-xs text-[#111827]">
          {row.gameType} · <span className="font-mono">{row.stakes}</span>
        </span>
      ),
    },
    {
      key: "occupancy",
      header: "Seats (Occ / Avail)",
      align: "center",
      render: (row) => {
        const st = getTableOccupancyStats(row);
        return (
          <span className="font-mono text-xs font-semibold tabular-nums">
            {st.occupiedCount} / {row.maxSeats}{" "}
            <span className="text-[#C9687A]">({st.availableCount} open)</span>
          </span>
        );
      },
    },
    {
      key: "dealerName",
      header: "Cashier / GR",
      render: (row) => (
        <span className="text-xs text-[#111827]">{row.dealerName}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => {
        const meta = TABLE_STATUS_META[row.status];
        return <StatusBadge label={meta.label} variant={meta.variant} />;
      },
    },
  ];

  if (
    !playersHydrated ||
    !opsHydrated ||
    !ccHydrated ||
    !drHydrated ||
    !stHydrated
  ) {
    return (
      <LoadingState
        title="Loading Super Admin Analytics"
        description="Aggregating live club metrics across all modules..."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive Club Operations Dashboard"
        description="Live Super Admin analytics synchronized across Players, KYC, Club Entry, Lounge, Tables, Chips, Cashier, Game Runner (GR), and Settlements."
        breadcrumbs={[{ label: "Overview" }, { label: "Dashboard" }]}
        badge={<StatusBadge label="All Modules Synced" variant="gold" />}
        actions={
          <>
            <Link href="/reports">
              <Button variant="outline" size="sm">
                Open Reports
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
          subtitle={`${analytics.waitingLounge} waiting in lounge`}
          icon={<DoorOpen className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Active Sessions"
          value={analytics.activeSessions}
          subtitle="Tracked by Cashier & GR"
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
          subtitle="Seats awaiting completion"
          icon={<Scale className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Transaction Summary"
          value={formatINR(analytics.completedChipVolume)}
          subtitle={`Vault: ${formatINR(analytics.vaultTotalValue)}`}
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
              Occupied vs available seats across all 6 poker tables
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={tableChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: "#4B5563" }}
                  />
                  <YAxis tick={{ fontSize: 11, fill: "#4B5563" }} />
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
                    fill="#C9687A"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Transaction & Financial Summary</CardTitle>
              <CardDescription>
                Real-time Chip, Cashier, and Settlement totals
              </CardDescription>
            </div>
            <ShieldCheck className="h-5 w-5 text-[#C9687A] hidden sm:block" />
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
              <span className="text-[#4B5563]">Vault Chip Value</span>
              <span className="font-mono text-sm font-bold text-[#111827]">
                {formatINR(analytics.vaultTotalValue)}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
              <span className="text-[#4B5563]">Completed Chip Handovers</span>
              <span className="font-mono text-sm font-bold text-[#A84D5F]">
                {formatINR(analytics.completedChipVolume)}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[#F6D8DD] bg-[#FDF2F4]/60 px-4 py-3">
              <span className="text-[#4B5563]">Pending Chip Pipeline</span>
              <span className="font-mono text-sm font-bold text-[#A84D5F]">
                {formatINR(analytics.pendingChipVolume)}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] px-4 py-3">
              <span className="text-[#111827]">Completed Settlements Payout</span>
              <span className="font-mono text-sm font-bold text-[#A84D5F]">
                {formatINR(analytics.settledCashOutVolume)}
              </span>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <Link href="/cashier">
                <Button variant="outline" size="sm">
                  Cashier Cage
                </Button>
              </Link>
              <Link href="/settlements">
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

      {/* Live Tables & Recent Notifications */}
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
                    Click any table to open its visual seat map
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
                Recent Alerts
              </CardTitle>
              <CardDescription>Latest club event stream</CardDescription>
            </div>
            <Link href="/notifications">
              <Button variant="ghost" size="sm">
                View All
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y divide-[#FDF2F4]">
              {notifications.slice(0, 5).map((n) => (
                <li key={n.id}>
                  <Link
                    href={n.href}
                    className="block px-5 py-3 hover:bg-[#F8FAFC] transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-[#111827]">
                        {n.title}
                      </p>
                      <span className="font-mono text-[10px] text-[#6B7280] shrink-0">
                        {n.timestamp}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#4B5563] line-clamp-2">
                      {n.message}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

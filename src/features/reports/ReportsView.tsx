"use client";

import * as React from "react";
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
  BarChart3,
  Download,
  Printer,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  type DataTableColumn,
  Input,
  LoadingState,
  PageHeader,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import { PaginationBar } from "@/features/players/PaginationBar";
import { ROLE_DEFINITIONS } from "@/lib/roles";
import { getTableOccupancyStats } from "@/store/useClubOperationsStore";
import {
  useChipsCashierStore,
  useClubOperationsStore,
  useDealerRunnerStore,
  useEmployeesStore,
  usePlayersStore,
  useSettlementsStore,
} from "@/store";
import { cn, formatINR } from "@/utils";

type ReportId =
  | "player_registration"
  | "club_entry"
  | "table_occupancy"
  | "dealer_activity"
  | "chip_transaction"
  | "cashier_transaction"
  | "settlement"
  | "employee_activity";

interface ReportRow {
  id: string;
  date: string;
  col1: string;
  col2: string;
  col3: string;
  col4: string;
  col5: string;
  numericValue: number;
}

const REPORT_DEFS: {
  id: ReportId;
  label: string;
  description: string;
  headers: [string, string, string, string, string, string];
}[] = [
  {
    id: "player_registration",
    label: "Player Registration Report",
    description: "Registered players, KYC standing, and membership tiers.",
    headers: ["Date", "Player ID", "Full Name", "KYC Status", "Player Status", "Tier"],
  },
  {
    id: "club_entry",
    label: "Club Entry Report",
    description: "Front-desk check-ins, pass types, and lounge/table status.",
    headers: ["Entry Time", "Entry ID", "Player", "Entry Type", "Lounge Status", "Table/Seat"],
  },
  {
    id: "table_occupancy",
    label: "Table Occupancy Report",
    description: "Live seat capacity, occupied vs available counts per table.",
    headers: ["Table #", "Table Name", "Game & Stakes", "Occupied", "Available", "Status"],
  },
  {
    id: "dealer_activity",
    label: "Dealer Activity Report",
    description: "Session events, hands played, seat changes, and dealer tips.",
    headers: ["Timestamp", "Session / ID", "Player", "Action Type", "Table/Seat", "Details"],
  },
  {
    id: "chip_transaction",
    label: "Chip Transaction Report",
    description: "All Receptionist chip requests, denominations, and handovers.",
    headers: ["Requested At", "Tx ID", "Player", "Table/Seat", "Status", "Total Value"],
  },
  {
    id: "cashier_transaction",
    label: "Cashier Transaction Report",
    description: "Cash and UPI payment verifications processed at Cashier cage.",
    headers: ["Action Time", "Tx ID", "Player", "Method & Ref", "Status", "Amount"],
  },
  {
    id: "settlement",
    label: "Settlement Report",
    description: "Returned chip counts, dual verifications, payouts, and completions.",
    headers: ["Created At", "Settlement ID", "Player", "Table/Seat", "Status", "Final Value"],
  },
  {
    id: "employee_activity",
    label: "Employee Activity Report",
    description: "Staff role assignments, status updates, and logged operations.",
    headers: ["Timestamp", "Employee ID", "Staff Member", "Role", "Action", "Details"],
  },
];

function downloadCsv(filename: string, headers: string[], rows: string[][]) {
  const escapeCell = (val: string) =>
    `"${String(val).replace(/"/g, '""')}"`;
  const csvContent = [
    headers.map(escapeCell).join(","),
    ...rows.map((r) => r.map(escapeCell).join(",")),
  ].join("\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function ReportsView() {
  const players = usePlayersStore((s) => s.players);
  const playersHydrated = usePlayersStore((s) => s.hasHydrated);

  const entries = useClubOperationsStore((s) => s.entries);
  const tables = useClubOperationsStore((s) => s.tables);
  const opsHydrated = useClubOperationsStore((s) => s.hasHydrated);

  const transactions = useChipsCashierStore((s) => s.transactions);
  const ccHydrated = useChipsCashierStore((s) => s.hasHydrated);

  const activityHistory = useDealerRunnerStore((s) => s.activityHistory);
  const drHydrated = useDealerRunnerStore((s) => s.hasHydrated);

  const settlements = useSettlementsStore((s) => s.settlements);
  const stHydrated = useSettlementsStore((s) => s.hasHydrated);

  const employees = useEmployeesStore((s) => s.employees);
  const empHydrated = useEmployeesStore((s) => s.hasHydrated);

  const [activeReport, setActiveReport] = React.useState<ReportId>(
    "player_registration"
  );
  const [search, setSearch] = React.useState("");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(8);

  const currentDef =
    REPORT_DEFS.find((r) => r.id === activeReport) ?? REPORT_DEFS[0];

  const rawRows: ReportRow[] = React.useMemo(() => {
    switch (activeReport) {
      case "player_registration":
        return players.map((p) => ({
          id: p.id,
          date: p.registrationDate,
          col1: p.playerId,
          col2: p.fullName,
          col3: p.kycStatus.replace("_", " "),
          col4: p.playerStatus.replace("_", " "),
          col5: p.loyaltyTier,
          numericValue: 1,
        }));

      case "club_entry":
        return entries.map((e) => ({
          id: e.id,
          date: e.entryDateDisplay,
          col1: e.id,
          col2: `${e.playerName} (${e.playerId})`,
          col3: e.entryType,
          col4: e.loungeStatus,
          col5: e.assignedTableName
            ? `${e.assignedTableName} · S${e.assignedSeatNumber}`
            : "Lounge Queue",
          numericValue: 1,
        }));

      case "table_occupancy":
        return tables.map((t) => {
          const stats = getTableOccupancyStats(t);
          return {
            id: t.id,
            date: `Table #${t.tableNumber}`,
            col1: t.tableName,
            col2: `${t.gameType} (${t.stakes})`,
            col3: `${stats.occupiedCount} / ${t.maxSeats}`,
            col4: `${stats.availableCount} open`,
            col5: t.status,
            numericValue: stats.occupiedCount,
          };
        });

      case "dealer_activity":
        return activityHistory.map((a) => ({
          id: a.id,
          date: a.timestamp,
          col1: a.sessionId,
          col2: `${a.playerName} (${a.playerId})`,
          col3: a.actionType.replace("_", " "),
          col4: `T#${a.tableNumber} · S${a.seatNumber}`,
          col5: a.notes ?? "—",
          numericValue: a.handsDelta ?? (a.tipAmount ? 1 : 1),
        }));

      case "chip_transaction":
        return transactions.map((tx) => ({
          id: tx.id,
          date: tx.requestedAt,
          col1: tx.id,
          col2: `${tx.playerName} (${tx.playerId})`,
          col3: `T#${tx.tableNumber} · S${tx.seatNumber}`,
          col4: tx.status.replace("_", " "),
          col5: formatINR(tx.totalValue),
          numericValue: tx.totalValue,
        }));

      case "cashier_transaction":
        return transactions
          .filter((tx) => tx.status !== "PENDING_CASHIER")
          .map((tx) => ({
            id: tx.id,
            date: tx.cashierActionAt ?? tx.requestedAt,
            col1: tx.id,
            col2: `${tx.playerName} (${tx.playerId})`,
            col3: `${tx.paymentMethod ?? "Cash"} (${tx.paymentReference ?? "—"})`,
            col4: tx.status.replace("_", " "),
            col5: formatINR(tx.totalValue),
            numericValue: tx.totalValue,
          }));

      case "settlement":
        return settlements.map((s) => ({
          id: s.id,
          date: s.createdAt,
          col1: s.id,
          col2: `${s.playerName} (${s.playerId})`,
          col3: `T#${s.tableNumber} · S${s.seatNumber}`,
          col4: s.status.replace(/_/g, " "),
          col5: formatINR(s.finalChipValue),
          numericValue: s.finalChipValue,
        }));

      case "employee_activity":
        return employees.flatMap((emp) =>
          emp.activityHistory.map((act) => ({
            id: act.id,
            date: act.timestamp,
            col1: emp.employeeId,
            col2: emp.name,
            col3: ROLE_DEFINITIONS[emp.role].label,
            col4: act.action,
            col5: act.details ?? `By ${act.performedBy}`,
            numericValue: 1,
          }))
        );
    }
  }, [
    activeReport,
    players,
    entries,
    tables,
    activityHistory,
    transactions,
    settlements,
    employees,
  ]);

  const filteredRows = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return rawRows.filter((row) => {
      const rowDateOnly = row.date.slice(0, 10);
      const isDateString = /^\d{4}-\d{2}-\d{2}$/.test(rowDateOnly);
      const afterFrom =
        !fromDate || !isDateString || rowDateOnly >= fromDate;
      const beforeTo = !toDate || !isDateString || rowDateOnly <= toDate;
      const matchesSearch =
        !q ||
        row.date.toLowerCase().includes(q) ||
        row.col1.toLowerCase().includes(q) ||
        row.col2.toLowerCase().includes(q) ||
        row.col3.toLowerCase().includes(q) ||
        row.col4.toLowerCase().includes(q) ||
        row.col5.toLowerCase().includes(q);
      return afterFrom && beforeTo && matchesSearch;
    });
  }, [rawRows, fromDate, toDate, search]);

  const paginatedRows = React.useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, page, pageSize]);

  const chartData: Array<{
    name: string;
    Occupied?: number;
    Available?: number;
    Value?: number;
    Count?: number;
  }> = React.useMemo(() => {
    if (activeReport === "table_occupancy") {
      return tables.map((t) => {
        const stats = getTableOccupancyStats(t);
        return {
          name: `T#${t.tableNumber}`,
          Occupied: stats.occupiedCount,
          Available: stats.availableCount,
        };
      });
    }

    if (
      activeReport === "chip_transaction" ||
      activeReport === "cashier_transaction" ||
      activeReport === "settlement"
    ) {
      const grouped = new Map<string, number>();
      for (const r of filteredRows) {
        const key = r.col4;
        grouped.set(key, (grouped.get(key) ?? 0) + r.numericValue);
      }
      return Array.from(grouped.entries()).map(([name, Value]) => ({
        name,
        Value,
      }));
    }

    const groupedCount = new Map<string, number>();
    for (const r of filteredRows) {
      const key =
        activeReport === "employee_activity" ? r.col3 : r.col3 || r.col4;
      groupedCount.set(key, (groupedCount.get(key) ?? 0) + 1);
    }
    return Array.from(groupedCount.entries()).map(([name, Count]) => ({
      name,
      Count,
    }));
  }, [activeReport, filteredRows, tables]);

  const columns: DataTableColumn<ReportRow>[] = [
    {
      key: "date",
      header: currentDef.headers[0],
      render: (r) => (
        <span className="font-mono text-xs text-[#4B5563] whitespace-nowrap">
          {r.date}
        </span>
      ),
    },
    {
      key: "col1",
      header: currentDef.headers[1],
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-[#A84D5F]">
          {r.col1}
        </span>
      ),
    },
    {
      key: "col2",
      header: currentDef.headers[2],
      render: (r) => (
        <span className="text-xs font-medium text-[#111827]">{r.col2}</span>
      ),
    },
    {
      key: "col3",
      header: currentDef.headers[3],
      render: (r) => (
        <span className="text-xs text-[#111827]">{r.col3}</span>
      ),
    },
    {
      key: "col4",
      header: currentDef.headers[4],
      render: (r) => (
        <StatusBadge label={r.col4} variant="neutral" dot={false} />
      ),
    },
    {
      key: "col5",
      header: currentDef.headers[5],
      align: "right",
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-[#111827]">
          {r.col5}
        </span>
      ),
    },
  ];

  const handleExportCsv = () => {
    const today = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `${activeReport}-report-${today}.csv`,
      currentDef.headers,
      filteredRows.map((r) => [r.date, r.col1, r.col2, r.col3, r.col4, r.col5])
    );
    toast.success(`Exported ${filteredRows.length} rows to CSV.`);
  };

  if (
    !playersHydrated ||
    !opsHydrated ||
    !ccHydrated ||
    !drHydrated ||
    !stHydrated ||
    !empHydrated
  ) {
    return (
      <LoadingState
        title="Loading Club Reports"
        description="Aggregating live operational ledgers across all modules..."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Operational Analytics"
        description="Generate, visualize, filter, print, and export CSV reports across every poker club module."
        breadcrumbs={[
          { label: "Cage & Settlements" },
          { label: "Reports" },
        ]}
        badge={<StatusBadge label="8 Reports Live" variant="gold" />}
        actions={
          <div className="no-print flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Printer className="h-3.5 w-3.5" />}
              onClick={() => window.print()}
            >
              Print Report
            </Button>
            <Button
              variant="gold"
              size="sm"
              leftIcon={<Download className="h-3.5 w-3.5" />}
              onClick={handleExportCsv}
            >
              Export CSV
            </Button>
          </div>
        }
      />

      {/* 8 Report Selector Pills */}
      <div className="no-print flex flex-wrap gap-1.5">
        {REPORT_DEFS.map((rep) => (
          <button
            key={rep.id}
            type="button"
            onClick={() => {
              setActiveReport(rep.id);
              setPage(1);
            }}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
              activeReport === rep.id
                ? "border-[#A84D5F] bg-[#A84D5F] text-white"
                : "border-[#F6D8DD] bg-[#FEF2F2] text-[#4B5563] hover:bg-[#FDF2F4]"
            )}
          >
            {rep.label}
          </button>
        ))}
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <SummaryCard
          title="Selected Report"
          value={currentDef.label.replace(" Report", "")}
          subtitle={currentDef.description}
          icon={<BarChart3 className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Matching Records"
          value={filteredRows.length}
          subtitle={`Out of ${rawRows.length} total records`}
          icon={<Search className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Total Metric / Value"
          value={
            activeReport === "chip_transaction" ||
            activeReport === "cashier_transaction" ||
            activeReport === "settlement"
              ? formatINR(
                  filteredRows.reduce((sum, r) => sum + r.numericValue, 0)
                )
              : filteredRows.reduce((sum, r) => sum + r.numericValue, 0)
          }
          subtitle="Live aggregated total"
          icon={<BarChart3 className="h-4.5 w-4.5" />}
          accent="gold"
        />
      </div>

      {/* Recharts Visualization */}
      <Card>
        <CardHeader>
          <CardTitle>{currentDef.label} · Visualization</CardTitle>
          <CardDescription>
            Live distribution computed from shared club state
          </CardDescription>
        </CardHeader>
        <CardContent>
          {chartData.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#4B5563]">
              No chart data for the selected date/search filters.
            </p>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 10, right: 16, left: 0, bottom: 5 }}
                >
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
                  {activeReport === "table_occupancy" ? (
                    <>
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
                    </>
                  ) : (
                    <Bar
                      dataKey={
                        activeReport === "chip_transaction" ||
                        activeReport === "cashier_transaction" ||
                        activeReport === "settlement"
                          ? "Value"
                          : "Count"
                      }
                      fill="#A84D5F"
                      radius={[6, 6, 0, 0]}
                    />
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Date & Search Filters + DataTable */}
      <DataTable
        data={paginatedRows}
        columns={columns}
        keyExtractor={(r) => r.id}
        emptyTitle="No report rows match your filters"
        emptyDescription="Clear search or date range filters to view records."
        toolbar={
          <div className="no-print flex w-full flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <Input
              label="Search Report"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              leftIcon={<Search className="h-4 w-4" />}
              placeholder="Filter by ID, player, table, status..."
              containerClassName="w-full lg:max-w-sm"
            />

            <div className="flex flex-wrap items-end gap-2.5">
              <Input
                label="From Date"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                containerClassName="w-40"
              />
              <Input
                label="To Date"
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                containerClassName="w-40"
              />
              {(search || fromDate || toDate) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setFromDate("");
                    setToDate("");
                    setPage(1);
                  }}
                >
                  Clear
                </Button>
              )}
            </div>
          </div>
        }
      />

      <div className="no-print">
        <PaginationBar
          totalItems={filteredRows.length}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>
    </div>
  );
}

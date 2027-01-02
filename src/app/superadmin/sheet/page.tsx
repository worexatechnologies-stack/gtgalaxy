"use client";

import * as React from "react";
import Link from "next/link";
import {
  CalendarDays,
  Download,
  RefreshCw,
  Search,
  TableProperties,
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
  PageHeader,
  StatusBadge,
} from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useAuthStore } from "@/store";

type SheetTab = "PLAYERS" | "BUYINS" | "RETURNS" | "SESSIONS" | "LEDGER" | "TIPS";

interface SheetSummary {
  totalPlayers: number;
  totalPaidCash: number;
  totalPaidUpi: number;
  totalPaidBalance?: number;
  totalPaidVerified: number;
  totalChipsIssuedValue: number;
  totalChipsIssuedQty: number;
  totalLeftoverReturned: number;
  totalProfit?: number;
  totalLoss?: number;
  totalCurrentBalance: number;
  totalBonus: number;
  totalFoodValue: number;
  totalBuyInRows: number;
  totalReturnRows: number;
  totalSessionRows: number;
  totalLedgerRows: number;
  totalTipRows?: number;
  totalDealerTipChips?: number;
}

interface TipRow {
  tipCode: string;
  dealerCode: string;
  dealerName: string;
  playerCode: string;
  playerName: string;
  tableLabel: string;
  seatLabel: string;
  amountChips: number;
  note: string;
  createdAtLabel: string;
}

interface PlayerRow {
  userId: string;
  playerCode: string;
  fullName: string;
  phone: string;
  email: string;
  kycStatus: string;
  registeredAtLabel: string;
  totalVisits: number;
  latestTable: string;
  latestSeat: string;
  currentStatus: string;
  totalPlayLabel: string;
  buyInRoundsCount: number;
  totalPaidCash: number;
  totalPaidUpi: number;
  totalPaidBalance?: number;
  totalPaidVerified: number;
  pendingRequestsCount: number;
  pendingAmount: number;
  withdrawnCount: number;
  withdrawnAmount: number;
  totalChipsIssuedValue: number;
  totalChipsIssuedQty: number;
  coins50: number;
  coins100: number;
  coins500: number;
  coins1000: number;
  coins5000: number;
  coins25000: number;
  leftoverReturnedValue: number;
  netPnlCash?: number;
  pnlStatus?: "IN_PLAY" | "PROFIT" | "LOSS" | "EVEN";
  keptBalanceValue: number;
  cashPayoutValue: number;
  currentBalance: number;
  totalBonus: number;
  foodOrdersCount: number;
  foodTotal: number;
  firstVisitLabel: string;
  lastCheckInLabel: string;
  lastSeatInLabel: string;
  lastCheckOutLabel: string;
}

interface BuyInRow {
  id: string;
  requestCode: string;
  roundNumber: number;
  isExtraRequest: boolean;
  bookingCode: string;
  playerCode: string;
  userId: string;
  playerName: string;
  phone: string;
  tableName: string;
  seatLabels: string;
  status: string;
  paymentMethod: string;
  paymentReference: string;
  totalAmount: number;
  chipPoints?: number;
  totalChipCount: number;
  coins50: number;
  coins100: number;
  coins500: number;
  coins1000: number;
  coins5000: number;
  coins25000: number;
  coinBreakdown: string;
  grName: string;
  grSubmitLabel: string;
  cashierName: string;
  cashierAcceptedLabel: string;
  issueCode: string;
  issuedToGrLabel: string;
  grHandedLabel: string;
  isWithdrawal: boolean;
  remark: string;
  cancelledByName: string;
  cancelledAtLabel: string;
}

interface ReturnRow {
  id: string;
  returnCode: string;
  bookingCode: string;
  playerCode: string;
  userId: string;
  playerName: string;
  tableName: string;
  seatLabels: string;
  status: string;
  settlementChoice: string;
  submittedCoins: number;
  submittedValue: number;
  submittedCashValue?: number;
  countedCoins: number;
  countedValue: number;
  countedCashValue?: number;
  discrepancy: number;
  issuedTotal: number;
  expectedReturn: number;
  submittedByName: string;
  submittedAtLabel: string;
  reconciledByName: string;
  reconciledAtLabel: string;
  payoutRef: string;
  note: string;
}

interface SessionRow {
  id: string;
  bookingCode: string;
  playerCode: string;
  userId: string;
  playerName: string;
  phone: string;
  zone: string;
  tableName: string;
  seatLabels: string;
  status: string;
  bookedAtLabel: string;
  checkInLabel: string;
  seatInLabel: string;
  checkOutLabel: string;
  playDurationLabel: string;
  playMinutes: number;
  roundsCount: number;
  verifiedPaid: number;
  chipsIssued: number;
  leftoverReturned: number;
  netPnlCash?: number;
  pnlStatus?: "IN_PLAY" | "PROFIT" | "LOSS" | "EVEN";
  foodOrdersCount: number;
}

interface LedgerRow {
  recordType: string;
  refId: string;
  playerCode: string;
  userId: string;
  playerName: string;
  category: string;
  amount: number;
  balanceAfter: number | null;
  relatedRef: string;
  actor: string;
  note: string;
  createdAtLabel: string;
}

interface SheetPayload {
  generatedAtLabel: string;
  summary: SheetSummary;
  players: PlayerRow[];
  buyIns: BuyInRow[];
  returns: ReturnRow[];
  sessions: SessionRow[];
  ledger: LedgerRow[];
  tips?: TipRow[];
}

const EMPTY_SUMMARY: SheetSummary = {
  totalPlayers: 0,
  totalPaidCash: 0,
  totalPaidUpi: 0,
  totalPaidVerified: 0,
  totalChipsIssuedValue: 0,
  totalChipsIssuedQty: 0,
  totalLeftoverReturned: 0,
  totalCurrentBalance: 0,
  totalBonus: 0,
  totalFoodValue: 0,
  totalBuyInRows: 0,
  totalReturnRows: 0,
  totalSessionRows: 0,
  totalLedgerRows: 0,
};

function fmt(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return Math.round(n).toLocaleString("en-IN");
}

function todayIstKey(): string {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
}

export default function SuperAdminPlayerSheetPage() {
  const user = useAuthStore((s) => s.user);
  const [tab, setTab] = React.useState<SheetTab>("PLAYERS");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [data, setData] = React.useState<SheetPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [downloading, setDownloading] = React.useState(false);

  const buildQuery = React.useCallback(() => {
    const params = new URLSearchParams();
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    if (search.trim()) params.set("search", search.trim());
    const qs = params.toString();
    return qs ? `?${qs}` : "";
  }, [fromDate, toDate, search]);

  const loadData = React.useCallback(async () => {
    try {
      const res = await fetch(`/api/superadmin/sheet${buildQuery()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const payload = (await res.json()) as SheetPayload;
      setData(payload);
    } catch {
      // Next manual refresh or SSE event retries automatically
    }
  }, [buildQuery]);

  React.useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void loadData().finally(() => {
        if (active) setLoading(false);
      });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadData]);

  useRealtimeRefresh(
    [
      "chip-requests.updated",
      "chip-custody.updated",
      "checkin.updated",
      "booking.updated",
      "orders.updated",
      "players.updated",
      "tokens.updated",
    ],
    loadData
  );

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const res = await fetch(`/api/superadmin/sheet/export.xlsx${buildQuery()}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(err.message || "Could not export Excel sheet.");
      }
      const disposition = res.headers.get("content-disposition") || "";
      const match = /filename="([^"]+)"/.exec(disposition);
      const filename = match?.[1] || `GT-Galaxy-Player-Master-Sheet-${todayIstKey()}.xlsx`;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded ${filename} (6 linked sheets).`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Excel export failed.");
    } finally {
      setDownloading(false);
    }
  };

  const summary = data?.summary ?? EMPTY_SUMMARY;
  const players = data?.players ?? [];
  const buyIns = data?.buyIns ?? [];
  const returns = data?.returns ?? [];
  const sessions = data?.sessions ?? [];
  const ledger = data?.ledger ?? [];
  const tips = data?.tips ?? [];

  if (user && user.role !== "SUPER_ADMIN" && user.role !== "MANAGER") {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-[#E5E7EB] bg-white p-8 text-center">
        <p className="text-sm font-semibold text-[#111827]">
          Super Admin access required.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-5 pb-10">
      <PageHeader
        title="Player Master Excel Sheet"
        description="Live auto-updating master workbook using clean Emp IDs (GT-001, DLR-001) across Buy-Ins, Coin Mix, Off Loading, Balance, Bonus, Food Orders & Dealer Tips — zero UUIDs."
        breadcrumbs={[
          { label: "Super Admin", href: "/superadmin" },
          { label: "Player Excel Sheet" },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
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
              Sync Live
            </Button>
            <Button
              variant="primary"
              size="sm"
              isLoading={downloading}
              leftIcon={<Download className="h-4 w-4" />}
              onClick={() => void handleDownload()}
            >
              Download Excel (.xlsx)
            </Button>
          </div>
        }
      />

      {/* Executive Summary Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
            Players
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold text-[#111827] tabular-nums">
            {fmt(summary.totalPlayers)}
          </p>
          <p className="text-[10px] text-[#4B5563]">
            {fmt(summary.totalSessionRows)} visits
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-900">
            Total Paid
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold text-emerald-950 tabular-nums">
            {fmt(summary.totalPaidVerified)}
          </p>
          <p className="text-[10px] text-emerald-800">
            Cash {fmt(summary.totalPaidCash)} · UPI {fmt(summary.totalPaidUpi)}
            {(summary.totalPaidBalance ?? 0) > 0
              ? ` · Bal ${fmt(summary.totalPaidBalance ?? 0)}`
              : ""}
          </p>
        </div>

        <div className="rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4]/70 p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#A84D5F]">
            Chips Taken
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold text-[#111827] tabular-nums">
            {fmt(summary.totalChipsIssuedValue)}
          </p>
          <p className="text-[10px] text-[#4B5563]">
            {fmt(summary.totalChipsIssuedQty)} total coins
          </p>
        </div>

        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-blue-900">
            Returned &amp; P&amp;L
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold text-blue-950 tabular-nums">
            {fmt(summary.totalLeftoverReturned)}
          </p>
          <p className="text-[10px] font-semibold">
            <span className="text-emerald-700">+{fmt(summary.totalProfit ?? 0)}</span>{" "}
            · <span className="text-red-700">-{fmt(summary.totalLoss ?? 0)}</span>
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-900">
            Balance &amp; Bonus
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold text-amber-950 tabular-nums">
            {fmt(summary.totalCurrentBalance)}
          </p>
          <p className="text-[10px] text-amber-800">
            Bonus: {fmt(summary.totalBonus)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
            Food Total
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold text-[#111827] tabular-nums">
            {fmt(summary.totalFoodValue)}
          </p>
          <p className="text-[10px] text-[#4B5563]">
            Updated {data?.generatedAtLabel || "live"}
          </p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <Card className="border-[#E5E7EB] bg-white">
        <CardHeader className="border-b border-[#E5E7EB] py-3.5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-2">
              <TableProperties className="h-4.5 w-4.5 text-[#A84D5F]" />
              <div>
                <CardTitle className="text-base text-[#111827]">
                  Live Workbook Preview (6 Sheets Exported to .xlsx)
                </CardTitle>
                <CardDescription className="text-xs text-[#4B5563]">
                  Every sheet uses Emp / Player IDs only (no UUIDs), plus exact coin breakdowns, Dealer Tips, and IST timestamps.
                </CardDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFromDate("");
                  setToDate("");
                }}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                  !fromDate && !toDate
                    ? "border-[#C9687A] bg-[#C9687A] text-white"
                    : "border-[#E5E7EB] bg-[#F8FAFC] text-[#374151]"
                }`}
              >
                All Dates
              </button>
              <button
                type="button"
                onClick={() => {
                  const t = todayIstKey();
                  setFromDate(t);
                  setToDate(t);
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                  fromDate === todayIstKey() && toDate === todayIstKey()
                    ? "border-[#C9687A] bg-[#C9687A] text-white"
                    : "border-[#E5E7EB] bg-[#F8FAFC] text-[#374151]"
                }`}
              >
                <CalendarDays className="h-3.5 w-3.5" />
                Today
              </button>
              <input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-8 rounded-lg border border-[#E5E7EB] bg-white px-2 font-mono text-[11px] text-[#111827] outline-none focus:border-[#C9687A]"
              />
              <span className="text-[11px] text-[#6B7280]">to</span>
              <input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-8 rounded-lg border border-[#E5E7EB] bg-white px-2 font-mono text-[11px] text-[#111827] outline-none focus:border-[#C9687A]"
              />
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
              placeholder="Search Emp ID (GT-001, DLR-001), Name, Phone, CR/CI/RET/TIP ID..."
              containerClassName="w-full sm:max-w-sm"
            />
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "PLAYERS", label: `1 · Player Summary (${players.length})` },
                  { id: "BUYINS", label: `2 · Chip Buy-Ins (${buyIns.length})` },
                  { id: "RETURNS", label: `3 · Off Loading (${returns.length})` },
                  { id: "SESSIONS", label: `4 · Visits & Sessions (${sessions.length})` },
                  { id: "LEDGER", label: `5 · Bonuses & Balances (${ledger.length})` },
                  { id: "TIPS", label: `6 · Dealer Tips (${tips.length})` },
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
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="m-5 h-32 animate-pulse rounded-xl bg-[#FDF2F4]" />
          ) : tab === "PLAYERS" ? (
            players.length === 0 ? (
              <div className="px-6 py-12 text-center text-xs text-[#6B7280]">
                No players registered yet. As soon as players register, check in, pay, or take chips, this sheet updates automatically.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1550px] border-collapse text-left text-[11px]">
                  <thead className="sticky top-0 border-b border-[#E5E7EB] bg-[#A84D5F] text-[10px] font-bold uppercase tracking-wider text-white">
                    <tr>
                      <th className="border-r border-white/15 px-3 py-2.5">Emp / Player ID</th>
                      <th className="border-r border-white/15 px-3 py-2.5">Player</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Status</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Table / Seat</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Visits</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Paid Cash</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Paid UPI</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Paid Bal</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Total Paid</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Chips Taken</th>
                      <th className="border-r border-white/15 px-2 py-2.5 text-right">50</th>
                      <th className="border-r border-white/15 px-2 py-2.5 text-right">100</th>
                      <th className="border-r border-white/15 px-2 py-2.5 text-right">500</th>
                      <th className="border-r border-white/15 px-2 py-2.5 text-right">1K</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">5K</th>
                      <th className="border-r border-white/15 px-2 py-2.5 text-right">25K</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Returned (×100)</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Profit / Loss</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Balance</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Bonus</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Food</th>
                      <th className="px-2.5 py-2.5">Last Check-In</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {players.map((p, idx) => (
                      <tr
                        key={p.userId}
                        className={idx % 2 === 1 ? "bg-[#FDF2F4]/40" : "bg-white"}
                      >
                        <td className="border-r border-[#E5E7EB] px-3 py-2 font-mono font-bold text-[#A84D5F] whitespace-nowrap">
                          {p.playerCode}
                        </td>
                        <td className="border-r border-[#E5E7EB] px-3 py-2 whitespace-nowrap">
                          <Link
                            href={`/players/${p.userId}`}
                            className="font-bold text-[#111827] hover:text-[#A84D5F] hover:underline"
                          >
                            {p.fullName}
                          </Link>
                          <p className="text-[10px] text-[#6B7280]">{p.phone || p.email || "—"}</p>
                        </td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 whitespace-nowrap">
                          <StatusBadge
                            label={p.currentStatus}
                            variant={
                              p.currentStatus === "Playing"
                                ? "success"
                                : p.currentStatus === "Waiting Chips"
                                  ? "warning"
                                  : "neutral"
                            }
                          />
                        </td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 whitespace-nowrap text-[#374151]">
                          {p.latestTable || "—"} {p.latestSeat ? `(${p.latestSeat})` : ""}
                        </td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono tabular-nums">{p.totalVisits}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono tabular-nums">{fmt(p.totalPaidCash)}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono tabular-nums">{fmt(p.totalPaidUpi)}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono tabular-nums">{fmt(p.totalPaidBalance ?? 0)}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono font-bold text-emerald-800 tabular-nums">{fmt(p.totalPaidVerified)}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono font-bold text-[#111827] tabular-nums">
                          {fmt(p.totalChipsIssuedValue)}
                          <span className="ml-1 text-[10px] font-normal text-[#6B7280]">({p.totalChipsIssuedQty})</span>
                        </td>
                        <td className="border-r border-[#E5E7EB] px-2 py-2 text-right font-mono tabular-nums">{p.coins50}</td>
                        <td className="border-r border-[#E5E7EB] px-2 py-2 text-right font-mono tabular-nums">{p.coins100}</td>
                        <td className="border-r border-[#E5E7EB] px-2 py-2 text-right font-mono tabular-nums">{p.coins500}</td>
                        <td className="border-r border-[#E5E7EB] px-2 py-2 text-right font-mono tabular-nums">{p.coins1000}</td>
                        <td className="border-r border-[#E5E7EB] px-2 py-2 text-right font-mono tabular-nums">{p.coins5000}</td>
                        <td className="border-r border-[#E5E7EB] px-2 py-2 text-right font-mono tabular-nums">{p.coins25000}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono tabular-nums">{fmt(p.leftoverReturnedValue)}</td>
                        <td
                          className={`border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono font-bold whitespace-nowrap tabular-nums ${
                            p.pnlStatus === "PROFIT"
                              ? "text-emerald-700"
                              : p.pnlStatus === "LOSS"
                                ? "text-red-700"
                                : "text-[#4B5563]"
                          }`}
                        >
                          {p.pnlStatus === "PROFIT"
                            ? `Profit +${fmt(p.netPnlCash)}`
                            : p.pnlStatus === "LOSS"
                              ? `Loss -${fmt(Math.abs(p.netPnlCash ?? 0))}`
                              : p.pnlStatus === "EVEN"
                                ? "Even 0"
                                : "In Play"}
                        </td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono font-bold text-emerald-800 tabular-nums">{fmt(p.currentBalance)}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono text-blue-800 tabular-nums">{fmt(p.totalBonus)}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono tabular-nums">{fmt(p.foodTotal)}</td>
                        <td className="px-2.5 py-2 whitespace-nowrap text-[10px] text-[#4B5563]">{p.lastCheckInLabel || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t-2 border-[#C9687A] bg-[#F3F4F6] font-mono text-[11px] font-bold text-[#111827]">
                    <tr>
                      <td colSpan={5} className="border-r border-[#E5E7EB] px-3 py-2.5">
                        TOTAL ({players.length} players)
                      </td>
                      <td className="border-r border-[#E5E7EB] px-2.5 py-2.5 text-right tabular-nums">{fmt(summary.totalPaidCash)}</td>
                      <td className="border-r border-[#E5E7EB] px-2.5 py-2.5 text-right tabular-nums">{fmt(summary.totalPaidUpi)}</td>
                      <td className="border-r border-[#E5E7EB] px-2.5 py-2.5 text-right tabular-nums">{fmt(summary.totalPaidBalance ?? 0)}</td>
                      <td className="border-r border-[#E5E7EB] px-2.5 py-2.5 text-right text-emerald-900 tabular-nums">{fmt(summary.totalPaidVerified)}</td>
                      <td className="border-r border-[#E5E7EB] px-2.5 py-2.5 text-right tabular-nums">{fmt(summary.totalChipsIssuedValue)}</td>
                      <td colSpan={6} className="border-r border-[#E5E7EB] px-2 py-2.5 text-center text-[10px] text-[#4B5563]">
                        {fmt(summary.totalChipsIssuedQty)} total coins
                      </td>
                      <td className="border-r border-[#E5E7EB] px-2.5 py-2.5 text-right tabular-nums">{fmt(summary.totalLeftoverReturned)}</td>
                      <td className="border-r border-[#E5E7EB] px-2.5 py-2.5 text-right text-[10px] whitespace-nowrap">
                        <span className="text-emerald-700">+{fmt(summary.totalProfit ?? 0)}</span> / <span className="text-red-700">-{fmt(summary.totalLoss ?? 0)}</span>
                      </td>
                      <td className="border-r border-[#E5E7EB] px-2.5 py-2.5 text-right text-emerald-900 tabular-nums">{fmt(summary.totalCurrentBalance)}</td>
                      <td className="border-r border-[#E5E7EB] px-2.5 py-2.5 text-right text-blue-900 tabular-nums">{fmt(summary.totalBonus)}</td>
                      <td className="border-r border-[#E5E7EB] px-2.5 py-2.5 text-right tabular-nums">{fmt(summary.totalFoodValue)}</td>
                      <td className="px-2.5 py-2.5" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )
          ) : tab === "BUYINS" ? (
            buyIns.length === 0 ? (
              <div className="px-6 py-12 text-center text-xs text-[#6B7280]">No chip buy-in rounds in this filter yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1400px] border-collapse text-left text-[11px]">
                  <thead className="bg-[#A84D5F] text-[10px] font-bold uppercase text-white">
                    <tr>
                      <th className="border-r border-white/15 px-3 py-2.5">Request ID</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Booking ID</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Player (Emp ID)</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Table / Seat</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Status</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Method / Ref</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Cash / Pts</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Coins</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">GR Submit</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Cashier / Issue</th>
                      <th className="px-2.5 py-2.5">Remark</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {buyIns.map((r, idx) => (
                      <tr key={r.id} className={idx % 2 === 1 ? "bg-[#FDF2F4]/40" : "bg-white"}>
                        <td className="border-r border-[#E5E7EB] px-3 py-2 font-mono font-bold text-[#A84D5F] whitespace-nowrap">
                          {r.requestCode} <span className="text-[10px] text-[#6B7280]">R{r.roundNumber}</span>
                        </td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 font-mono whitespace-nowrap">{r.bookingCode}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 whitespace-nowrap">
                          <Link href={`/players/${r.userId}`} className="font-bold text-[#111827] hover:underline">
                            {r.playerName}
                          </Link>
                          <p className="font-mono text-[10px] text-[#A84D5F]">{r.playerCode}</p>
                        </td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 whitespace-nowrap">{r.tableName} ({r.seatLabels || "—"})</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 whitespace-nowrap">
                          <StatusBadge
                            label={r.status}
                            variant={r.status === "PAYMENT_VERIFIED" ? "success" : r.status === "PENDING" ? "warning" : "danger"}
                          />
                        </td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 whitespace-nowrap font-mono">{r.paymentMethod} {r.paymentReference ? `· ${r.paymentReference}` : ""}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono whitespace-nowrap tabular-nums">
                          <span className="font-bold">{fmt(r.totalAmount)}</span>
                          <p className="text-[10px] text-[#A84D5F]">{fmt(r.chipPoints ?? Math.round(r.totalAmount / 100))} pts</p>
                        </td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 font-mono text-[10px]">{r.coinBreakdown}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-[10px] whitespace-nowrap">{r.grName} · {r.grSubmitLabel}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-[10px] whitespace-nowrap">{r.issueCode || "—"} {r.grHandedLabel ? `· Timer ${r.grHandedLabel}` : ""}</td>
                        <td className="px-2.5 py-2 text-[10px] text-[#4B5563] max-w-[200px] truncate">{r.remark || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : tab === "RETURNS" ? (
            returns.length === 0 ? (
              <div className="px-6 py-12 text-center text-xs text-[#6B7280]">No off loading records in this filter yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1150px] border-collapse text-left text-[11px]">
                  <thead className="bg-[#A84D5F] text-[10px] font-bold uppercase text-white">
                    <tr>
                      <th className="border-r border-white/15 px-3 py-2.5">Return ID</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Booking ID</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Player</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Status</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Preference</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Submitted (Pts / Cash)</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Counted (Pts / Cash)</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Diff (Pts)</th>
                      <th className="px-2.5 py-2.5">Timings</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {returns.map((r, idx) => (
                      <tr key={r.id} className={idx % 2 === 1 ? "bg-[#FDF2F4]/40" : "bg-white"}>
                        <td className="border-r border-[#E5E7EB] px-3 py-2 font-mono font-bold text-[#A84D5F]">{r.returnCode}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 font-mono">{r.bookingCode}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2">
                          <Link href={`/players/${r.userId}`} className="font-bold hover:underline">{r.playerName}</Link>
                          <p className="font-mono text-[10px] text-[#A84D5F]">{r.playerCode}</p>
                        </td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2"><StatusBadge label={r.status} variant={r.status === "CLOSED" ? "success" : "warning"} /></td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2">{r.settlementChoice || "—"}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono whitespace-nowrap tabular-nums">
                          <span className="font-bold">{fmt(r.submittedCashValue ?? r.submittedValue * 100)}</span>
                          <p className="text-[10px] text-[#A84D5F]">{fmt(r.submittedValue)} pts</p>
                        </td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono whitespace-nowrap tabular-nums">
                          <span className="font-bold">{fmt(r.countedCashValue ?? r.countedValue * 100)}</span>
                          <p className="text-[10px] text-[#6B7280]">{fmt(r.countedValue)} pts</p>
                        </td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono tabular-nums">{fmt(r.discrepancy)}</td>
                        <td className="px-2.5 py-2 text-[10px] whitespace-nowrap">{r.submittedAtLabel} {r.reconciledAtLabel ? `→ ${r.reconciledAtLabel}` : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : tab === "SESSIONS" ? (
            sessions.length === 0 ? (
              <div className="px-6 py-12 text-center text-xs text-[#6B7280]">No visits or seat bookings in this filter yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1250px] border-collapse text-left text-[11px]">
                  <thead className="bg-[#A84D5F] text-[10px] font-bold uppercase text-white">
                    <tr>
                      <th className="border-r border-white/15 px-3 py-2.5">Booking ID</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Player (Emp ID)</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Table / Seat</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Status</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Check-In</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Seat-In (Timer)</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Check-Out</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Play Time</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Invested</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Chips (Pts)</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Returned / P&amp;L</th>
                      <th className="px-2.5 py-2.5 text-right">Food</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {sessions.map((s, idx) => (
                      <tr key={s.id} className={idx % 2 === 1 ? "bg-[#FDF2F4]/40" : "bg-white"}>
                        <td className="border-r border-[#E5E7EB] px-3 py-2 font-mono font-bold text-[#A84D5F]">{s.bookingCode}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2">
                          <Link href={`/players/${s.userId}`} className="font-bold hover:underline">{s.playerName}</Link>
                          <p className="font-mono text-[10px] text-[#6B7280]">{s.playerCode}</p>
                        </td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2">{s.zone} · {s.tableName} ({s.seatLabels || "—"})</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2"><StatusBadge label={s.status} variant={s.status === "PLAYING" ? "success" : "neutral"} /></td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-[10px] whitespace-nowrap">{s.checkInLabel || "—"}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-[10px] whitespace-nowrap text-blue-700 font-semibold">{s.seatInLabel || "—"}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-[10px] whitespace-nowrap">{s.checkOutLabel || "—"}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono">{s.playDurationLabel}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono font-bold tabular-nums">{fmt(s.verifiedPaid)}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono tabular-nums">{fmt(s.chipsIssued)}</td>
                        <td
                          className={`border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono font-bold whitespace-nowrap tabular-nums ${
                            s.pnlStatus === "PROFIT"
                              ? "text-emerald-700"
                              : s.pnlStatus === "LOSS"
                                ? "text-red-700"
                                : "text-[#4B5563]"
                          }`}
                        >
                          {s.pnlStatus === "PROFIT"
                            ? `Profit +${fmt(s.netPnlCash)}`
                            : s.pnlStatus === "LOSS"
                              ? `Loss -${fmt(Math.abs(s.netPnlCash ?? 0))}`
                              : s.pnlStatus === "EVEN"
                                ? "Even 0"
                                : "In Play"}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums">{s.foodOrdersCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : tab === "TIPS" ? (
            tips.length === 0 ? (
              <div className="px-6 py-12 text-center text-xs text-[#6B7280]">No dealer tips recorded in this filter yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] border-collapse text-left text-[11px]">
                  <thead className="bg-[#A84D5F] text-[10px] font-bold uppercase text-white">
                    <tr>
                      <th className="border-r border-white/15 px-3 py-2.5">Tip ID</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Dealer (Emp ID)</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Player (Emp ID)</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Table</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Seat</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Tip (Chips)</th>
                      <th className="border-r border-white/15 px-2.5 py-2.5">Note</th>
                      <th className="px-2.5 py-2.5">Date &amp; Time (IST)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {tips.map((t, idx) => (
                      <tr key={t.tipCode} className={idx % 2 === 1 ? "bg-[#FDF2F4]/40" : "bg-white"}>
                        <td className="border-r border-[#E5E7EB] px-3 py-2 font-mono font-bold text-[#A84D5F]">{t.tipCode}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2">
                          <p className="font-bold text-[#111827]">{t.dealerName}</p>
                          <p className="font-mono text-[10px] text-[#A84D5F]">{t.dealerCode}</p>
                        </td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2">
                          <p className="font-bold text-[#111827]">{t.playerName}</p>
                          <p className="font-mono text-[10px] text-[#A84D5F]">{t.playerCode}</p>
                        </td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2">{t.tableLabel}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 font-mono">{t.seatLabel || "—"}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono font-bold text-emerald-800">{fmt(t.amountChips)}</td>
                        <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-[10px]">{t.note || "—"}</td>
                        <td className="px-2.5 py-2 text-[10px] whitespace-nowrap">{t.createdAtLabel}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : ledger.length === 0 ? (
            <div className="px-6 py-12 text-center text-xs text-[#6B7280]">No balance transactions or bonuses in this filter yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] border-collapse text-left text-[11px]">
                <thead className="bg-[#A84D5F] text-[10px] font-bold uppercase text-white">
                  <tr>
                    <th className="border-r border-white/15 px-3 py-2.5">Type</th>
                    <th className="border-r border-white/15 px-2.5 py-2.5">Ref ID</th>
                    <th className="border-r border-white/15 px-2.5 py-2.5">Player</th>
                    <th className="border-r border-white/15 px-2.5 py-2.5">Category</th>
                    <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Amount</th>
                    <th className="border-r border-white/15 px-2.5 py-2.5 text-right">Balance After</th>
                    <th className="border-r border-white/15 px-2.5 py-2.5">Actor / Note</th>
                    <th className="px-2.5 py-2.5">Date &amp; Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {ledger.map((l, idx) => (
                    <tr key={`${l.recordType}-${l.refId}-${idx}`} className={idx % 2 === 1 ? "bg-[#FDF2F4]/40" : "bg-white"}>
                      <td className="border-r border-[#E5E7EB] px-3 py-2 font-bold">{l.recordType}</td>
                      <td className="border-r border-[#E5E7EB] px-2.5 py-2 font-mono">{l.refId}</td>
                      <td className="border-r border-[#E5E7EB] px-2.5 py-2">
                        <Link href={`/players/${l.userId}`} className="font-bold hover:underline">{l.playerName}</Link>
                        <p className="font-mono text-[10px] text-[#A84D5F]">{l.playerCode}</p>
                      </td>
                      <td className="border-r border-[#E5E7EB] px-2.5 py-2">{l.category}</td>
                      <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono font-bold tabular-nums">{fmt(l.amount)}</td>
                      <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-right font-mono tabular-nums">{fmt(l.balanceAfter)}</td>
                      <td className="border-r border-[#E5E7EB] px-2.5 py-2 text-[10px]">{l.actor} · {l.note || "—"}</td>
                      <td className="px-2.5 py-2 text-[10px] whitespace-nowrap">{l.createdAtLabel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { RefreshCw, Search } from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  PageHeader,
  StatusBadge,
} from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { formatIstDateTime } from "@/features/gr/chipRequestTypes";
import { useAuthStore } from "@/store";

type ReportTab = "PLAYERS" | "GR" | "CASHIER" | "DEALER" | "LEDGER";
type PeriodId = "daily" | "weekly" | "monthly" | "lifetime";

interface OverviewPayload {
  periodLabel: string;
  summary: {
    totalPlayers: number;
    totalInvestedInr: number;
    totalTokensCredited: number;
    totalTokensIssued: number;
    totalTokensReturned: number;
    totalReturnedValueInr: number;
    totalGameProfitInr: number;
    totalGameLossInr: number;
    netProfitLossInr: number;
    totalWithdrawnInr: number;
    totalCashPayoutsInr: number;
    totalWalletPayoutsInr: number;
    pendingWithdrawalInr: number;
    failedWithdrawalInr: number;
    totalTokenBalanceValueInr: number;
    totalSeparateWalletInr: number;
    totalBonusInr: number;
  };
  staffOptions: {
    grs: Array<{ id: string; fullName: string }>;
    cashiers: Array<{ id: string; fullName: string }>;
  };
  players: Array<{
    playerId: string;
    playerCode: string;
    fullName: string;
    totalInvestedInr: number;
    totalTokensIssued: number;
    totalTokensReturned: number;
    currentTokenBalance: number;
    availableBalanceInr: number;
    separateWalletBalanceInr: number;
    totalGameProfitInr: number;
    totalGameLossInr: number;
    netProfitLossInr: number;
    totalCashPayoutsInr: number;
    totalWalletPayoutsInr: number;
    pendingWithdrawalInr: number;
  }>;
  grReports: Array<{
    staffId: string;
    name: string;
    playersServedCount: number;
    depositsLoggedCount: number;
    depositAmountInr: number;
    tokensRequested: number;
    roundsEnteredCount: number;
    withdrawalsInitiatedCount: number;
  }>;
  cashierReports: Array<{
    staffId: string;
    name: string;
    depositsVerifiedCount: number;
    amountVerifiedInr: number;
    tokensIssued: number;
    returnsReconciledCount: number;
    tokensReturned: number;
    cashReceivedFromGrInr: number;
    cashPaidOutInr: number;
    walletCreditedInr: number;
    withdrawalsFailedCount: number;
  }>;
  dealerReports: Array<{
    dealerId: string;
    dealerName: string;
    dealerCode: string;
    roundsCount: number;
    lastTableLabel: string | null;
  }>;
  ledger: Array<{
    id: string;
    transactionCode: string;
    playerId: string;
    playerCode: string;
    playerName: string;
    type: string;
    status: string;
    amountInr: number;
    tokenQty: number;
    paymentMethod: string | null;
    grName: string | null;
    cashierName: string | null;
    note: string | null;
    createdAt: string;
  }>;
}

function fmt(n: number) {
  return Math.round(n || 0).toLocaleString("en-IN");
}

export default function SuperAdminFinancialsPage() {
  const user = useAuthStore((s) => s.user);
  const [tab, setTab] = React.useState<ReportTab>("PLAYERS");
  const [period, setPeriod] = React.useState<PeriodId>("lifetime");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const [grId, setGrId] = React.useState("");
  const [cashierId, setCashierId] = React.useState("");
  const [ledgerType, setLedgerType] = React.useState("ALL");
  const [ledgerStatus, setLedgerStatus] = React.useState("ALL");
  const [search, setSearch] = React.useState("");
  const [data, setData] = React.useState<OverviewPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  const load = React.useCallback(async () => {
    const p = new URLSearchParams();
    p.set("period", period);
    if (fromDate) p.set("from", fromDate);
    if (toDate) p.set("to", toDate);
    if (grId) p.set("grId", grId);
    if (cashierId) p.set("cashierId", cashierId);
    if (ledgerType !== "ALL") p.set("type", ledgerType);
    if (ledgerStatus !== "ALL") p.set("status", ledgerStatus);
    if (search.trim()) p.set("search", search.trim());
    const res = await fetch(`/api/accounting/overview?${p.toString()}`, { cache: "no-store" });
    if (!res.ok) return;
    setData((await res.json()) as OverviewPayload);
  }, [cashierId, fromDate, grId, ledgerStatus, ledgerType, period, search, toDate]);

  React.useEffect(() => {
    void load().finally(() => setLoading(false));
  }, [load]);

  useRealtimeRefresh(["accounting.updated", "chip-requests.updated", "chip-custody.updated", "cashier.updated"], load);

  if (user && user.role !== "SUPER_ADMIN" && user.role !== "MANAGER") {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-[#E5E7EB] bg-white p-8 text-center text-sm font-semibold">
        Super Admin access required.
      </div>
    );
  }

  const s = data?.summary;

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-5 pb-10">
      <PageHeader
        title="Financial Accounting Reports"
        description="Unified ledger across Player investments, round-wise P&L, Cash payouts, Wallet credits, GR-wise, Cashier-wise, and Dealer-wise reports (100 INR = 1 token)."
        breadcrumbs={[
          { label: "Super Admin", href: "/superadmin" },
          { label: "Financial Reports" },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/gr/sessions" className="inline-flex h-9 items-center rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold hover:border-[#C9687A]">
              Manage Rounds &amp; Checkout
            </Link>
            <Link href="/cashier/statements" className="inline-flex h-9 items-center rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold hover:border-[#C9687A]">
              Manage Payouts
            </Link>
            <Link href="/chips" className="inline-flex h-9 items-center rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold hover:border-[#C9687A]">
              Vault &amp; Compliance
            </Link>
            <Link href="/superadmin/sheet" className="inline-flex h-9 items-center rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold hover:border-[#C9687A]">
              Excel Sheet →
            </Link>
            <Button
              variant="outline"
              size="sm"
              isLoading={refreshing}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => {
                setRefreshing(true);
                void load().finally(() => setRefreshing(false));
              }}
            >
              Sync Live
            </Button>
          </div>
        }
      />

      {s && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          <div className="rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4]/70 p-3.5">
            <p className="text-[10px] font-semibold uppercase text-[#A84D5F]">Total Invested</p>
            <p className="mt-1 font-mono text-xl font-extrabold">{fmt(s.totalInvestedInr)}</p>
            <p className="text-[10px] text-[#4B5563]">{fmt(s.totalTokensCredited)} tokens</p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
            <p className="text-[10px] font-semibold uppercase text-emerald-900">Game Wins / Losses</p>
            <p className="font-mono text-sm font-extrabold text-emerald-700">+{fmt(s.totalGameProfitInr)}</p>
            <p className="font-mono text-sm font-extrabold text-red-700">-{fmt(s.totalGameLossInr)}</p>
          </div>
          <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5">
            <p className="text-[10px] font-semibold uppercase text-blue-900">Avail Balances</p>
            <p className="mt-1 font-mono text-xl font-extrabold text-blue-950">{fmt(s.totalTokenBalanceValueInr)}</p>
            <p className="text-[10px] text-blue-800">{fmt(s.totalTokensIssued)} iss / {fmt(s.totalTokensReturned)} ret</p>
          </div>
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5">
            <p className="text-[10px] font-semibold uppercase text-[#4B5563]">Cash Payouts</p>
            <p className="mt-1 font-mono text-xl font-extrabold">{fmt(s.totalCashPayoutsInr)}</p>
            <p className="text-[10px] text-[#6B7280]">Wallet = 0</p>
          </div>
          <div className="rounded-2xl border border-purple-200 bg-purple-50/70 p-3.5">
            <p className="text-[10px] font-semibold uppercase text-purple-900">Wallet Credits</p>
            <p className="mt-1 font-mono text-xl font-extrabold text-purple-950">{fmt(s.totalWalletPayoutsInr)}</p>
            <p className="text-[10px] text-purple-800">Bal: {fmt(s.totalSeparateWalletInr)}</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
            <p className="text-[10px] font-semibold uppercase text-amber-900">Pending / Failed</p>
            <p className="mt-1 font-mono text-xl font-extrabold text-amber-950">{fmt(s.pendingWithdrawalInr)}</p>
            <p className="text-[10px] text-red-700">Failed: {fmt(s.failedWithdrawalInr)}</p>
          </div>
        </div>
      )}

      <Card className="border-[#E5E7EB] bg-white">
        <CardHeader className="space-y-3 border-b border-[#E5E7EB] py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(["daily", "weekly", "monthly", "lifetime"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setFromDate("");
                    setToDate("");
                    setPeriod(p);
                  }}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold capitalize ${
                    period === p && !fromDate && !toDate
                      ? "border-[#C9687A] bg-[#C9687A] text-white"
                      : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563]"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-8 rounded-lg border border-[#E5E7EB] px-2 text-[11px]" />
              <span className="text-[11px] text-[#6B7280]">to</span>
              <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-8 rounded-lg border border-[#E5E7EB] px-2 text-[11px]" />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <Input value={search} onChange={(e) => setSearch(e.target.value)} leftIcon={<Search className="h-4 w-4" />} placeholder="Search player, code..." />
            <select value={grId} onChange={(e) => setGrId(e.target.value)} className="h-10 rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs">
              <option value="">All GRs</option>
              {(data?.staffOptions.grs ?? []).map((g) => <option key={g.id} value={g.id}>{g.fullName}</option>)}
            </select>
            <select value={cashierId} onChange={(e) => setCashierId(e.target.value)} className="h-10 rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs">
              <option value="">All Cashiers</option>
              {(data?.staffOptions.cashiers ?? []).map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
            </select>
            <select value={ledgerType} onChange={(e) => setLedgerType(e.target.value)} className="h-10 rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs">
              <option value="ALL">All Types</option>
              <option value="GAME_WIN">Game Win</option>
              <option value="GAME_LOSS">Game Loss</option>
              <option value="CASH_PAYOUT">Cash Payout</option>
              <option value="WALLET_PAYOUT">Wallet Payout</option>
              <option value="PROFIT_WITHDRAWAL">Profit Withdrawal</option>
              <option value="FULL_BALANCE_WITHDRAWAL">Full Balance Withdrawal</option>
              <option value="DEPOSIT_VERIFIED">Deposit Verified</option>
              <option value="CHIP_ISSUED">Chip Issued</option>
              <option value="CHIP_RETURN_VERIFIED">Chip Return Verified</option>
            </select>
            <select value={ledgerStatus} onChange={(e) => setLedgerStatus(e.target.value)} className="h-10 rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs">
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="VERIFIED">Verified</option>
              <option value="COMPLETED">Completed</option>
              <option value="FAILED">Failed</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "PLAYERS", label: `Players (${data?.players.length ?? 0})` },
                { id: "GR", label: `GR-Wise (${data?.grReports.length ?? 0})` },
                { id: "CASHIER", label: `Cashier-Wise (${data?.cashierReports.length ?? 0})` },
                { id: "DEALER", label: `Dealer-Wise (${data?.dealerReports.length ?? 0})` },
                { id: "LEDGER", label: `Unified Ledger (${data?.ledger.length ?? 0})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  tab === t.id ? "border-[#C9687A] bg-[#C9687A] text-white" : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="m-5 h-32 animate-pulse rounded-xl bg-[#FDF2F4]" />
          ) : tab === "PLAYERS" ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1050px] text-left text-xs">
                <thead className="bg-[#A84D5F] text-[10px] font-bold uppercase text-white">
                  <tr>
                    <th className="px-4 py-2.5">Player</th>
                    <th className="px-3 py-2.5 text-right">Invested</th>
                    <th className="px-3 py-2.5 text-right">Wins / Losses</th>
                    <th className="px-3 py-2.5 text-right">Net P&amp;L</th>
                    <th className="px-3 py-2.5 text-right">Avail Balance</th>
                    <th className="px-3 py-2.5 text-right">Cash Paid</th>
                    <th className="px-3 py-2.5 text-right">Wallet Paid</th>
                    <th className="px-4 py-2.5 text-right">Sep. Wallet</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {(data?.players ?? []).map((p) => (
                    <tr key={p.playerId} className="hover:bg-[#FDF2F4]/35">
                      <td className="px-4 py-2.5">
                        <Link href={`/players/${p.playerId}`} className="font-bold hover:underline">{p.fullName}</Link>
                        <p className="font-mono text-[10px] text-[#A84D5F]">{p.playerCode}</p>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold">{fmt(p.totalInvestedInr)}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-[11px]">
                        <span className="text-emerald-700">+{fmt(p.totalGameProfitInr)}</span> / <span className="text-red-700">-{fmt(p.totalGameLossInr)}</span>
                      </td>
                      <td className={`px-3 py-2.5 text-right font-mono font-extrabold ${p.netProfitLossInr > 0 ? "text-emerald-700" : p.netProfitLossInr < 0 ? "text-red-700" : ""}`}>
                        {p.netProfitLossInr > 0 ? "+" : ""}{fmt(p.netProfitLossInr)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold">{fmt(p.availableBalanceInr)} ({p.currentTokenBalance}t)</td>
                      <td className="px-3 py-2.5 text-right font-mono">{fmt(p.totalCashPayoutsInr)}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-purple-800">{fmt(p.totalWalletPayoutsInr)}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-purple-900">{fmt(p.separateWalletBalanceInr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : tab === "GR" ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="bg-[#A84D5F] text-[10px] font-bold uppercase text-white">
                  <tr>
                    <th className="px-4 py-2.5">GR Name</th>
                    <th className="px-3 py-2.5 text-right">Players</th>
                    <th className="px-3 py-2.5 text-right">Deposits</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                    <th className="px-3 py-2.5 text-right">Tokens Req</th>
                    <th className="px-3 py-2.5 text-right">Rounds Entered</th>
                    <th className="px-4 py-2.5 text-right">Settlements</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {(data?.grReports ?? []).map((g) => (
                    <tr key={g.staffId} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 font-bold">{g.name}</td>
                      <td className="px-3 py-3 text-right font-mono">{g.playersServedCount}</td>
                      <td className="px-3 py-3 text-right font-mono">{g.depositsLoggedCount}</td>
                      <td className="px-3 py-3 text-right font-mono font-bold">{fmt(g.depositAmountInr)}</td>
                      <td className="px-3 py-3 text-right font-mono">{fmt(g.tokensRequested)}</td>
                      <td className="px-3 py-3 text-right font-mono">{g.roundsEnteredCount}</td>
                      <td className="px-4 py-3 text-right font-mono">{g.withdrawalsInitiatedCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : tab === "CASHIER" ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="bg-[#A84D5F] text-[10px] font-bold uppercase text-white">
                  <tr>
                    <th className="px-4 py-2.5">Cashier</th>
                    <th className="px-3 py-2.5 text-right">Deposits Ver.</th>
                    <th className="px-3 py-2.5 text-right">Tokens Iss/Ret</th>
                    <th className="px-3 py-2.5 text-right">Cash Recv GR</th>
                    <th className="px-3 py-2.5 text-right">Cash Paid</th>
                    <th className="px-3 py-2.5 text-right">Wallet Credit</th>
                    <th className="px-4 py-2.5 text-right">Failed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {(data?.cashierReports ?? []).map((c) => (
                    <tr key={c.staffId} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 font-bold">{c.name}</td>
                      <td className="px-3 py-3 text-right font-mono">{c.depositsVerifiedCount} ({fmt(c.amountVerifiedInr)})</td>
                      <td className="px-3 py-3 text-right font-mono">{fmt(c.tokensIssued)} / {fmt(c.tokensReturned)}</td>
                      <td className="px-3 py-3 text-right font-mono">{fmt(c.cashReceivedFromGrInr)}</td>
                      <td className="px-3 py-3 text-right font-mono font-bold text-emerald-700">{fmt(c.cashPaidOutInr)}</td>
                      <td className="px-3 py-3 text-right font-mono font-bold text-purple-800">{fmt(c.walletCreditedInr)}</td>
                      <td className="px-4 py-3 text-right font-mono text-red-700">{c.withdrawalsFailedCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : tab === "DEALER" ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="bg-[#A84D5F] text-[10px] font-bold uppercase text-white">
                  <tr>
                    <th className="px-4 py-2.5">Dealer</th>
                    <th className="px-3 py-2.5">Code</th>
                    <th className="px-3 py-2.5 text-right">Rounds Played</th>
                    <th className="px-4 py-2.5">Latest Table</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {(data?.dealerReports ?? []).map((d) => (
                    <tr key={d.dealerId} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 font-bold">{d.dealerName}</td>
                      <td className="px-3 py-3 font-mono">{d.dealerCode}</td>
                      <td className="px-3 py-3 text-right font-mono font-bold">{d.roundsCount}</td>
                      <td className="px-4 py-3">{d.lastTableLabel || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-xs">
                <thead className="bg-[#A84D5F] text-[10px] font-bold uppercase text-white">
                  <tr>
                    <th className="px-4 py-2.5">Tx Code</th>
                    <th className="px-3 py-2.5">Player</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                    <th className="px-3 py-2.5 text-right">Tokens</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Staff / Note</th>
                    <th className="px-4 py-2.5 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {(data?.ledger ?? []).map((l) => (
                    <tr key={l.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-2.5 font-mono font-bold text-[#A84D5F]">{l.transactionCode}</td>
                      <td className="px-3 py-2.5">
                        <Link href={`/players/${l.playerId}`} className="font-semibold hover:underline">{l.playerName}</Link>
                        <p className="font-mono text-[10px] text-[#6B7280]">{l.playerCode}</p>
                      </td>
                      <td className="px-3 py-2.5 font-medium">{l.type.replaceAll("_", " ")}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold">{fmt(l.amountInr)}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{l.tokenQty}</td>
                      <td className="px-3 py-2.5">
                        <StatusBadge
                          label={l.status}
                          variant={l.status === "FAILED" || l.status === "REJECTED" ? "danger" : l.status === "PENDING" ? "warning" : "success"}
                        />
                      </td>
                      <td className="px-3 py-2.5 max-w-[260px] text-[10px] text-[#4B5563]">
                        {l.grName ? `GR:${l.grName} ` : ""}{l.cashierName ? `Cash:${l.cashierName} ` : ""}{l.note || ""}
                      </td>
                      <td className="px-4 py-2.5 text-right text-[10px] text-[#6B7280] whitespace-nowrap">{formatIstDateTime(l.createdAt)}</td>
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

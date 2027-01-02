"use client";

import * as React from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Clock3,
  Coins,
  Edit3,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Modal,
  Select,
  StatusBadge,
} from "@/components/ui";
import { useAuthStore } from "@/store";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { formatIstDateTime } from "@/features/gr/chipRequestTypes";
import { canSeeExactInr, formatChips, inrToChips } from "@/lib/currencyDisplay";

export type StatementPeriod = "daily" | "weekly" | "monthly" | "lifetime";

export interface FinancialStatementPayload {
  period: StatementPeriod;
  periodLabel: string;
  conversionRate: number;
  cashRedemptionEnabled: boolean;
  summary: {
    playerId: string;
    playerCode: string;
    fullName: string;
    phone: string;
    email: string;
    kycStatus: string;
    profilePhotoUrl: string | null;
    totalInvestedInr: number;
    totalDepositedInr: number;
    balanceRebuyInInr: number;
    totalTokensCredited: number;
    totalTokensIssued: number;
    totalTokensReturned: number;
    outstandingAtTableTokens: number;
    currentTokenBalance: number;
    tokenBalanceValueInr: number;
    totalGameProfitInr: number;
    totalGameLossInr: number;
    netProfitLossInr: number;
    netResultStatus: "PROFIT" | "LOSS" | "NO_PROFIT_NO_LOSS";
    verifiedSessionsCount: number;
    winningRoundsCount?: number;
    losingRoundsCount?: number;
    drawRoundsCount?: number;
    eligibleProfitOnlyInr?: number;
    totalWithdrawnInr: number;
    totalCashPayoutsInr?: number;
    totalWalletPayoutsInr?: number;
    pendingWithdrawalInr: number;
    failedWithdrawalInr: number;
    availableBalanceInr: number;
    separateWalletBalanceInr?: number;
    totalBonusInr: number;
    depositsCount: number;
    withdrawalsCount: number;
  };
  rounds?: Array<{
    id: string;
    roundCode: string;
    tableLabel: string;
    grName: string;
    roundNumber: number;
    outcome: "WIN" | "LOSS" | "DRAW";
    winTokens: number;
    lossTokens: number;
    winAmountInr: number;
    lossAmountInr: number;
    netTokens: number;
    netAmountInr: number;
    status: "VERIFIED" | "ADJUSTED" | "VOIDED";
    reason: string | null;
    note: string | null;
    createdAt: string;
  }>;
  gameSessions: Array<{
    id: string;
    sessionCode: string;
    tableLabel: string;
    grName: string;
    openingTokens: number;
    closingTokens: number;
    netTokens: number;
    netResultInr: number;
    resultType: "PROFIT" | "LOSS" | "NO_PROFIT_NO_LOSS";
    status: "VERIFIED" | "SUPERSEDED";
    note: string | null;
    verifiedAt: string;
  }>;
  withdrawals: Array<{
    id: string;
    settlementCode: string;
    category: string;
    paymentMethod: string;
    tokenQty: number;
    amountInr: number;
    cashPaidToPlayerInr?: number | null;
    walletCreditedInr?: number | null;
    walletTxId?: string | null;
    remainingBalanceAfterInr?: number | null;
    status: string;
    paymentReference: string | null;
    failureReason: string | null;
    grName: string | null;
    cashierName: string | null;
    createdAt: string;
    paidAt: string | null;
  }>;
  walletTransactions?: Array<{
    id: string;
    txCode: string;
    type: string;
    amountInr: number;
    balanceAfterInr: number;
    note: string | null;
    actorName: string;
    createdAt: string;
  }>;
  ledger: Array<{
    id: string;
    transactionCode: string;
    type: string;
    status: string;
    amountInr: number;
    tokenQty: number;
    paymentMethod: string | null;
    paymentReference: string | null;
    referenceCode: string | null;
    grName: string | null;
    cashierName: string | null;
    note: string | null;
    createdAt: string;
  }>;
}

function fmt(n: number): string {
  return Math.round(n || 0).toLocaleString("en-IN");
}

function statusVariant(
  status: string
): "success" | "warning" | "danger" | "info" | "neutral" | "gold" {
  switch (status) {
    case "VERIFIED":
    case "COMPLETED":
    case "PAID":
    case "PAID_CASH":
    case "WALLET_CREDITED":
    case "PAID_SPLIT":
    case "PROFIT":
    case "WIN":
      return "success";
    case "PENDING":
    case "APPROVED":
    case "HOLD":
    case "ADJUSTED":
      return "warning";
    case "FAILED":
    case "REJECTED":
    case "CANCELLED":
    case "VOIDED":
    case "LOSS":
      return "danger";
    case "ISSUED":
      return "gold";
    case "SUPERSEDED":
    case "NO_PROFIT_NO_LOSS":
    case "DRAW":
      return "neutral";
    default:
      return "info";
  }
}

export function PlayerFinancialStatementView({
  mode,
  playerId,
  compact = false,
}: {
  mode: "self" | "player";
  playerId?: string;
  compact?: boolean;
}) {
  const user = useAuthStore((s) => s.user);
  const showInr = canSeeExactInr(user?.role);
  const canAdjustRounds = user?.role === "SUPER_ADMIN" || user?.role === "MANAGER";
  const [period, setPeriod] = React.useState<StatementPeriod>("lifetime");
  const [search, setSearch] = React.useState("");
  const [sectionTab, setSectionTab] = React.useState<"ROUNDS" | "LEDGER" | "WITHDRAWALS" | "WALLET">("ROUNDS");
  const [data, setData] = React.useState<FinancialStatementPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  const [adjustTarget, setAdjustTarget] = React.useState<NonNullable<FinancialStatementPayload["rounds"]>[number] | null>(null);
  const [adjOutcome, setAdjOutcome] = React.useState<"WIN" | "LOSS" | "DRAW">("WIN");
  const [adjAmountInr, setAdjAmountInr] = React.useState("");
  const [adjVoidOnly, setAdjVoidOnly] = React.useState(false);
  const [adjReason, setAdjReason] = React.useState("");
  const [savingAdj, setSavingAdj] = React.useState(false);

  const openAdjustModal = (round: NonNullable<FinancialStatementPayload["rounds"]>[number], voidOnly = false) => {
    setAdjustTarget(round);
    setAdjVoidOnly(voidOnly);
    setAdjOutcome(round.outcome);
    setAdjAmountInr(String(Math.abs(round.netAmountInr || 0)));
    setAdjReason("");
  };

  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || !canAdjustRounds) return;
    setSavingAdj(true);
    try {
      const res = await fetch(`/api/accounting/rounds/${adjustTarget.id}/adjust`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          voidOnly: adjVoidOnly,
          outcome: adjOutcome,
          amountInr: adjVoidOnly ? undefined : Number(adjAmountInr || 0),
          reason: adjReason.trim(),
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!res.ok) throw new Error(payload.message || payload.error || "Round adjustment failed.");
      toast.success(adjVoidOnly ? `Voided ${adjustTarget.roundCode}.` : `Adjusted ${adjustTarget.roundCode} with audit trail.`);
      setAdjustTarget(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Round adjustment failed.");
    } finally {
      setSavingAdj(false);
    }
  };

  const endpoint =
    mode === "self"
      ? `/api/accounting/my?period=${period}`
      : `/api/accounting/players/${encodeURIComponent(playerId ?? "")}?period=${period}`;

  const load = React.useCallback(async () => {
    if (mode === "player" && !playerId) return;
    const res = await fetch(endpoint, { cache: "no-store" });
    if (!res.ok) return;
    setData((await res.json()) as FinancialStatementPayload);
  }, [endpoint, mode, playerId]);

  React.useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  useRealtimeRefresh(
    [
      "accounting.updated",
      "chip-requests.updated",
      "chip-custody.updated",
      "cashier.updated",
    ],
    load
  );

  if (loading && !data) {
    return (
      <div className="h-44 animate-pulse rounded-2xl border border-[#E5E7EB] bg-[#FDF2F4]/50" />
    );
  }
  if (!data) {
    return (
      <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 text-center text-xs text-[#6B7280]">
        Unable to load financial statement.
      </div>
    );
  }

  const s = data.summary;
  const rounds = data.rounds ?? [];
  const walletTx = data.walletTransactions ?? [];
  const q = search.trim().toLowerCase();
  const filteredLedger = data.ledger.filter((entry) => {
    if (!q) return true;
    return (
      entry.transactionCode.toLowerCase().includes(q) ||
      entry.type.toLowerCase().includes(q) ||
      (entry.referenceCode ?? "").toLowerCase().includes(q) ||
      (entry.paymentReference ?? "").toLowerCase().includes(q) ||
      (entry.note ?? "").toLowerCase().includes(q)
    );
  });

  const val = (inrVal: number, explicitChips?: number) => {
    if (showInr) return `${fmt(inrVal)} INR`;
    return formatChips(typeof explicitChips === "number" ? explicitChips : inrToChips(inrVal));
  };
  const valCompact = (inrVal: number, explicitChips?: number) => {
    if (showInr) return fmt(inrVal);
    return formatChips(typeof explicitChips === "number" ? explicitChips : inrToChips(inrVal));
  };

  const netLabel =
    s.netResultStatus === "PROFIT"
      ? `Profit +${valCompact(s.netProfitLossInr)}`
      : s.netResultStatus === "LOSS"
        ? `Loss -${valCompact(Math.abs(s.netProfitLossInr))}`
        : "No Profit / No Loss";

  const showSeparateWallet =
    (s.separateWalletBalanceInr ?? 0) > 0 || (s.totalWalletPayoutsInr ?? 0) > 0;

  return (
    <section aria-label={mode === "self" ? "My Summary" : "Player Summary"} className="space-y-4">
      <div className="overflow-hidden rounded-2xl border border-[#F0B8C2] bg-white shadow-[0_8px_24px_-14px_rgba(15,23,42,0.14)]">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#111827] px-4 py-3.5 text-white sm:px-5">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#F0B8C2]">
              {mode === "self" ? "My Summary" : "Player Summary"}
              {showInr ? " · 100 INR = 1 chip" : ""}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-[#C9687A] px-2 py-0.5 font-mono text-xs font-extrabold text-white">
                {s.playerCode}
              </span>
              <h2 className="text-base font-bold sm:text-lg">{s.fullName}</h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(["daily", "weekly", "monthly", "lifetime"] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setPeriod(opt)}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize transition ${
                  period === opt
                    ? "bg-[#C9687A] text-white"
                    : "bg-white/10 text-white/80 hover:bg-white/20"
                }`}
              >
                {opt}
              </button>
            ))}
            <Button
              variant="outline"
              size="sm"
              isLoading={refreshing}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              className="border-white/25 bg-white/10 text-white hover:bg-white/20"
              onClick={() => {
                setRefreshing(true);
                void load().finally(() => setRefreshing(false));
              }}
            >
              Sync
            </Button>
          </div>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          {/* Authoritative Available Balance + Net Game Result Hero */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-emerald-950">
              <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-800">
                Available Balance
              </p>
              <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
                <p className="font-mono text-2xl font-extrabold tabular-nums">
                  {val(s.availableBalanceInr, s.currentTokenBalance)}
                </p>
                {showInr && (
                  <span className="rounded-md bg-white/80 px-2 py-0.5 font-mono text-xs font-bold text-emerald-900">
                    {fmt(s.currentTokenBalance)} chips
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-emerald-900">
                Buy-In: <strong>{valCompact(s.totalInvestedInr, s.totalTokensCredited)}</strong> · Winning Eligible:{" "}
                <strong>{valCompact(s.eligibleProfitOnlyInr ?? 0)}</strong>
              </p>
            </div>

            <div
              className={`rounded-xl border px-4 py-3 ${
                s.netResultStatus === "PROFIT"
                  ? "border-emerald-300 bg-white text-emerald-950"
                  : s.netResultStatus === "LOSS"
                    ? "border-red-300 bg-red-50 text-red-950"
                    : "border-[#E5E7EB] bg-[#F8FAFC] text-[#111827]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-bold uppercase tracking-wide opacity-75">
                  Win / Loss · {data.periodLabel}
                </p>
                {s.netResultStatus === "PROFIT" ? (
                  <TrendingUp className="h-4 w-4 text-emerald-700" />
                ) : s.netResultStatus === "LOSS" ? (
                  <TrendingDown className="h-4 w-4 text-red-700" />
                ) : (
                  <Coins className="h-4 w-4 text-[#6B7280]" />
                )}
              </div>
              <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums">{netLabel}</p>
              <p className="mt-1 text-[11px] opacity-85">
                Won +{valCompact(s.totalGameProfitInr)} ({s.winningRoundsCount ?? 0}R) · Lost −{valCompact(s.totalGameLossInr)} ({s.losingRoundsCount ?? 0}R)
              </p>
            </div>
          </div>

          <div className={`grid grid-cols-2 gap-2.5 ${showSeparateWallet ? "sm:grid-cols-3 lg:grid-cols-5" : "lg:grid-cols-4"}`}>
            <div className="rounded-xl border border-[#F0B8C2] bg-[#FDF2F4]/60 p-3">
              <p className="text-[10px] font-semibold uppercase text-[#A84D5F]">
                {showInr ? "Total Invested" : "Buy-In Chips"}
              </p>
              <p className="mt-1 font-mono text-lg font-extrabold text-[#111827] tabular-nums">
                {valCompact(s.totalInvestedInr, s.totalTokensCredited)}
              </p>
              <p className="text-[10px] text-[#4B5563]">
                {fmt(s.totalTokensCredited)} chips credited
              </p>
            </div>

            <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3">
              <p className="text-[10px] font-semibold uppercase text-blue-900">Physical Chips</p>
              <p className="mt-1 font-mono text-base font-extrabold text-blue-950 tabular-nums">
                {fmt(s.totalTokensIssued)} iss / {fmt(s.totalTokensReturned)} ret
              </p>
              <p className="text-[10px] text-blue-800">
                At table: {formatChips(s.outstandingAtTableTokens)}
              </p>
            </div>

            <div className="rounded-xl border border-[#E5E7EB] bg-white p-3">
              <p className="text-[10px] font-semibold uppercase text-[#4B5563]">Cash Out</p>
              <p className="mt-1 font-mono text-lg font-extrabold text-[#111827] tabular-nums">
                {valCompact(s.totalCashPayoutsInr ?? 0)}
              </p>
              <p className="text-[10px] text-[#6B7280]">Wallet = 0 on cash</p>
            </div>

            {showSeparateWallet && (
              <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-3">
                <p className="text-[10px] font-semibold uppercase text-purple-900">Separate Wallet</p>
                <p className="mt-1 font-mono text-lg font-extrabold text-purple-950 tabular-nums">
                  {valCompact(s.separateWalletBalanceInr ?? 0)}
                </p>
                <p className="text-[10px] text-purple-800">
                  Credited: {valCompact(s.totalWalletPayoutsInr ?? 0)}
                </p>
              </div>
            )}

            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
              <p className="text-[10px] font-semibold uppercase text-amber-900">Pending / Bonus</p>
              <p className="mt-1 font-mono text-lg font-extrabold text-amber-950 tabular-nums">
                {valCompact(s.pendingWithdrawalInr)}
              </p>
              <p className="text-[10px] text-amber-800">
                {s.failedWithdrawalInr > 0
                  ? `Failed: ${valCompact(s.failedWithdrawalInr)}`
                  : `Bonus: ${valCompact(s.totalBonusInr)}`}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Detailed Tabs */}
      <Card className="border-[#E5E7EB] bg-white">
        <CardHeader className="space-y-3 border-b border-[#E5E7EB] py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-sm text-[#111827]">
              <Clock3 className="h-4 w-4 text-[#A84D5F]" />
              Detailed History
            </CardTitle>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "ROUNDS", label: `Round Results (${rounds.length})` },
                  { id: "WITHDRAWALS", label: `Withdrawals (${data.withdrawals.length})` },
                  { id: "WALLET", label: `Wallet Credits (${walletTx.length})` },
                  { id: "LEDGER", label: `Unified Ledger (${data.ledger.length})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSectionTab(t.id)}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    sectionTab === t.id
                      ? "border-[#C9687A] bg-[#C9687A] text-white"
                      : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563] hover:border-[#C9687A]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {sectionTab === "LEDGER" && (
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
              placeholder="Search FL code, reference, type, note..."
              containerClassName="max-w-sm"
            />
          )}
        </CardHeader>

        <CardContent className="p-0">
          {sectionTab === "ROUNDS" ? (
            rounds.length === 0 ? (
              <p className="px-4 py-10 text-center text-xs text-[#6B7280]">
                No round-wise WIN / LOSS / DRAW results recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase text-[#6B7280]">
                    <tr>
                      <th className="px-4 py-2.5">Round</th>
                      <th className="px-3 py-2.5">Code / Table</th>
                      <th className="px-3 py-2.5">Result</th>
                      {showInr && <th className="px-3 py-2.5 text-right">Amount (INR)</th>}
                      <th className="px-3 py-2.5 text-right">Chips</th>
                      <th className="px-3 py-2.5">Status / Note</th>
                      <th className="px-4 py-2.5 text-right">Time</th>
                      {canAdjustRounds && <th className="px-4 py-2.5 text-right">Edit</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {rounds.map((r) => (
                      <tr key={r.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <p className="font-bold text-[#111827]">Round {r.roundNumber}</p>
                          <p className="font-mono text-[10px] font-bold text-[#A84D5F]">{s.playerCode}</p>
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-mono font-bold text-[#A84D5F]">{r.roundCode}</p>
                          <p className="text-[10px] text-[#6B7280]">{r.tableLabel} · GR: {r.grName}</p>
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge label={r.outcome} variant={statusVariant(r.outcome)} />
                        </td>
                        {showInr && (
                          <td
                            className={`px-3 py-2.5 text-right font-mono font-extrabold tabular-nums ${
                              r.netAmountInr > 0
                                ? "text-emerald-700"
                                : r.netAmountInr < 0
                                  ? "text-red-700"
                                  : "text-[#4B5563]"
                            }`}
                          >
                            {r.netAmountInr > 0 ? "+" : ""}
                            {fmt(r.netAmountInr)}
                          </td>
                        )}
                        <td
                          className={`px-3 py-2.5 text-right font-mono tabular-nums ${
                            !showInr ? "font-extrabold" : ""
                          } ${
                            r.netTokens > 0
                              ? "text-emerald-700"
                              : r.netTokens < 0
                                ? "text-red-700"
                                : "text-[#4B5563]"
                          }`}
                        >
                          {r.netTokens > 0 ? "+" : ""}
                          {r.netTokens} chips
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-[#4B5563]">
                          <StatusBadge label={r.status} variant={statusVariant(r.status)} dot={false} />
                          {r.reason || r.note ? <span className="ml-1.5">{r.reason || r.note}</span> : null}
                        </td>
                        <td className="px-4 py-2.5 text-right text-[10px] text-[#6B7280] whitespace-nowrap">
                          {formatIstDateTime(r.createdAt)}
                        </td>
                        {canAdjustRounds && (
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            {r.status === "VERIFIED" ? (
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  leftIcon={<Edit3 className="h-3 w-3" />}
                                  onClick={() => openAdjustModal(r, false)}
                                >
                                  Adjust
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => openAdjustModal(r, true)}
                                >
                                  Void
                                </Button>
                              </div>
                            ) : (
                              <span className="text-[10px] text-[#6B7280]">{r.status}</span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : sectionTab === "WITHDRAWALS" ? (
            data.withdrawals.length === 0 ? (
              <p className="px-4 py-10 text-center text-xs text-[#6B7280]">
                No withdrawal settlements requested yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase text-[#6B7280]">
                    <tr>
                      <th className="px-4 py-2.5">Settlement ID</th>
                      <th className="px-3 py-2.5">Type / Method</th>
                      <th className="px-3 py-2.5 text-right">{showInr ? "Amount (INR)" : "Chips"}</th>
                      <th className="px-3 py-2.5 text-right">{showInr ? "Cash Paid" : "Cash (Chips)"}</th>
                      <th className="px-3 py-2.5 text-right">{showInr ? "Wallet Credit" : "Wallet (Chips)"}</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Reference / Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {data.withdrawals.map((w) => (
                      <tr key={w.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-2.5 font-mono font-bold text-[#A84D5F]">{w.settlementCode}</td>
                        <td className="px-3 py-2.5">
                          <span className="inline-flex items-center gap-1 font-semibold">
                            <Wallet className="h-3.5 w-3.5 text-[#6B7280]" />
                            {w.category.replaceAll("_", " ")}
                          </span>
                          <p className="text-[10px] text-[#6B7280]">{w.paymentMethod}</p>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">{valCompact(w.amountInr, w.tokenQty)}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{valCompact(w.cashPaidToPlayerInr ?? 0)}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{valCompact(w.walletCreditedInr ?? 0)}</td>
                        <td className="px-3 py-2.5">
                          <StatusBadge label={w.status.replaceAll("_", " ")} variant={statusVariant(w.status)} />
                        </td>
                        <td className="px-4 py-2.5 text-right text-[10px] text-[#6B7280] whitespace-nowrap">
                          <p>{w.paymentReference || w.failureReason || "—"}</p>
                          <p>{formatIstDateTime(w.paidAt ?? w.createdAt)}</p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : sectionTab === "WALLET" ? (
            walletTx.length === 0 ? (
              <p className="px-4 py-10 text-center text-xs text-[#6B7280]">
                No separate wallet credits yet (cash payouts never credit the wallet).
              </p>
            ) : (
              <div className="divide-y divide-[#E5E7EB]">
                {walletTx.map((wt) => (
                  <div key={wt.id} className="flex items-center justify-between gap-2 px-4 py-3 text-xs">
                    <div>
                      <p className="font-mono font-bold text-purple-900">{wt.txCode}</p>
                      <p className="text-[11px] text-[#4B5563]">{wt.note || wt.type} · {wt.actorName}</p>
                    </div>
                    <div className="text-right font-mono">
                      <p className="font-bold text-emerald-700">+{val(wt.amountInr)}</p>
                      <p className="text-[10px] text-[#6B7280]">Wallet Bal: {valCompact(wt.balanceAfterInr)} · {formatIstDateTime(wt.createdAt)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : filteredLedger.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-[#6B7280]">
              No ledger entries recorded in this period yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase text-[#6B7280]">
                  <tr>
                    <th className="px-4 py-2.5">Tx ID / Ref</th>
                    <th className="px-3 py-2.5">Type</th>
                    {showInr && <th className="px-3 py-2.5 text-right">Amount (INR)</th>}
                    <th className="px-3 py-2.5 text-right">Chips</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Staff / Note</th>
                    <th className="px-4 py-2.5 text-right">Date &amp; Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {filteredLedger.map((l) => (
                    <tr key={l.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <p className="font-mono font-bold text-[#A84D5F]">{l.transactionCode}</p>
                        {l.referenceCode && (
                          <p className="font-mono text-[10px] text-[#6B7280]">{l.referenceCode}</p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-[#111827] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          {l.type.includes("DEPOSIT") || l.type.includes("WIN") || l.type.includes("WALLET") ? (
                            <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <ArrowUpRight className="h-3.5 w-3.5 text-[#A84D5F]" />
                          )}
                          {l.type.replaceAll("_", " ")}
                        </span>
                      </td>
                      {showInr && (
                        <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                          {l.amountInr > 0 ? fmt(l.amountInr) : l.amountInr < 0 ? `-${fmt(Math.abs(l.amountInr))}` : "0"}
                        </td>
                      )}
                      <td className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${showInr ? "text-[#4B5563]" : "font-bold text-[#111827]"}`}>
                        {l.tokenQty} chips
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <StatusBadge label={l.status} variant={statusVariant(l.status)} />
                      </td>
                      <td className="px-3 py-2.5 max-w-[260px] text-[11px] text-[#4B5563]">
                        {l.grName ? `GR: ${l.grName} ` : ""}
                        {l.cashierName ? `Cashier: ${l.cashierName} ` : ""}
                        {l.note ? `· ${l.note}` : ""}
                      </td>
                      <td className="px-4 py-2.5 text-right text-[10px] text-[#6B7280] whitespace-nowrap">
                        {formatIstDateTime(l.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {canAdjustRounds && (
        <Modal
          open={Boolean(adjustTarget)}
          onClose={() => !savingAdj && setAdjustTarget(null)}
          title={
            adjVoidOnly
              ? `Void ${adjustTarget?.roundCode ?? "Round"}`
              : `Adjust ${adjustTarget?.roundCode ?? "Round"}`
          }
          description="Immutable ledger adjustment: marks the original round ADJUSTED/VOIDED and appends REVERSAL (plus replacement entry if adjusting)."
          size="md"
          closeOnBackdropClick={!savingAdj}
          footer={
            <>
              <Button variant="outline" disabled={savingAdj} onClick={() => setAdjustTarget(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                form="round-adjust-form"
                variant="primary"
                isLoading={savingAdj}
              >
                {adjVoidOnly ? "Confirm Void" : "Save Adjustment"}
              </Button>
            </>
          }
        >
          <form id="round-adjust-form" onSubmit={(e) => void handleSaveAdjustment(e)} className="space-y-4">
            {!adjVoidOnly && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label="Corrected Outcome"
                  value={adjOutcome}
                  onChange={(e) => setAdjOutcome(e.target.value as "WIN" | "LOSS" | "DRAW")}
                  options={[
                    { value: "WIN", label: "WIN" },
                    { value: "LOSS", label: "LOSS" },
                    { value: "DRAW", label: "DRAW" },
                  ]}
                />
                {adjOutcome !== "DRAW" && (
                  <Input
                    label="Corrected Amount (INR, multiple of 100)"
                    type="number"
                    min={100}
                    step={100}
                    value={adjAmountInr}
                    onChange={(e) => setAdjAmountInr(e.target.value)}
                    required
                  />
                )}
              </div>
            )}
            <Input
              label="Mandatory Reason (min 5 chars)"
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              placeholder="Explain why this round is being adjusted or voided"
              minLength={5}
              maxLength={300}
              required
            />
          </form>
        </Modal>
      )}
    </section>
  );
}

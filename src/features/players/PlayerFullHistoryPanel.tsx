"use client";

import * as React from "react";
import { AlertCircle, Clock3, Coins, RefreshCw, Trophy, Wallet } from "lucide-react";
import { Button, Card, CardContent, CardHeader, CardTitle, StatusBadge } from "@/components/ui";
import { useAuthStore } from "@/store";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { canSeeExactInr, formatChips, inrToChips } from "@/lib/currencyDisplay";
import { formatRupees } from "@/features/gr/ChipCustodyShared";
import { chipsToCash, formatIstDateTime, formatPnlLabel, type PnlStatus } from "@/features/gr/chipRequestTypes";
import { PlayerFinancialStatementView } from "@/features/accounting/PlayerFinancialStatementView";

interface FullHistoryPayload {
  profile: {
    id: string;
    playerCode: string;
    fullName: string;
    phone: string;
    email: string;
    kycStatus: string;
    panNumber: string;
    address: string;
    balanceInr: number;
    totalBonusInr: number;
    totalBuyInInr: number;
    totalIssuedChips?: number;
    totalCashBuyInInr?: number;
    totalUpiBuyInInr?: number;
    totalBalanceBuyInInr?: number;
    totalLeftoverInr: number;
    totalLeftoverChips?: number;
    netPnlCashInr?: number;
    netPnlChips?: number;
    pnlStatus?: PnlStatus;
    totalVisits: number;
    totalPlaySeconds: number;
    withdrawalsCount: number;
  };
  visits: Array<{
    id: string;
    bookingCode: string;
    tableLabel: string;
    zone: string;
    seatLabels: string[];
    bookedAt: string;
    checkedInAt: string | null;
    checkedInBy: string | null;
    seatInAt: string | null;
    checkedOutAt: string | null;
    checkedOutBy: string | null;
    playSeconds: number;
  }>;
  rounds: Array<{
    id: string;
    requestCode: string;
    roundNumber: number;
    tableLabel: string;
    seatLabels: string[];
    requestedAmountInr: number;
    compactBreakdown: string;
    paymentMethod: string;
    paymentReference: string | null;
    status: string;
    isWithdrawal: boolean;
    withdrawalRemark: string | null;
    requestedByName: string;
    requestedAt: string;
    verifiedByName: string | null;
    cashierAcceptedAt: string | null;
    issueCode: string | null;
    issuedToGrAt: string | null;
    grHandedAt: string | null;
    cancelledAt: string | null;
    cancelledByName: string | null;
  }>;
  returns: Array<{
    id: string;
    returnCode: string;
    tableLabel: string;
    compactBreakdown: string;
    claimedTotalInr: number;
    countedTotalInr: number | null;
    settlementChoice: string | null;
    status: string;
    submittedByName: string;
    reconciledByName: string | null;
    reconciledAt: string | null;
    createdAt: string;
  }>;
  bonuses: Array<{
    id: string;
    amountInr: number;
    bonusType: string;
    reason: string;
    issuedByName: string;
    createdAt: string;
  }>;
  balanceTransactions: Array<{
    id: string;
    type: string;
    amountInr: number;
    balanceAfterInr: number;
    note: string | null;
    actorName: string;
    createdAt: string;
  }>;
}

function fmtDur(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}h ${m}m`;
}

export function PlayerFullHistoryPanel({ userId }: { userId: string }) {
  const user = useAuthStore((s) => s.user);
  const showInr = canSeeExactInr(user?.role);
  const [data, setData] = React.useState<FullHistoryPayload | null>(null);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    const res = await fetch(`/api/players/${encodeURIComponent(userId)}/full-history`, {
      cache: "no-store",
    });
    if (!res.ok) return;
    setData((await res.json()) as FullHistoryPayload);
  }, [userId]);

  React.useEffect(() => {
    void load().finally(() => setLoading(false));
  }, [load]);

  useRealtimeRefresh(
    ["chip-requests.updated", "chip-custody.updated", "cashier.updated", "checkin.updated"],
    load
  );

  if (loading || !data) {
    return (
      <div className="h-28 animate-pulse rounded-2xl border border-[#E5E7EB] bg-[#FDF2F4]/50" />
    );
  }

  const p = data.profile;

  return (
    <div className="space-y-4">
      <PlayerFinancialStatementView mode="player" playerId={userId} compact />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-[#111827]">
          Complete Chip, Timing &amp; Balance History
        </h2>
        <Button
          size="sm"
          variant="outline"
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          onClick={() => void load()}
        >
          Refresh History
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <div className="rounded-xl border border-[#F0B8C2] bg-[#FDF2F4]/70 p-3">
          <p className="text-[10px] font-semibold uppercase text-[#A84D5F]">
            {showInr ? "Total Invested" : "Issued Chips"}
          </p>
          <p className="mt-1 font-mono text-lg font-extrabold">
            {showInr ? formatRupees(p.totalBuyInInr) : formatChips(p.totalIssuedChips ?? inrToChips(p.totalBuyInInr))}
          </p>
          <p className="text-[10px] text-[#4B5563]">
            {showInr
              ? `${formatChips(p.totalIssuedChips ?? 0)} · C:${formatRupees(p.totalCashBuyInInr ?? 0)} U:${formatRupees(p.totalUpiBuyInInr ?? 0)}${(p.totalBalanceBuyInInr ?? 0) > 0 ? ` B:${formatRupees(p.totalBalanceBuyInInr ?? 0)}` : ""}`
              : "Chip points issued"}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
          <p className="text-[10px] font-semibold uppercase text-emerald-900">
            {showInr ? "Returned (×100)" : "Returned Chips"}
          </p>
          <p className="mt-1 font-mono text-lg font-extrabold text-emerald-950">
            {showInr ? formatRupees(p.totalLeftoverInr) : formatChips(p.totalLeftoverChips ?? inrToChips(p.totalLeftoverInr))}
          </p>
          <p className="text-[10px] text-emerald-800">{formatChips(p.totalLeftoverChips ?? 0)} returned</p>
        </div>
        <div
          className={`rounded-xl border p-3 ${
            p.pnlStatus === "PROFIT"
              ? "border-emerald-300 bg-emerald-50"
              : p.pnlStatus === "LOSS"
                ? "border-red-300 bg-red-50"
                : "border-[#E5E7EB] bg-[#F8FAFC]"
          }`}
        >
          <p className="text-[10px] font-semibold uppercase text-[#4B5563]">Profit / Loss</p>
          <p
            className={`mt-1 font-mono text-lg font-extrabold ${
              p.pnlStatus === "PROFIT"
                ? "text-emerald-700"
                : p.pnlStatus === "LOSS"
                  ? "text-red-700"
                  : "text-[#111827]"
            }`}
          >
            {showInr
              ? formatPnlLabel(p.pnlStatus, p.netPnlCashInr)
              : p.pnlStatus === "PROFIT"
                ? `Profit +${formatChips(p.netPnlChips ?? inrToChips(p.netPnlCashInr ?? 0))}`
                : p.pnlStatus === "LOSS"
                  ? `Loss -${formatChips(Math.abs(p.netPnlChips ?? inrToChips(p.netPnlCashInr ?? 0)))}`
                  : p.pnlStatus === "IN_PLAY"
                    ? "In Play"
                    : "Even"}
          </p>
          {showInr && (
            <p className="text-[10px] text-[#6B7280]">
              {(p.netPnlChips ?? 0) !== 0 ? `${(p.netPnlChips ?? 0) > 0 ? "+" : ""}${p.netPnlChips} chips` : "100 cash = 1 chip"}
            </p>
          )}
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
          <p className="text-[10px] font-semibold uppercase text-emerald-900">Saved Balance</p>
          <p className="mt-1 font-mono text-lg font-extrabold text-emerald-950">
            {showInr ? formatRupees(p.balanceInr) : formatChips(inrToChips(p.balanceInr))}
          </p>
        </div>
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3">
          <p className="text-[10px] font-semibold uppercase text-blue-900">Total Bonus</p>
          <p className="mt-1 font-mono text-lg font-extrabold text-blue-950">
            {showInr ? formatRupees(p.totalBonusInr) : formatChips(inrToChips(p.totalBonusInr))}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
          <p className="text-[10px] font-semibold uppercase text-amber-900">Play / Remarks</p>
          <p className="mt-1 font-mono text-lg font-extrabold text-amber-950">{fmtDur(p.totalPlaySeconds)}</p>
          <p className="text-[10px] text-amber-800">{p.totalVisits} visits · {p.withdrawalsCount} remarks</p>
        </div>
      </div>

      {/* Visits Timeline: Check-In vs Seat-In vs Check-Out */}
      <Card className="border-[#E5E7EB] bg-white">
        <CardHeader className="border-b border-[#E5E7EB] py-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Clock3 className="h-4 w-4 text-[#A84D5F]" />
            Visits &amp; Timings ({data.visits.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-[#E5E7EB] p-0 text-xs">
          {data.visits.length === 0 ? (
            <p className="p-4 text-[#6B7280]">No visits yet.</p>
          ) : (
            data.visits.map((v) => (
              <div key={v.id} className="grid grid-cols-1 gap-2 p-3.5 sm:grid-cols-4">
                <div>
                  <p className="font-bold text-[#111827]">{v.tableLabel} ({v.seatLabels.join(", ") || "—"})</p>
                  <p className="font-mono text-[10px] text-[#6B7280]">#{v.bookingCode}</p>
                </div>
                <div className="text-[11px] text-[#4B5563]">
                  <p>Check-In: <strong>{formatIstDateTime(v.checkedInAt)}</strong></p>
                  <p className="text-blue-700">Seat-In (Timer): <strong>{formatIstDateTime(v.seatInAt)}</strong></p>
                </div>
                <div className="text-[11px] text-[#4B5563]">
                  <p>Check-Out: <strong>{formatIstDateTime(v.checkedOutAt)}</strong></p>
                  {v.checkedOutBy && <p className="text-[10px]">By {v.checkedOutBy}</p>}
                </div>
                <div className="sm:text-right font-mono font-bold text-[#111827]">
                  Play: {fmtDur(v.playSeconds)}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Round-by-Round Buy-Ins & Withdrawal Remarks */}
      <Card className="border-[#E5E7EB] bg-white">
        <CardHeader className="border-b border-[#E5E7EB] py-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Coins className="h-4 w-4 text-[#A84D5F]" />
            Buy-In Rounds &amp; Remarks ({data.rounds.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-[#E5E7EB] p-0 text-xs">
          {data.rounds.length === 0 ? (
            <p className="p-4 text-[#6B7280]">No chip rounds recorded yet.</p>
          ) : (
            data.rounds.map((r) => (
              <div key={r.id} className="space-y-1.5 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#FDF2F4] px-2 py-0.5 text-[10px] font-bold text-[#A84D5F]">
                      Round {r.roundNumber}
                    </span>
                    <span className="font-mono font-bold text-[#111827]">{r.requestCode}</span>
                    <StatusBadge
                      label={r.isWithdrawal ? "Withdrawn" : r.status.replaceAll("_", " ")}
                      variant={
                        r.status === "PAYMENT_VERIFIED"
                          ? "success"
                          : r.status === "PENDING"
                            ? "warning"
                            : "danger"
                      }
                    />
                  </div>
                  <span className="font-mono font-extrabold text-[#111827]">
                    {showInr ? formatRupees(r.requestedAmountInr) : formatChips(inrToChips(r.requestedAmountInr))}
                  </span>
                </div>
                <p className="font-mono text-[11px] text-[#374151]">
                  {r.compactBreakdown} · {r.paymentMethod} {r.paymentReference ? `(${r.paymentReference})` : ""} · {r.tableLabel}
                </p>
                <p className="text-[10px] text-[#6B7280]">
                  GR Sent: {formatIstDateTime(r.requestedAt)}
                  {r.cashierAcceptedAt ? ` · Cashier Accept: ${formatIstDateTime(r.cashierAcceptedAt)}` : ""}
                  {r.issuedToGrAt ? ` · Issued to GR: ${formatIstDateTime(r.issuedToGrAt)}` : ""}
                  {r.grHandedAt ? ` · Timer Start: ${formatIstDateTime(r.grHandedAt)}` : ""}
                </p>
                {r.withdrawalRemark && (
                  <p className="flex items-center gap-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-900">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    Remark: {r.withdrawalRemark} ({r.cancelledByName ?? "—"} · {formatIstDateTime(r.cancelledAt)})
                  </p>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Off Loading & Balance Ledger */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="border-[#E5E7EB] bg-white">
          <CardHeader className="border-b border-[#E5E7EB] py-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Wallet className="h-4 w-4 text-emerald-700" />
              Off Loading ({data.returns.length}) &amp; Balance Ledger ({data.balanceTransactions.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-[#E5E7EB] p-0 text-xs">
            {data.returns.length === 0 && data.balanceTransactions.length === 0 ? (
              <p className="p-4 text-[#6B7280]">No off loading or balance entries yet.</p>
            ) : (
              <>
                {data.returns.map((ret) => (
                  <div key={ret.id} className="flex items-center justify-between gap-2 p-3">
                    <div>
                      <p className="font-mono font-bold text-[#111827]">{ret.returnCode}</p>
                      <p className="text-[10px] text-[#6B7280]">
                        {ret.compactBreakdown} · {ret.settlementChoice === "CASH_PAYOUT" ? "Cash Payout" : "Keep in Balance"} · {formatIstDateTime(ret.createdAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      {showInr && (
                        <p className="font-mono font-bold text-emerald-800">
                          {formatRupees(chipsToCash(ret.countedTotalInr ?? ret.claimedTotalInr))}
                        </p>
                      )}
                      <p className={showInr ? "font-mono text-[10px] text-[#6B7280]" : "font-mono font-bold text-emerald-800"}>
                        {formatChips(ret.countedTotalInr ?? ret.claimedTotalInr)}
                      </p>
                      <StatusBadge label={ret.status.replaceAll("_", " ")} variant={ret.status === "CLOSED" ? "success" : "warning"} />
                    </div>
                  </div>
                ))}
                {data.balanceTransactions.map((tx) => {
                  const isDebit = tx.type === "BUYIN_DEBIT";
                  return (
                    <div key={tx.id} className="flex items-center justify-between gap-2 bg-[#F8FAFC]/60 p-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge
                            label={tx.type.replaceAll("_", " ")}
                            variant={isDebit ? "warning" : "success"}
                            dot={false}
                          />
                          <span className="truncate text-[11px] font-medium text-[#374151]">
                            {tx.note || "Balance update"}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[10px] text-[#6B7280]">
                          By {tx.actorName} · {formatIstDateTime(tx.createdAt)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className={`font-mono font-bold ${isDebit ? "text-red-700" : "text-emerald-800"}`}>
                          {isDebit ? "−" : "+"}
                          {showInr ? formatRupees(tx.amountInr) : formatChips(inrToChips(tx.amountInr))}
                        </p>
                        <p className="font-mono text-[10px] text-[#6B7280]">
                          Bal: {showInr ? formatRupees(tx.balanceAfterInr) : formatChips(inrToChips(tx.balanceAfterInr))}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </CardContent>
        </Card>

        <Card className="border-[#E5E7EB] bg-white">
          <CardHeader className="border-b border-[#E5E7EB] py-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Trophy className="h-4 w-4 text-blue-700" />
              Bonuses ({data.bonuses.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-[#E5E7EB] p-0 text-xs">
            {data.bonuses.length === 0 ? (
              <p className="p-4 text-[#6B7280]">No bonuses recorded yet.</p>
            ) : (
              data.bonuses.map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-2 p-3">
                  <div>
                    <p className="font-semibold text-[#111827]">{b.reason}</p>
                    <p className="text-[10px] text-[#6B7280]">
                      {b.bonusType} · By {b.issuedByName} · {formatIstDateTime(b.createdAt)}
                    </p>
                  </div>
                  <span className="font-mono font-bold text-blue-800">
                    +{showInr ? formatRupees(b.amountInr) : formatChips(inrToChips(b.amountInr))}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

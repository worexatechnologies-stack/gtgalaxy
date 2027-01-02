"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardSkeletonGrid,
  ErrorBanner,
  Input,
  PageHeader,
  Pagination,
  StatusBadge,
  TableSkeleton,
} from "@/components/ui";
import { formatRupees } from "@/features/gr/ChipCustodyShared";
import { chipsToCash, formatIstDateTime } from "@/features/gr/chipRequestTypes";
import { useCashierRoundsQuery } from "@/hooks/useCashierQueries";
import { usePagination } from "@/hooks/usePagination";

function todayIst(): string {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
}

function playerStatusBadge(status: "LOST_ALL" | "LOSS" | "PROFIT" | "SETTLED" | "ACTIVE") {
  switch (status) {
    case "LOST_ALL":
      return { label: "LOST ALL (0 BAL)", variant: "danger" as const };
    case "LOSS":
      return { label: "NET LOSS", variant: "warning" as const };
    case "PROFIT":
      return { label: "NET PROFIT", variant: "success" as const };
    case "SETTLED":
      return { label: "SETTLED (0 BAL)", variant: "info" as const };
    default:
      return { label: "ACTIVE", variant: "neutral" as const };
  }
}

export default function CashierAmountPage() {
  const [date, setDate] = React.useState(todayIst);
  const [search, setSearch] = React.useState("");

  const {
    data,
    isLoading: loading,
    isFetching: refreshing,
    isError,
    error,
    refetch,
  } = useCashierRoundsQuery(date, search);

  const receiptsRef = React.useRef<HTMLDivElement>(null);
  const playerTotalsRef = React.useRef<HTMLDivElement>(null);

  const summary = data?.summary ?? {
    totalRounds: 0,
    totalGameRounds: 0,
    uniquePlayers: 0,
    totalPendingInr: 0,
    totalBuyInInr: 0,
    totalIssuedInr: 0,
    totalPlayerWinsInr: 0,
    totalPlayerLossesInr: 0,
    netClubGamePnlInr: 0,
    totalCashPayoutInr: 0,
    totalWalletPayoutInr: 0,
    totalPayoutInr: 0,
    totalBonusInr: 0,
    activePlayerLiabilityInr: 0,
    netCageCashFlowInr: 0,
    strictReconciliationDiffInr: 0,
    cancelledCount: 0,
  };
  const playerTotals = data?.playerTotals ?? [];
  const rounds = data?.rounds ?? [];
  const playerPg = usePagination(playerTotals, {
    initialPageSize: 6,
    resetKey: `${date}|${search}`,
  });
  const roundsPg = usePagination(rounds, {
    initialPageSize: 10,
    resetKey: `${date}|${search}`,
  });
  const isBalanced = summary.strictReconciliationDiffInr === 0;
  const scopeLabel = date ? `Today (${date})` : "All Dates";

  return (
    <div className="mx-auto w-full max-w-[1480px] space-y-4 pb-10">
      <PageHeader
        title="Amount, Revenue & Strict P&L"
        description="Shows exact Cash In (Buy-Ins), Player Losses (Club Gross Revenue), Player Wins, Cash/Wallet Payouts, Remaining Player Liability, and Today's Net Club P&L."
        breadcrumbs={[
          { label: "Cashier", href: "/cashier" },
          { label: "Amount & P&L" },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold">
              <Calendar className="h-3.5 w-3.5 text-[#A84D5F]" />
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="bg-transparent outline-none"
              />
            </label>
            <Button
              variant={date ? "outline" : "primary"}
              size="sm"
              onClick={() => setDate(date ? "" : todayIst())}
            >
              {date ? "All Dates" : "Today Only"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              isLoading={refreshing}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void refetch()}
            >
              Sync
            </Button>
          </div>
        }
      />

      {isError && (
        <ErrorBanner
          title="Could not load Amount & P&L report"
          error={error}
          onRetry={() => void refetch()}
          isRetrying={refreshing}
        />
      )}

      {/* STRICT REVENUE, LOSSES & DOUBLE-ENTRY RECONCILIATION STRIP */}
      {loading ? (
        <CardSkeletonGrid count={6} />
      ) : (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5">
          <p className="text-[10px] font-bold uppercase text-[#6B7280]">Buy-Ins (Cash In)</p>
          <p className="mt-1 font-mono text-xl font-extrabold text-[#111827] tabular-nums">
            {formatRupees(summary.totalBuyInInr)}
          </p>
          <p className="text-[10px] text-[#6B7280]">
            {summary.totalRounds} req · {summary.uniquePlayers} players
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/75 p-3.5">
          <p className="text-[10px] font-bold uppercase text-emerald-900">Player Losses</p>
          <p className="mt-1 font-mono text-xl font-extrabold text-emerald-900 tabular-nums">
            +{formatRupees(summary.totalPlayerLossesInr)}
          </p>
          <p className="text-[10px] text-emerald-800">Gross Club Revenue</p>
        </div>

        <div className="rounded-2xl border border-red-200 bg-red-50/70 p-3.5">
          <p className="text-[10px] font-bold uppercase text-red-900">Player Wins</p>
          <p className="mt-1 font-mono text-xl font-extrabold text-red-800 tabular-nums">
            −{formatRupees(summary.totalPlayerWinsInr)}
          </p>
          <p className="text-[10px] text-red-700">{summary.totalGameRounds} game rounds</p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
          <p className="text-[10px] font-bold uppercase text-amber-900">Paid Out (Off Load)</p>
          <p className="mt-1 font-mono text-xl font-extrabold text-amber-950 tabular-nums">
            {formatRupees(summary.totalPayoutInr)}
          </p>
          <p className="text-[10px] text-amber-800">
            Cash {formatRupees(summary.totalCashPayoutInr)} · Wallet{" "}
            {formatRupees(summary.totalWalletPayoutInr)}
          </p>
        </div>

        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5">
          <p className="text-[10px] font-bold uppercase text-blue-900">Player Balance Owed</p>
          <p className="mt-1 font-mono text-xl font-extrabold text-blue-950 tabular-nums">
            {formatRupees(summary.activePlayerLiabilityInr)}
          </p>
          <p className="text-[10px] text-blue-800">Remaining playable chips</p>
        </div>

        <div
          className={`rounded-2xl border-2 p-3.5 ${
            summary.netClubGamePnlInr > 0
              ? "border-emerald-400 bg-emerald-50"
              : summary.netClubGamePnlInr < 0
                ? "border-red-400 bg-red-50"
                : "border-[#E5E7EB] bg-white"
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <p className="text-[10px] font-bold uppercase text-[#111827]">
              Club Net P&amp;L
            </p>
            {summary.netClubGamePnlInr > 0 ? (
              <TrendingUp className="h-3.5 w-3.5 text-emerald-700" />
            ) : summary.netClubGamePnlInr < 0 ? (
              <TrendingDown className="h-3.5 w-3.5 text-red-700" />
            ) : null}
          </div>
          <p
            className={`mt-1 font-mono text-xl font-extrabold tabular-nums ${
              summary.netClubGamePnlInr > 0
                ? "text-emerald-800"
                : summary.netClubGamePnlInr < 0
                  ? "text-red-800"
                  : "text-[#111827]"
            }`}
          >
            {summary.netClubGamePnlInr > 0
              ? `+${formatRupees(summary.netClubGamePnlInr)}`
              : summary.netClubGamePnlInr < 0
                ? `−${formatRupees(Math.abs(summary.netClubGamePnlInr))}`
                : "0"}
          </p>
          <p className="text-[10px] font-semibold text-[#4B5563]">
            {summary.netClubGamePnlInr > 0
              ? "Club Revenue"
              : summary.netClubGamePnlInr < 0
                ? "Club Net Loss"
                : "Break-Even"}
          </p>
        </div>
      </div>
      )}

      {/* Strict Reconciliation Audit Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
          isBalanced
            ? "border-emerald-300 bg-emerald-50/75 text-emerald-950"
            : "border-red-300 bg-red-50 text-red-950"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          {isBalanced ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-700" />
          )}
          <span className="font-bold">Strict Audit ({scopeLabel}):</span>
          <span className="font-mono text-[11px]">
            Cage Cash ({summary.netCageCashFlowInr < 0 ? "−" : ""}
            {formatRupees(Math.abs(summary.netCageCashFlowInr))}) − Wallet (
            {formatRupees(summary.totalWalletPayoutInr)}) − Owed (
            {formatRupees(summary.activePlayerLiabilityInr)}) = Club P&amp;L (
            {summary.netClubGamePnlInr < 0 ? "−" : "+"}
            {formatRupees(Math.abs(summary.netClubGamePnlInr))})
          </span>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-extrabold ${
            isBalanced ? "bg-emerald-700 text-white" : "bg-red-700 text-white"
          }`}
        >
          {isBalanced ? "EXACT MATCH · 0 DIFF" : `DIFF: ${formatRupees(summary.strictReconciliationDiffInr)}`}
        </span>
      </div>

      {/* Search */}
      <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
          placeholder="Search player, GT-001 ID, seat, CR-ID, ref..."
        />
      </div>

      {/* Player-wise Strict Breakdown */}
      {playerTotals.length > 0 && (
        <div ref={playerTotalsRef}>
        <Card className="overflow-hidden border-[#E5E7EB] bg-white">
          <CardHeader className="border-b border-[#E5E7EB] py-3">
            <CardTitle className="text-sm text-[#111827]">
              Player-wise Financial Status ({playerTotals.length}) — Buy-In vs Loss/Win vs Remaining Balance
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 p-3.5 md:grid-cols-2">
            {playerPg.pageItems.map((p) => {
              const badge = playerStatusBadge(p.playerStatus);
              return (
                <Link
                  key={p.playerId}
                  href={`/players/${p.playerId}`}
                  className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5 transition hover:border-[#C9687A] hover:bg-[#FDF2F4]/35"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[#C9687A] text-white">
                        {p.profilePhotoUrl ? (
                          <Image
                            src={p.profilePhotoUrl}
                            alt={p.playerName}
                            width={40}
                            height={40}
                            unoptimized
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="grid h-full w-full place-items-center text-xs font-bold">
                            {p.playerName.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#111827]">{p.playerName}</p>
                        <p className="font-mono text-[10px] font-semibold text-[#A84D5F]">
                          {p.playerCode} · {p.roundsCount} buy-in{p.roundsCount === 1 ? "" : "s"} ·{" "}
                          {p.gameRoundsCount} game round{p.gameRoundsCount === 1 ? "" : "s"}
                        </p>
                      </div>
                    </div>
                    <StatusBadge label={badge.label} variant={badge.variant} />
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-[#E5E7EB] bg-white p-2.5 font-mono text-[11px] sm:grid-cols-4">
                    <div>
                      <span className="block font-sans text-[9px] font-semibold uppercase text-[#6B7280]">
                        Buy-In (In)
                      </span>
                      <strong className="text-[#111827]">{formatRupees(p.verifiedInr)}</strong>
                    </div>
                    <div>
                      <span className="block font-sans text-[9px] font-semibold uppercase text-[#6B7280]">
                        Won / Lost
                      </span>
                      <strong
                        className={
                          p.netPlayerPnlInr > 0
                            ? "text-emerald-700"
                            : p.netPlayerPnlInr < 0
                              ? "text-red-700"
                              : "text-[#4B5563]"
                        }
                      >
                        {p.netPlayerPnlInr > 0
                          ? `+${formatRupees(p.netPlayerPnlInr)}`
                          : p.netPlayerPnlInr < 0
                            ? `−${formatRupees(Math.abs(p.netPlayerPnlInr))}`
                            : "0"}
                      </strong>
                    </div>
                    <div>
                      <span className="block font-sans text-[9px] font-semibold uppercase text-[#6B7280]">
                        Paid Out
                      </span>
                      <strong className="text-amber-800">
                        {formatRupees(p.paidCashInr + p.paidWalletInr)}
                      </strong>
                    </div>
                    <div>
                      <span className="block font-sans text-[9px] font-semibold uppercase text-[#6B7280]">
                        Remaining
                      </span>
                      <strong
                        className={
                          p.remainingBalanceInr === 0 ? "text-red-700" : "text-blue-800"
                        }
                      >
                        {formatRupees(p.remainingBalanceInr)}
                      </strong>
                    </div>
                  </div>
                </Link>
              );
            })}
          </CardContent>
          <Pagination
            page={playerPg.page}
            pageSize={playerPg.pageSize}
            totalItems={playerPg.totalItems}
            totalPages={playerPg.totalPages}
            onPageChange={playerPg.setPage}
            onPageSizeChange={playerPg.setPageSize}
            pageSizeOptions={[6, 12, 24]}
            itemLabel="players"
            scrollTargetRef={playerTotalsRef}
          />
        </Card>
        </div>
      )}

      {/* Full Buy-In Requests Table */}
      <div ref={receiptsRef}>
      <Card className="overflow-hidden border-[#E5E7EB] bg-white">
        <CardHeader className="border-b border-[#E5E7EB] py-3">
          <CardTitle className="text-sm text-[#111827]">
            Buy-In Receipts · {scopeLabel} ({rounds.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-3">
              <TableSkeleton rows={6} columns={8} />
            </div>
          ) : rounds.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-[#6B7280]">
              No buy-in receipts match the current filter.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1060px] text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#FDF2F4]/60 text-[10px] font-semibold uppercase tracking-wider text-[#A84D5F]">
                  <tr>
                    <th className="px-4 py-2.5">Round / ID</th>
                    <th className="px-3 py-2.5">Player</th>
                    <th className="px-3 py-2.5">Table / Seat</th>
                    <th className="px-3 py-2.5">Coins (Denom × Qty)</th>
                    <th className="px-3 py-2.5 text-right">Cash Received / Chips</th>
                    <th className="px-3 py-2.5">Payment</th>
                    <th className="px-3 py-2.5">Exact Timings (IST)</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {roundsPg.pageItems.map((r) => (
                    <tr key={r.id} className="align-top hover:bg-[#F8FAFC]">
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="rounded-full bg-[#FDF2F4] px-2 py-0.5 text-[10px] font-bold text-[#A84D5F]">
                          Buy-In #{r.roundNumber}
                        </span>
                        <p className="mt-1 font-mono font-bold text-[#111827]">{r.requestCode}</p>
                        {r.issueCode && (
                          <p className="font-mono text-[10px] text-emerald-700">{r.issueCode}</p>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <Link
                          href={`/players/${r.playerId}`}
                          className="flex items-center gap-2 hover:text-[#A84D5F]"
                        >
                          <div className="h-8 w-8 shrink-0 overflow-hidden rounded-lg bg-[#C9687A] text-white">
                            {r.profilePhotoUrl ? (
                              <Image
                                src={r.profilePhotoUrl}
                                alt={r.playerName}
                                width={32}
                                height={32}
                                unoptimized
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="grid h-full w-full place-items-center text-[10px] font-bold">
                                {r.playerName.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                          </div>
                          <div>
                            <p className="font-bold text-[#111827] hover:underline">{r.playerName}</p>
                            <p className="font-mono text-[10px] text-[#A84D5F]">
                              {r.playerCode} {r.playerPhone ? `· ${r.playerPhone}` : ""}
                            </p>
                          </div>
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <p className="font-semibold text-[#111827]">{r.tableLabel}</p>
                        <p className="text-[10px] text-[#6B7280]">Seat {r.seatLabels.join(", ") || "—"}</p>
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] font-semibold text-[#111827]">
                        {r.compactBreakdown}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono">
                        <p className="font-extrabold text-[#111827] tabular-nums">
                          {formatRupees(r.requestedAmountInr ?? chipsToCash(r.totalChipValueInr))}
                        </p>
                        <p className="text-[10px] font-semibold text-[#A84D5F] tabular-nums">
                          {formatRupees(r.totalChipValueInr)} chips · {r.totalChipCount}c
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <StatusBadge
                          label={r.paymentMethod === "BALANCE" ? "Club Balance" : r.paymentMethod}
                          variant={
                            r.paymentMethod === "BALANCE"
                              ? "success"
                              : r.paymentMethod === "UPI"
                                ? "info"
                                : "neutral"
                          }
                          dot={false}
                        />
                        <p className="mt-0.5 font-mono text-[10px] text-[#6B7280]">
                          {r.paymentReference || "—"}
                        </p>
                      </td>
                      <td className="space-y-0.5 whitespace-nowrap px-3 py-3 text-[10px] text-[#4B5563]">
                        <p>GR Sent: <strong>{formatIstDateTime(r.requestedAt)}</strong></p>
                        {r.cashierAcceptedAt && (
                          <p className="text-emerald-700">
                            Cashier Accept: <strong>{formatIstDateTime(r.cashierAcceptedAt)}</strong>
                          </p>
                        )}
                        {r.issuedToGrAt && (
                          <p>Issued to GR: <strong>{formatIstDateTime(r.issuedToGrAt)}</strong></p>
                        )}
                        {r.grHandedAt && (
                          <p className="text-blue-700">
                            Timer Start: <strong>{formatIstDateTime(r.grHandedAt)}</strong>
                          </p>
                        )}
                        {r.isWithdrawal && (
                          <p className="text-red-700">Withdrawn: {r.withdrawalRemark}</p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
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
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!loading && (
            <Pagination
              page={roundsPg.page}
              pageSize={roundsPg.pageSize}
              totalItems={roundsPg.totalItems}
              totalPages={roundsPg.totalPages}
              onPageChange={roundsPg.setPage}
              onPageSizeChange={roundsPg.setPageSize}
              pageSizeOptions={[10, 25, 50]}
              itemLabel="receipts"
              scrollTargetRef={receiptsRef}
            />
          )}
        </CardContent>
      </Card>
      </div>
    </div>
  );
}

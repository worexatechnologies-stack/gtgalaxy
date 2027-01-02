"use client";

import * as React from "react";
import Link from "next/link";
import { Calendar, Download, Printer, RefreshCw } from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardSkeletonGrid,
  ErrorBanner,
  PageHeader,
  Pagination,
  TableSkeleton,
} from "@/components/ui";
import { formatRupees } from "@/features/gr/ChipCustodyShared";
import { formatIstDateTime, formatPnlLabel } from "@/features/gr/chipRequestTypes";
import { useReferenceSheetQuery } from "@/hooks/useCashierQueries";
import { usePagination } from "@/hooks/usePagination";

function todayIst(): string {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
}

function fmtDur(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}h ${m}m`;
}

export default function CashierReferenceSheetPage() {
  const [date, setDate] = React.useState(todayIst);
  const tableRef = React.useRef<HTMLDivElement>(null);
  const {
    data,
    isLoading: loading,
    isFetching: refreshing,
    isError,
    error,
    refetch,
  } = useReferenceSheetQuery(date);

  const rows = data?.rows ?? [];
  const rowsPg = usePagination(rows, { initialPageSize: 10, resetKey: date });
  const totals = data?.totals ?? {
    sessions: 0,
    totalBuyInInr: 0,
    totalCashInr: 0,
    totalUpiInr: 0,
    totalBalanceInr: 0,
    totalIssuedInr: 0,
    totalIssuedChips: 0,
    totalLeftoverInr: 0,
    totalLeftoverChips: 0,
    totalKeptBalanceInr: 0,
    totalCashPayoutInr: 0,
    totalProfitInr: 0,
    totalLossInr: 0,
    totalBonusInr: 0,
    totalRemarks: 0,
  };

  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
    const headers = [
      "Player Code",
      "Player Name",
      "Table",
      "Seats",
      "Dealer at Table",
      "GR Handover",
      "Cashier",
      "Check-In",
      "Seat-In",
      "Check-Out",
      "Play Time",
      "Buy-In (INR)",
      "Issued (Chips)",
      "Returned / Off Loaded (Chips)",
      "Returned (INR)",
      "Win/Loss (INR)",
      "Cash Payout (INR)",
      "Wallet / Balance (INR)",
      "Bonus (INR)",
      "Remarks",
    ];
    const lines = [
      headers.map(esc).join(","),
      ...rows.map((r) =>
        [
          r.playerCode,
          r.playerName,
          r.tableLabel,
          r.seatLabels.join(" "),
          r.dealerName ?? "",
          r.grNames.join(" / "),
          r.cashierNames.join(" / "),
          formatIstDateTime(r.checkedInAt),
          formatIstDateTime(r.seatInAt),
          formatIstDateTime(r.checkedOutAt),
          fmtDur(r.playSeconds),
          r.verifiedBuyInInr,
          r.issuedChips,
          r.leftoverChips,
          r.leftoverInr,
          r.netPnlCashInr,
          r.cashPayoutInr,
          r.keptBalanceInr,
          r.bonusInr,
          r.remarksSummary,
        ]
          .map(esc)
          .join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gt-galaxy-daily-report-${date}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto w-full max-w-[1480px] space-y-4 pb-8">
      <PageHeader
        title="Daily Report & Reference Sheet"
        description="Complete date-filtered reconciliation including Player, Dealer at Table, GR Handover, Cashier, Buy-Ins, Off Loading (WD + RET), Win/Loss, Payouts, Bonus & Remarks."
        breadcrumbs={[
          { label: "Cashier", href: "/cashier" },
          { label: "Daily Report" },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2 no-print">
            <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold">
              <Calendar className="h-3.5 w-3.5 text-[#A84D5F]" />
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="bg-transparent outline-none"
              />
            </label>
            <Link
              href="/chips"
              className="inline-flex h-9 items-center rounded-lg border border-[#F0B8C2] bg-white px-3 text-xs font-semibold text-[#A84D5F] hover:bg-[#FDF2F4]"
            >
              Per-Coin Daily Vault →
            </Link>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Download className="h-3.5 w-3.5" />}
              onClick={exportCsv}
              disabled={rows.length === 0}
            >
              CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Printer className="h-3.5 w-3.5" />}
              onClick={() => window.print()}
            >
              Print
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
          title="Could not load Daily Report"
          error={error}
          onRetry={() => void refetch()}
          isRetrying={refreshing}
        />
      )}

      {loading ? (
        <CardSkeletonGrid count={5} />
      ) : (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4]/70 p-3.5">
          <p className="text-[10px] font-semibold uppercase text-[#A84D5F]">Total Buy-In</p>
          <p className="mt-1 font-mono text-xl font-extrabold">{formatRupees(totals.totalBuyInInr)}</p>
          <p className="text-[10px] text-[#4B5563]">
            Cash {formatRupees(totals.totalCashInr)} · UPI {formatRupees(totals.totalUpiInr)}
            {totals.totalBalanceInr > 0 ? ` · Bal ${formatRupees(totals.totalBalanceInr)}` : ""}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
          <p className="text-[10px] font-semibold uppercase text-emerald-900">Off Loaded (×100 Cash)</p>
          <p className="mt-1 font-mono text-xl font-extrabold text-emerald-950">
            {formatRupees(totals.totalLeftoverInr)}
          </p>
          <p className="text-[10px] text-emerald-800">
            {formatRupees(totals.totalLeftoverChips)} chips
            {totals.totalCashPayoutInr > 0 ? ` · Cash ${formatRupees(totals.totalCashPayoutInr)}` : ""}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
          <p className="text-[10px] font-semibold uppercase text-amber-900">Profit / Loss</p>
          <p className="mt-1 font-mono text-sm font-extrabold text-emerald-800">
            Profit +{formatRupees(totals.totalProfitInr)}
          </p>
          <p className="font-mono text-sm font-extrabold text-red-700">
            Loss −{formatRupees(totals.totalLossInr)}
          </p>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5">
          <p className="text-[10px] font-semibold uppercase text-blue-900">Bonuses Issued</p>
          <p className="mt-1 font-mono text-xl font-extrabold text-blue-950">
            {formatRupees(totals.totalBonusInr)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5">
          <p className="text-[10px] font-semibold uppercase text-[#6B7280]">Remarks / Cancels</p>
          <p className="mt-1 font-mono text-xl font-extrabold">{totals.totalRemarks}</p>
          <p className="text-[10px] text-[#6B7280]">{totals.sessions} sessions</p>
        </div>
      </div>
      )}

      <div ref={tableRef}>
      <Card className="overflow-hidden border-[#E5E7EB] bg-white">
        <CardHeader className="border-b border-[#E5E7EB] py-3">
          <CardTitle className="text-sm text-[#111827]">
            Daily Report · {date} ({rows.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-3">
              <TableSkeleton rows={6} columns={10} />
            </div>
          ) : rows.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-[#6B7280]">
              No sessions or chip activity found for {date}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1260px] text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#FDF2F4]/60 text-[10px] font-semibold uppercase text-[#A84D5F]">
                  <tr>
                    <th className="px-4 py-2.5">Player / Seat</th>
                    <th className="px-3 py-2.5">Dealer / GR / Cashier</th>
                    <th className="px-3 py-2.5">Check-In / Seat-In / Out</th>
                    <th className="px-3 py-2.5 text-center">Play</th>
                    <th className="px-3 py-2.5 text-right">Rounds / Buy-In</th>
                    <th className="px-3 py-2.5 text-right">Off Loaded</th>
                    <th className="px-3 py-2.5 text-right">Profit / Loss</th>
                    <th className="px-3 py-2.5 text-right">Wallet / Cash</th>
                    <th className="px-3 py-2.5 text-right">Bonus</th>
                    <th className="px-4 py-2.5">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {rowsPg.pageItems.map((r) => (
                    <tr key={r.seatBookingId} className="align-top hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <Link
                          href={`/players/${r.playerId}`}
                          className="font-bold text-[#111827] hover:text-[#A84D5F] hover:underline"
                        >
                          {r.playerName}
                        </Link>
                        <p className="font-mono text-[10px] text-[#A84D5F]">{r.playerCode}</p>
                        <p className="text-[10px] text-[#6B7280]">
                          {r.tableLabel} · {r.seatLabels.join(", ") || "—"}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-[10px] text-[#374151]">
                        <p>
                          <strong className="text-[#A84D5F]">Dealer:</strong>{" "}
                          {r.dealerName || "—"}
                        </p>
                        <p>
                          <strong>GR:</strong> {r.grNames?.length ? r.grNames.join(", ") : "—"}
                        </p>
                        <p>
                          <strong>Cashier:</strong>{" "}
                          {r.cashierNames?.length ? r.cashierNames.join(", ") : "—"}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-[10px] text-[#4B5563]">
                        <p>In: {formatIstDateTime(r.checkedInAt)}</p>
                        <p className="font-semibold text-blue-700">
                          Seat-In: {formatIstDateTime(r.seatInAt)}
                        </p>
                        <p>Out: {formatIstDateTime(r.checkedOutAt)}</p>
                      </td>
                      <td className="px-3 py-3 text-center font-mono font-semibold">
                        {fmtDur(r.playSeconds)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right">
                        <p className="font-mono font-bold text-[#111827]">
                          {formatRupees(r.verifiedBuyInInr)}
                        </p>
                        <p className="text-[10px] text-[#6B7280]">
                          {r.roundsCount} rds · C:{formatRupees(r.cashBuyInInr)} U:
                          {formatRupees(r.upiBuyInInr)}
                          {r.balanceBuyInInr > 0 ? ` B:${formatRupees(r.balanceBuyInInr)}` : ""}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono">
                        <p className="font-bold text-emerald-800">{formatRupees(r.leftoverInr)}</p>
                        {r.leftoverChips > 0 && (
                          <p className="text-[10px] text-[#6B7280]">
                            {formatRupees(r.leftoverChips)} chips
                          </p>
                        )}
                      </td>
                      <td
                        className={`whitespace-nowrap px-3 py-3 text-right font-mono font-bold ${
                          r.pnlStatus === "PROFIT"
                            ? "text-emerald-700"
                            : r.pnlStatus === "LOSS"
                              ? "text-red-700"
                              : "text-[#4B5563]"
                        }`}
                      >
                        {formatPnlLabel(r.pnlStatus, r.netPnlCashInr)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-bold text-amber-900">
                        <p>W: {formatRupees(r.keptBalanceInr)}</p>
                        {r.cashPayoutInr > 0 && (
                          <p className="text-[10px] font-semibold text-emerald-700">
                            Cash: {formatRupees(r.cashPayoutInr)}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-bold text-blue-800">
                        {formatRupees(r.bonusInr)}
                      </td>
                      <td className="max-w-[200px] px-4 py-3 text-[10px] text-[#4B5563]">
                        {r.remarksCount > 0 ? r.remarksSummary : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!loading && (
            <Pagination
              page={rowsPg.page}
              pageSize={rowsPg.pageSize}
              totalItems={rowsPg.totalItems}
              totalPages={rowsPg.totalPages}
              onPageChange={rowsPg.setPage}
              onPageSizeChange={rowsPg.setPageSize}
              pageSizeOptions={[10, 25, 50]}
              itemLabel="sessions"
              scrollTargetRef={tableRef}
            />
          )}
        </CardContent>
      </Card>
      </div>
    </div>
  );
}

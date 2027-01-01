"use client";

import * as React from "react";
import Link from "next/link";
import { Calendar, Printer, RefreshCw } from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  PageHeader,
} from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { CashierNavPills } from "@/features/cashier/CashierDashboardView";
import { formatRupees } from "@/features/gr/ChipCustodyShared";
import { formatIstDateTime } from "@/features/gr/chipRequestTypes";

interface RefRow {
  seatBookingId: string;
  playerId: string;
  playerCode: string;
  playerName: string;
  playerPhone: string;
  playerBalanceInr: number;
  tableLabel: string;
  seatLabels: string[];
  checkedInAt: string | null;
  seatInAt: string | null;
  checkedOutAt: string | null;
  playSeconds: number;
  roundsCount: number;
  verifiedBuyInInr: number;
  issuedInr: number;
  cashBuyInInr: number;
  upiBuyInInr: number;
  balanceBuyInInr?: number;
  leftoverInr: number;
  keptBalanceInr: number;
  cashPayoutInr: number;
  bonusInr: number;
  remarksCount: number;
  remarksSummary: string;
  netVarianceInr: number;
}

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
  const [rows, setRows] = React.useState<RefRow[]>([]);
  const [totals, setTotals] = React.useState({
    sessions: 0,
    totalBuyInInr: 0,
    totalCashInr: 0,
    totalUpiInr: 0,
    totalBalanceInr: 0,
    totalIssuedInr: 0,
    totalLeftoverInr: 0,
    totalKeptBalanceInr: 0,
    totalCashPayoutInr: 0,
    totalBonusInr: 0,
    totalRemarks: 0,
  });
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  const load = React.useCallback(async () => {
    const res = await fetch(`/api/cashier/reference-sheet?date=${encodeURIComponent(date)}`, {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = (await res.json()) as {
      totals?: typeof totals;
      rows?: RefRow[];
    };
    if (data.totals) setTotals(data.totals);
    setRows(data.rows ?? []);
  }, [date]);

  React.useEffect(() => {
    void load().finally(() => setLoading(false));
  }, [load]);

  useRealtimeRefresh(
    ["chip-requests.updated", "chip-custody.updated", "cashier.updated", "checkin.updated"],
    load
  );

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
      <PageHeader
        title="Daily Reference Sheet"
        description="Complete date-filtered reconciliation sheet: Check-In, Seat-In (Timer Start), Buy-Ins (Cash/UPI/Balance), Leftovers, Kept Balance, Cash Payout, Bonus, Remarks, and Check-Out."
        breadcrumbs={[
          { label: "Cashier", href: "/cashier" },
          { label: "Reference Sheet" },
        ]}
        actions={
          <div className="flex items-center gap-2 no-print">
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
              onClick={() => {
                setRefreshing(true);
                void load().finally(() => setRefreshing(false));
              }}
            >
              Sync
            </Button>
          </div>
        }
      />

      <div className="no-print">
        <CashierNavPills />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4]/70 p-3.5">
          <p className="text-[10px] font-semibold uppercase text-[#A84D5F]">Total Buy-In</p>
          <p className="mt-1 font-mono text-xl font-extrabold">{formatRupees(totals.totalBuyInInr)}</p>
          <p className="text-[10px] text-[#4B5563]">
            Cash {formatRupees(totals.totalCashInr)} · UPI {formatRupees(totals.totalUpiInr)}
            {(totals.totalBalanceInr ?? 0) > 0
              ? ` · Bal ${formatRupees(totals.totalBalanceInr ?? 0)}`
              : ""}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
          <p className="text-[10px] font-semibold uppercase text-emerald-900">Leftover Counted</p>
          <p className="mt-1 font-mono text-xl font-extrabold text-emerald-950">{formatRupees(totals.totalLeftoverInr)}</p>
          {totals.totalCashPayoutInr > 0 && (
            <p className="text-[10px] text-emerald-800">
              Bal {formatRupees(totals.totalKeptBalanceInr)} · Cash {formatRupees(totals.totalCashPayoutInr)}
            </p>
          )}
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
          <p className="text-[10px] font-semibold uppercase text-amber-900">Kept in Balance</p>
          <p className="mt-1 font-mono text-xl font-extrabold text-amber-950">{formatRupees(totals.totalKeptBalanceInr)}</p>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5">
          <p className="text-[10px] font-semibold uppercase text-blue-900">Bonuses Issued</p>
          <p className="mt-1 font-mono text-xl font-extrabold text-blue-950">{formatRupees(totals.totalBonusInr)}</p>
        </div>
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5">
          <p className="text-[10px] font-semibold uppercase text-[#6B7280]">Remarks / Cancels</p>
          <p className="mt-1 font-mono text-xl font-extrabold">{totals.totalRemarks}</p>
          <p className="text-[10px] text-[#6B7280]">{totals.sessions} sessions</p>
        </div>
      </div>

      <Card className="border-[#E5E7EB] bg-white">
        <CardHeader className="border-b border-[#E5E7EB] py-3">
          <CardTitle className="text-sm text-[#111827]">
            Session Reference Sheet · {date} ({rows.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="m-4 h-24 animate-pulse rounded-xl bg-[#FDF2F4]" />
          ) : rows.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-[#6B7280]">
              No sessions or chip activity found for {date}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#FDF2F4]/60 text-[10px] font-semibold uppercase text-[#A84D5F]">
                  <tr>
                    <th className="px-4 py-2.5">Player / Seat</th>
                    <th className="px-3 py-2.5">Check-In / Seat-In / Out</th>
                    <th className="px-3 py-2.5 text-center">Play</th>
                    <th className="px-3 py-2.5 text-right">Rounds / Buy-In</th>
                    <th className="px-3 py-2.5 text-right">Leftover</th>
                    <th className="px-3 py-2.5 text-right">Balance Credit</th>
                    <th className="px-3 py-2.5 text-right">Bonus</th>
                    <th className="px-3 py-2.5">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {rows.map((r) => (
                    <tr key={r.seatBookingId} className="align-top hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <Link href={`/players/${r.playerId}`} className="font-bold text-[#111827] hover:text-[#A84D5F] hover:underline">
                          {r.playerName}
                        </Link>
                        <p className="font-mono text-[10px] text-[#A84D5F]">{r.playerCode}</p>
                        <p className="text-[10px] text-[#6B7280]">{r.tableLabel} · {r.seatLabels.join(", ") || "—"}</p>
                      </td>
                      <td className="px-3 py-3 text-[10px] text-[#4B5563] whitespace-nowrap">
                        <p>In: {formatIstDateTime(r.checkedInAt)}</p>
                        <p className="text-blue-700 font-semibold">Seat-In: {formatIstDateTime(r.seatInAt)}</p>
                        <p>Out: {formatIstDateTime(r.checkedOutAt)}</p>
                      </td>
                      <td className="px-3 py-3 text-center font-mono font-semibold">{fmtDur(r.playSeconds)}</td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <p className="font-mono font-bold text-[#111827]">{formatRupees(r.verifiedBuyInInr)}</p>
                        <p className="text-[10px] text-[#6B7280]">
                          {r.roundsCount} rds · C:{formatRupees(r.cashBuyInInr)} U:{formatRupees(r.upiBuyInInr)}
                          {(r.balanceBuyInInr ?? 0) > 0
                            ? ` B:${formatRupees(r.balanceBuyInInr ?? 0)}`
                            : ""}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-bold text-emerald-800">{formatRupees(r.leftoverInr)}</td>
                      <td className="px-3 py-3 text-right font-mono font-bold text-amber-900">
                        <p>{formatRupees(r.keptBalanceInr)}</p>
                        {r.cashPayoutInr > 0 && (
                          <p className="text-[10px] font-semibold text-emerald-700">
                            Cash: {formatRupees(r.cashPayoutInr)}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-bold text-blue-800">{formatRupees(r.bonusInr)}</td>
                      <td className="px-3 py-3 max-w-[200px] text-[10px] text-[#4B5563]">
                        {r.remarksCount > 0 ? r.remarksSummary : "—"}
                      </td>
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

"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { Calendar, RefreshCw, Search } from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  PageHeader,
  StatusBadge,
} from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { CashierNavPills } from "@/features/cashier/CashierDashboardView";
import { formatRupees } from "@/features/gr/ChipCustodyShared";
import { formatIstDateTime } from "@/features/gr/chipRequestTypes";

interface RoundRow {
  id: string;
  requestCode: string;
  roundNumber: number;
  isExtraRequest: boolean;
  playerId: string;
  playerCode: string;
  playerName: string;
  playerPhone: string;
  profilePhotoUrl: string | null;
  playerBalanceInr: number;
  tableLabel: string;
  seatLabels: string[];
  totalChipValueInr: number;
  totalChipCount: number;
  compactBreakdown: string;
  paymentMethod: "CASH" | "UPI" | "BALANCE";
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
  checkedInAt: string | null;
  seatInAt: string | null;
}

interface PlayerTotal {
  playerId: string;
  playerCode: string;
  playerName: string;
  profilePhotoUrl: string | null;
  roundsCount: number;
  verifiedInr: number;
  issuedInr: number;
  cancelledCount: number;
}

export default function CashierAmountPage() {
  const [date, setDate] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [rounds, setRounds] = React.useState<RoundRow[]>([]);
  const [playerTotals, setPlayerTotals] = React.useState<PlayerTotal[]>([]);
  const [summary, setSummary] = React.useState({
    totalRounds: 0,
    uniquePlayers: 0,
    totalPendingInr: 0,
    totalBuyInInr: 0,
    totalIssuedInr: 0,
    cancelledCount: 0,
  });
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  const load = React.useCallback(async () => {
    const params = new URLSearchParams();
    if (date) params.set("date", date);
    if (search.trim()) params.set("search", search.trim());
    const res = await fetch(`/api/cashier/rounds?${params.toString()}`, {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = (await res.json()) as {
      summary?: typeof summary;
      rounds?: RoundRow[];
      playerTotals?: PlayerTotal[];
    };
    if (data.summary) setSummary(data.summary);
    setRounds(data.rounds ?? []);
    setPlayerTotals(data.playerTotals ?? []);
  }, [date, search]);

  React.useEffect(() => {
    void load().finally(() => setLoading(false));
  }, [load]);

  useRealtimeRefresh(
    ["chip-requests.updated", "chip-custody.updated", "cashier.updated"],
    load
  );

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
      <PageHeader
        title="Amount — Round-by-Round Buy-Ins"
        description="Complete live history of every player's buy-in amount across each round with seat number, date, coin breakdown, GR request time, Cashier acceptance, and Timer Start time."
        breadcrumbs={[
          { label: "Cashier", href: "/cashier" },
          { label: "Amount" },
        ]}
        actions={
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
        }
      />

      <CashierNavPills />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4]/70 p-4">
          <p className="text-[11px] font-semibold uppercase text-[#A84D5F]">Total Rounds</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827]">{summary.totalRounds}</p>
          <p className="text-[11px] text-[#4B5563]">{summary.uniquePlayers} players</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
          <p className="text-[11px] font-semibold uppercase text-emerald-900">Verified Buy-Ins</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-950">{formatRupees(summary.totalBuyInInr)}</p>
          <p className="text-[11px] text-emerald-800">Issued: {formatRupees(summary.totalIssuedInr)}</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
          <p className="text-[11px] font-semibold uppercase text-amber-900">Pending Requests</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-amber-950">{formatRupees(summary.totalPendingInr)}</p>
        </div>
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase text-[#6B7280]">Withdrawn / Cancelled</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827]">{summary.cancelledCount}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E5E7EB] bg-white p-3.5">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
          placeholder="Search player, PK-ID, seat, CR-ID, ref..."
          containerClassName="flex-1 min-w-[220px]"
        />
        <label className="inline-flex items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#374151]">
          <Calendar className="h-4 w-4 text-[#A84D5F]" />
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="bg-transparent outline-none"
          />
        </label>
        {date && (
          <Button size="sm" variant="ghost" onClick={() => setDate("")}>
            Clear Date
          </Button>
        )}
      </div>

      {/* Per-Player Round Summary */}
      {playerTotals.length > 0 && (
        <Card className="border-[#E5E7EB] bg-white">
          <CardHeader className="border-b border-[#E5E7EB] py-3">
            <CardTitle className="text-sm text-[#111827]">
              Player-wise Totals ({playerTotals.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-2.5 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {playerTotals.map((p) => (
              <Link
                key={p.playerId}
                href={`/players/${p.playerId}`}
                className="flex items-center gap-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 transition hover:border-[#C9687A] hover:bg-[#FDF2F4]/40"
              >
                <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[#C9687A] text-white">
                  {p.profilePhotoUrl ? (
                    <Image src={p.profilePhotoUrl} alt={p.playerName} width={40} height={40} unoptimized className="h-full w-full object-cover" />
                  ) : (
                    <span className="grid h-full w-full place-items-center text-xs font-bold">
                      {p.playerName.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1 text-xs">
                  <p className="truncate font-bold text-[#111827]">{p.playerName}</p>
                  <p className="font-mono text-[10px] text-[#A84D5F]">
                    {p.playerCode} · {p.roundsCount} round{p.roundsCount === 1 ? "" : "s"}
                  </p>
                  <p className="font-mono text-[11px] font-bold text-emerald-800">
                    {formatRupees(p.verifiedInr)}
                  </p>
                </div>
              </Link>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Full Round-by-Round Table */}
      <Card className="border-[#E5E7EB] bg-white">
        <CardHeader className="border-b border-[#E5E7EB] py-3">
          <CardTitle className="text-sm text-[#111827]">
            Every Buy-In Round ({rounds.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="m-4 h-24 animate-pulse rounded-xl bg-[#FDF2F4]" />
          ) : rounds.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-[#6B7280]">
              No buy-in rounds match the current filter.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1060px] text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#FDF2F4]/60 text-[10px] font-semibold uppercase tracking-wider text-[#A84D5F]">
                  <tr>
                    <th className="px-4 py-2.5">Round / ID</th>
                    <th className="px-3 py-2.5">Player / Full Profile</th>
                    <th className="px-3 py-2.5">Table / Seat</th>
                    <th className="px-3 py-2.5">Coins (Denom × Qty)</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                    <th className="px-3 py-2.5">Payment</th>
                    <th className="px-3 py-2.5">Exact Timings (IST)</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {rounds.map((r) => (
                    <tr key={r.id} className="align-top hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="rounded-full bg-[#FDF2F4] px-2 py-0.5 text-[10px] font-bold text-[#A84D5F]">
                          Round {r.roundNumber}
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
                              <Image src={r.profilePhotoUrl} alt={r.playerName} width={32} height={32} unoptimized className="h-full w-full object-cover" />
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
                      <td className="px-3 py-3 whitespace-nowrap">
                        <p className="font-semibold text-[#111827]">{r.tableLabel}</p>
                        <p className="text-[10px] text-[#6B7280]">Seat {r.seatLabels.join(", ") || "—"}</p>
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] font-semibold text-[#111827]">
                        {r.compactBreakdown}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-extrabold text-[#111827] whitespace-nowrap">
                        {formatRupees(r.totalChipValueInr)}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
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
                        <p className="mt-0.5 font-mono text-[10px] text-[#6B7280]">{r.paymentReference || "—"}</p>
                      </td>
                      <td className="px-3 py-3 space-y-0.5 text-[10px] text-[#4B5563] whitespace-nowrap">
                        <p>GR Sent: <strong>{formatIstDateTime(r.requestedAt)}</strong></p>
                        {r.cashierAcceptedAt && <p className="text-emerald-700">Cashier Accept: <strong>{formatIstDateTime(r.cashierAcceptedAt)}</strong></p>}
                        {r.issuedToGrAt && <p>Issued to GR: <strong>{formatIstDateTime(r.issuedToGrAt)}</strong></p>}
                        {r.grHandedAt && <p className="text-blue-700">Timer Start: <strong>{formatIstDateTime(r.grHandedAt)}</strong></p>}
                        {r.isWithdrawal && <p className="text-red-700">Withdrawn: {r.withdrawalRemark}</p>}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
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
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeftRight,
  Clock3,
  Coins,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorBanner,
  Input,
  ListSkeleton,
  PageHeader,
  Pagination,
  StatusBadge,
  TableSkeleton,
} from "@/components/ui";
import { usePagination } from "@/hooks/usePagination";
import {
  chipsToCash,
  formatIstDateTime,
} from "@/features/gr/chipRequestTypes";
import {
  CoinBreakdownPills,
  RETURN_STATUS_META,
  formatRupees,
  formatTableHeading,
  useCustodyData,
} from "@/features/gr/ChipCustodyShared";
import {
  OffLoadingSettlementCard,
  type OffLoadingPlayerCandidate,
} from "@/features/gr/OffLoadingSettlementCard";
import {
  ChangeSeatModal,
  type ChangeSeatTarget,
} from "@/features/gr/ChangeSeatModal";
import { PlayerBreakStrip } from "@/features/gr/PlayerBreakStrip";
import { ReleaseSeatModal, type ReleaseSeatTarget } from "@/features/gr/ReleaseSeatModal";
import {
  useGameSessionsQuery,
  useWithdrawalsQuery,
} from "@/hooks/useAccountingQueries";
import { useMarkSidebarViewed } from "@/hooks/useMarkSidebarViewed";
import { canSeeExactInr, formatChips, inrToChips } from "@/lib/currencyDisplay";
import { useAuthStore, useGrFloorStore } from "@/store";

const PLAYERS_PER_PAGE = 15;

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") || "P"
  );
}

function wdStatusVariant(
  status: string
): "success" | "warning" | "danger" | "info" | "neutral" {
  switch (status) {
    case "PAID_CASH":
    case "WALLET_CREDITED":
    case "PAID_SPLIT":
      return "success";
    case "PENDING":
    case "APPROVED":
      return "warning";
    case "FAILED":
    case "REJECTED":
      return "danger";
    default:
      return "neutral";
  }
}

export default function GrReturnsPage() {
  const user = useAuthStore((s) => s.user);
  const isGr = user?.role === "GAME_RUNNER" || user?.role === "SUPER_ADMIN";
  const showInr = canSeeExactInr(user?.role);
  const custody = useCustodyData();
  useMarkSidebarViewed("gr-returns", !custody.loading);

  const selectedBookingId = useGrFloorStore((s) => s.selectedOffLoadBookingId);
  const setSelectedBookingId = useGrFloorStore((s) => s.setSelectedOffLoadBookingId);
  const syncValidBookingIds = useGrFloorStore((s) => s.syncValidBookingIds);

  const {
    data: candidates = [],
    isLoading: loadingSess,
    isError: sessError,
    error: sessErrObj,
    refetch: refetchSess,
  } = useGameSessionsQuery();
  const {
    data: withdrawals = [],
    isLoading: loadingWd,
    isError: wdError,
    error: wdErrObj,
    refetch: refetchWd,
  } = useWithdrawalsQuery();
  const loadingAcc = loadingSess || loadingWd;
  const [refreshing, setRefreshing] = React.useState(false);
  const wdQueueRef = React.useRef<HTMLDivElement>(null);
  const prevReturnsRef = React.useRef<HTMLDivElement>(null);

  const [playerSearch, setPlayerSearch] = React.useState("");
  const [releaseTarget, setReleaseTarget] = React.useState<ReleaseSeatTarget | null>(null);
  const [changeSeatTarget, setChangeSeatTarget] = React.useState<ChangeSeatTarget | null>(null);
  const [cancellingReturnId, setCancellingReturnId] = React.useState("");

  React.useEffect(() => {
    if (!custody.loading) {
      syncValidBookingIds(custody.activeSessions.map((s) => s.seatBookingId));
    }
  }, [custody.activeSessions, custody.loading, syncValidBookingIds]);

  // Auto-select first checked-in player so the right column is never empty
  React.useEffect(() => {
    if (custody.loading || custody.activeSessions.length === 0) return;
    if (
      !selectedBookingId ||
      !custody.activeSessions.some((s) => s.seatBookingId === selectedBookingId)
    ) {
      setSelectedBookingId(custody.activeSessions[0].seatBookingId);
    }
  }, [custody.activeSessions, custody.loading, selectedBookingId, setSelectedBookingId]);

  const reloadAll = React.useCallback(async () => {
    await Promise.all([custody.reload(), refetchSess(), refetchWd()]);
  }, [custody, refetchSess, refetchWd]);

  const candidateByBookingId = React.useMemo(() => {
    const map = new Map<string, OffLoadingPlayerCandidate>();
    for (const c of candidates) map.set(c.seatBookingId, c);
    return map;
  }, [candidates]);

  const filteredSessions = React.useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    return custody.activeSessions.filter((s) => {
      if (!q) return true;
      return (
        s.playerName.toLowerCase().includes(q) ||
        s.playerCode.toLowerCase().includes(q) ||
        s.tableName.toLowerCase().includes(q) ||
        s.zone.toLowerCase().includes(q) ||
        s.chairs.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [custody.activeSessions, playerSearch]);

  const rosterPg = usePagination(filteredSessions, {
    initialPageSize: PLAYERS_PER_PAGE,
    resetKey: playerSearch,
  });
  const wdPg = usePagination(withdrawals, { initialPageSize: 10 });
  const returnsPg = usePagination(custody.returns, { initialPageSize: 10 });

  const selectedSession = React.useMemo(
    () => custody.activeSessions.find((s) => s.seatBookingId === selectedBookingId) ?? null,
    [custody.activeSessions, selectedBookingId]
  );

  const selectedCandidate = selectedBookingId
    ? candidateByBookingId.get(selectedBookingId) ?? null
    : null;

  const winningEligibleCount = candidates.filter((c) => c.eligibleProfitOnlyInr > 0).length;
  const pendingWdCount = withdrawals.filter(
    (w) => w.status === "PENDING" || w.status === "APPROVED"
  ).length;
  const completedWdCount = withdrawals.filter(
    (w) =>
      w.status === "PAID_CASH" ||
      w.status === "WALLET_CREDITED" ||
      w.status === "PAID_SPLIT"
  ).length;

  const handleCancelReturn = async (retId: string, returnCode: string) => {
    if (!isGr) return;
    setCancellingReturnId(retId);
    try {
      const res = await fetch(`/api/chip-custody/returns/${retId}/cancel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason: "Cancelled by GR before Cashier count" }),
      });
      const result = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) throw new Error(result.message || "Cancel failed.");
      toast.info(`Cancelled ${returnCode}.`);
      await custody.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Cancel failed.");
    } finally {
      setCancellingReturnId("");
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1480px] space-y-4 pb-10">
      <PageHeader
        title="Off Loading"
        description="Pick a player on the left to send Winning Only or Full Off Loading to Cashier."
        breadcrumbs={[
          { label: "Game Runner (GR)", href: "/gr" },
          { label: "Off Loading" },
        ]}
        actions={
          <Button
            variant="outline"
            size="sm"
            isLoading={refreshing}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => {
              setRefreshing(true);
              void reloadAll().finally(() => setRefreshing(false));
            }}
          >
            Sync
          </Button>
        }
      />

      {/* Compact Inline Status Strip */}
      {(custody.error || sessError || wdError) && (
        <ErrorBanner
          title="Could not refresh some off loading data"
          message={
            custody.error ??
            (sessErrObj instanceof Error ? sessErrObj.message : undefined) ??
            (wdErrObj instanceof Error ? wdErrObj.message : undefined)
          }
          onRetry={() => {
            setRefreshing(true);
            void reloadAll().finally(() => setRefreshing(false));
          }}
          isRetrying={refreshing}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2 shadow-[0_4px_14px_-12px_rgba(15,23,42,0.16)]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1 font-semibold text-[#111827]">
            <Users className="h-3.5 w-3.5 text-[#A84D5F]" />
            Players: <strong className="font-mono">{custody.activeSessions.length}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-950">
            <Coins className="h-3.5 w-3.5 text-emerald-700" />
            With Winning: <strong className="font-mono">{winningEligibleCount}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-950">
            <Clock3 className="h-3.5 w-3.5 text-amber-700" />
            Pending at Cashier: <strong className="font-mono">{pendingWdCount}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 font-semibold text-blue-950">
            <RotateCcw className="h-3.5 w-3.5 text-blue-700" />
            Completed: <strong className="font-mono">{completedWdCount}</strong>
          </span>
        </div>
        <Link
          href="/gr/sessions"
          className="text-xs font-semibold text-[#A84D5F] hover:underline"
        >
          Game Rounds &amp; P&amp;L →
        </Link>
      </div>

      {/* Left-Right Off Loading Workspace */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        {/* LEFT STICKY COLUMN: Player Roster */}
        <aside className="xl:sticky xl:top-20 xl:col-span-4">
          <Card className="overflow-hidden border-[#E5E7EB] bg-white shadow-[0_8px_24px_-16px_rgba(15,23,42,0.14)]">
            <CardHeader className="space-y-2.5 border-b border-[#E5E7EB] bg-[#FDF2F4]/55 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm font-bold text-[#111827]">
                  Checked-In Players ({filteredSessions.length})
                </CardTitle>
                <span className="text-[10px] font-semibold text-[#6B7280]">
                  Tap to select
                </span>
              </div>
              <Input
                value={playerSearch}
                onChange={(e) => setPlayerSearch(e.target.value)}
                leftIcon={<Search className="h-3.5 w-3.5" />}
                placeholder="Search GT-001, name, table, seat..."
              />
            </CardHeader>

            <CardContent className="p-0">
              {custody.loading || loadingAcc ? (
                <ListSkeleton rows={4} />
              ) : filteredSessions.length === 0 ? (
                <div className="px-4 py-10 text-center text-xs text-[#6B7280]">
                  No checked-in players match right now.
                </div>
              ) : (
                <>
                  <ul className="gt-scroll max-h-[calc(100vh-15rem)] divide-y divide-[#E5E7EB]">
                    {rosterPg.pageItems.map((session) => {
                      const active = session.seatBookingId === selectedBookingId;
                      const cand = candidateByBookingId.get(session.seatBookingId);
                      const win = cand?.roundsWinInr ?? 0;
                      const loss = cand?.roundsLossInr ?? 0;
                      const net = win - loss;
                      return (
                        <li key={session.seatBookingId}>
                          <button
                            type="button"
                            onClick={() => setSelectedBookingId(session.seatBookingId)}
                            className={`w-full cursor-pointer px-3.5 py-3 text-left transition ${
                              active
                                ? "border-l-4 border-l-[#C9687A] bg-[#FDF2F4]/85"
                                : "border-l-4 border-l-transparent bg-white hover:bg-[#F8FAFC]"
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-[#F0B8C2] bg-[#C9687A] text-white">
                                {session.profilePhotoUrl ? (
                                  <Image
                                    src={session.profilePhotoUrl}
                                    alt={session.playerName}
                                    width={36}
                                    height={36}
                                    unoptimized
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <span className="grid h-full w-full place-items-center text-[10px] font-bold">
                                    {initials(session.playerName)}
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="shrink-0 rounded border border-[#F0B8C2] bg-white px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#A84D5F]">
                                    {session.playerCode}
                                  </span>
                                  <p className="truncate text-xs font-bold text-[#111827]">
                                    {session.playerName}
                                  </p>
                                </div>
                                <p className="mt-0.5 truncate text-[10px] text-[#6B7280]">
                                  {formatTableHeading(session.zone, session.tableName)}
                                  {session.chairs.length ? ` · ${session.chairs.join(", ")}` : ""}
                                </p>

                                <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-[#F8FAFC] px-2 py-1 font-mono text-[10px]">
                                  <div>
                                    <span className="block text-[9px] text-[#6B7280]">Buy-In</span>
                                    <strong className="text-[#111827] tabular-nums">
                                      {showInr
                                        ? formatRupees(cand?.totalInvestedInr ?? session.investedCashInr ?? 0)
                                        : formatChips(inrToChips(cand?.totalInvestedInr ?? 0))}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="block text-[9px] text-[#6B7280]">Net P/L</span>
                                    <strong
                                      className={`tabular-nums ${
                                        net > 0
                                          ? "text-emerald-700"
                                          : net < 0
                                            ? "text-red-700"
                                            : "text-[#4B5563]"
                                      }`}
                                    >
                                      {net > 0 ? "+" : net < 0 ? "−" : ""}
                                      {showInr
                                        ? formatRupees(Math.abs(net))
                                        : formatChips(inrToChips(Math.abs(net)))}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="block text-[9px] text-[#6B7280]">Balance</span>
                                    <strong className="text-emerald-800 tabular-nums">
                                      {showInr
                                        ? formatRupees(cand?.availableBalanceInr ?? 0)
                                        : formatChips(cand?.availableTokens ?? 0)}
                                    </strong>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>

                  <Pagination
                    compact
                    page={rosterPg.page}
                    pageSize={rosterPg.pageSize}
                    totalItems={rosterPg.totalItems}
                    totalPages={rosterPg.totalPages}
                    onPageChange={rosterPg.setPage}
                    itemLabel="players"
                  />
                </>
              )}
            </CardContent>
          </Card>
        </aside>

        {/* RIGHT COLUMN: Off Loading Form + Break Strip */}
        <section className="space-y-4 xl:col-span-8">
          {selectedCandidate ? (
            <OffLoadingSettlementCard
              player={selectedCandidate}
              onSubmitted={reloadAll}
              headerActions={
                selectedSession ? (
                  <>
                    <Link
                      href={`/players/${selectedSession.playerId}`}
                      className="inline-flex h-8 items-center rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-[11px] font-semibold text-[#A84D5F] hover:border-[#F0B8C2]"
                    >
                      History →
                    </Link>
                    {isGr && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          leftIcon={<ArrowLeftRight className="h-3.5 w-3.5 text-[#A84D5F]" />}
                          onClick={() =>
                            setChangeSeatTarget({
                              seatBookingId: selectedSession.seatBookingId,
                              playerCode: selectedSession.playerCode,
                              playerName: selectedSession.playerName,
                              tableId: selectedSession.tableId,
                              tableLabel: selectedSession.tableName,
                              chairs: selectedSession.chairs,
                            })
                          }
                        >
                          Seat
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          leftIcon={<LogOut className="h-3.5 w-3.5 text-red-600" />}
                          onClick={() =>
                            setReleaseTarget({
                              seatBookingId: selectedSession.seatBookingId,
                              playerName: selectedSession.playerName,
                              playerCode: selectedSession.playerCode,
                              tableName: selectedSession.tableName,
                              chairs: selectedSession.chairs,
                              zone: selectedSession.zone,
                            })
                          }
                        >
                          Leave Seat
                        </Button>
                      </>
                    )}
                  </>
                ) : null
              }
            />
          ) : (
            <Card className="border-dashed border-[#E5E7EB] bg-white">
              <CardContent className="px-6 py-14 text-center text-xs text-[#6B7280]">
                Select a checked-in player on the left to start Off Loading.
              </CardContent>
            </Card>
          )}

          <PlayerBreakStrip compact onChanged={reloadAll} />
        </section>
      </div>

      {/* Live Off Loading Settlements (WD-...) */}
      <div ref={wdQueueRef}>
      <Card className="overflow-hidden border-[#E5E7EB] bg-white">
        <CardHeader className="border-b border-[#E5E7EB] py-3">
          <CardTitle className="text-sm text-[#111827]">
            Live Off Loading Queue ({withdrawals.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loadingWd ? (
            <div className="p-3">
              <TableSkeleton rows={5} columns={6} />
            </div>
          ) : withdrawals.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-[#6B7280]">
              No off loading settlements submitted yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase text-[#6B7280]">
                  <tr>
                    <th className="px-4 py-2.5">ID / Time</th>
                    <th className="px-3 py-2.5">Player</th>
                    <th className="px-3 py-2.5">Type / Method</th>
                    <th className="px-3 py-2.5">Coins</th>
                    <th className="px-3 py-2.5 text-right">{showInr ? "Amount (INR)" : "Chips"}</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {wdPg.pageItems.map((w) => (
                    <tr key={w.id} className="hover:bg-[#F8FAFC]">
                      <td className="whitespace-nowrap px-4 py-3">
                        <p className="font-mono font-bold text-[#A84D5F]">{w.settlementCode}</p>
                        <p className="text-[10px] text-[#6B7280]">{formatIstDateTime(w.createdAt)}</p>
                      </td>
                      <td className="px-3 py-3">
                        <Link
                          href={`/players/${w.playerId}`}
                          className="font-bold text-[#111827] hover:text-[#A84D5F] hover:underline"
                        >
                          {w.playerName}
                        </Link>
                        <p className="font-mono text-[10px] font-semibold text-[#A84D5F]">{w.playerCode}</p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold">
                          {w.category === "PROFIT_ONLY"
                            ? "Winning Only"
                            : w.category === "FULL_BALANCE"
                              ? "Full Off Loading"
                              : w.category.replaceAll("_", " ")}
                        </p>
                        <p className="text-[10px] text-[#6B7280]">
                          {w.paymentMethod === "SPLIT"
                            ? `SPLIT · ${w.requestedWalletTokens ?? 0}W / ${w.requestedCashTokens ?? 0}C`
                            : w.paymentMethod}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        {w.returnedChipBreakdown && w.returnedChipBreakdown.length > 0 ? (
                          <CoinBreakdownPills
                            items={w.returnedChipBreakdown.map((c) => ({
                              denomination: c.denomination,
                              quantity: c.quantity,
                              colorName: String(c.denomination),
                              label: String(c.denomination),
                              isBigCoin: c.denomination === 25000,
                              subtotalInr: c.denomination * c.quantity,
                            }))}
                          />
                        ) : (
                          <span className="text-[10px] text-[#6B7280]">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-extrabold tabular-nums">
                        {showInr
                          ? `${w.amountInr.toLocaleString("en-IN")} INR`
                          : formatChips(w.tokenQty)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge
                          label={w.status.replaceAll("_", " ")}
                          variant={wdStatusVariant(w.status)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!loadingWd && (
            <Pagination
              page={wdPg.page}
              pageSize={wdPg.pageSize}
              totalItems={wdPg.totalItems}
              totalPages={wdPg.totalPages}
              onPageChange={wdPg.setPage}
              onPageSizeChange={wdPg.setPageSize}
              pageSizeOptions={[10, 25, 50]}
              itemLabel="settlements"
              scrollTargetRef={wdQueueRef}
            />
          )}
        </CardContent>
      </Card>
      </div>

      {/* Previous Physical Returns (Legacy RET-... read-only archive) */}
      {custody.returns.length > 0 && (
        <div ref={prevReturnsRef}>
        <Card className="overflow-hidden border-[#E5E7EB] bg-white">
          <CardHeader className="border-b border-[#E5E7EB] py-3">
            <CardTitle className="text-sm text-[#6B7280]">
              Previous Physical Returns ({custody.returns.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase text-[#6B7280]">
                  <tr>
                    <th className="px-4 py-2.5">Return ID</th>
                    <th className="px-3 py-2.5">Player</th>
                    <th className="px-3 py-2.5">Coins</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">{showInr ? "Cash" : "Chips"}</th>
                    {isGr && <th className="px-4 py-2.5 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {returnsPg.pageItems.map((ret) => {
                    const meta = RETURN_STATUS_META[ret.status];
                    return (
                      <tr key={ret.id} className="hover:bg-[#F8FAFC]">
                        <td className="whitespace-nowrap px-4 py-2.5 font-mono font-bold text-[#A84D5F]">
                          {ret.returnCode}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="font-semibold text-[#111827]">{ret.playerName}</span>{" "}
                          <span className="font-mono text-[10px] text-[#A84D5F]">{ret.playerCode}</span>
                        </td>
                        <td className="px-3 py-2.5">
                          <CoinBreakdownPills items={ret.dealerItems} />
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge label={meta.label} variant={meta.variant} />
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold">
                          {showInr
                            ? formatRupees(ret.cashEquivalentInr ?? chipsToCash(ret.countedTotalInr ?? ret.dealerTotalInr))
                            : formatChips(ret.countedTotalInr ?? ret.dealerTotalInr)}
                        </td>
                        {isGr && (
                          <td className="px-4 py-2.5 text-right">
                            {ret.status === "PENDING_COUNT" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                isLoading={cancellingReturnId === ret.id}
                                onClick={() => void handleCancelReturn(ret.id, ret.returnCode)}
                              >
                                Cancel
                              </Button>
                            ) : (
                              <span className="text-[10px] text-[#6B7280]">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              page={returnsPg.page}
              pageSize={returnsPg.pageSize}
              totalItems={returnsPg.totalItems}
              totalPages={returnsPg.totalPages}
              onPageChange={returnsPg.setPage}
              onPageSizeChange={returnsPg.setPageSize}
              pageSizeOptions={[10, 25, 50]}
              itemLabel="returns"
              scrollTargetRef={prevReturnsRef}
            />
          </CardContent>
        </Card>
        </div>
      )}

      <ReleaseSeatModal
        target={releaseTarget}
        onClose={() => setReleaseTarget(null)}
        onReleased={async () => {
          if (releaseTarget?.seatBookingId === selectedBookingId) {
            setSelectedBookingId("");
          }
          await reloadAll();
        }}
      />

      <ChangeSeatModal
        target={changeSeatTarget}
        onClose={() => setChangeSeatTarget(null)}
        onChanged={reloadAll}
      />
    </div>
  );
}

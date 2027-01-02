"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Coins,
  LogOut,
  Pause,
  Play,
  PlusCircle,
  RefreshCw,
  Search,
  Timer,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorBanner,
  Input,
  ListSkeleton,
  PageHeader,
  Pagination,
  StatusBadge,
} from "@/components/ui";
import { formatCallTime } from "@/features/gr/CallTimePicker";
import {
  ExtendCallTimeModal,
  type ExtendCallTimeTarget,
} from "@/features/gr/ExtendCallTimeModal";
import { usePagination } from "@/hooks/usePagination";
import {
  useGameSessionsQuery,
  useRecordRoundMutation,
  useToggleBreakMutation,
  type ActiveSessionBooking,
} from "@/hooks/useAccountingQueries";
import { PlayerFinancialStatementView } from "@/features/accounting/PlayerFinancialStatementView";
import {
  ChangeSeatModal,
  type ChangeSeatTarget,
} from "@/features/gr/ChangeSeatModal";
import {
  ReleaseSeatModal,
  type ReleaseSeatTarget,
} from "@/features/gr/ReleaseSeatModal";
import {
  canSeeExactInr,
  formatChips,
  inrToChips,
} from "@/lib/currencyDisplay";
import { useAuthStore, useGrFloorStore } from "@/store";

type FilterMode = "ALL" | "PLAYING" | "OUT_OF_CHIPS" | "BREAK";

const QUICK_CHIPS = [50, 100, 200, 500, 1000] as const;

function fmt(n: number) {
  return Math.round(n || 0).toLocaleString("en-IN");
}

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

function statusMeta(b: ActiveSessionBooking): {
  label: string;
  variant: "success" | "warning" | "danger" | "info" | "neutral";
} {
  if (b.callTimeDone) return { label: "Call Time Done", variant: "danger" };
  if (b.outOfChips) return { label: "0 Chips · Paused", variant: "danger" };
  if (b.onBreak) return { label: "On Break", variant: "warning" };
  if (b.waitingForChips) return { label: "Waiting Chips", variant: "info" };
  return { label: "Playing", variant: "success" };
}

export default function GrSessionsPage() {
  const user = useAuthStore((s) => s.user);
  const canVerify = user?.role === "GAME_RUNNER" || user?.role === "SUPER_ADMIN";
  const showInr = canSeeExactInr(user?.role);

  const selectedBookingId = useGrFloorStore((s) => s.selectedSessionBookingId);
  const setSelectedBookingId = useGrFloorStore((s) => s.setSelectedSessionBookingId);
  const syncValidBookingIds = useGrFloorStore((s) => s.syncValidBookingIds);

  const {
    data: bookings = [],
    isLoading: loading,
    isFetching: refreshing,
    isError,
    error,
    refetch,
  } = useGameSessionsQuery();
  const recordRoundMutation = useRecordRoundMutation();
  const toggleBreakMutation = useToggleBreakMutation();

  const [playerSearch, setPlayerSearch] = React.useState("");
  const [filterMode, setFilterMode] = React.useState<FilterMode>("ALL");
  const [seatTarget, setSeatTarget] = React.useState<ChangeSeatTarget | null>(null);
  const [extendTarget, setExtendTarget] = React.useState<ExtendCallTimeTarget | null>(null);
  const [releaseTarget, setReleaseTarget] = React.useState<ReleaseSeatTarget | null>(null);

  // Round-wise WIN / LOSS / DRAW form
  const [outcome, setOutcome] = React.useState<"WIN" | "LOSS" | "DRAW">("WIN");
  const [inputMode, setInputMode] = React.useState<"INR" | "TOKENS">("TOKENS");
  const [roundAmt, setRoundAmt] = React.useState("50");
  const [roundNote, setRoundNote] = React.useState("");
  const savingRound = recordRoundMutation.isPending;

  React.useEffect(() => {
    if (!showInr && inputMode !== "TOKENS") setInputMode("TOKENS");
  }, [inputMode, showInr]);

  React.useEffect(() => {
    if (!loading) {
      syncValidBookingIds(bookings.map((b) => b.seatBookingId));
    }
  }, [bookings, loading, syncValidBookingIds]);

  // Auto-select first player so the right panel is never blank
  React.useEffect(() => {
    if (loading || bookings.length === 0) return;
    if (!selectedBookingId || !bookings.some((b) => b.seatBookingId === selectedBookingId)) {
      setSelectedBookingId(bookings[0].seatBookingId);
    }
  }, [bookings, loading, selectedBookingId, setSelectedBookingId]);

  const counts = React.useMemo(
    () => ({
      all: bookings.length,
      playing: bookings.filter((b) => !b.outOfChips && !b.onBreak && !b.waitingForChips).length,
      out: bookings.filter((b) => b.outOfChips).length,
      brk: bookings.filter((b) => b.onBreak).length,
    }),
    [bookings]
  );

  const filteredBookings = React.useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    return bookings.filter((b) => {
      const matchesFilter =
        filterMode === "ALL" ||
        (filterMode === "OUT_OF_CHIPS"
          ? b.outOfChips
          : filterMode === "BREAK"
            ? b.onBreak
            : !b.outOfChips && !b.onBreak && !b.waitingForChips);
      const matchesQuery =
        !q ||
        b.playerName.toLowerCase().includes(q) ||
        b.playerCode.toLowerCase().includes(q) ||
        b.tableLabel.toLowerCase().includes(q) ||
        (b.chairs ?? []).some((c) => c.toLowerCase().includes(q));
      return matchesFilter && matchesQuery;
    });
  }, [bookings, filterMode, playerSearch]);

  const rosterPg = usePagination(filteredBookings, {
    initialPageSize: 15,
    resetKey: `${filterMode}|${playerSearch}`,
  });

  const selected = React.useMemo(
    () => bookings.find((b) => b.seatBookingId === selectedBookingId) ?? null,
    [bookings, selectedBookingId]
  );

  const displayAmount = (inrVal: number, explicitChips?: number) => {
    if (showInr) return `${fmt(inrVal)} INR`;
    return formatChips(
      typeof explicitChips === "number" ? explicitChips : inrToChips(inrVal)
    );
  };

  const effectiveMode = showInr ? inputMode : "TOKENS";
  const parsedAmt = Number.parseInt(roundAmt || "0", 10) || 0;
  const previewInr =
    outcome === "DRAW" ? 0 : effectiveMode === "INR" ? parsedAmt : parsedAmt * 100;
  const previewChips =
    outcome === "DRAW"
      ? 0
      : effectiveMode === "INR"
        ? Math.floor(parsedAmt / 100)
        : parsedAmt;

  const currentChips = selected?.availableTokens ?? 0;
  const isLockedOut = Boolean(selected?.outOfChips || selected?.waitingForChips);
  const lossExceedsBalance =
    outcome === "LOSS" && Boolean(selected) && !isLockedOut && previewChips > currentChips;
  const projectedAfterChips = !selected
    ? 0
    : outcome === "WIN"
      ? currentChips + previewChips
      : outcome === "LOSS"
        ? currentChips - previewChips
        : currentChips;
  const willAutoPause =
    outcome === "LOSS" && !isLockedOut && previewChips > 0 && projectedAfterChips === 0;

  const isRoundValid =
    !isLockedOut &&
    !lossExceedsBalance &&
    (outcome === "DRAW" ||
      (parsedAmt > 0 && (effectiveMode === "TOKENS" || parsedAmt % 100 === 0)));

  const load = React.useCallback(async () => {
    await refetch();
  }, [refetch]);

  const handleToggleBreak = async (p: ActiveSessionBooking) => {
    if (!canVerify || toggleBreakMutation.isPending) return;
    try {
      await toggleBreakMutation.mutateAsync({
        seatBookingId: p.seatBookingId,
        onBreak: Boolean(p.onBreak),
      });
      toast.success(
        p.onBreak
          ? `${p.playerCode} · ${p.playerName} resumed play.`
          : `${p.playerCode} · ${p.playerName} paused on break.`
      );
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Break action failed.");
    }
  };

  const handleRecordRound = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canVerify || !selected || !isRoundValid) return;
    try {
      const result = await recordRoundMutation.mutateAsync({
        seatBookingId: selected.seatBookingId,
        outcome,
        inputMode: effectiveMode,
        amount: outcome === "DRAW" ? 0 : parsedAmt,
        note: roundNote.trim() || undefined,
      });
      if (result.pausedOutOfChips) {
        toast.warning(
          `${selected.playerCode} reached 0 chips — timer paused! Ask player to Add Chips or Leave Seat.`
        );
      } else {
        toast.success(
          showInr
            ? `Saved Round ${result.round?.roundNumber}: ${outcome} ${outcome === "LOSS" ? "-" : "+"}${fmt(previewInr)} INR (${previewChips} chips).`
            : `Saved Round ${result.round?.roundNumber}: ${outcome} ${outcome === "LOSS" ? "-" : "+"}${formatChips(previewChips)}.`
        );
      }
      setRoundNote("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save round.");
    }
  };

  const selectedMeta = selected ? statusMeta(selected) : null;
  const sessionNetInr = selected ? selected.roundsWinInr - selected.roundsLossInr : 0;

  return (
    <div className="mx-auto w-full max-w-[1480px] space-y-4 pb-10">
      <PageHeader
        title="Game Rounds & Player Control"
        description="Select a player on the left to manage rounds, chips, break timer, seat changes, or leaving the table."
        breadcrumbs={[
          { label: "Game Runner (GR)", href: "/gr" },
          { label: "Game Rounds" },
        ]}
        actions={
          <Button
            variant="outline"
            size="sm"
            isLoading={refreshing}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => void load()}
          >
            Sync
          </Button>
        }
      />

      {/* Clean Left-Right Workspace */}
      {isError && (
        <ErrorBanner
          title="Could not load floor players"
          error={error}
          onRetry={() => void load()}
          isRetrying={refreshing}
        />
      )}

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        {/* LEFT COLUMN: Searchable Player Roster */}
        <aside className="xl:sticky xl:top-20 xl:col-span-4">
          <Card className="overflow-hidden border-[#E5E7EB] bg-white shadow-[0_8px_24px_-16px_rgba(15,23,42,0.14)]">
            <CardHeader className="space-y-3 border-b border-[#E5E7EB] bg-[#FDF2F4]/55 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm font-bold text-[#111827]">
                  Players on Floor ({bookings.length})
                </CardTitle>
                {counts.out > 0 && (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">
                    {counts.out} out of chips
                  </span>
                )}
              </div>

              <Input
                value={playerSearch}
                onChange={(e) => setPlayerSearch(e.target.value)}
                leftIcon={<Search className="h-3.5 w-3.5" />}
                placeholder="Search GT-001, name, table..."
              />

              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { id: "ALL", label: `All (${counts.all})` },
                    { id: "PLAYING", label: `Play (${counts.playing})` },
                    { id: "OUT_OF_CHIPS", label: `0 Ch (${counts.out})` },
                    { id: "BREAK", label: `Brk (${counts.brk})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterMode(tab.id)}
                    className={`cursor-pointer rounded-lg border px-1.5 py-1 text-[10px] font-bold transition ${
                      filterMode === tab.id
                        ? "border-[#C9687A] bg-[#C9687A] text-white"
                        : "border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#F0B8C2]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {loading ? (
                <ListSkeleton rows={4} />
              ) : filteredBookings.length === 0 ? (
                <div className="px-4 py-10 text-center text-xs text-[#6B7280]">
                  {bookings.length === 0
                    ? "No checked-in players right now."
                    : "No players match this filter."}
                </div>
              ) : (
                <>
                <ul className="gt-scroll max-h-[calc(100vh-19rem)] divide-y divide-[#E5E7EB]">
                  {rosterPg.pageItems.map((b) => {
                    const active = b.seatBookingId === selectedBookingId;
                    const meta = statusMeta(b);
                    const net = b.roundsWinInr - b.roundsLossInr;
                    return (
                      <li key={b.seatBookingId}>
                        <button
                          type="button"
                          onClick={() => setSelectedBookingId(b.seatBookingId)}
                          className={`w-full cursor-pointer px-3.5 py-3 text-left transition ${
                            active
                              ? "border-l-4 border-l-[#C9687A] bg-[#FDF2F4]/85"
                              : "border-l-4 border-l-transparent bg-white hover:bg-[#F8FAFC]"
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-[#F0B8C2] bg-[#C9687A] text-white">
                              {b.profilePhotoUrl ? (
                                <Image
                                  src={b.profilePhotoUrl}
                                  alt={b.playerName}
                                  width={36}
                                  height={36}
                                  unoptimized
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <span className="grid h-full w-full place-items-center text-[10px] font-bold">
                                  {initials(b.playerName)}
                                </span>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1.5">
                                <div className="flex min-w-0 items-center gap-1.5">
                                  <span className="shrink-0 rounded border border-[#F0B8C2] bg-white px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#A84D5F]">
                                    {b.playerCode}
                                  </span>
                                  <p className="truncate text-xs font-bold text-[#111827]">
                                    {b.playerName}
                                  </p>
                                </div>
                                <span className="shrink-0 font-mono text-[10px] font-semibold text-[#6B7280]">
                                  {b.roundsCount}R
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center justify-between gap-1.5">
                                <span className="truncate text-[10px] text-[#6B7280]">
                                  {b.tableLabel}
                                  {b.chairs?.length ? ` · ${b.chairs.join(", ")}` : ""}
                                </span>
                                <StatusBadge
                                  label={meta.label}
                                  variant={meta.variant}
                                  dot={false}
                                />
                              </div>

                              <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-[#F8FAFC] px-2 py-1 font-mono text-[10px]">
                                <div>
                                  <span className="block text-[9px] text-[#6B7280]">Buy-In</span>
                                  <strong className="text-[#111827]">
                                    {displayAmount(b.totalInvestedInr)}
                                  </strong>
                                </div>
                                <div>
                                  <span className="block text-[9px] text-[#6B7280]">Balance</span>
                                  <strong
                                    className={
                                      b.outOfChips ? "text-red-700" : "text-emerald-800"
                                    }
                                  >
                                    {displayAmount(b.availableBalanceInr, b.availableTokens)}
                                  </strong>
                                </div>
                                <div>
                                  <span className="block text-[9px] text-[#6B7280]">Win/Loss</span>
                                  <strong
                                    className={
                                      net > 0
                                        ? "text-emerald-700"
                                        : net < 0
                                          ? "text-red-700"
                                          : "text-[#4B5563]"
                                    }
                                  >
                                    {net > 0 ? "+" : ""}
                                    {displayAmount(net)}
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

        {/* RIGHT COLUMN: Everything for Selected Player */}
        <section className="space-y-4 xl:col-span-8">
          {!selected ? (
            <Card className="border-dashed border-[#E5E7EB] bg-white">
              <CardContent className="px-6 py-16 text-center text-xs text-[#6B7280]">
                Select a checked-in player on the left to record rounds, pause/resume timer, add chips, or release their seat.
              </CardContent>
            </Card>
          ) : (
            <>
              {/* 1. Selected Player Header + Quick Actions + 4 KPIs */}
              <Card className="border-[#E5E7EB] bg-white shadow-[0_8px_24px_-16px_rgba(15,23,42,0.14)]">
                <CardContent className="space-y-4 p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[#F0B8C2] bg-[#C9687A] text-white">
                        {selected.profilePhotoUrl ? (
                          <Image
                            src={selected.profilePhotoUrl}
                            alt={selected.playerName}
                            width={48}
                            height={48}
                            unoptimized
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="grid h-full w-full place-items-center text-sm font-bold">
                            {initials(selected.playerName)}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md border border-[#F0B8C2] bg-[#FDF2F4] px-2 py-0.5 font-mono text-xs font-extrabold text-[#A84D5F]">
                            {selected.playerCode}
                          </span>
                          <h2 className="truncate text-lg font-bold text-[#111827]">
                            {selected.playerName}
                          </h2>
                          {selectedMeta && (
                            <StatusBadge label={selectedMeta.label} variant={selectedMeta.variant} />
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[#6B7280]">
                          {selected.tableLabel}
                          {selected.chairs?.length ? ` · ${selected.chairs.join(", ")}` : ""}
                          {" · "}
                          {selected.roundsCount} Round{selected.roundsCount === 1 ? "" : "s"}
                          {selected.plannedMinutes && selected.plannedMinutes > 0
                            ? ` · Call Time: ${formatCallTime(selected.plannedMinutes)}${selected.callTimeDone ? " (DONE)" : ""}`
                            : ""}
                          {" · "}
                          <Link
                            href={`/players/${selected.playerId}`}
                            className="font-semibold text-[#A84D5F] hover:underline"
                          >
                            Full Profile →
                          </Link>
                        </p>
                      </div>
                    </div>

                    {canVerify && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          leftIcon={<ArrowLeftRight className="h-3.5 w-3.5 text-[#A84D5F]" />}
                          onClick={() =>
                            setSeatTarget({
                              seatBookingId: selected.seatBookingId,
                              playerCode: selected.playerCode,
                              playerName: selected.playerName,
                              tableId: selected.tableId,
                              tableLabel: selected.tableLabel,
                              chairs: selected.chairs ?? [],
                            })
                          }
                        >
                          Change Seat
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={selected.callTimeDone ? "primary" : "outline"}
                          leftIcon={<Timer className="h-3.5 w-3.5" />}
                          onClick={() =>
                            setExtendTarget({
                              seatBookingId: selected.seatBookingId,
                              playerCode: selected.playerCode,
                              playerName: selected.playerName,
                              plannedMinutes: selected.plannedMinutes ?? null,
                              playSeconds: selected.playSeconds ?? 0,
                              callTimeDone: Boolean(selected.callTimeDone),
                            })
                          }
                        >
                          {selected.callTimeDone ? "Extend Time" : "Call Time"}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={selected.onBreak ? "primary" : "outline"}
                          disabled={Boolean(selected.callTimeDone)}
                          isLoading={toggleBreakMutation.isPending}
                          leftIcon={
                            selected.onBreak ? (
                              <Play className="h-3.5 w-3.5" />
                            ) : (
                              <Pause className="h-3.5 w-3.5" />
                            )
                          }
                          onClick={() => void handleToggleBreak(selected)}
                        >
                          {selected.onBreak ? "Resume" : "Break"}
                        </Button>
                        <Link
                          href={`/gr?bookingId=${selected.seatBookingId}`}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
                        >
                          <PlusCircle className="h-3.5 w-3.5" />
                          Add Chips
                        </Link>
                        <Link
                          href="/gr/returns"
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-semibold text-[#374151] transition hover:border-[#F0B8C2]"
                        >
                          <Wallet className="h-3.5 w-3.5 text-[#A84D5F]" />
                          Off Load
                        </Link>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          leftIcon={<LogOut className="h-3.5 w-3.5 text-red-600" />}
                          onClick={() =>
                            setReleaseTarget({
                              seatBookingId: selected.seatBookingId,
                              playerName: selected.playerName,
                              playerCode: selected.playerCode,
                              tableName: selected.tableLabel,
                              chairs: selected.chairs ?? [],
                              zone: selected.zone,
                            })
                          }
                        >
                          Leave Seat
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* 4 Compact KPI Tiles */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <div className="rounded-xl border border-[#F0B8C2] bg-[#FDF2F4]/60 px-3 py-2.5">
                      <p className="text-[10px] font-bold uppercase text-[#A84D5F]">
                        Session Buy-In
                      </p>
                      <p className="mt-0.5 font-mono text-lg font-extrabold text-[#111827] tabular-nums">
                        {displayAmount(selected.totalInvestedInr)}
                      </p>
                    </div>

                    <div
                      className={`rounded-xl border px-3 py-2.5 ${
                        selected.outOfChips
                          ? "border-red-300 bg-red-50"
                          : "border-emerald-200 bg-emerald-50/70"
                      }`}
                    >
                      <p
                        className={`text-[10px] font-bold uppercase ${
                          selected.outOfChips ? "text-red-800" : "text-emerald-800"
                        }`}
                      >
                        Playable Balance
                      </p>
                      <p
                        className={`mt-0.5 font-mono text-lg font-extrabold tabular-nums ${
                          selected.outOfChips ? "text-red-900" : "text-emerald-950"
                        }`}
                      >
                        {displayAmount(selected.availableBalanceInr, selected.availableTokens)}
                      </p>
                    </div>

                    <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2.5">
                      <p className="text-[10px] font-bold uppercase text-[#6B7280]">
                        Winning Eligible
                      </p>
                      <p className="mt-0.5 font-mono text-lg font-extrabold text-[#A84D5F] tabular-nums">
                        {displayAmount(selected.eligibleProfitOnlyInr)}
                      </p>
                    </div>

                    <div className="rounded-xl border border-[#E5E7EB] bg-white px-3 py-2.5">
                      <p className="text-[10px] font-bold uppercase text-[#6B7280]">
                        Session Win / Loss
                      </p>
                      <p
                        className={`mt-0.5 font-mono text-lg font-extrabold tabular-nums ${
                          sessionNetInr > 0
                            ? "text-emerald-700"
                            : sessionNetInr < 0
                              ? "text-red-700"
                              : "text-[#111827]"
                        }`}
                      >
                        {sessionNetInr > 0 ? "+" : ""}
                        {displayAmount(sessionNetInr)}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* 2a. CALL TIME DONE BANNER */}
              {selected.callTimeDone && (
                <div className="rounded-2xl border-2 border-red-400 bg-gradient-to-br from-red-50 to-orange-50 p-4 shadow-sm sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-red-600 text-white">
                        <Timer className="h-5 w-5" />
                      </span>
                      <div>
                        <h3 className="text-sm font-extrabold text-red-950">
                          {selected.playerCode} · {selected.playerName} — Call Time ({formatCallTime(selected.plannedMinutes)}) Complete · Timer Paused
                        </h3>
                        <p className="mt-1 text-xs text-red-900">
                          Leaderboard has paused this player’s timer. <strong>Extend Call Time</strong> to resume play, or <strong>Quit Player</strong> (system checks chips &amp; off loading clearance first).
                        </p>
                      </div>
                    </div>
                  </div>
                  {canVerify && (
                    <div className="mt-4 flex flex-wrap gap-2.5">
                      <Button
                        type="button"
                        variant="primary"
                        leftIcon={<Timer className="h-4 w-4" />}
                        onClick={() =>
                          setExtendTarget({
                            seatBookingId: selected.seatBookingId,
                            playerCode: selected.playerCode,
                            playerName: selected.playerName,
                            plannedMinutes: selected.plannedMinutes ?? null,
                            playSeconds: selected.playSeconds ?? 0,
                            callTimeDone: true,
                          })
                        }
                      >
                        Extend Timer
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        leftIcon={<LogOut className="h-4 w-4 text-red-600" />}
                        onClick={() =>
                          setReleaseTarget({
                            seatBookingId: selected.seatBookingId,
                            playerName: selected.playerName,
                            playerCode: selected.playerCode,
                            tableName: selected.tableLabel,
                            chairs: selected.chairs ?? [],
                            zone: selected.zone,
                          })
                        }
                      >
                        Quit Player (Check Chips)
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* 2. OUT OF CHIPS DECISION BANNER */}
              {selected.outOfChips && (
                <div className="rounded-2xl border-2 border-red-300 bg-gradient-to-br from-red-50 to-amber-50 p-4 shadow-sm sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-red-600 text-white">
                        <AlertTriangle className="h-5 w-5" />
                      </span>
                      <div>
                        <h3 className="text-sm font-extrabold text-red-950">
                          {selected.playerCode} · {selected.playerName} has 0 chips left — Timer Paused
                        </h3>
                        <p className="mt-1 text-xs text-red-900">
                          Ask the player: <strong>do they want to continue playing</strong> (give money &amp; add chips) or <strong>leave the seat</strong>? Recording more rounds is locked until new chips are handed over.
                        </p>
                      </div>
                    </div>
                  </div>

                  {(selected.pendingHandoverCount ?? 0) > 0 && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
                      <span>
                        <strong>{selected.pendingHandoverCount}</strong> re-buy issue (
                        {formatChips(selected.pendingHandoverTokens ?? 0)}) ready from Cashier! Handing chips automatically resumes the timer.
                      </span>
                      <Link
                        href="/gr/handover"
                        className="inline-flex items-center gap-1 font-bold text-blue-800 hover:underline"
                      >
                        Open Handover Queue <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  )}

                  {(selected.pendingRebuyCount ?? 0) > 0 && (selected.pendingHandoverCount ?? 0) === 0 && (
                    <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <strong>{selected.pendingRebuyCount}</strong> re-buy chip request (
                      {formatChips(selected.pendingRebuyTokens ?? 0)}) is currently waiting at Cashier.
                    </p>
                  )}

                  {canVerify && (
                    <div className="mt-4 flex flex-wrap gap-2.5">
                      <Link
                        href={`/gr?bookingId=${selected.seatBookingId}`}
                        className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700"
                      >
                        <PlusCircle className="h-4 w-4" />
                        Continue Playing · Add Chips (Re-Buy)
                      </Link>
                      <Button
                        type="button"
                        variant="outline"
                        leftIcon={<LogOut className="h-4 w-4 text-red-600" />}
                        onClick={() =>
                          setReleaseTarget({
                            seatBookingId: selected.seatBookingId,
                            playerName: selected.playerName,
                            playerCode: selected.playerCode,
                            tableName: selected.tableLabel,
                            chairs: selected.chairs ?? [],
                            zone: selected.zone,
                          })
                        }
                      >
                        Leave Seat (Release)
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* 2b. WAITING FOR FIRST CHIPS */}
              {selected.waitingForChips && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/80 p-4 text-xs text-blue-950">
                  <div className="flex items-start gap-2.5">
                    <Coins className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
                    <div>
                      <p className="font-bold">Waiting for first buy-in chips</p>
                      <p className="mt-0.5 text-blue-900">
                        Submit a chip request and hand physical coins to start play timer &amp; record rounds.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/gr?bookingId=${selected.seatBookingId}`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#C9687A] px-3.5 text-xs font-bold text-white hover:bg-[#A84D5F]"
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      New Chip Request
                    </Link>
                    {(selected.pendingHandoverCount ?? 0) > 0 && (
                      <Link
                        href="/gr/handover"
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-blue-300 bg-white px-3.5 text-xs font-bold text-blue-800 hover:bg-blue-100"
                      >
                        Handover Queue →
                      </Link>
                    )}
                  </div>
                </div>
              )}

              {/* 3. RECORD ROUND RESULT */}
              <Card className="border-[#E5E7EB] bg-white">
                <CardHeader className="border-b border-[#E5E7EB] py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-sm text-[#111827]">
                        <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                        Record Round #{selected.roundsCount + 1} · {selected.playerCode}
                      </CardTitle>
                      <CardDescription className="text-xs text-[#4B5563]">
                        Session wins +{displayAmount(selected.roundsWinInr)} · losses −{displayAmount(selected.roundsLossInr)}. Cannot lose more than remaining balance.
                      </CardDescription>
                    </div>
                    {!isLockedOut && (
                      <span className="rounded-full bg-[#F8FAFC] px-2.5 py-1 font-mono text-[11px] font-bold text-[#374151]">
                        Max Loss: {formatChips(currentChips)}
                      </span>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="p-4">
                  <form onSubmit={handleRecordRound} className="space-y-3.5">
                    <div className="grid grid-cols-3 gap-2">
                      {(["WIN", "LOSS", "DRAW"] as const).map((o) => (
                        <button
                          key={o}
                          type="button"
                          disabled={isLockedOut}
                          onClick={() => setOutcome(o)}
                          className={`cursor-pointer rounded-xl border py-2.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                            outcome === o
                              ? o === "WIN"
                                ? "border-emerald-600 bg-emerald-600 text-white"
                                : o === "LOSS"
                                  ? "border-red-600 bg-red-600 text-white"
                                  : "border-[#374151] bg-[#374151] text-white"
                              : "border-[#E5E7EB] bg-[#F8FAFC] text-[#374151]"
                          }`}
                        >
                          {o === "WIN" ? "WIN (+)" : o === "LOSS" ? "LOSS (−)" : "DRAW (0)"}
                        </button>
                      ))}
                    </div>

                    {outcome !== "DRAW" && (
                      <div className="space-y-2">
                        {showInr ? (
                          <div className="grid grid-cols-[120px_1fr] gap-2">
                            <select
                              value={inputMode}
                              disabled={isLockedOut}
                              onChange={(e) => setInputMode(e.target.value as "INR" | "TOKENS")}
                              className="h-10 rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs font-semibold outline-none focus:border-[#C9687A] disabled:opacity-50"
                            >
                              <option value="TOKENS">Chips</option>
                              <option value="INR">INR (÷100)</option>
                            </select>
                            <input
                              type="number"
                              min={1}
                              disabled={isLockedOut}
                              value={roundAmt}
                              onChange={(e) => setRoundAmt(e.target.value)}
                              placeholder={inputMode === "INR" ? "e.g. 2000" : "e.g. 50"}
                              className="h-10 rounded-xl border border-[#E5E7EB] px-3 font-mono text-sm font-bold outline-none focus:border-[#C9687A] disabled:opacity-50"
                            />
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="inline-flex h-10 shrink-0 items-center rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-xs font-bold text-[#111827]">
                              Chips
                            </span>
                            <input
                              type="number"
                              min={1}
                              disabled={isLockedOut}
                              value={roundAmt}
                              onChange={(e) => setRoundAmt(e.target.value)}
                              placeholder="e.g. 50"
                              className="h-10 w-full rounded-xl border border-[#E5E7EB] px-3 font-mono text-sm font-bold outline-none focus:border-[#C9687A] disabled:opacity-50"
                            />
                          </div>
                        )}

                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_CHIPS.map((c) => {
                            const val = effectiveMode === "INR" ? c * 100 : c;
                            return (
                              <button
                                key={c}
                                type="button"
                                disabled={isLockedOut || (outcome === "LOSS" && c > currentChips)}
                                onClick={() => setRoundAmt(String(val))}
                                className="cursor-pointer rounded-full border border-[#E5E7EB] bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-[#374151] transition hover:border-[#C9687A] disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                {formatChips(c)}
                              </button>
                            );
                          })}
                          {outcome === "LOSS" && currentChips > 0 && !isLockedOut && (
                            <button
                              type="button"
                              onClick={() =>
                                setRoundAmt(
                                  String(
                                    effectiveMode === "INR" ? currentChips * 100 : currentChips
                                  )
                                )
                              }
                              className="cursor-pointer rounded-full border border-red-300 bg-red-50 px-2.5 py-1 font-mono text-[11px] font-bold text-red-800 hover:bg-red-100"
                            >
                              All-In ({formatChips(currentChips)})
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Before -> After Live Preview */}
                    <div
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                        lossExceedsBalance
                          ? "border-red-400 bg-red-100 text-red-950"
                          : willAutoPause
                            ? "border-amber-300 bg-amber-50 text-amber-950"
                            : outcome === "WIN"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                              : outcome === "LOSS"
                                ? "border-red-200 bg-red-50 text-red-950"
                                : "border-[#E5E7EB] bg-[#F8FAFC] text-[#374151]"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 font-bold">
                        {outcome === "WIN" ? (
                          <TrendingUp className="h-4 w-4 text-emerald-700" />
                        ) : outcome === "LOSS" ? (
                          <TrendingDown className="h-4 w-4 text-red-700" />
                        ) : null}
                        {lossExceedsBalance
                          ? `Exceeds balance! Max loss is ${formatChips(currentChips)}`
                          : willAutoPause
                            ? "Hits 0 chips — timer will AUTO-PAUSE!"
                            : "Balance After Round"}
                      </span>
                      <span className="font-mono font-extrabold">
                        {isLockedOut
                          ? "Locked (0 chips)"
                          : `${formatChips(currentChips)} → ${formatChips(Math.max(0, projectedAfterChips))}`}
                        {showInr && outcome !== "DRAW" && !isLockedOut
                          ? ` (${outcome === "LOSS" ? "-" : "+"}${fmt(previewInr)} INR)`
                          : ""}
                      </span>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        value={roundNote}
                        disabled={isLockedOut}
                        onChange={(e) => setRoundNote(e.target.value)}
                        maxLength={280}
                        placeholder="Round note (optional)"
                        className="h-10 flex-1 rounded-xl border border-[#E5E7EB] px-3 text-xs outline-none focus:border-[#C9687A] disabled:opacity-50"
                      />
                      <Button
                        type="submit"
                        variant="primary"
                        isLoading={savingRound}
                        disabled={!canVerify || !isRoundValid || savingRound}
                      >
                        Save Round #{selected.roundsCount + 1}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>

              {/* 4. Selected Player Statement & History */}
              <PlayerFinancialStatementView
                mode="player"
                playerId={selected.playerId}
                compact
              />
            </>
          )}
        </section>
      </div>

      <ChangeSeatModal
        target={seatTarget}
        onClose={() => setSeatTarget(null)}
        onChanged={load}
      />

      <ExtendCallTimeModal
        target={extendTarget}
        onClose={() => setExtendTarget(null)}
        onExtended={load}
      />

      <ReleaseSeatModal
        target={releaseTarget}
        onClose={() => setReleaseTarget(null)}
        onReleased={async () => {
          if (releaseTarget?.seatBookingId === selectedBookingId) {
            setSelectedBookingId("");
          }
          await load();
        }}
      />
    </div>
  );
}

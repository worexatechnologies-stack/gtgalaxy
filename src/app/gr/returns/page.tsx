"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  Armchair,
  Banknote,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Coins,
  LogOut,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Users,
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
  Input,
  PageHeader,
  StatusBadge,
} from "@/components/ui";
import { CLUB_COINS, PokerChipIcon } from "@/features/tokens/ChipTokenVisual";
import {
  formatIstDateTime,
  formatIstLiveClock,
} from "@/features/gr/chipRequestTypes";
import {
  CoinBreakdownPills,
  RETURN_STATUS_META,
  SectionNavPills,
  formatRupees,
  formatTableHeading,
  useCustodyData,
  type CustodyActiveSession,
} from "@/features/gr/ChipCustodyShared";
import { ReleaseSeatModal, type ReleaseSeatTarget } from "@/features/gr/ReleaseSeatModal";
import { useAuthStore } from "@/store";

type PlayerFilter = "ALL" | "WITH_COINS" | "PENDING_RETURN";

function emptyCounts(): Record<number, number> {
  return { 50: 0, 100: 0, 500: 0, 1000: 0, 5000: 0, 25000: 0 };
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

function sessionStatusBadge(s: CustodyActiveSession): {
  label: string;
  variant: "success" | "warning" | "info" | "neutral";
} {
  if (s.pendingReturnCount > 0) {
    return {
      label: `Return Pending (${s.pendingReturnCount})`,
      variant: "warning",
    };
  }
  if (s.expectedRemainingInr > 0) {
    return {
      label: `${formatRupees(s.expectedRemainingInr)} Left`,
      variant: "success",
    };
  }
  if (s.pendingReceiptCount > 0 && s.confirmedReceivedInr === 0) {
    return { label: "In Handover Queue", variant: "info" };
  }
  if (s.awaitingIssueCount > 0 || s.pendingRequestCount > 0) {
    return { label: "Request In Progress", variant: "warning" };
  }
  if (s.issuedTotalInr > 0 && s.expectedRemainingInr === 0) {
    return { label: "All Returned", variant: "info" };
  }
  return { label: "No Coins Yet", variant: "neutral" };
}

function formatBreakdown(counts: Record<number, number>): string {
  return CLUB_COINS.filter((c) => (counts[c.denomination] ?? 0) > 0)
    .map((c) => `${c.denomination}×${counts[c.denomination]}`)
    .join(" · ");
}

const PLAYERS_PER_PAGE = 15; // 5 rows x 3 columns on desktop

export default function GrReturnsPage() {
  const user = useAuthStore((s) => s.user);
  const isGr = user?.role === "GAME_RUNNER" || user?.role === "SUPER_ADMIN";
  const custody = useCustodyData();
  const [selectedBookingId, setSelectedBookingId] = React.useState("");
  const [playerSearch, setPlayerSearch] = React.useState("");
  const [playerFilter, setPlayerFilter] = React.useState<PlayerFilter>("ALL");
  const [playerPage, setPlayerPage] = React.useState(1);
  const [counts, setCounts] = React.useState<Record<number, number>>(emptyCounts);
  const [settlementChoice, setSettlementChoice] = React.useState<
    "KEEP_BALANCE" | "CASH_PAYOUT"
  >("KEEP_BALANCE");
  const [note, setNote] = React.useState("");
  const [liveClock, setLiveClock] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [releaseTarget, setReleaseTarget] = React.useState<ReleaseSeatTarget | null>(null);
  const [lastReturnTarget, setLastReturnTarget] = React.useState<ReleaseSeatTarget | null>(null);
  const [cancellingReturnId, setCancellingReturnId] = React.useState("");

  React.useEffect(() => {
    if (!isGr) return;
    const tick = () => setLiveClock(formatIstLiveClock(Date.now()));
    const init = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(init);
      window.clearInterval(interval);
    };
  }, [isGr]);

  const sortedSessions = React.useMemo(() => {
    return [...custody.activeSessions].sort((a, b) => {
      const rank = (s: CustodyActiveSession) => {
        if (s.expectedRemainingInr > 0) return 0;
        if (s.pendingReturnCount > 0) return 1;
        if (s.pendingReceiptCount > 0) return 2;
        if (s.awaitingIssueCount > 0 || s.pendingRequestCount > 0) return 3;
        return 4;
      };
      const diff = rank(a) - rank(b);
      if (diff !== 0) return diff;
      if (b.expectedRemainingInr !== a.expectedRemainingInr) {
        return b.expectedRemainingInr - a.expectedRemainingInr;
      }
      return a.playerName.localeCompare(b.playerName);
    });
  }, [custody.activeSessions]);

  const countsSummary = React.useMemo(() => {
    let withCoins = 0;
    let pendingReturn = 0;
    let waitingHandover = 0;
    for (const s of custody.activeSessions) {
      if (s.expectedRemainingInr > 0) withCoins += 1;
      if (s.pendingReturnCount > 0) pendingReturn += 1;
      if (s.pendingReceiptCount > 0) waitingHandover += 1;
    }
    return {
      total: custody.activeSessions.length,
      withCoins,
      pendingReturn,
      waitingHandover,
    };
  }, [custody.activeSessions]);

  const filteredSessions = React.useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    return sortedSessions.filter((s) => {
      const matchesFilter =
        playerFilter === "ALL" ||
        (playerFilter === "WITH_COINS"
          ? s.expectedRemainingInr > 0
          : s.pendingReturnCount > 0);
      const matchesSearch =
        !q ||
        s.playerName.toLowerCase().includes(q) ||
        s.playerCode.toLowerCase().includes(q) ||
        s.tableName.toLowerCase().includes(q) ||
        s.zone.toLowerCase().includes(q) ||
        s.chairs.some((c) => c.toLowerCase().includes(q));
      return matchesFilter && matchesSearch;
    });
  }, [sortedSessions, playerFilter, playerSearch]);

  const totalPlayerPages = Math.max(
    1,
    Math.ceil(filteredSessions.length / PLAYERS_PER_PAGE)
  );
  const safePlayerPage = Math.min(playerPage, totalPlayerPages);
  const pageStartIndex = (safePlayerPage - 1) * PLAYERS_PER_PAGE;
  const paginatedSessions = React.useMemo(
    () =>
      filteredSessions.slice(
        pageStartIndex,
        pageStartIndex + PLAYERS_PER_PAGE
      ),
    [filteredSessions, pageStartIndex]
  );

  React.useEffect(() => {
    setPlayerPage(1);
  }, [playerSearch, playerFilter]);

  const selectedSession = React.useMemo(
    () =>
      custody.activeSessions.find((s) => s.seatBookingId === selectedBookingId) ??
      null,
    [custody.activeSessions, selectedBookingId]
  );

  const selectedRemainingBreakdown = React.useMemo(() => {
    if (!selectedSession) return [];
    const source = selectedSession.remainingByDenom ?? selectedSession.issuedByDenom;
    return CLUB_COINS.map((c) => ({
      coin: c,
      qty: Number(source?.[String(c.denomination)] ?? 0),
    })).filter((row) => row.qty > 0);
  }, [selectedSession]);

  const totalInr = React.useMemo(
    () =>
      CLUB_COINS.reduce(
        (sum, c) => sum + (counts[c.denomination] ?? 0) * c.denomination,
        0
      ),
    [counts]
  );

  const totalCoinCount = React.useMemo(
    () =>
      CLUB_COINS.reduce((sum, c) => sum + (counts[c.denomination] ?? 0), 0),
    [counts]
  );

  const breakdownLabel = React.useMemo(() => formatBreakdown(counts), [counts]);
  const isOverExpected = Boolean(
    selectedSession && totalInr > selectedSession.expectedRemainingInr
  );
  const overByAmount =
    selectedSession && totalInr > selectedSession.expectedRemainingInr
      ? totalInr - selectedSession.expectedRemainingInr
      : 0;
  const needsOverReturnNote = isOverExpected && note.trim().length < 5;

  const fillRemainingCoins = () => {
    if (!selectedSession) return;
    const source = selectedSession.remainingByDenom ?? selectedSession.issuedByDenom;
    const next = emptyCounts();
    for (const c of CLUB_COINS) {
      next[c.denomination] = Number(source?.[String(c.denomination)] ?? 0);
    }
    setCounts(next);
  };

  const handleCancelReturn = async (retId: string, returnCode: string) => {
    if (!isGr) return;
    setCancellingReturnId(retId);
    try {
      const res = await fetch(`/api/chip-custody/returns/${retId}/cancel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason: "Cancelled by GR before Cashier count" }),
      });
      const result = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        throw new Error(result.message || result.error || "Cancel failed.");
      }
      toast.info(`Cancelled pending return ${returnCode}.`);
      await custody.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Cancel failed.");
    } finally {
      setCancellingReturnId("");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isGr || !selectedBookingId || totalInr <= 0) return;
    const items = CLUB_COINS.map((c) => ({
      denomination: c.denomination,
      quantity: counts[c.denomination] ?? 0,
    })).filter((i) => i.quantity > 0);

    setSubmitting(true);
    try {
      const res = await fetch("/api/chip-custody/returns", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          seatBookingId: selectedBookingId,
          items,
          settlementChoice,
          note: note.trim() || undefined,
        }),
      });
      const result = (await res.json().catch(() => ({}))) as {
        returnCode?: string;
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        throw new Error(
          result.message || result.error || "Could not submit leftover return."
        );
      }
      toast.success(
        `Leftover return ${result.returnCode} sent to Cashier (${
          settlementChoice === "KEEP_BALANCE" ? "Keep in Balance" : "Cash Payout"
        }).`
      );
      if (selectedSession) {
        setLastReturnTarget({
          seatBookingId: selectedSession.seatBookingId,
          playerName: selectedSession.playerName,
          playerCode: selectedSession.playerCode,
          tableName: selectedSession.tableName,
          chairs: selectedSession.chairs,
          zone: selectedSession.zone,
        });
      }
      setCounts(emptyCounts());
      setNote("");
      await custody.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Return submit failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
      <PageHeader
        title="GR Leftover Coin Returns"
        description="See every checked-in player on the floor, pick who is returning coins, enter remaining physical coins by color, and choose Keep in Balance or Cash Payout for Cashier to verify."
        breadcrumbs={[
          { label: "Game Runner (GR)", href: "/gr" },
          { label: "Leftover Return" },
        ]}
        actions={
          <Button
            variant="outline"
            size="sm"
            isLoading={refreshing}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => {
              setRefreshing(true);
              void custody.reload().finally(() => setRefreshing(false));
            }}
          >
            Sync Returns
          </Button>
        }
      />

      <SectionNavPills
        items={[
          { href: "/gr", label: "New Chip Request" },
          {
            href: "/gr/handover",
            label: "Handover Queue",
            count: custody.summary.pendingGrHandovers ?? 0,
          },
          {
            href: "/gr/returns",
            label: "Leftover Return",
            count: custody.summary.pendingReturns ?? 0,
          },
          { href: "/gr/history", label: "Request History" },
        ]}
      />

      {/* Floor Overview Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
              Checked-In Players
            </p>
            <Users className="h-4 w-4 text-[#A84D5F]" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827] tabular-nums">
            {countsSummary.total}
          </p>
          <p className="text-[11px] text-[#4B5563]">Currently seated on floor</p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/65 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-900">
              Players With Coins
            </p>
            <Coins className="h-4 w-4 text-emerald-700" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-950 tabular-nums">
            {countsSummary.withCoins}
          </p>
          <p className="text-[11px] text-emerald-800">Issued &amp; not returned yet</p>
        </div>

        <div className="rounded-2xl border border-blue-200 bg-blue-50/65 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-900">
              In Handover Queue
            </p>
            <Clock3 className="h-4 w-4 text-blue-700" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-blue-950 tabular-nums">
            {countsSummary.waitingHandover}
          </p>
          <p className="text-[11px] text-blue-800">Awaiting GR handover</p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-900">
              Returns Pending
            </p>
            <RotateCcw className="h-4 w-4 text-amber-700" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-amber-950 tabular-nums">
            {countsSummary.pendingReturn}
          </p>
          <p className="text-[11px] text-amber-800">Waiting Cashier count</p>
        </div>
      </div>

      {isGr && (
        <Card className="border-[#F0B8C2] bg-white">
          <CardHeader className="border-b border-[#E5E7EB] bg-[#FDF2F4]/55 py-3.5">
            <CardTitle className="flex items-center gap-2 text-base text-[#111827]">
              <RotateCcw className="h-4.5 w-4.5 text-[#A84D5F]" />
              Submit Leftover Coins to Cashier
            </CardTitle>
            <CardDescription className="text-xs text-[#4B5563]">
              Step 1: Pick the player returning coins. Step 2: Enter physical coins left by color. Step 3: Select Balance or Cash and submit.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Step 1: Visual Searchable Player Cards */}
              <div className="space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <label className="text-xs font-bold uppercase tracking-wide text-[#A84D5F]">
                    1. Select Checked-In Player ({filteredSessions.length})
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: "ALL", label: `All Players (${countsSummary.total})` },
                        {
                          id: "WITH_COINS",
                          label: `With Coins (${countsSummary.withCoins})`,
                        },
                        {
                          id: "PENDING_RETURN",
                          label: `Pending Return (${countsSummary.pendingReturn})`,
                        },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setPlayerFilter(tab.id)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                          playerFilter === tab.id
                            ? "border-[#C9687A] bg-[#C9687A] text-white"
                            : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563] hover:border-[#C9687A]"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <Input
                  value={playerSearch}
                  onChange={(e) => setPlayerSearch(e.target.value)}
                  leftIcon={<Search className="h-4 w-4" />}
                  placeholder="Search player name, PK-XXXX ID, table, or seat..."
                />

                {filteredSessions.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] px-4 py-6 text-center text-xs text-[#6B7280]">
                    {custody.activeSessions.length === 0
                      ? "No players are checked in on the floor right now."
                      : playerFilter === "WITH_COINS"
                        ? "No checked-in player currently has issued coins left to return. Switch to All Players to see everyone seated."
                        : "No players match your search or filter."}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {paginatedSessions.map((session) => {
                      const active = session.seatBookingId === selectedBookingId;
                      const badge = sessionStatusBadge(session);
                      return (
                        <button
                          key={session.seatBookingId}
                          type="button"
                          onClick={() => {
                            setSelectedBookingId(session.seatBookingId);
                            setCounts(emptyCounts());
                          }}
                          className={`flex flex-col gap-2.5 rounded-xl border p-3 text-left transition cursor-pointer ${
                            active
                              ? "border-[#C9687A] bg-[#FDF2F4] ring-2 ring-[#C9687A]/25"
                              : session.expectedRemainingInr > 0
                                ? "border-emerald-200 bg-white hover:border-[#C9687A]"
                                : "border-[#E5E7EB] bg-white hover:border-[#F0B8C2] hover:bg-[#FDF2F4]/35"
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-[#F0B8C2] bg-[#C9687A] text-white">
                              {session.profilePhotoUrl ? (
                                <Image
                                  src={session.profilePhotoUrl}
                                  alt={session.playerName}
                                  width={40}
                                  height={40}
                                  unoptimized
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <span className="grid h-full w-full place-items-center text-xs font-bold">
                                  {initials(session.playerName)}
                                </span>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <p className="truncate text-xs font-bold text-[#111827]">
                                  {session.playerName}
                                </p>
                                <StatusBadge
                                  label={badge.label}
                                  variant={badge.variant}
                                  size="sm"
                                  className="shrink-0 text-[10px]"
                                />
                              </div>
                              <p className="font-mono text-[10px] font-semibold text-[#A84D5F]">
                                {session.playerCode} · {session.tableName}
                              </p>
                              <p className="inline-flex items-center gap-1 truncate text-[10px] text-[#4B5563]">
                                <Armchair className="h-3 w-3 shrink-0" />
                                Seat {session.chairs.join(", ") || "—"} · {session.zone}
                              </p>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-[#E5E7EB]/80 bg-[#F8FAFC] px-2.5 py-1.5 text-[10px]">
                            <div>
                              <p className="text-[#6B7280]">Issued</p>
                              <p className="font-mono font-bold text-[#111827]">
                                {formatRupees(session.issuedTotalInr)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[#6B7280]">Returned</p>
                              <p className="font-mono font-bold text-[#4B5563]">
                                {formatRupees(session.priorReturnedInr)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[#A84D5F]">Left</p>
                              <p className="font-mono font-extrabold text-[#A84D5F]">
                                {formatRupees(session.expectedRemainingInr)}
                              </p>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                    </div>

                    {totalPlayerPages > 1 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5 text-xs">
                        <p className="text-[#4B5563] tabular-nums">
                          Showing{" "}
                          <strong className="text-[#111827]">
                            {pageStartIndex + 1}–
                            {Math.min(
                              pageStartIndex + PLAYERS_PER_PAGE,
                              filteredSessions.length
                            )}
                          </strong>{" "}
                          of{" "}
                          <strong className="text-[#111827]">
                            {filteredSessions.length}
                          </strong>{" "}
                          players · 5 rows/page
                        </p>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={safePlayerPage <= 1}
                            onClick={() =>
                              setPlayerPage((p) => Math.max(1, p - 1))
                            }
                            aria-label="Previous page"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-semibold text-[#374151] transition hover:border-[#C9687A] hover:text-[#A84D5F] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                            Prev
                          </button>
                          <div className="flex items-center gap-1">
                            {Array.from(
                              { length: totalPlayerPages },
                              (_, idx) => idx + 1
                            ).map((pageNum) => (
                              <button
                                key={pageNum}
                                type="button"
                                onClick={() => setPlayerPage(pageNum)}
                                aria-label={`Page ${pageNum}`}
                                aria-current={
                                  pageNum === safePlayerPage ? "page" : undefined
                                }
                                className={`grid h-8 min-w-8 place-items-center rounded-lg border px-2 font-mono text-xs font-bold tabular-nums transition cursor-pointer ${
                                  pageNum === safePlayerPage
                                    ? "border-[#C9687A] bg-[#C9687A] text-white"
                                    : "border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#C9687A] hover:text-[#A84D5F]"
                                }`}
                              >
                                {pageNum}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            disabled={safePlayerPage >= totalPlayerPages}
                            onClick={() =>
                              setPlayerPage((p) =>
                                Math.min(totalPlayerPages, p + 1)
                              )
                            }
                            aria-label="Next page"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-semibold text-[#374151] transition hover:border-[#C9687A] hover:text-[#A84D5F] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                          >
                            Next
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Selected Player Details & Issued Coin Reference */}
                {selectedSession && (
                  <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-emerald-950">
                        <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                        <span className="font-bold">{selectedSession.playerName}</span>
                        <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#A84D5F]">
                          {selectedSession.playerCode}
                        </span>
                        <span className="text-[11px] text-emerald-900">
                          {formatTableHeading(
                            selectedSession.zone,
                            selectedSession.tableName
                          )}{" "}
                          · Seat {selectedSession.chairs.join(", ") || "—"}
                        </span>
                        {typeof selectedSession.playerBalanceInr === "number" && (
                          <span className="rounded-full border border-emerald-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
                            Club Balance: {formatRupees(selectedSession.playerBalanceInr)}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/players/${selectedSession.playerId}`}
                          className="text-[11px] font-bold text-[#A84D5F] hover:underline"
                        >
                          View Full History →
                        </Link>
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
                          Release Seat (Quit)
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-lg border border-emerald-200/70 bg-white p-2.5 sm:grid-cols-4">
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-[#6B7280]">
                          Issued
                        </p>
                        <p className="font-mono font-bold text-[#111827]">
                          {formatRupees(selectedSession.issuedTotalInr)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-[#6B7280]">
                          Handed to Member
                        </p>
                        <p className="font-mono font-bold text-emerald-800">
                          {formatRupees(selectedSession.confirmedReceivedInr)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-[#6B7280]">
                          Prior Returned
                        </p>
                        <p className="font-mono font-bold text-[#4B5563]">
                          −{formatRupees(selectedSession.priorReturnedInr)}
                        </p>
                        {(selectedSession.pendingReturnInr ?? 0) > 0 && (
                          <p className="mt-0.5 font-mono text-[10px] font-semibold text-amber-800">
                            Pending: −{formatRupees(selectedSession.pendingReturnInr ?? 0)}
                          </p>
                        )}
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-[#A84D5F]">
                          Expected Left
                        </p>
                        <p className="font-mono font-extrabold text-[#A84D5F]">
                          {formatRupees(selectedSession.expectedRemainingInr)}
                        </p>
                      </div>
                    </div>

                    {selectedRemainingBreakdown.length > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-bold uppercase text-emerald-900">
                            Remaining Coins:
                          </span>
                          {selectedRemainingBreakdown.map(({ coin, qty }) => (
                            <span
                              key={coin.denomination}
                              className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-[#111827]"
                            >
                              <PokerChipIcon
                                tone={coin.tone}
                                label=""
                                size="sm"
                                className="h-3.5 w-3.5"
                              />
                              {coin.denomination}×{qty}
                            </span>
                          ))}
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={fillRemainingCoins}
                        >
                          Fill Remaining ({formatRupees(selectedSession.expectedRemainingInr)})
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Step 2: Enter Leftover Coins */}
              <div className="space-y-3 border-t border-[#E5E7EB] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-[#A84D5F]">
                    2. Enter Remaining Physical Coins
                  </span>
                  <button
                    type="button"
                    onClick={() => setCounts(emptyCounts())}
                    className="text-[11px] font-semibold text-[#6B7280] hover:text-[#A84D5F] cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {CLUB_COINS.map((coin) => {
                    const qty = counts[coin.denomination] ?? 0;
                    return (
                      <div
                        key={coin.denomination}
                        className={`flex items-center gap-2.5 rounded-xl border p-2.5 transition ${
                          qty > 0
                            ? "border-[#C9687A] bg-[#FDF2F4]/55"
                            : "border-[#E5E7EB] bg-[#F8FAFC]"
                        }`}
                      >
                        <PokerChipIcon
                          tone={coin.tone}
                          label={coin.faceLabel}
                          size="sm"
                          big={coin.isBigCoin}
                        />
                        <div className="min-w-0 flex-1 text-xs">
                          <p className="font-bold text-[#111827]">
                            {coin.colorName} {coin.priceLabel}
                          </p>
                          <p className="font-mono text-[10px] text-[#A84D5F]">
                            = {formatRupees(qty * coin.denomination)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Decrease ${coin.colorName}`}
                            onClick={() =>
                              setCounts((p) => ({
                                ...p,
                                [coin.denomination]: Math.max(0, qty - 1),
                              }))
                            }
                            className="grid h-8 w-8 place-items-center rounded-lg border border-[#E5E7EB] bg-white cursor-pointer"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="text"
                            inputMode="numeric"
                            aria-label={`${coin.colorName} quantity`}
                            value={qty === 0 ? "" : String(qty)}
                            placeholder="0"
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => {
                              const digits = e.target.value.replace(/\D/g, "");
                              setCounts((p) => ({
                                ...p,
                                [coin.denomination]: digits
                                  ? Math.min(100_000, Number.parseInt(digits, 10))
                                  : 0,
                              }));
                            }}
                            className="h-8 w-14 rounded-lg border border-[#E5E7EB] bg-white text-center font-mono text-xs font-bold outline-none focus:border-[#C9687A]"
                          />
                          <button
                            type="button"
                            aria-label={`Increase ${coin.colorName}`}
                            onClick={() =>
                              setCounts((p) => ({
                                ...p,
                                [coin.denomination]: qty + 1,
                              }))
                            }
                            className="grid h-8 w-8 place-items-center rounded-lg border border-[#E5E7EB] bg-white cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Step 3: Player Preference */}
              <div className="space-y-2 rounded-xl border border-[#F0B8C2] bg-[#FDF2F4]/45 p-3.5">
                <p className="text-xs font-bold uppercase tracking-wide text-[#A84D5F]">
                  3. Player Preference for Leftover Coins
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setSettlementChoice("KEEP_BALANCE")}
                    className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition cursor-pointer ${
                      settlementChoice === "KEEP_BALANCE"
                        ? "border-[#C9687A] bg-[#C9687A] text-white"
                        : "border-[#E5E7EB] bg-white text-[#111827] hover:border-[#C9687A]"
                    }`}
                  >
                    <Wallet className="h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-bold">Keep in Club Balance</p>
                      <p className="text-[10px] opacity-85">
                        Credited automatically once Cashier counts exact coins
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettlementChoice("CASH_PAYOUT")}
                    className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition cursor-pointer ${
                      settlementChoice === "CASH_PAYOUT"
                        ? "border-[#C9687A] bg-[#C9687A] text-white"
                        : "border-[#E5E7EB] bg-white text-[#111827] hover:border-[#C9687A]"
                    }`}
                  >
                    <Banknote className="h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-bold">Give in Cash</p>
                      <p className="text-[10px] opacity-85">
                        Processed by Cashier when legal cash redemption is enabled
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Over-Return Guard Warning */}
              {isOverExpected && selectedSession && (
                <div className="flex items-start gap-2.5 rounded-xl border-2 border-red-300 bg-red-50 px-3.5 py-3 text-xs text-red-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <div>
                    <p className="font-bold">
                      Over expected return by {formatRupees(overByAmount)}!
                    </p>
                    <p className="mt-0.5 text-[11px] text-red-800">
                      Expected remaining for {selectedSession.playerName} is{" "}
                      <strong>{formatRupees(selectedSession.expectedRemainingInr)}</strong>
                      {(selectedSession.pendingReturnInr ?? 0) > 0
                        ? ` (${formatRupees(selectedSession.pendingReturnInr ?? 0)} already pending Cashier count)`
                        : ""}
                      , but you entered{" "}
                      <strong>{formatRupees(totalInr)}</strong>. Lower the coins, or enter a remark (min 5 chars) below explaining table winnings from another player.
                    </p>
                  </div>
                </div>
              )}

              {/* Submit Row with Auto Date & Time + Live Breakdown */}
              <div className="flex flex-col gap-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 lg:flex-row lg:items-center">
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={280}
                  placeholder={
                    isOverExpected
                      ? "Required: explain extra coins (e.g. won from Table 5)..."
                      : "Optional return remarks..."
                  }
                  className={`h-10 flex-1 rounded-xl border bg-white px-3 text-xs outline-none focus:border-[#C9687A] ${
                    needsOverReturnNote ? "border-red-400 ring-1 ring-red-200" : "border-[#E5E7EB]"
                  }`}
                />
                <div className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 font-mono text-[11px] font-semibold text-emerald-950">
                  <Clock3 className="h-3.5 w-3.5 text-emerald-700" />
                  <span className="tabular-nums">
                    {liveClock || "Auto submit time (IST)"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`font-mono text-sm font-extrabold tabular-nums ${isOverExpected ? "text-red-700" : "text-[#111827]"}`}>
                    Total: {formatRupees(totalInr)}
                  </span>
                  {breakdownLabel && (
                    <span className="rounded-md border border-[#E5E7EB] bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-[#4B5563]">
                      {totalCoinCount}c · {breakdownLabel}
                    </span>
                  )}
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={submitting}
                  disabled={!selectedBookingId || totalInr <= 0 || needsOverReturnNote || submitting}
                  leftIcon={<Send className="h-4 w-4" />}
                >
                  Send Leftover to Cashier
                </Button>
              </div>

              {lastReturnTarget && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F0B8C2] bg-[#FDF2F4]/60 px-3.5 py-2.5 text-xs">
                  <span className="text-[#111827]">
                    Leftover submitted for{" "}
                    <strong>{lastReturnTarget.playerName}</strong>. Once Cashier closes the return (or if they are quitting now), you can release their seat.
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<LogOut className="h-3.5 w-3.5 text-red-600" />}
                    onClick={() => setReleaseTarget(lastReturnTarget)}
                  >
                    Release {lastReturnTarget.chairs.join(", ") || "Seat"}
                  </Button>
                </div>
              )}
            </form>
          </CardContent>
        </Card>
      )}

      <Card className="border-[#E5E7EB] bg-white">
        <CardHeader className="border-b border-[#E5E7EB] py-3">
          <CardTitle className="text-sm text-[#111827]">
            Submitted Leftover Returns ({custody.returns.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {custody.returns.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-[#6B7280]">
              No leftover returns submitted yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase text-[#6B7280]">
                  <tr>
                    <th className="px-4 py-2.5">Return ID</th>
                    <th className="px-3 py-2.5">Player / Seat</th>
                    <th className="px-3 py-2.5">Coins</th>
                    <th className="px-3 py-2.5">Preference</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                    {isGr && <th className="px-4 py-2.5 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {custody.returns.map((ret) => {
                    const meta = RETURN_STATUS_META[ret.status];
                    return (
                      <tr key={ret.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="font-mono font-bold text-[#A84D5F]">
                            {ret.returnCode}
                          </p>
                          <p className="text-[10px] text-[#6B7280]">
                            {formatIstDateTime(ret.createdAt)}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          {ret.playerId ? (
                            <Link
                              href={`/players/${ret.playerId}`}
                              className="font-semibold text-[#111827] hover:text-[#A84D5F] hover:underline"
                            >
                              {ret.playerName}
                            </Link>
                          ) : (
                            <p className="font-semibold text-[#111827]">
                              {ret.playerName}
                            </p>
                          )}
                          <p className="text-[10px] text-[#6B7280]">
                            {ret.playerCode} · {ret.tableLabel}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <CoinBreakdownPills items={ret.dealerItems} />
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <StatusBadge
                            label={
                              ret.settlementChoice === "CASH_PAYOUT"
                                ? "Cash Payout"
                                : "Keep in Balance"
                            }
                            variant={
                              ret.settlementChoice === "CASH_PAYOUT"
                                ? "info"
                                : "gold"
                            }
                            dot={false}
                          />
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <StatusBadge label={meta.label} variant={meta.variant} />
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-bold text-[#111827]">
                          {formatRupees(ret.countedTotalInr ?? ret.dealerTotalInr)}
                        </td>
                        {isGr && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {ret.status === "PENDING_COUNT" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                isLoading={cancellingReturnId === ret.id}
                                disabled={Boolean(cancellingReturnId)}
                                onClick={() =>
                                  void handleCancelReturn(ret.id, ret.returnCode)
                                }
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
          )}
        </CardContent>
      </Card>

      <ReleaseSeatModal
        target={releaseTarget}
        onClose={() => setReleaseTarget(null)}
        onReleased={async () => {
          if (releaseTarget?.seatBookingId === selectedBookingId) {
            setSelectedBookingId("");
          }
          if (releaseTarget?.seatBookingId === lastReturnTarget?.seatBookingId) {
            setLastReturnTarget(null);
          }
          await custody.reload();
        }}
      />
    </div>
  );
}

"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  Armchair,
  Banknote,
  CheckCircle2,
  Clock3,
  Coins,
  CreditCard,
  History,
  LogOut,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  UserCheck,
  Wallet,
  X,
  XCircle,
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
  StatusBadge,
} from "@/components/ui";
import { useAuthStore } from "@/store";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { CLUB_COINS, PokerChipIcon } from "@/features/tokens/ChipTokenVisual";
import { formatTableHeading } from "./ChipCustodyShared";
import { ReleaseSeatModal, type ReleaseSeatTarget } from "./ReleaseSeatModal";
import {
  CHIP_REQUEST_STATUS_META,
  denomToTone,
  formatIstDateTime,
  formatIstLiveClock,
  type ChipPaymentMethod,
  type ChipRequestActivePlayer,
  type ChipRequestRecord,
  type ChipRequestStatus,
  type ChipRequestSummary,
} from "./chipRequestTypes";

const EMPTY_SUMMARY: ChipRequestSummary = {
  total: 0,
  pending: 0,
  verified: 0,
  rejected: 0,
  cancelled: 0,
  extraCount: 0,
  pendingValueInr: 0,
  verifiedValueInr: 0,
};

const QUICK_AMOUNTS = [1000, 5000, 10000, 25000, 50000, 100000] as const;

type FilterTab = "ALL" | ChipRequestStatus | "EXTRA";

const DENOMS_DESC = [25000, 5000, 1000, 500, 100, 50] as const;

function emptyQuantities(): Record<number, number> {
  return { 50: 0, 100: 0, 500: 0, 1000: 0, 5000: 0, 25000: 0 };
}

function greedySplitAmount(amountInr: number): Record<number, number> {
  const result = emptyQuantities();
  let remaining = Math.floor(amountInr);
  for (const d of DENOMS_DESC) {
    if (remaining >= d) {
      result[d] = Math.floor(remaining / d);
      remaining -= result[d] * d;
    }
  }
  return result;
}

/**
 * Balanced denomination-wise starter split starting from 50 and 100 upward,
 * aligned so every remainder cleanly steps up into larger coins while summing
 * to the exact rupee for any valid multiple of 50.
 */
function autoSplitAmount(amountInr: number): Record<number, number> {
  const result = emptyQuantities();
  const total = Math.floor(amountInr);
  if (total < 50) return result;
  let remaining = total;

  const take = (denom: number, qty: number) => {
    const safe = Math.max(0, Math.min(qty, Math.floor(remaining / denom)));
    result[denom] += safe;
    remaining -= safe * denom;
  };

  const alignTake = (denom: number, desired: number, nextMultiple: number) => {
    let qty = Math.min(desired, Math.floor(remaining / denom));
    const mod = (remaining - qty * denom) % nextMultiple;
    if (mod !== 0) {
      const addForAlign = Math.ceil(mod / denom);
      if (mod % denom === 0 && remaining >= (qty + addForAlign) * denom) {
        qty += addForAlign;
      } else {
        const subForAlign = Math.floor((nextMultiple - mod) / denom);
        if ((nextMultiple - mod) % denom === 0 && qty >= subForAlign) {
          qty -= subForAlign;
        }
      }
    }
    take(denom, qty);
  };

  // Start with playable Black 50 and White 100 stacks
  if (total >= 5000) alignTake(50, 10, 100);
  else if (total >= 1000) alignTake(50, 4, 100);
  else if (total >= 200) alignTake(50, 2, 100);
  else alignTake(50, 0, 100);

  if (total >= 50000) alignTake(100, 10, 500);
  else if (total >= 5000) alignTake(100, 5, 500);
  else if (total >= 1000) alignTake(100, 3, 500);
  else if (total >= 500) alignTake(100, 4, 500);
  else take(100, Math.floor(remaining / 100));

  // Step up cleanly through Blue 500, Green 1,000, Pink 5,000, Purple 25,000
  if (total >= 50000) alignTake(500, 7, 1000);
  else if (total >= 5000) alignTake(500, 4, 1000);
  else if (total >= 1000) alignTake(500, 1, 1000);

  if (total >= 100000) alignTake(1000, 10, 5000);
  else if (total >= 50000) alignTake(1000, 5, 5000);
  else if (total >= 20000) alignTake(1000, 7, 5000);
  else if (total >= 5000) alignTake(1000, 2, 5000);

  if (total >= 100000) alignTake(5000, 7, 25000);
  else if (total >= 50000) alignTake(5000, 3, 25000);
  else if (total >= 25000) take(5000, 3);
  else if (total >= 10000) take(5000, Math.floor(remaining / 5000));

  for (const d of DENOMS_DESC) {
    if (remaining >= d) take(d, Math.floor(remaining / d));
  }
  return result;
}

function formatCoinBreakdown(quantities: Record<number, number>): string {
  return CLUB_COINS.filter((coin) => (quantities[coin.denomination] ?? 0) > 0)
    .map((coin) => `${coin.denomination}×${quantities[coin.denomination]}`)
    .join(" · ");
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

export function GrChipRequestsSection({
  mode = "all",
}: {
  mode?: "all" | "form" | "history";
}) {
  const user = useAuthStore((s) => s.user);
  const isGameRunner = user?.role === "GAME_RUNNER" || user?.role === "SUPER_ADMIN";
  const showForm = (mode === "all" || mode === "form") && isGameRunner;
  const showHistory = mode === "all" || mode === "history" || !isGameRunner;

  const [summary, setSummary] = React.useState<ChipRequestSummary>(EMPTY_SUMMARY);
  const [activePlayers, setActivePlayers] = React.useState<ChipRequestActivePlayer[]>([]);
  const [requests, setRequests] = React.useState<ChipRequestRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  // Form state (GR only)
  const [playerSearch, setPlayerSearch] = React.useState("");
  const [selectedBookingId, setSelectedBookingId] = React.useState("");
  const [amountInput, setAmountInput] = React.useState("10000");
  const [quantities, setQuantities] = React.useState<Record<number, number>>(() =>
    autoSplitAmount(10000)
  );
  const [paymentMethod, setPaymentMethod] = React.useState<ChipPaymentMethod>("CASH");
  const [paymentReference, setPaymentReference] = React.useState("");
  const [liveClock, setLiveClock] = React.useState<string>("");
  const [lastSubmitted, setLastSubmitted] = React.useState<{
    requestCode: string;
    playerName: string;
    amountInr: number;
    submittedAtLabel: string;
  } | null>(null);
  const [note, setNote] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  // History filter state
  const [filterTab, setFilterTab] = React.useState<FilterTab>("ALL");
  const [historySearch, setHistorySearch] = React.useState("");
  const [cancelTarget, setCancelTarget] = React.useState<ChipRequestRecord | null>(null);
  const [cancelReason, setCancelReason] = React.useState("");
  const [cancelling, setCancelling] = React.useState(false);
  const [releaseTarget, setReleaseTarget] = React.useState<ReleaseSeatTarget | null>(null);

  React.useEffect(() => {
    if (!showForm) return;
    const tick = () => setLiveClock(formatIstLiveClock(Date.now()));
    const init = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(init);
      window.clearInterval(interval);
    };
  }, [showForm]);

  const loadData = React.useCallback(async () => {
    try {
      const response = await fetch("/api/chip-requests", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as {
        summary?: ChipRequestSummary;
        activePlayers?: ChipRequestActivePlayer[];
        requests?: ChipRequestRecord[];
      };
      if (data.summary) setSummary(data.summary);
      setActivePlayers(data.activePlayers ?? []);
      setRequests(data.requests ?? []);
    } catch {
      // Ignore transient network errors; next manual refresh or SSE event retries cleanly.
    }
  }, []);

  React.useEffect(() => {
    void loadData().finally(() => setLoading(false));
  }, [loadData]);

  useRealtimeRefresh(
    ["chip-requests.updated", "tokens.updated", "checkin.updated", "booking.updated"],
    loadData
  );

  const selectedPlayer = React.useMemo(
    () => activePlayers.find((p) => p.seatBookingId === selectedBookingId) ?? null,
    [activePlayers, selectedBookingId]
  );

  const matchingPlayers = React.useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    if (!q) return activePlayers;
    return activePlayers.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.playerCode.toLowerCase().includes(q) ||
        p.tableName.toLowerCase().includes(q) ||
        p.chairs.some((c) => c.toLowerCase().includes(q)) ||
        p.phone.includes(q)
    );
  }, [activePlayers, playerSearch]);

  const requestedAmount = Number.parseInt(amountInput.trim() || "0", 10) || 0;
  const totalChipValue = React.useMemo(
    () =>
      CLUB_COINS.reduce(
        (sum, coin) => sum + (quantities[coin.denomination] ?? 0) * coin.denomination,
        0
      ),
    [quantities]
  );
  const totalChipCount = React.useMemo(
    () =>
      CLUB_COINS.reduce(
        (sum, coin) => sum + (quantities[coin.denomination] ?? 0),
        0
      ),
    [quantities]
  );
  const breakdownLabel = React.useMemo(
    () => formatCoinBreakdown(quantities),
    [quantities]
  );
  const diff = totalChipValue - requestedAmount;
  const playerBalanceInr = selectedPlayer?.balanceInr ?? 0;
  const isBalanceShort =
    paymentMethod === "BALANCE" && requestedAmount > playerBalanceInr;
  const isAmountValid =
    requestedAmount >= 50 && requestedAmount % 50 === 0 && diff === 0 && totalChipCount > 0;
  const isRefValid =
    paymentMethod === "CASH" ||
    paymentMethod === "BALANCE" ||
    paymentReference.trim().length >= 4;
  const canSubmit =
    isGameRunner &&
    Boolean(selectedPlayer) &&
    isAmountValid &&
    isRefValid &&
    !isBalanceShort &&
    !submitting;

  const setCoinQty = (denom: number, next: number) => {
    const safe = Math.max(0, Math.min(100_000, Math.floor(next || 0)));
    setQuantities((prev) => ({ ...prev, [denom]: safe }));
  };

  const handleAmountChange = (raw: string) => {
    const digitsOnly = raw.replace(/\D/g, "");
    setAmountInput(digitsOnly);
    const parsed = Number.parseInt(digitsOnly || "0", 10) || 0;
    if (parsed >= 50 && parsed <= 10_000_000 && parsed % 50 === 0) {
      setQuantities(autoSplitAmount(parsed));
    } else if (parsed < 50) {
      setQuantities(emptyQuantities());
    }
  };

  const fillWithSingleCoin = (denom: number) => {
    if (requestedAmount < denom) return;
    const count = Math.min(100_000, Math.floor(requestedAmount / denom));
    const next = emptyQuantities();
    next[denom] = count;
    setQuantities(next);
  };

  const fillRemainingCoins = () => {
    if (diff >= 0) return;
    const remaining = Math.abs(diff);
    if (remaining < 50 || remaining % 50 !== 0) return;
    const add = autoSplitAmount(remaining);
    setQuantities((prev) => {
      const next = { ...prev };
      for (const coin of CLUB_COINS) {
        next[coin.denomination] = Math.min(
          100_000,
          (next[coin.denomination] ?? 0) + (add[coin.denomination] ?? 0)
        );
      }
      return next;
    });
  };

  const applyPreset = (amt: number) => {
    setAmountInput(String(amt));
    setQuantities(autoSplitAmount(amt));
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadData();
    } finally {
      setRefreshing(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit || !selectedPlayer) return;

    const items = CLUB_COINS.map((coin) => ({
      denomination: coin.denomination,
      quantity: quantities[coin.denomination] ?? 0,
    })).filter((entry) => entry.quantity > 0);

    setSubmitting(true);
    try {
      const response = await fetch("/api/chip-requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          seatBookingId: selectedPlayer.seatBookingId,
          requestedAmountInr: requestedAmount,
          items,
          paymentMethod,
          paymentReference: paymentReference.trim() || undefined,
          note: note.trim() || undefined,
        }),
      });
      const result = (await response.json()) as {
        requestCode?: string;
        isExtraRequest?: boolean;
        givenAt?: string;
        submittedAtLabel?: string;
        error?: string;
        message?: string;
      };
      if (!response.ok) {
        throw new Error(
          result.message || result.error || "Could not submit chip request."
        );
      }
      const stampLabel =
        result.submittedAtLabel ||
        (result.givenAt ? `${formatIstDateTime(result.givenAt)} IST` : formatIstLiveClock(Date.now()));
      toast.success(
        `${result.isExtraRequest ? "Extra chip request" : "Chip request"} ${result.requestCode} submitted at ${stampLabel}.`
      );
      setLastSubmitted({
        requestCode: result.requestCode ?? "CR",
        playerName: selectedPlayer.fullName,
        amountInr: requestedAmount,
        submittedAtLabel: stampLabel,
      });
      setPaymentReference("");
      setNote("");
      await loadData();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not submit request."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!cancelTarget || cancelReason.trim().length < 5) {
      toast.error("Enter a withdrawal / cancellation remark (at least 5 characters).");
      return;
    }
    const isWithdrawal = cancelTarget.status === "PAYMENT_VERIFIED";
    setCancelling(true);
    try {
      const response = await fetch(`/api/chip-requests/${cancelTarget.id}/cancel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          reason: cancelReason.trim(),
          isWithdrawal,
        }),
      });
      const result = (await response.json()) as { error?: string; message?: string };
      if (!response.ok) {
        throw new Error(result.message || result.error || "Cancel failed.");
      }
      toast.info(
        isWithdrawal
          ? `Request ${cancelTarget.requestCode} withdrawn and sent to Cashier Remarks.`
          : `Request ${cancelTarget.requestCode} marked Cancelled.`
      );
      setCancelTarget(null);
      setCancelReason("");
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Cancel failed.");
    } finally {
      setCancelling(false);
    }
  };

  const filteredRequests = React.useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return requests.filter((r) => {
      const matchesTab =
        filterTab === "ALL" ||
        (filterTab === "EXTRA" ? r.isExtraRequest : r.status === filterTab);
      const matchesSearch =
        !q ||
        r.requestCode.toLowerCase().includes(q) ||
        r.playerCode.toLowerCase().includes(q) ||
        r.playerName.toLowerCase().includes(q) ||
        r.tableName.toLowerCase().includes(q) ||
        (r.paymentReference ?? "").toLowerCase().includes(q) ||
        r.requestedByName.toLowerCase().includes(q);
      return matchesTab && matchesSearch;
    });
  }, [requests, filterTab, historySearch]);

  return (
    <section aria-label="GR Chip Requests & Payment Pipeline" className="space-y-5">
      {/* Live KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-[0_6px_18px_-12px_rgba(15,23,42,0.12)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-900">
              Pending Cashier
            </p>
            <Clock3 className="h-4 w-4 text-amber-700" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-amber-950 tabular-nums">
            {summary.pending}
          </p>
          <p className="text-[11px] text-amber-800 tabular-nums">
            {summary.pendingValueInr.toLocaleString("en-IN")} awaiting verification
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/65 p-4 shadow-[0_6px_18px_-12px_rgba(15,23,42,0.12)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-900">
              Payment Verified
            </p>
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-950 tabular-nums">
            {summary.verified}
          </p>
          <p className="text-[11px] text-emerald-800 tabular-nums">
            {summary.verifiedValueInr.toLocaleString("en-IN")} verified by Cashier
          </p>
        </div>

        <div className="rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4]/70 p-4 shadow-[0_6px_18px_-12px_rgba(15,23,42,0.12)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#A84D5F]">
              Extra Requests
            </p>
            <Sparkles className="h-4 w-4 text-[#C9687A]" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827] tabular-nums">
            {summary.extraCount}
          </p>
          <p className="text-[11px] text-[#4B5563]">
            Additional mid-session chip requests
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_6px_18px_-12px_rgba(15,23,42,0.12)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
              Rejected / Cancelled
            </p>
            <XCircle className="h-4 w-4 text-[#6B7280]" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827] tabular-nums">
            {summary.rejected + summary.cancelled}
          </p>
          <p className="text-[11px] text-[#4B5563]">
            {summary.rejected} rejected · {summary.cancelled} cancelled
          </p>
        </div>
      </div>

      {/* GR Chip Request Composer (GAME_RUNNER only) */}
      {showForm && (
        <Card className="border-[#F0B8C2] bg-white shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)]">
          <CardHeader className="border-b border-[#E5E7EB] bg-[#FDF2F4]/60 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#C9687A] text-white">
                  <Coins className="h-4.5 w-4.5" />
                </span>
                <div>
                  <CardTitle className="text-base text-[#111827]">
                    {selectedPlayer && selectedPlayer.priorRequestCount > 0
                      ? "New Extra Chip Request"
                      : "New Player Chip Request"}
                  </CardTitle>
                  <CardDescription className="text-xs text-[#4B5563]">
                    Select a checked-in player, pick chip denominations, record Cash/UPI details, and forward to Cashier as Pending.
                  </CardDescription>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                isLoading={refreshing}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={() => void handleRefresh()}
              >
                Sync Floor
              </Button>
            </div>
          </CardHeader>

          <CardContent className="p-4 sm:p-5">
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Step 1: Search & Pick Checked-In Player */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold uppercase tracking-wide text-[#A84D5F]">
                    1. Search Checked-In Player (by Name or Player ID)
                  </label>
                  <span className="text-[11px] text-[#6B7280]">
                    {activePlayers.length} checked-in player{activePlayers.length === 1 ? "" : "s"}
                  </span>
                </div>

                <Input
                  value={playerSearch}
                  onChange={(e) => setPlayerSearch(e.target.value)}
                  leftIcon={<Search className="h-4 w-4" />}
                  placeholder="Type player name, PK-XXXX ID, table, or seat..."
                />

                {matchingPlayers.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] px-4 py-5 text-center text-xs text-[#6B7280]">
                    {activePlayers.length === 0
                      ? "No players are checked in yet. Once Reception checks a player in, they appear here automatically."
                      : "No checked-in players match your search."}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {matchingPlayers.slice(0, 9).map((player) => {
                      const active = player.seatBookingId === selectedBookingId;
                      return (
                        <button
                          key={player.seatBookingId}
                          type="button"
                          onClick={() => setSelectedBookingId(player.seatBookingId)}
                          className={`flex items-center gap-3 rounded-xl border p-3 text-left transition cursor-pointer ${
                            active
                              ? "border-[#C9687A] bg-[#FDF2F4] ring-2 ring-[#C9687A]/25"
                              : "border-[#E5E7EB] bg-white hover:border-[#F0B8C2] hover:bg-[#FDF2F4]/40"
                          }`}
                        >
                          <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-[#F0B8C2] bg-[#C9687A] text-white">
                            {player.profilePhotoUrl ? (
                              <Image
                                src={player.profilePhotoUrl}
                                alt={player.fullName}
                                width={40}
                                height={40}
                                unoptimized
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="grid h-full w-full place-items-center text-xs font-bold">
                                {initials(player.fullName)}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-xs font-bold text-[#111827]">
                                {player.fullName}
                              </p>
                              {player.priorRequestCount > 0 && (
                                <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                                  EXTRA
                                </span>
                              )}
                            </div>
                            <p className="font-mono text-[10px] font-semibold text-[#A84D5F]">
                              {player.playerCode} · {player.tableName}
                            </p>
                            <p className="truncate text-[10px] text-[#4B5563]">
                              Seat {player.chairs.join(", ") || "—"} · {player.zone}
                              {player.priorRequestCount > 0
                                ? ` · ${player.priorRequestCount} prior req`
                                : ""}
                            </p>
                            {(player.balanceInr ?? 0) > 0 && (
                              <p className="mt-0.5 inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700">
                                <Wallet className="h-2.5 w-2.5" />
                                Bal: {(player.balanceInr ?? 0).toLocaleString("en-IN")}
                              </p>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {selectedPlayer && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-emerald-950">
                      <UserCheck className="h-4 w-4 text-emerald-700" />
                      <span className="font-bold">{selectedPlayer.fullName}</span>
                      <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#A84D5F]">
                        {selectedPlayer.playerCode}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-900">
                        <Armchair className="h-3.5 w-3.5" />
                        {formatTableHeading(selectedPlayer.zone, selectedPlayer.tableName)} (
                        {selectedPlayer.chairs.join(", ") || "No seat"})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {(selectedPlayer.balanceInr ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-800">
                          <Wallet className="h-3 w-3" />
                          Balance: {(selectedPlayer.balanceInr ?? 0).toLocaleString("en-IN")}
                        </span>
                      )}
                      {selectedPlayer.priorRequestCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                          <Sparkles className="h-3 w-3" />
                          Extra Request (#{selectedPlayer.priorRequestCount + 1})
                        </span>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        leftIcon={<LogOut className="h-3.5 w-3.5 text-red-600" />}
                        onClick={() =>
                          setReleaseTarget({
                            seatBookingId: selectedPlayer.seatBookingId,
                            playerName: selectedPlayer.fullName,
                            playerCode: selectedPlayer.playerCode,
                            tableName: selectedPlayer.tableName,
                            chairs: selectedPlayer.chairs,
                            zone: selectedPlayer.zone,
                          })
                        }
                      >
                        Release Seat
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* Step 2: Requested Amount & 6 Chip Denominations */}
              <div className="space-y-3 border-t border-[#E5E7EB] pt-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div className="w-full sm:max-w-xs">
                    <label
                      htmlFor="gr-req-amount"
                      className="text-xs font-bold uppercase tracking-wide text-[#A84D5F]"
                    >
                      2. Requested Amount
                    </label>
                    <input
                      id="gr-req-amount"
                      type="text"
                      inputMode="numeric"
                      placeholder="e.g. 1000"
                      value={amountInput}
                      onChange={(e) => handleAmountChange(e.target.value)}
                      className="mt-1.5 h-11 w-full rounded-xl border border-[#F0B8C2] bg-white px-3.5 font-mono text-base font-bold text-[#111827] outline-none transition focus:border-[#C9687A] focus:ring-2 focus:ring-[#C9687A]/20"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {QUICK_AMOUNTS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => applyPreset(amt)}
                        className={`rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-semibold transition cursor-pointer ${
                          requestedAmount === amt
                            ? "border-[#C9687A] bg-[#C9687A] text-white"
                            : "border-[#E5E7EB] bg-[#F8FAFC] text-[#374151] hover:border-[#C9687A]"
                        }`}
                      >
                        {amt.toLocaleString("en-IN")}
                      </button>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={requestedAmount < 50 || requestedAmount % 50 !== 0}
                      onClick={() => setQuantities(autoSplitAmount(requestedAmount))}
                    >
                      Auto-split
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={requestedAmount < 50 || requestedAmount % 50 !== 0}
                      onClick={() => setQuantities(greedySplitAmount(requestedAmount))}
                    >
                      Big Coins
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setQuantities(emptyQuantities())}
                    >
                      Clear
                    </Button>
                  </div>
                </div>

                <p className="text-[11px] text-[#4B5563]">
                  Auto-split builds a balanced mix starting from 50 and 100 upward. Tap{" "}
                  <strong className="text-[#A84D5F]">Big Coins</strong> for fewest large coins,{" "}
                  <strong className="text-[#A84D5F]">All</strong> on one coin card for a single color, or edit counts manually.
                </p>

                {/* 6 Official Chip Denomination Pickers — Clean 2-row cards so BIG badge never clips */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {CLUB_COINS.map((coin) => {
                    const qty = quantities[coin.denomination] ?? 0;
                    const subtotal = qty * coin.denomination;
                    const canFillAll = requestedAmount >= coin.denomination;
                    const fillCount = canFillAll
                      ? Math.min(100_000, Math.floor(requestedAmount / coin.denomination))
                      : 0;
                    const isExactFill =
                      canFillAll && requestedAmount % coin.denomination === 0;
                    const isAlreadyAll =
                      canFillAll &&
                      qty === fillCount &&
                      totalChipValue === fillCount * coin.denomination;
                    return (
                      <div
                        key={coin.denomination}
                        className={`flex flex-col gap-3 rounded-xl border p-3.5 transition ${
                          qty > 0
                            ? "border-[#C9687A] bg-[#FDF2F4]/60"
                            : "border-[#E5E7EB] bg-[#F8FAFC]/70"
                        } ${coin.isBigCoin ? "ring-1 ring-amber-400/60" : ""}`}
                      >
                        <div className="flex items-center gap-3">
                          <PokerChipIcon
                            tone={coin.tone}
                            label={coin.faceLabel}
                            size="md"
                            big={coin.isBigCoin}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="whitespace-nowrap text-xs font-bold text-[#111827]">
                                {coin.colorName} · {coin.priceLabel}
                              </p>
                              {coin.isBigCoin && (
                                <span className="shrink-0 rounded-full bg-purple-100 px-2 py-0.5 text-[9px] font-bold tracking-wide text-purple-800">
                                  BIG COIN
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 font-mono text-xs font-semibold text-[#A84D5F] tabular-nums">
                              = {subtotal.toLocaleString("en-IN")}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t border-[#E5E7EB]/80 pt-2.5">
                          <button
                            type="button"
                            disabled={!canFillAll}
                            onClick={() => fillWithSingleCoin(coin.denomination)}
                            title={
                              canFillAll
                                ? isExactFill
                                  ? `Put entire ${requestedAmount.toLocaleString("en-IN")} in ${fillCount} ${coin.colorName} coins`
                                  : `Fill ${fillCount} ${coin.colorName} coins (${(fillCount * coin.denomination).toLocaleString("en-IN")})`
                                : `Enter at least ${coin.priceLabel} to use this coin`
                            }
                            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap transition ${
                              !canFillAll
                                ? "cursor-not-allowed border-[#E5E7EB] bg-[#F3F4F6] text-[#9CA3AF]"
                                : isAlreadyAll
                                  ? "cursor-pointer border-[#C9687A] bg-[#C9687A] text-white"
                                  : "cursor-pointer border-[#F0B8C2] bg-white text-[#A84D5F] hover:border-[#C9687A] hover:bg-[#FDF2F4]"
                            }`}
                          >
                            {!canFillAll
                              ? `Min ${coin.priceLabel}`
                              : isExactFill
                                ? `All (${fillCount}×)`
                                : `Fill (${fillCount}×)`}
                          </button>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`Decrease ${coin.colorName} chips`}
                              onClick={() => setCoinQty(coin.denomination, qty - 1)}
                              className="grid h-8 w-8 place-items-center rounded-lg border border-[#E5E7EB] bg-white text-[#374151] hover:border-[#C9687A] cursor-pointer"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <input
                              type="text"
                              inputMode="numeric"
                              placeholder="0"
                              aria-label={`${coin.colorName} ${coin.priceLabel} quantity`}
                              value={qty === 0 ? "" : String(qty)}
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) => {
                                const digits = e.target.value.replace(/\D/g, "");
                                setCoinQty(
                                  coin.denomination,
                                  digits ? Number.parseInt(digits, 10) : 0
                                );
                              }}
                              className="h-8 w-16 rounded-lg border border-[#E5E7EB] bg-white text-center font-mono text-xs font-bold text-[#111827] placeholder:text-[#9CA3AF] outline-none focus:border-[#C9687A]"
                            />
                            <button
                              type="button"
                              aria-label={`Increase ${coin.colorName} chips`}
                              onClick={() => setCoinQty(coin.denomination, qty + 1)}
                              className="grid h-8 w-8 place-items-center rounded-lg border border-[#E5E7EB] bg-white text-[#374151] hover:border-[#C9687A] cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Live Total Calculation Bar */}
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs ${
                    isAmountValid
                      ? "border-emerald-200 bg-emerald-50/75 text-emerald-950"
                      : "border-amber-200 bg-amber-50/75 text-amber-950"
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>
                      Selected Coins Total:{" "}
                      <strong className="font-mono text-sm font-extrabold tabular-nums">
                        {totalChipValue.toLocaleString("en-IN")}
                      </strong>
                    </span>
                    <span className="font-mono text-[11px] opacity-80">
                      ({totalChipCount.toLocaleString("en-IN")}{" "}
                      {totalChipCount === 1 ? "coin" : "coins"})
                    </span>
                    {breakdownLabel && (
                      <span className="rounded-md border border-current/15 bg-white/75 px-2 py-0.5 font-mono text-[11px] font-semibold">
                        {breakdownLabel}
                      </span>
                    )}
                  </div>
                  {isAmountValid ? (
                    <span className="inline-flex items-center gap-1 font-bold text-emerald-800">
                      <CheckCircle2 className="h-4 w-4" />
                      Ready to submit
                    </span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 font-bold text-amber-900">
                        <AlertTriangle className="h-4 w-4" />
                        {requestedAmount < 50 || requestedAmount % 50 !== 0
                          ? "Enter a multiple of 50 (e.g. 1,000)"
                          : diff > 0
                            ? `${diff.toLocaleString("en-IN")} over — remove extra coins`
                            : `${Math.abs(diff).toLocaleString("en-IN")} left to pick`}
                      </span>
                      {requestedAmount >= 50 &&
                        requestedAmount % 50 === 0 &&
                        (diff < 0 ? (
                          <button
                            type="button"
                            onClick={fillRemainingCoins}
                            className="rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
                          >
                            Fill left {Math.abs(diff).toLocaleString("en-IN")}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setQuantities(autoSplitAmount(requestedAmount))}
                            className="rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
                          >
                            Auto-split {requestedAmount.toLocaleString("en-IN")}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Step 3: Payment Method, Reference, Time & Note */}
              <div className="grid grid-cols-1 gap-3 border-t border-[#E5E7EB] pt-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                  <label className="text-xs font-bold uppercase tracking-wide text-[#A84D5F]">
                    3. Payment Method
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: "CASH", label: "Cash", icon: Banknote },
                        { id: "UPI", label: "UPI", icon: CreditCard },
                        { id: "BALANCE", label: "Balance", icon: Wallet },
                      ] as const
                    ).map((m) => {
                      const Icon = m.icon;
                      const active = paymentMethod === m.id;
                      const isBal = m.id === "BALANCE";
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setPaymentMethod(m.id);
                            if (isBal && !paymentReference.trim()) {
                              setPaymentReference("Club Balance");
                            } else if (!isBal && paymentReference === "Club Balance") {
                              setPaymentReference("");
                            }
                          }}
                          className={`inline-flex h-10 items-center justify-center gap-1 rounded-xl border px-2 text-xs font-bold transition cursor-pointer ${
                            active
                              ? isBal
                                ? "border-emerald-600 bg-emerald-600 text-white"
                                : "border-[#C9687A] bg-[#C9687A] text-white"
                              : "border-[#E5E7EB] bg-[#F8FAFC] text-[#374151] hover:border-[#C9687A]"
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  {paymentMethod === "BALANCE" && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[10px]">
                      <span className="font-semibold text-emerald-900">
                        Available:{" "}
                        <strong className="font-mono">
                          {playerBalanceInr.toLocaleString("en-IN")}
                        </strong>
                      </span>
                      {playerBalanceInr >= 50 && (
                        <button
                          type="button"
                          onClick={() => {
                            const usable = Math.floor(playerBalanceInr / 50) * 50;
                            applyPreset(usable);
                          }}
                          className="cursor-pointer rounded bg-emerald-600 px-1.5 py-0.5 font-bold text-white hover:bg-emerald-700"
                        >
                          Use {(Math.floor(playerBalanceInr / 50) * 50).toLocaleString("en-IN")}
                        </button>
                      )}
                      {isBalanceShort && (
                        <span className="w-full font-semibold text-red-700">
                          Insufficient balance — lower amount or pick Cash / UPI.
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="gr-pay-ref"
                    className="text-xs font-semibold text-[#374151]"
                  >
                    Transaction Reference{" "}
                    {paymentMethod === "UPI" ? (
                      <span className="text-red-600">*</span>
                    ) : (
                      <span className="text-[#6B7280]">(optional)</span>
                    )}
                  </label>
                  <input
                    id="gr-pay-ref"
                    maxLength={80}
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder={
                      paymentMethod === "UPI"
                        ? "Enter UPI UTR / Ref ID"
                        : paymentMethod === "BALANCE"
                          ? "Club Balance"
                          : "Cash slip # (optional)"
                    }
                    className="h-10 w-full rounded-xl border border-[#E5E7EB] bg-white px-3 font-mono text-xs text-[#111827] outline-none focus:border-[#C9687A]"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-[#374151]">
                    GR Submit Date &amp; Time{" "}
                    <span className="text-[10px] font-bold text-emerald-700">(Auto)</span>
                  </span>
                  <div className="flex h-10 w-full items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 font-mono text-[11px] font-semibold text-emerald-950">
                    <Clock3 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                    <span className="truncate tabular-nums">
                      {liveClock || "Captured on submit (IST)"}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="gr-note"
                    className="text-xs font-semibold text-[#374151]"
                  >
                    Note <span className="text-[#6B7280]">(optional)</span>
                  </label>
                  <input
                    id="gr-note"
                    maxLength={300}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Table remarks..."
                    className="h-10 w-full rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs text-[#111827] outline-none focus:border-[#C9687A]"
                  />
                </div>
              </div>

              {/* Last Submitted Confirmation Banner */}
              {lastSubmitted && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/75 px-4 py-2.5 text-xs text-emerald-950">
                  <div className="flex flex-wrap items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                    <span>
                      Submitted <strong className="font-mono">{lastSubmitted.requestCode}</strong> for{" "}
                      <strong>{lastSubmitted.playerName}</strong> ({lastSubmitted.amountInr.toLocaleString("en-IN")})
                    </span>
                  </div>
                  <span className="rounded-md border border-emerald-200 bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-800 tabular-nums">
                    GR Submit: {lastSubmitted.submittedAtLabel}
                  </span>
                </div>
              )}

              {/* Submit Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F6D8DD] bg-[#FDF2F4]/45 px-4 py-3">
                <p className="text-[11px] text-[#4B5563]">
                  Submitted strictly as{" "}
                  <strong className="text-amber-800">Pending</strong> with an automatic server{" "}
                  <strong className="text-[#111827]">date &amp; time</strong> and unique Chip Request ID (
                  <span className="font-mono">CR-...</span>). Only Cashier can verify or reject payment.
                </p>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={submitting}
                  disabled={!canSubmit}
                  leftIcon={<Send className="h-4 w-4" />}
                >
                  {selectedPlayer && selectedPlayer.priorRequestCount > 0
                    ? "Submit Extra Chip Request"
                    : "Submit Chip Request to Cashier"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Chip Request History & Status Tracker (Visible to GR, Cashier, Super Admin) */}
      {showHistory && (
      <Card className="border-[#E5E7EB] bg-white shadow-[0_8px_24px_-14px_rgba(15,23,42,0.12)]">
        <CardHeader className="border-b border-[#E5E7EB] py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <History className="h-4.5 w-4.5 text-[#A84D5F]" />
              <div>
                <CardTitle className="text-base text-[#111827]">
                  GR Chip Requests &amp; Payment Status ({filteredRequests.length})
                </CardTitle>
                <CardDescription className="text-xs text-[#4B5563]">
                  Complete immutable history of player chip requests, extra requests, and Cashier verification status.
                </CardDescription>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              isLoading={refreshing}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void handleRefresh()}
            >
              Refresh
            </Button>
          </div>

          <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <Input
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
              placeholder="Search CR-ID, player ID, name, ref, GR..."
              containerClassName="w-full sm:max-w-xs"
            />
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "ALL", label: `All (${summary.total})` },
                  { id: "PENDING", label: `Pending (${summary.pending})` },
                  {
                    id: "PAYMENT_VERIFIED",
                    label: `Verified (${summary.verified})`,
                  },
                  {
                    id: "PAYMENT_REJECTED",
                    label: `Rejected (${summary.rejected})`,
                  },
                  { id: "CANCELLED", label: `Cancelled (${summary.cancelled})` },
                  { id: "EXTRA", label: `Extra (${summary.extraCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                    filterTab === tab.id
                      ? "border-[#C9687A] bg-[#C9687A] text-white"
                      : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563] hover:border-[#C9687A]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="m-4 h-28 animate-pulse rounded-xl bg-[#FDF2F4]" />
          ) : filteredRequests.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-[#6B7280]">
              No chip requests recorded in this filter yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#FDF2F4]/60 text-[10px] font-semibold uppercase tracking-wider text-[#A84D5F]">
                  <tr>
                    <th className="px-4 py-2.5">Request ID</th>
                    <th className="px-3 py-2.5">Player / Seat</th>
                    <th className="px-3 py-2.5">Chips Breakdown</th>
                    <th className="px-3 py-2.5 text-right">Total Value</th>
                    <th className="px-3 py-2.5">Payment / Ref</th>
                    <th className="px-3 py-2.5">GR / Cashier</th>
                    <th className="px-3 py-2.5">Status</th>
                    {isGameRunner && (
                      <th className="px-4 py-2.5 text-right">Action</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] bg-white">
                  {filteredRequests.map((req) => {
                    const meta = CHIP_REQUEST_STATUS_META[req.status];
                    return (
                      <tr key={req.id} className="align-top hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-bold text-[#A84D5F]">
                              {req.requestCode}
                            </span>
                            {typeof req.roundNumber === "number" && (
                              <span className="rounded-full bg-[#FDF2F4] px-1.5 py-0.5 text-[9px] font-bold text-[#A84D5F]">
                                R{req.roundNumber}
                              </span>
                            )}
                            {req.isExtraRequest && (
                              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                                EXTRA
                              </span>
                            )}
                            {req.isWithdrawal && (
                              <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[9px] font-bold text-red-700">
                                WITHDRAWN
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[10px] text-[#6B7280]">
                            GR Submit: <strong className="text-[#374151]">{formatIstDateTime(req.givenAt)}</strong>
                          </p>
                          {req.cashierAcceptedAt && (
                            <p className="text-[10px] text-emerald-700">
                              Accepted: {formatIstDateTime(req.cashierAcceptedAt)}
                            </p>
                          )}
                          {req.chipIssue?.grHandedAt && (
                            <p className="text-[10px] text-blue-700">
                              Timer Start: {formatIstDateTime(req.chipIssue.grHandedAt)}
                            </p>
                          )}
                        </td>

                        <td className="px-3 py-3">
                          <Link
                            href={`/players/${req.userId}`}
                            className="font-semibold text-[#111827] hover:text-[#A84D5F] hover:underline"
                          >
                            {req.playerName}
                          </Link>
                          <p className="font-mono text-[10px] text-[#A84D5F]">
                            {req.playerCode} · {req.tableName}
                          </p>
                          <p className="text-[10px] text-[#6B7280]">
                            {req.zone} · Seat {req.seatLabels.join(", ") || "—"}
                          </p>
                        </td>

                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-1 max-w-[260px]">
                            {req.items.map((item) => (
                              <span
                                key={item.denomination}
                                className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-semibold text-[#111827]"
                              >
                                <PokerChipIcon
                                  tone={denomToTone(item.denomination)}
                                  label=""
                                  size="sm"
                                  className="h-3.5 w-3.5"
                                />
                                {item.quantity}× {item.denomination.toLocaleString("en-IN")}
                              </span>
                            ))}
                          </div>
                        </td>

                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <p className="font-mono font-bold text-[#111827] tabular-nums">
                            {req.totalChipValueInr.toLocaleString("en-IN")}
                          </p>
                          <p className="text-[10px] text-[#6B7280]">
                            {req.totalChipCount} chips
                          </p>
                        </td>

                        <td className="px-3 py-3 whitespace-nowrap">
                          <StatusBadge
                            label={req.paymentMethod === "BALANCE" ? "Club Balance" : req.paymentMethod}
                            variant={
                              req.paymentMethod === "BALANCE"
                                ? "success"
                                : req.paymentMethod === "UPI"
                                  ? "info"
                                  : "neutral"
                            }
                            dot={false}
                          />
                          <p className="mt-1 font-mono text-[10px] text-[#4B5563]">
                            {req.paymentReference || "—"}
                          </p>
                        </td>

                        <td className="px-3 py-3">
                          <p className="text-[11px] font-medium text-[#111827]">
                            GR: {req.requestedByName}
                          </p>
                          {req.verifiedByName && (
                            <p className="mt-0.5 text-[10px] text-[#4B5563]">
                              Cashier: {req.verifiedByName}
                            </p>
                          )}
                          {(req.verificationNote || req.cancelReason) && (
                            <p className="mt-0.5 max-w-[180px] truncate text-[10px] text-[#6B7280]">
                              {req.verificationNote || req.cancelReason}
                            </p>
                          )}
                        </td>

                        <td className="px-3 py-3 whitespace-nowrap">
                          <StatusBadge label={meta.label} variant={meta.variant} />
                        </td>

                        {isGameRunner && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {(req.status === "PENDING" ||
                              (req.status === "PAYMENT_VERIFIED" && !req.chipIssue)) ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setCancelTarget(req);
                                  setCancelReason("");
                                }}
                              >
                                {req.status === "PAYMENT_VERIFIED" ? "Withdraw" : "Cancel"}
                              </Button>
                            ) : (
                              <span className="text-[10px] text-[#6B7280]">
                                {req.chipIssue?.issueCode ?? "—"}
                              </span>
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
      )}

      {/* Cancel Request Modal (GR only on PENDING) */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Cancel chip request"
        >
          <div
            className="fixed inset-0 bg-[#111827]/50 backdrop-blur-[2px]"
            onClick={cancelling ? undefined : () => setCancelTarget(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleCancel}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#111827]">
                  Cancel {cancelTarget.requestCode}?
                </h3>
                <p className="mt-0.5 text-xs text-[#4B5563]">
                  {cancelTarget.playerName} · {cancelTarget.totalChipValueInr.toLocaleString("en-IN")} (
                  {cancelTarget.paymentMethod})
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
                className="rounded-lg p-1.5 text-[#6B7280] hover:bg-[#FDF2F4] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-1.5">
              <label
                htmlFor="gr-cancel-reason"
                className="text-xs font-semibold text-[#374151]"
              >
                Cancellation Reason <span className="text-red-600">*</span>
              </label>
              <input
                id="gr-cancel-reason"
                required
                minLength={5}
                maxLength={400}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Player paid 1,000 and withdrew mid-session — sent to Cashier Remark"
                className="h-10 w-full rounded-xl border border-[#E5E7EB] px-3 text-xs outline-none focus:border-[#C9687A]"
              />
              <p className="text-[10px] text-[#6B7280]">
                Player photo, full profile details, and this remark are sent straight to Cashier Remark &amp; Super Admin live view.
              </p>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
              >
                Keep Request
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={cancelling}
                disabled={cancelReason.trim().length < 5 || cancelling}
              >
                {cancelTarget.status === "PAYMENT_VERIFIED"
                  ? "Confirm Withdrawal"
                  : "Confirm Cancel"}
              </Button>
            </div>
          </form>
        </div>
      )}

      <ReleaseSeatModal
        target={releaseTarget}
        onClose={() => setReleaseTarget(null)}
        onReleased={async () => {
          if (releaseTarget?.seatBookingId === selectedBookingId) {
            setSelectedBookingId("");
          }
          await loadData();
        }}
      />
    </section>
  );
}

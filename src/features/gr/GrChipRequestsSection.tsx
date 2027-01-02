"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  Armchair,
  ArrowLeftRight,
  Banknote,
  CheckCircle2,
  Clock3,
  CreditCard,
  History,
  Image as ImageIcon,
  LogOut,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Upload,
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
  ErrorBanner,
  Input,
  Pagination,
  StatusBadge,
  TableSkeleton,
} from "@/components/ui";
import { useAuthStore } from "@/store";
import { useMarkSidebarViewed } from "@/hooks/useMarkSidebarViewed";
import { usePagination } from "@/hooks/usePagination";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { canSeeExactInr, formatChips, inrToChips } from "@/lib/currencyDisplay";
import { CLUB_COINS, PokerChipIcon } from "@/features/tokens/ChipTokenVisual";
import { formatTableHeading } from "./ChipCustodyShared";
import { CallTimePicker, formatCallTime } from "./CallTimePicker";
import { ChangeSeatModal, type ChangeSeatTarget } from "./ChangeSeatModal";
import { ReleaseSeatModal, type ReleaseSeatTarget } from "./ReleaseSeatModal";
import {
  CASH_BUYIN_STEP_INR,
  CHIP_CASH_RATIO,
  CHIP_REQUEST_STATUS_META,
  MIN_CASH_BUYIN_INR,
  cashToChips,
  chipsToCash,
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

const QUICK_AMOUNTS = [5000, 10000, 15000, 20000, 50000, 100000] as const;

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
  const showInr = canSeeExactInr(user?.role);
  const showForm = (mode === "all" || mode === "form") && isGameRunner;
  const showHistory = mode === "all" || mode === "history" || !isGameRunner;

  const [summary, setSummary] = React.useState<ChipRequestSummary>(EMPTY_SUMMARY);
  const [activePlayers, setActivePlayers] = React.useState<ChipRequestActivePlayer[]>([]);
  const [requests, setRequests] = React.useState<ChipRequestRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  useMarkSidebarViewed(showHistory ? "gr-history" : null, !loading);
  const [refreshing, setRefreshing] = React.useState(false);

  // Form state (GR only)
  const [playerSearch, setPlayerSearch] = React.useState("");
  const [selectedBookingId, setSelectedBookingId] = React.useState("");

  React.useEffect(() => {
    if (!showForm || typeof window === "undefined") return;
    const param = new URLSearchParams(window.location.search).get("bookingId");
    if (param) setSelectedBookingId(param);
  }, [showForm]);
  const [amountInput, setAmountInput] = React.useState("15000");
  const [quantities, setQuantities] = React.useState<Record<number, number>>(() =>
    autoSplitAmount(cashToChips(15000))
  );
  const [paymentMethod, setPaymentMethod] = React.useState<ChipPaymentMethod>("CASH");
  const [paymentReference, setPaymentReference] = React.useState("");
  const [proofFile, setProofFile] = React.useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = React.useState<string | null>(null);
  const [proofLightbox, setProofLightbox] = React.useState<{
    requestCode: string;
    url: string;
    fileName?: string | null;
  } | null>(null);
  const proofInputRef = React.useRef<HTMLInputElement | null>(null);
  const [liveClock, setLiveClock] = React.useState<string>("");
  const [lastSubmitted, setLastSubmitted] = React.useState<{
    requestCode: string;
    playerName: string;
    amountInr: number;
    submittedAtLabel: string;
  } | null>(null);
  const [note, setNote] = React.useState("");
  const [callTimeMinutes, setCallTimeMinutes] = React.useState<number | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  // History filter state
  const [filterTab, setFilterTab] = React.useState<FilterTab>("ALL");
  const [historySearch, setHistorySearch] = React.useState("");
  const [cancelTarget, setCancelTarget] = React.useState<ChipRequestRecord | null>(null);
  const [cancelReason, setCancelReason] = React.useState("");
  const [cancelling, setCancelling] = React.useState(false);
  const [releaseTarget, setReleaseTarget] = React.useState<ReleaseSeatTarget | null>(null);
  const [seatTarget, setSeatTarget] = React.useState<ChangeSeatTarget | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const historyRef = React.useRef<HTMLDivElement>(null);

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
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message || `Could not load chip requests (${response.status}).`);
      }
      const data = (await response.json()) as {
        summary?: ChipRequestSummary;
        activePlayers?: ChipRequestActivePlayer[];
        requests?: ChipRequestRecord[];
      };
      if (data.summary) setSummary(data.summary);
      setActivePlayers(data.activePlayers ?? []);
      setRequests(data.requests ?? []);
      setLoadError(null);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Could not load chip requests."
      );
    }
  }, []);

  React.useEffect(() => {
    void loadData().finally(() => setLoading(false));
  }, [loadData]);

  useRealtimeRefresh(
    [
      "chip-requests.updated",
      "tokens.updated",
      "checkin.updated",
      "booking.updated",
      "accounting.updated",
      "cashier.updated",
    ],
    loadData
  );

  const selectedPlayer = React.useMemo(
    () => activePlayers.find((p) => p.seatBookingId === selectedBookingId) ?? null,
    [activePlayers, selectedBookingId]
  );

  React.useEffect(() => {
    if (!showForm || loading || activePlayers.length === 0) return;
    if (selectedBookingId && activePlayers.some((p) => p.seatBookingId === selectedBookingId)) {
      return;
    }
    const urlBookingId =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("bookingId")
        : null;
    if (urlBookingId && activePlayers.some((p) => p.seatBookingId === urlBookingId)) {
      setSelectedBookingId(urlBookingId);
      return;
    }
    setSelectedBookingId(activePlayers[0].seatBookingId);
  }, [activePlayers, loading, selectedBookingId, showForm]);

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
  const isCashStepValid =
    requestedAmount >= MIN_CASH_BUYIN_INR &&
    requestedAmount <= 100_000_000 &&
    requestedAmount % CASH_BUYIN_STEP_INR === 0;
  // Drop 2 zeros (÷ 100): e.g. 15,000 cash -> 150 chip points
  const targetChipPoints = isCashStepValid ? cashToChips(requestedAmount) : 0;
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
  const diff = totalChipValue - targetChipPoints;
  const playerBalanceInr = selectedPlayer?.balanceInr ?? 0;
  const isBalanceShort =
    paymentMethod === "BALANCE" && requestedAmount > playerBalanceInr;
  const isAmountValid = isCashStepValid && diff === 0 && totalChipCount > 0;
  const isRefValid =
    paymentMethod === "CASH" ||
    paymentMethod === "BALANCE" ||
    paymentReference.trim().length >= 4;
  const needsCallTime =
    Boolean(selectedPlayer) &&
    selectedPlayer!.priorRequestCount === 0 &&
    !(selectedPlayer!.plannedMinutes && selectedPlayer!.plannedMinutes > 0);
  const effectiveCallTime =
    callTimeMinutes ??
    (selectedPlayer?.plannedMinutes && selectedPlayer.plannedMinutes > 0
      ? selectedPlayer.plannedMinutes
      : null);
  const canSubmit =
    isGameRunner &&
    Boolean(selectedPlayer) &&
    isAmountValid &&
    isRefValid &&
    !isBalanceShort &&
    (!needsCallTime || Boolean(effectiveCallTime && effectiveCallTime > 0)) &&
    !submitting;

  const setCoinQty = (denom: number, next: number) => {
    const safe = Math.max(0, Math.min(100_000, Math.floor(next || 0)));
    setQuantities((prev) => ({ ...prev, [denom]: safe }));
  };

  const handleAmountChange = (raw: string) => {
    const digitsOnly = raw.replace(/\D/g, "");
    setAmountInput(digitsOnly);
    const parsed = Number.parseInt(digitsOnly || "0", 10) || 0;
    if (
      parsed >= MIN_CASH_BUYIN_INR &&
      parsed <= 100_000_000 &&
      parsed % CASH_BUYIN_STEP_INR === 0
    ) {
      setQuantities(autoSplitAmount(cashToChips(parsed)));
    } else {
      setQuantities(emptyQuantities());
    }
  };

  const fillWithSingleCoin = (denom: number) => {
    if (targetChipPoints < denom) return;
    const count = Math.min(100_000, Math.floor(targetChipPoints / denom));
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
    setQuantities(autoSplitAmount(cashToChips(amt)));
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadData();
    } finally {
      setRefreshing(false);
    }
  };

  React.useEffect(() => {
    return () => {
      if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    };
  }, [proofPreviewUrl]);

  const clearProofFile = () => {
    if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    setProofFile(null);
    setProofPreviewUrl(null);
    if (proofInputRef.current) proofInputRef.current.value = "";
  };

  const handleSelectProofFile = (file: File | null) => {
    if (!file) {
      clearProofFile();
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Upload a JPG, PNG, or WEBP photo.");
      if (proofInputRef.current) proofInputRef.current.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("UPI proof photo must be 5 MB or smaller.");
      if (proofInputRef.current) proofInputRef.current.value = "";
      return;
    }
    if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    setProofFile(file);
    setProofPreviewUrl(URL.createObjectURL(file));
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
          ...(effectiveCallTime && effectiveCallTime > 0
            ? { callTimeMinutes: effectiveCallTime }
            : {}),
        }),
      });
      const result = (await response.json()) as {
        requestId?: string;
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

      if (paymentMethod === "UPI" && proofFile && result.requestId) {
        const fd = new FormData();
        fd.append("photo", proofFile);
        const upRes = await fetch(`/api/chip-requests/${result.requestId}/payment-proof`, {
          method: "POST",
          body: fd,
        });
        if (!upRes.ok) {
          const upErr = (await upRes.json().catch(() => ({}))) as { message?: string };
          toast.warning(
            `Request ${result.requestCode} saved, but UPI photo upload failed: ${upErr.message || "try again."}`
          );
        }
      }

      const stampLabel =
        result.submittedAtLabel ||
        (result.givenAt ? `${formatIstDateTime(result.givenAt)} IST` : formatIstLiveClock(Date.now()));
      toast.success(
        `${result.isExtraRequest ? "Extra chip request" : "Chip request"} ${result.requestCode} submitted (${requestedAmount.toLocaleString("en-IN")} → ${targetChipPoints.toLocaleString("en-IN")} pts) at ${stampLabel}.`
      );
      setLastSubmitted({
        requestCode: result.requestCode ?? "CR",
        playerName: selectedPlayer.fullName,
        amountInr: requestedAmount,
        submittedAtLabel: stampLabel,
      });
      setPaymentReference("");
      clearProofFile();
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

  const requestsPg = usePagination(filteredRequests, {
    initialPageSize: 10,
    resetKey: `${filterTab}|${historySearch}`,
  });

  return (
    <section aria-label="GR Chip Requests & Payment Pipeline" className="space-y-4">
      {loadError && (
        <ErrorBanner
          title="Could not refresh chip requests"
          message={loadError}
          onRetry={() => void handleRefresh()}
          isRetrying={refreshing}
        />
      )}
      {/* Compact Inline Summary Strip (form mode) or 4-Tile Strip (history mode) */}
      {showForm ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2 shadow-[0_4px_14px_-12px_rgba(15,23,42,0.16)]">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-950">
              <Clock3 className="h-3.5 w-3.5 text-amber-700" />
              Pending: <strong className="font-mono">{summary.pending}</strong>
              <span className="text-[10px] text-amber-800">
                ({showInr
                  ? `${(summary.pendingCashInr ?? summary.pendingValueInr * 100).toLocaleString("en-IN")}`
                  : formatChips(summary.pendingValueInr)})
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-950">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
              Verified: <strong className="font-mono">{summary.verified}</strong>
              <span className="text-[10px] text-emerald-800">
                ({showInr
                  ? `${(summary.verifiedCashInr ?? summary.verifiedValueInr * 100).toLocaleString("en-IN")}`
                  : formatChips(summary.verifiedValueInr)})
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#F0B8C2] bg-[#FDF2F4] px-2.5 py-1 font-semibold text-[#A84D5F]">
              <Sparkles className="h-3.5 w-3.5 text-[#C9687A]" />
              Extra: <strong className="font-mono">{summary.extraCount}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1 font-semibold text-[#4B5563]">
              <XCircle className="h-3.5 w-3.5 text-[#6B7280]" />
              Rejected/Cancelled: <strong className="font-mono">{summary.rejected + summary.cancelled}</strong>
            </span>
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
      ) : (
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
              {showInr
                ? `${(summary.pendingCashInr ?? summary.pendingValueInr * 100).toLocaleString("en-IN")} cash (${summary.pendingValueInr.toLocaleString("en-IN")} chips) awaiting`
                : `${formatChips(summary.pendingValueInr)} awaiting verification`}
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
              {showInr
                ? `${(summary.verifiedCashInr ?? summary.verifiedValueInr * 100).toLocaleString("en-IN")} cash (${summary.verifiedValueInr.toLocaleString("en-IN")} chips) verified`
                : `${formatChips(summary.verifiedValueInr)} verified`}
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
      )}

      {/* Left-Right GR Chip Request Composer (GAME_RUNNER / SUPER_ADMIN) */}
      {showForm && (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
          {/* LEFT STICKY COLUMN: Checked-In Players */}
          <aside className="xl:sticky xl:top-20 xl:col-span-4">
            <Card className="overflow-hidden border-[#E5E7EB] bg-white shadow-[0_8px_24px_-16px_rgba(15,23,42,0.14)]">
              <CardHeader className="space-y-2.5 border-b border-[#E5E7EB] bg-[#FDF2F4]/55 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm font-bold text-[#111827]">
                    Checked-In Players ({activePlayers.length})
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
                {loading ? (
                  <div className="space-y-2 p-3">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="h-16 animate-pulse rounded-xl bg-[#FDF2F4]" />
                    ))}
                  </div>
                ) : matchingPlayers.length === 0 ? (
                  <div className="px-4 py-10 text-center text-xs text-[#6B7280]">
                    {activePlayers.length === 0
                      ? "No players checked in yet. Once Reception checks a player in, they appear here automatically."
                      : "No checked-in players match your search."}
                  </div>
                ) : (
                  <ul className="max-h-[calc(100vh-14.5rem)] divide-y divide-[#E5E7EB] overflow-y-auto">
                    {matchingPlayers.map((player) => {
                      const active = player.seatBookingId === selectedBookingId;
                      return (
                        <li key={player.seatBookingId}>
                          <button
                            type="button"
                            onClick={() => setSelectedBookingId(player.seatBookingId)}
                            className={`flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left transition ${
                              active
                                ? "border-l-4 border-l-[#C9687A] bg-[#FDF2F4]/85"
                                : "border-l-4 border-l-transparent bg-white hover:bg-[#F8FAFC]"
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
                              <div className="flex items-center justify-between gap-1.5">
                                <div className="flex min-w-0 items-center gap-1.5">
                                  <span className="shrink-0 rounded border border-[#F0B8C2] bg-white px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#A84D5F]">
                                    {player.playerCode}
                                  </span>
                                  <p className="truncate text-xs font-bold text-[#111827]">
                                    {player.fullName}
                                  </p>
                                </div>
                                {player.priorRequestCount > 0 && (
                                  <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                                    EXTRA
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 truncate text-[10px] text-[#4B5563]">
                                {player.tableName} · {player.chairs.join(", ") || "—"} · {player.zone}
                                {player.priorRequestCount > 0
                                  ? ` · ${player.priorRequestCount} prior`
                                  : ""}
                              </p>
                              {(player.balanceInr ?? 0) > 0 && (
                                <p className="mt-1 inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700">
                                  <Wallet className="h-2.5 w-2.5" />
                                  Bal:{" "}
                                  {showInr
                                    ? (player.balanceInr ?? 0).toLocaleString("en-IN")
                                    : formatChips(inrToChips(player.balanceInr ?? 0))}
                                </p>
                              )}
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          </aside>

          {/* RIGHT COLUMN: Request Composer */}
          <div className="xl:col-span-8">
            <Card className="border-[#E5E7EB] bg-white shadow-[0_8px_24px_-16px_rgba(15,23,42,0.14)]">
              <form onSubmit={handleSubmit}>
                {/* Selected Player Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] bg-[#FDF2F4]/55 px-4 py-3">
                  {selectedPlayer ? (
                    <>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-[#F0B8C2] bg-[#C9687A] text-white">
                          {selectedPlayer.profilePhotoUrl ? (
                            <Image
                              src={selectedPlayer.profilePhotoUrl}
                              alt={selectedPlayer.fullName}
                              width={40}
                              height={40}
                              unoptimized
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span className="grid h-full w-full place-items-center text-xs font-bold">
                              {initials(selectedPlayer.fullName)}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded border border-[#F0B8C2] bg-white px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#A84D5F]">
                              {selectedPlayer.playerCode}
                            </span>
                            <h2 className="truncate text-sm font-bold text-[#111827]">
                              {selectedPlayer.fullName}
                            </h2>
                            {selectedPlayer.priorRequestCount > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                <Sparkles className="h-2.5 w-2.5" />
                                Extra (#{selectedPlayer.priorRequestCount + 1})
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#4B5563]">
                            <Armchair className="h-3 w-3 text-[#A84D5F]" />
                            {formatTableHeading(selectedPlayer.zone, selectedPlayer.tableName)} (
                            {selectedPlayer.chairs.join(", ") || "No seat"})
                            {(selectedPlayer.balanceInr ?? 0) > 0 && (
                              <>
                                <span>·</span>
                                <span className="font-mono font-bold text-emerald-700">
                                  Bal:{" "}
                                  {showInr
                                    ? (selectedPlayer.balanceInr ?? 0).toLocaleString("en-IN")
                                    : formatChips(inrToChips(selectedPlayer.balanceInr ?? 0))}
                                </span>
                              </>
                            )}
                            <span>·</span>
                            <Link
                              href={`/players/${selectedPlayer.playerId}`}
                              className="font-semibold text-[#A84D5F] hover:underline"
                            >
                              Full Profile →
                            </Link>
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          leftIcon={<ArrowLeftRight className="h-3.5 w-3.5 text-[#A84D5F]" />}
                          onClick={() =>
                            setSeatTarget({
                              seatBookingId: selectedPlayer.seatBookingId,
                              playerCode: selectedPlayer.playerCode,
                              playerName: selectedPlayer.fullName,
                              tableId: selectedPlayer.tableId,
                              tableLabel: selectedPlayer.tableName,
                              chairs: selectedPlayer.chairs,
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
                    </>
                  ) : (
                    <p className="text-xs font-semibold text-[#6B7280]">
                      Select a checked-in player on the left to start a chip request.
                    </p>
                  )}
                </div>

                <CardContent className="space-y-4 p-4">
                  {/* Step 1: Cash Invested & Quick Presets */}
                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-end">
                    <div className="lg:col-span-5">
                      <label
                        htmlFor="gr-req-amount"
                        className="text-[11px] font-bold uppercase tracking-wide text-[#A84D5F]"
                      >
                        1. Cash Received (÷ {CHIP_CASH_RATIO} = Chip Points)
                      </label>
                      <div className="relative mt-1">
                        <input
                          id="gr-req-amount"
                          type="text"
                          inputMode="numeric"
                          placeholder="e.g. 15000"
                          value={amountInput}
                          onChange={(e) => handleAmountChange(e.target.value)}
                          className="h-10 w-full rounded-xl border border-[#F0B8C2] bg-white pl-3 pr-28 font-mono text-base font-bold text-[#111827] outline-none transition focus:border-[#C9687A] focus:ring-2 focus:ring-[#C9687A]/20"
                        />
                        <span
                          className={`pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 font-mono text-[10px] font-bold ${
                            isCashStepValid
                              ? "bg-blue-50 text-blue-900"
                              : "bg-amber-50 text-amber-900"
                          }`}
                        >
                          {requestedAmount <= 0
                            ? "× 100"
                            : isCashStepValid
                              ? `→ ${targetChipPoints.toLocaleString("en-IN")} ch`
                              : "Mult. 5,000"}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 lg:col-span-7">
                      {QUICK_AMOUNTS.map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => applyPreset(amt)}
                          className={`cursor-pointer rounded-lg border px-2 py-1.5 font-mono text-[11px] font-semibold transition ${
                            requestedAmount === amt
                              ? "border-[#C9687A] bg-[#C9687A] text-white"
                              : "border-[#E5E7EB] bg-[#F8FAFC] text-[#374151] hover:border-[#C9687A]"
                          }`}
                        >
                          {amt.toLocaleString("en-IN")} → {cashToChips(amt)}
                        </button>
                      ))}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!isCashStepValid}
                        onClick={() => setQuantities(autoSplitAmount(targetChipPoints))}
                      >
                        Auto-split
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!isCashStepValid}
                        onClick={() => setQuantities(greedySplitAmount(targetChipPoints))}
                      >
                        Big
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

                  {/* Step 2: Official 6 Physical Chip Denominations */}
                  <div className="space-y-2 border-t border-[#E5E7EB] pt-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-[#A84D5F]">
                        2. Pick Physical Coins (Official 6 Colors)
                      </span>
                      <span className="text-[10px] text-[#6B7280]">
                        Tap <strong className="text-[#A84D5F]">All</strong> to put the entire request in one color
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {CLUB_COINS.map((coin) => {
                        const qty = quantities[coin.denomination] ?? 0;
                        const subtotal = qty * coin.denomination;
                        const canFillAll = targetChipPoints >= coin.denomination;
                        const fillCount = canFillAll
                          ? Math.min(100_000, Math.floor(targetChipPoints / coin.denomination))
                          : 0;
                        const isExactFill =
                          canFillAll && targetChipPoints % coin.denomination === 0;
                        const isAlreadyAll =
                          canFillAll &&
                          qty === fillCount &&
                          totalChipValue === fillCount * coin.denomination;
                        return (
                          <div
                            key={coin.denomination}
                            className={`flex flex-col gap-2 rounded-xl border p-2.5 transition ${
                              qty > 0
                                ? "border-[#C9687A] bg-[#FDF2F4]/60"
                                : "border-[#E5E7EB] bg-[#F8FAFC]/70"
                            } ${coin.isBigCoin ? "ring-1 ring-amber-400/60" : ""}`}
                          >
                            <div className="flex items-center gap-2.5">
                              <PokerChipIcon
                                tone={coin.tone}
                                label={coin.faceLabel}
                                size="sm"
                                big={coin.isBigCoin}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1">
                                  <p className="truncate text-[11px] font-bold text-[#111827]">
                                    {coin.colorName} · {coin.priceLabel}
                                  </p>
                                  {coin.isBigCoin && (
                                    <span className="shrink-0 rounded-full bg-purple-100 px-1.5 py-0.5 text-[8px] font-bold text-purple-800">
                                      BIG
                                    </span>
                                  )}
                                </div>
                                <p className="font-mono text-[10px] font-semibold text-[#A84D5F] tabular-nums">
                                  = {subtotal.toLocaleString("en-IN")}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-1.5 border-t border-[#E5E7EB]/80 pt-2">
                              <button
                                type="button"
                                disabled={!canFillAll}
                                onClick={() => fillWithSingleCoin(coin.denomination)}
                                className={`cursor-pointer rounded-md border px-2 py-1 text-[10px] font-bold whitespace-nowrap transition ${
                                  !canFillAll
                                    ? "cursor-not-allowed border-[#E5E7EB] bg-[#F3F4F6] text-[#9CA3AF]"
                                    : isAlreadyAll
                                      ? "border-[#C9687A] bg-[#C9687A] text-white"
                                      : "border-[#F0B8C2] bg-white text-[#A84D5F] hover:border-[#C9687A] hover:bg-[#FDF2F4]"
                                }`}
                              >
                                {!canFillAll
                                  ? `Min ${coin.priceLabel}`
                                  : isExactFill
                                    ? `All (${fillCount}×)`
                                    : `Fill (${fillCount}×)`}
                              </button>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  aria-label={`Decrease ${coin.colorName} chips`}
                                  onClick={() => setCoinQty(coin.denomination, qty - 1)}
                                  className="grid h-7 w-7 cursor-pointer place-items-center rounded-md border border-[#E5E7EB] bg-white text-[#374151] hover:border-[#C9687A]"
                                >
                                  <Minus className="h-3 w-3" />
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
                                  className="h-7 w-12 rounded-md border border-[#E5E7EB] bg-white text-center font-mono text-xs font-bold text-[#111827] placeholder:text-[#9CA3AF] outline-none focus:border-[#C9687A]"
                                />
                                <button
                                  type="button"
                                  aria-label={`Increase ${coin.colorName} chips`}
                                  onClick={() => setCoinQty(coin.denomination, qty + 1)}
                                  className="grid h-7 w-7 cursor-pointer place-items-center rounded-md border border-[#E5E7EB] bg-white text-[#374151] hover:border-[#C9687A]"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Live Coin Match Strip */}
                    <div
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs ${
                        isAmountValid
                          ? "border-emerald-200 bg-emerald-50/75 text-emerald-950"
                          : "border-amber-200 bg-amber-50/75 text-amber-950"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span>
                          Total:{" "}
                          <strong className="font-mono font-extrabold tabular-nums">
                            {formatChips(totalChipValue)}
                          </strong>
                          {showInr && (
                            <span className="ml-1 font-mono text-[10px] opacity-80">
                              ({chipsToCash(totalChipValue).toLocaleString("en-IN")} cash)
                            </span>
                          )}
                        </span>
                        <span className="font-mono text-[10px] opacity-80">
                          {totalChipCount} {totalChipCount === 1 ? "coin" : "coins"}
                        </span>
                        {breakdownLabel && (
                          <span className="rounded border border-current/15 bg-white/80 px-2 py-0.5 font-mono text-[10px] font-semibold">
                            {breakdownLabel}
                          </span>
                        )}
                      </div>
                      {isAmountValid ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Exact Match
                        </span>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-900">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            {!isCashStepValid
                              ? "Use multiple of 5,000"
                              : diff > 0
                                ? `${diff.toLocaleString("en-IN")} over`
                                : `${Math.abs(diff).toLocaleString("en-IN")} left`}
                          </span>
                          {isCashStepValid && (
                            <button
                              type="button"
                              onClick={
                                diff < 0
                                  ? fillRemainingCoins
                                  : () => setQuantities(autoSplitAmount(targetChipPoints))
                              }
                              className="cursor-pointer rounded border border-amber-400 bg-white px-2 py-0.5 text-[10px] font-bold text-amber-950 hover:bg-amber-100"
                            >
                              {diff < 0 ? `Fill ${Math.abs(diff)}` : "Auto-split"}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Step 2b: Call Time (Required before starting game / first buy-in) */}
                  <div className="border-t border-[#E5E7EB] pt-3.5">
                    <CallTimePicker
                      compact
                      required={needsCallTime}
                      label={
                        needsCallTime
                          ? "Call Time — Required before starting game"
                          : `Call Time (Current: ${formatCallTime(selectedPlayer?.plannedMinutes ?? null)} · optional update)`
                      }
                      valueMinutes={effectiveCallTime}
                      onChangeMinutes={(mins) => setCallTimeMinutes(mins)}
                    />
                  </div>

                  {/* Step 3: Payment Method, Ref, Auto Clock & Note */}
                  <div className="grid grid-cols-1 gap-3 border-t border-[#E5E7EB] pt-3.5 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1 sm:col-span-2 lg:col-span-1">
                      <label className="text-[11px] font-bold uppercase tracking-wide text-[#A84D5F]">
                        3. Payment
                      </label>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: "CASH", label: "Cash", icon: Banknote },
                            { id: "UPI", label: "UPI", icon: CreditCard },
                            { id: "BALANCE", label: "Wallet", icon: Wallet },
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
                                  setPaymentReference("Wallet Balance");
                                } else if (!isBal && (paymentReference === "Club Balance" || paymentReference === "Wallet Balance")) {
                                  setPaymentReference("");
                                }
                              }}
                              className={`inline-flex h-9 cursor-pointer items-center justify-center gap-1 rounded-lg border px-1.5 text-[11px] font-bold transition ${
                                active
                                  ? isBal
                                    ? "border-emerald-600 bg-emerald-600 text-white"
                                    : "border-[#C9687A] bg-[#C9687A] text-white"
                                  : "border-[#E5E7EB] bg-[#F8FAFC] text-[#374151] hover:border-[#C9687A]"
                              }`}
                            >
                              <Icon className="h-3 w-3 shrink-0" />
                              <span>{m.label}</span>
                            </button>
                          );
                        })}
                      </div>
                      {paymentMethod === "BALANCE" && (
                        <div className="flex flex-wrap items-center justify-between gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2 py-1 text-[10px]">
                          <span className="font-semibold text-emerald-900">
                            Wallet Avail:{" "}
                            <strong className="font-mono">
                              {showInr
                                ? `${playerBalanceInr.toLocaleString("en-IN")} INR`
                                : formatChips(inrToChips(playerBalanceInr))}
                            </strong>
                          </span>
                          {playerBalanceInr >= MIN_CASH_BUYIN_INR && (
                            <button
                              type="button"
                              onClick={() => {
                                const usable =
                                  Math.floor(playerBalanceInr / CASH_BUYIN_STEP_INR) *
                                  CASH_BUYIN_STEP_INR;
                                applyPreset(usable);
                              }}
                              className="cursor-pointer rounded bg-emerald-600 px-1.5 py-0.5 font-bold text-white hover:bg-emerald-700"
                            >
                              Use Max
                            </button>
                          )}
                          {isBalanceShort && (
                            <span className="w-full font-semibold text-red-700">
                              Insufficient balance.
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="gr-pay-ref" className="text-[11px] font-semibold text-[#374151]">
                        Ref ID {paymentMethod === "UPI" && <span className="text-red-600">*</span>}
                      </label>
                      <input
                        id="gr-pay-ref"
                        maxLength={80}
                        value={paymentReference}
                        onChange={(e) => setPaymentReference(e.target.value)}
                        placeholder={
                          paymentMethod === "UPI"
                            ? "UPI UTR / Ref ID"
                            : paymentMethod === "BALANCE"
                              ? "Wallet Balance"
                              : "Cash slip (opt)"
                        }
                        className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 font-mono text-xs text-[#111827] outline-none focus:border-[#C9687A]"
                      />
                    </div>

                    <div className="space-y-1">
                      <span className="block text-[11px] font-semibold text-[#374151]">
                        Submit Time <span className="text-[10px] font-bold text-emerald-700">(Auto)</span>
                      </span>
                      <div className="flex h-9 w-full items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/60 px-2.5 font-mono text-[10px] font-semibold text-emerald-950">
                        <Clock3 className="h-3 w-3 shrink-0 text-emerald-700" />
                        <span className="truncate tabular-nums">
                          {liveClock || "Auto IST"}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="gr-note" className="text-[11px] font-semibold text-[#374151]">
                        Note <span className="text-[#6B7280]">(opt)</span>
                      </label>
                      <input
                        id="gr-note"
                        maxLength={300}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Table remark..."
                        className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-[#111827] outline-none focus:border-[#C9687A]"
                      />
                    </div>
                  </div>

                  {/* UPI Payment Proof Photo Upload (Saved as binary bytea in PostgreSQL) */}
                  {paymentMethod === "UPI" && (
                    <div className="flex flex-col gap-2.5 rounded-xl border border-blue-200 bg-blue-50/50 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-2.5">
                        {proofPreviewUrl ? (
                          <img
                            src={proofPreviewUrl}
                            alt="UPI payment proof preview"
                            className="h-12 w-12 shrink-0 rounded-lg border border-blue-200 bg-white object-cover"
                          />
                        ) : (
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-blue-200 bg-white text-blue-700">
                            <ImageIcon className="h-4 w-4" />
                          </span>
                        )}
                        <div className="text-xs">
                          <p className="font-bold text-blue-950">
                            UPI Proof Photo{" "}
                            <span className="font-normal text-blue-700">(JPG/PNG/WebP, max 5 MB)</span>
                          </p>
                          <p className="text-[10px] text-blue-800">
                            {proofFile
                              ? `${proofFile.name} (${Math.max(1, Math.round(proofFile.size / 1024))} KB) — saved in DB`
                              : "Optional: attach UPI confirmation screenshot."}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <input
                          ref={proofInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => handleSelectProofFile(e.target.files?.[0] ?? null)}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          leftIcon={<Upload className="h-3 w-3" />}
                          onClick={() => proofInputRef.current?.click()}
                        >
                          {proofFile ? "Change" : "Upload"}
                        </Button>
                        {proofFile && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            leftIcon={<X className="h-3 w-3" />}
                            onClick={clearProofFile}
                          >
                            Remove
                          </Button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Last Submitted Confirmation Banner */}
                  {lastSubmitted && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/75 px-3.5 py-2 text-xs text-emerald-950">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                        <span>
                          Sent <strong className="font-mono">{lastSubmitted.requestCode}</strong> ·{" "}
                          <strong>{lastSubmitted.playerName}</strong> (
                          {showInr
                            ? `${lastSubmitted.amountInr.toLocaleString("en-IN")} → ${formatChips(cashToChips(lastSubmitted.amountInr))}`
                            : formatChips(cashToChips(lastSubmitted.amountInr))}
                          )
                        </span>
                      </div>
                      <span className="rounded border border-emerald-200 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                        {lastSubmitted.submittedAtLabel}
                      </span>
                    </div>
                  )}
                </CardContent>

                {/* Sticky-style Clean Submit Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
                  <p className="text-[11px] text-[#4B5563]">
                    Sent to Cashier as <strong className="text-amber-800">Pending</strong> · auto IST timestamp &amp; <span className="font-mono">CR-...</span> ID.
                  </p>
                  <Button
                    type="submit"
                    variant="primary"
                    isLoading={submitting}
                    disabled={!canSubmit}
                    leftIcon={<Send className="h-4 w-4" />}
                  >
                    {selectedPlayer && selectedPlayer.priorRequestCount > 0
                      ? "Submit Extra Request"
                      : "Send Request to Cashier"}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        </div>
      )}

      {/* Chip Request History & Status Tracker (Visible to GR, Cashier, Super Admin) */}
      {showHistory && (
      <div ref={historyRef}>
      <Card className="overflow-hidden border-[#E5E7EB] bg-white shadow-[0_8px_24px_-14px_rgba(15,23,42,0.12)]">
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
            <div className="p-3">
              <TableSkeleton rows={6} columns={isGameRunner ? 8 : 7} />
            </div>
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
                    <th className="px-3 py-2.5 text-right">Invested / Chips</th>
                    <th className="px-3 py-2.5">Payment / Ref</th>
                    <th className="px-3 py-2.5">GR / Cashier</th>
                    <th className="px-3 py-2.5">Status</th>
                    {isGameRunner && (
                      <th className="px-4 py-2.5 text-right">Action</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] bg-white">
                  {requestsPg.pageItems.map((req) => {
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
                          {showInr && (
                            <p className="font-mono font-bold text-[#111827] tabular-nums">
                              {req.requestedAmountInr.toLocaleString("en-IN")}
                            </p>
                          )}
                          <p className={`font-mono font-semibold tabular-nums ${showInr ? "text-[10px] text-[#A84D5F]" : "text-xs font-bold text-[#111827]"}`}>
                            {formatChips(req.totalChipValueInr)} · {req.totalChipCount}c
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
                          {req.hasPaymentProof && req.paymentProofUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setProofLightbox({
                                  requestCode: req.requestCode,
                                  url: req.paymentProofUrl!,
                                  fileName: req.paymentProofFileName,
                                })
                              }
                              className="mt-1 inline-flex cursor-pointer items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-800 hover:bg-blue-100"
                            >
                              <ImageIcon className="h-3 w-3" />
                              View Proof
                            </button>
                          )}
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
          {!loading && (
            <Pagination
              page={requestsPg.page}
              pageSize={requestsPg.pageSize}
              totalItems={requestsPg.totalItems}
              totalPages={requestsPg.totalPages}
              onPageChange={requestsPg.setPage}
              onPageSizeChange={requestsPg.setPageSize}
              pageSizeOptions={[10, 25, 50]}
              itemLabel="requests"
              scrollTargetRef={historyRef}
            />
          )}
        </CardContent>
      </Card>
      </div>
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
                  {cancelTarget.playerName} ·{" "}
                  {showInr
                    ? `${cancelTarget.requestedAmountInr.toLocaleString("en-IN")} cash → `
                    : ""}
                  {formatChips(cancelTarget.totalChipValueInr)} ({cancelTarget.paymentMethod})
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

      {proofLightbox && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="UPI payment proof preview"
        >
          <div
            className="fixed inset-0 bg-[#111827]/70 backdrop-blur-[2px]"
            onClick={() => setProofLightbox(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-2xl overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#111827]">
                  UPI Payment Proof · {proofLightbox.requestCode}
                </h3>
                {proofLightbox.fileName && (
                  <p className="text-[11px] text-[#6B7280]">{proofLightbox.fileName}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setProofLightbox(null)}
                className="cursor-pointer rounded-lg p-1.5 text-[#6B7280] hover:bg-[#FDF2F4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={proofLightbox.url}
              alt={`UPI proof for ${proofLightbox.requestCode}`}
              className="max-h-[75vh] w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] object-contain"
            />
          </div>
        </div>
      )}

      <ChangeSeatModal
        target={seatTarget}
        onClose={() => setSeatTarget(null)}
        onChanged={loadData}
      />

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

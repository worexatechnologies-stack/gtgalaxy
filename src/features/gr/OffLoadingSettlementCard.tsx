"use client";

import * as React from "react";
import { Banknote, Trophy, Wallet } from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import { CLUB_COINS, PokerChipIcon } from "@/features/tokens/ChipTokenVisual";
import { useCreateWithdrawalMutation } from "@/hooks/useAccountingQueries";
import { canSeeExactInr, formatChips, inrToChips } from "@/lib/currencyDisplay";
import { useAuthStore } from "@/store";

const DENOMS_DESC = [25000, 5000, 1000, 500, 100, 50] as const;

function autoSplitCoins(totalChips: number): Record<number, number> {
  const res: Record<number, number> = { 50: 0, 100: 0, 500: 0, 1000: 0, 5000: 0, 25000: 0 };
  let rem = Math.max(0, Math.floor(totalChips));
  for (const d of DENOMS_DESC) {
    if (rem >= d) {
      res[d] = Math.floor(rem / d);
      rem -= res[d] * d;
    }
  }
  return res;
}

function fmt(n: number) {
  return Math.round(n || 0).toLocaleString("en-IN");
}

export interface OffLoadingPlayerCandidate {
  seatBookingId: string;
  playerId: string;
  playerCode: string;
  playerName: string;
  tableLabel: string;
  availableBalanceInr: number;
  availableTokens: number;
  eligibleProfitOnlyInr: number;
  totalInvestedInr: number;
  roundsWinInr?: number;
  roundsLossInr?: number;
}

export function OffLoadingSettlementCard({
  player,
  headerActions,
  onSubmitted,
}: {
  player: OffLoadingPlayerCandidate;
  headerActions?: React.ReactNode;
  onSubmitted?: () => void | Promise<void>;
}) {
  const user = useAuthStore((s) => s.user);
  const canSubmit = user?.role === "GAME_RUNNER" || user?.role === "SUPER_ADMIN";
  const canGiveBonus = user?.role === "GAME_RUNNER" || user?.role === "SUPER_ADMIN";
  const showInr = canSeeExactInr(user?.role);

  const [wdCategory, setWdCategory] = React.useState<"PROFIT_ONLY" | "FULL_BALANCE">(
    player.eligibleProfitOnlyInr > 0 ? "PROFIT_ONLY" : "FULL_BALANCE"
  );
  const [walletInput, setWalletInput] = React.useState("0");
  const [cashInput, setCashInput] = React.useState("0");
  const [wdCoins, setWdCoins] = React.useState<Record<number, number>>({
    50: 0,
    100: 0,
    500: 0,
    1000: 0,
    5000: 0,
    25000: 0,
  });
  const [bonusChips, setBonusChips] = React.useState("");
  const [bonusReason, setBonusReason] = React.useState("");
  const [wdNote, setWdNote] = React.useState("");
  const createWithdrawal = useCreateWithdrawalMutation();
  const submitting = createWithdrawal.isPending;

  const wdAmountInr =
    wdCategory === "PROFIT_ONLY"
      ? player.eligibleProfitOnlyInr
      : player.availableBalanceInr;
  const wdChips = inrToChips(wdAmountInr);
  const wdRemainingInr = Math.max(0, player.availableBalanceInr - wdAmountInr);
  const needsCoinSplit = wdChips >= 50 && wdChips % 50 === 0;
  const wdCoinSum = CLUB_COINS.reduce(
    (s, c) => s + (wdCoins[c.denomination] ?? 0) * c.denomination,
    0
  );
  const coinsExactMatch = !needsCoinSplit || wdCoinSum === wdChips;

  const parseTokenField = (raw: string): number => {
    const trimmed = raw.trim();
    if (trimmed === "") return 0;
    if (!/^-?\d+$/.test(trimmed)) return NaN;
    return Number.parseInt(trimmed, 10);
  };
  const walletTok = parseTokenField(walletInput);
  const cashTok = parseTokenField(cashInput);
  const splitNegative =
    (Number.isFinite(walletTok) && walletTok < 0) ||
    (Number.isFinite(cashTok) && cashTok < 0);
  const splitInvalidInt = !Number.isFinite(walletTok) || !Number.isFinite(cashTok);
  const splitSum =
    Number.isFinite(walletTok) && Number.isFinite(cashTok) ? walletTok + cashTok : -1;
  const splitMismatch = wdChips > 0 && (splitInvalidInt || splitNegative || splitSum !== wdChips);
  const wdMethod: "CASH" | "WALLET" | "SPLIT" =
    !splitMismatch && walletTok === wdChips
      ? "WALLET"
      : !splitMismatch && cashTok === wdChips
        ? "CASH"
        : "SPLIT";

  const applySplit = (w: number, c: number) => {
    setWalletInput(String(Math.max(0, Math.floor(w))));
    setCashInput(String(Math.max(0, Math.floor(c))));
  };

  const handleWalletChange = (raw: string) => {
    setWalletInput(raw);
    const trimmed = raw.trim();
    if (trimmed === "") {
      setCashInput(String(wdChips));
      return;
    }
    if (/^\d+$/.test(trimmed)) {
      const w = Number.parseInt(trimmed, 10);
      if (w >= 0 && w <= wdChips) {
        setCashInput(String(wdChips - w));
      }
    }
  };

  const handleCashChange = (raw: string) => {
    setCashInput(raw);
    const trimmed = raw.trim();
    if (trimmed === "") {
      setWalletInput(String(wdChips));
      return;
    }
    if (/^\d+$/.test(trimmed)) {
      const c = Number.parseInt(trimmed, 10);
      if (c >= 0 && c <= wdChips) {
        setWalletInput(String(wdChips - c));
      }
    }
  };

  const parsedBonusChips = Number.parseInt(bonusChips.trim() || "0", 10) || 0;
  const bonusInvalid =
    canGiveBonus && parsedBonusChips > 0 && bonusReason.trim().length < 3;

  React.useEffect(() => {
    setWdCategory(player.eligibleProfitOnlyInr > 0 ? "PROFIT_ONLY" : "FULL_BALANCE");
    setBonusChips("");
    setBonusReason("");
    setWdNote("");
  }, [player.seatBookingId, player.eligibleProfitOnlyInr]);

  React.useEffect(() => {
    setWalletInput("0");
    setCashInput(String(wdChips));
  }, [player.seatBookingId, wdCategory, wdChips]);

  React.useEffect(() => {
    setWdCoins(
      needsCoinSplit
        ? autoSplitCoins(wdChips)
        : { 50: 0, 100: 0, 500: 0, 1000: 0, 5000: 0, 25000: 0 }
    );
  }, [needsCoinSplit, wdChips, player.seatBookingId, wdCategory]);

  const displayAmount = (inrVal: number, explicitChips?: number) => {
    if (showInr) return `${fmt(inrVal)} INR`;
    return formatChips(
      typeof explicitChips === "number" ? explicitChips : inrToChips(inrVal)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || wdAmountInr <= 0 || !coinsExactMatch || splitMismatch || bonusInvalid) return;
    try {
      const returnedChipBreakdown = needsCoinSplit
        ? CLUB_COINS.map((c) => ({
            denomination: c.denomination,
            quantity: wdCoins[c.denomination] ?? 0,
          })).filter((c) => c.quantity > 0)
        : [];
      const result = await createWithdrawal.mutateAsync({
        playerId: player.playerId,
        seatBookingId: player.seatBookingId,
        category: wdCategory,
        paymentMethod: wdMethod,
        walletTokens: walletTok,
        cashTokens: cashTok,
        amountInr: wdAmountInr,
        returnedChipBreakdown:
          returnedChipBreakdown.length > 0 ? returnedChipBreakdown : undefined,
        ...(canGiveBonus && parsedBonusChips > 0
          ? { bonusChips: parsedBonusChips, bonusReason: bonusReason.trim() }
          : {}),
        note: wdNote.trim() || undefined,
      });
      const splitLabel =
        wdMethod === "SPLIT"
          ? `SPLIT (${walletTok}W / ${cashTok}C)`
          : wdMethod;
      toast.success(
        showInr
          ? `Off loading ${result.withdrawal?.settlementCode} (${fmt(wdAmountInr)} INR · ${splitLabel})${parsedBonusChips > 0 ? ` + ${parsedBonusChips} chips bonus` : ""} sent to Cashier.`
          : `Off loading ${result.withdrawal?.settlementCode} (${formatChips(wdChips)} · ${splitLabel})${parsedBonusChips > 0 ? ` + ${parsedBonusChips} chips bonus` : ""} sent to Cashier.`
      );
      setWdNote("");
      setBonusChips("");
      setBonusReason("");
      await onSubmitted?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Off loading failed.");
    }
  };

  const sessionWinInr = player.roundsWinInr ?? 0;
  const sessionLossInr = player.roundsLossInr ?? 0;
  const sessionNetInr = sessionWinInr - sessionLossInr;

  return (
    <Card className="border-[#E5E7EB] bg-white shadow-[0_8px_24px_-16px_rgba(15,23,42,0.14)]">
      <CardHeader className="border-b border-[#E5E7EB] bg-[#FDF2F4]/55 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex flex-wrap items-center gap-2 text-sm text-[#111827]">
              <Wallet className="h-4 w-4 text-[#A84D5F]" />
              <span>Off Loading → Send to Cashier</span>
              <span className="rounded-md border border-[#F0B8C2] bg-white px-1.5 py-0.5 font-mono text-[11px] font-extrabold text-[#A84D5F]">
                {player.playerCode}
              </span>
              <span className="font-normal text-[#4B5563]">· {player.playerName}</span>
            </CardTitle>
            <CardDescription className="mt-0.5 text-[11px] text-[#4B5563]">
              Pick Winning Only (stays seated) or Full Off Loading (closes session after payout).
            </CardDescription>
          </div>
          {headerActions && <div className="flex flex-wrap items-center gap-1.5">{headerActions}</div>}
        </div>
      </CardHeader>
      <CardContent className="p-4">
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setWdCategory("PROFIT_ONLY")}
              className={`cursor-pointer rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                wdCategory === "PROFIT_ONLY"
                  ? "border-[#C9687A] bg-[#FDF2F4] ring-2 ring-[#C9687A]/20"
                  : "border-[#E5E7EB] bg-white hover:border-[#F0B8C2]"
              }`}
            >
              <p className="font-bold text-[#111827]">Winning Only</p>
              <p className="font-mono text-base font-extrabold text-emerald-700">
                {displayAmount(player.eligibleProfitOnlyInr)}
              </p>
              <p className="text-[10px] text-[#6B7280]">Keeps buy-in &amp; seat open</p>
            </button>
            <button
              type="button"
              onClick={() => setWdCategory("FULL_BALANCE")}
              className={`cursor-pointer rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                wdCategory === "FULL_BALANCE"
                  ? "border-[#C9687A] bg-[#FDF2F4] ring-2 ring-[#C9687A]/20"
                  : "border-[#E5E7EB] bg-white hover:border-[#F0B8C2]"
              }`}
            >
              <p className="font-bold text-[#111827]">Full Off Loading</p>
              <p className="font-mono text-base font-extrabold text-[#111827]">
                {displayAmount(player.availableBalanceInr, player.availableTokens)}
              </p>
              <p className="text-[10px] text-[#6B7280]">Balance becomes 0 &amp; closes</p>
            </button>
          </div>

          {/* Two Settlement Options: Keep in Wallet + Cash Refund (exact split) */}
          <div className="space-y-2.5 rounded-xl border border-[#F0B8C2] bg-[#FDF2F4]/45 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold text-[#111827]">
                Split Returned Tokens · Keep in Wallet + Cash Refund
              </p>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  wdMethod === "WALLET"
                    ? "bg-purple-100 text-purple-800"
                    : wdMethod === "CASH"
                      ? "bg-[#111827] text-white"
                      : "bg-[#C9687A] text-white"
                }`}
              >
                {wdMethod === "WALLET"
                  ? "ALL WALLET"
                  : wdMethod === "CASH"
                    ? "ALL CASH"
                    : "SPLIT PAYOUT"}
              </span>
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={wdChips <= 0}
                onClick={() => applySplit(wdChips, 0)}
                className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[10px] font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  !splitMismatch && walletTok === wdChips && wdChips > 0
                    ? "border-purple-700 bg-purple-700 text-white"
                    : "border-[#E5E7EB] bg-white text-purple-800 hover:border-purple-400"
                }`}
              >
                All Wallet ({wdChips}W / 0C)
              </button>
              <button
                type="button"
                disabled={wdChips <= 0}
                onClick={() => applySplit(0, wdChips)}
                className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[10px] font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  !splitMismatch && cashTok === wdChips && wdChips > 0
                    ? "border-[#111827] bg-[#111827] text-white"
                    : "border-[#E5E7EB] bg-white text-[#111827] hover:border-[#111827]"
                }`}
              >
                All Cash (0W / {wdChips}C)
              </button>
              {wdChips >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    const halfW = Math.floor(wdChips / 2);
                    applySplit(halfW, wdChips - halfW);
                  }}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[10px] font-bold transition ${
                    !splitMismatch &&
                    walletTok === Math.floor(wdChips / 2) &&
                    cashTok === wdChips - Math.floor(wdChips / 2)
                      ? "border-[#C9687A] bg-[#C9687A] text-white"
                      : "border-[#E5E7EB] bg-white text-[#A84D5F] hover:border-[#C9687A]"
                  }`}
                >
                  50 / 50 ({Math.floor(wdChips / 2)}W / {wdChips - Math.floor(wdChips / 2)}C)
                </button>
              )}
              {wdChips >= 5 && (
                <button
                  type="button"
                  onClick={() => {
                    const sixtyW = Math.round(wdChips * 0.6);
                    applySplit(sixtyW, wdChips - sixtyW);
                  }}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[10px] font-bold transition ${
                    !splitMismatch &&
                    walletTok === Math.round(wdChips * 0.6) &&
                    cashTok === wdChips - Math.round(wdChips * 0.6)
                      ? "border-[#C9687A] bg-[#C9687A] text-white"
                      : "border-[#E5E7EB] bg-white text-[#A84D5F] hover:border-[#C9687A]"
                  }`}
                >
                  60 / 40 ({Math.round(wdChips * 0.6)}W / {wdChips - Math.round(wdChips * 0.6)}C)
                </button>
              )}
            </div>

            {/* Two Auto-Balancing Token Inputs */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="rounded-xl border border-purple-200 bg-white px-3 py-2">
                <span className="flex items-center justify-between gap-1 text-[11px] font-bold text-purple-900">
                  <span className="inline-flex items-center gap-1">
                    <Wallet className="h-3.5 w-3.5 text-purple-700" />
                    Keep in Wallet
                  </span>
                  <span className="font-mono text-[10px] font-normal text-purple-700">
                    {showInr && Number.isFinite(walletTok) && walletTok >= 0
                      ? `${fmt(walletTok * 100)} INR`
                      : "tokens"}
                  </span>
                </span>
                <input
                  type="number"
                  min={0}
                  max={wdChips}
                  step={1}
                  disabled={wdChips <= 0}
                  value={walletInput}
                  onChange={(e) => handleWalletChange(e.target.value)}
                  className={`mt-1 h-9 w-full rounded-lg border px-2.5 font-mono text-sm font-extrabold outline-none focus:border-purple-600 ${
                    splitMismatch ? "border-red-400 text-red-700" : "border-purple-200 text-[#111827]"
                  }`}
                  aria-label="Keep in Wallet tokens"
                />
              </label>

              <label className="rounded-xl border border-[#D1D5DB] bg-white px-3 py-2">
                <span className="flex items-center justify-between gap-1 text-[11px] font-bold text-[#111827]">
                  <span className="inline-flex items-center gap-1">
                    <Banknote className="h-3.5 w-3.5 text-[#111827]" />
                    Cash Refund
                  </span>
                  <span className="font-mono text-[10px] font-normal text-[#4B5563]">
                    {showInr && Number.isFinite(cashTok) && cashTok >= 0
                      ? `${fmt(cashTok * 100)} INR`
                      : "tokens"}
                  </span>
                </span>
                <input
                  type="number"
                  min={0}
                  max={wdChips}
                  step={1}
                  disabled={wdChips <= 0}
                  value={cashInput}
                  onChange={(e) => handleCashChange(e.target.value)}
                  className={`mt-1 h-9 w-full rounded-lg border px-2.5 font-mono text-sm font-extrabold outline-none focus:border-[#111827] ${
                    splitMismatch ? "border-red-400 text-red-700" : "border-[#E5E7EB] text-[#111827]"
                  }`}
                  aria-label="Cash Refund tokens"
                />
              </label>
            </div>

            {/* Live Equation / Validation Bar */}
            <div
              className={`flex flex-wrap items-center justify-between gap-1.5 rounded-lg border px-3 py-2 font-mono text-[11px] ${
                splitMismatch
                  ? "border-red-300 bg-red-50 text-red-800"
                  : "border-emerald-200 bg-emerald-50/80 text-emerald-950"
              }`}
            >
              <span>
                Wallet{" "}
                <strong>{Number.isFinite(walletTok) ? walletTok : "?"}</strong> + Cash{" "}
                <strong>{Number.isFinite(cashTok) ? cashTok : "?"}</strong> ={" "}
                <strong>{splitSum >= 0 ? splitSum : "?"}</strong> / {wdChips} tokens
              </span>
              <span className="text-[10px] font-bold">
                {splitNegative
                  ? "No negative tokens allowed"
                  : splitInvalidInt
                    ? "Enter whole numbers"
                    : splitMismatch
                      ? `Must equal ${wdChips} tokens`
                      : "Exact Match"}
              </span>
            </div>
          </div>

          <div className="space-y-1 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5 text-xs">
            <div className="flex justify-between text-[#4B5563]">
              <span>Buy-In Chips</span>
              <strong className="font-mono">{displayAmount(player.totalInvestedInr)}</strong>
            </div>
            {(sessionWinInr > 0 || sessionLossInr > 0) && (
              <div
                className={`flex justify-between ${
                  sessionNetInr > 0
                    ? "text-emerald-700"
                    : sessionNetInr < 0
                      ? "text-red-700"
                      : "text-[#4B5563]"
                }`}
              >
                <span>
                  Session Win / Loss
                  {sessionWinInr > 0 && sessionLossInr > 0
                    ? ` (+${inrToChips(sessionWinInr)} / −${inrToChips(sessionLossInr)})`
                    : ""}
                </span>
                <strong className="font-mono">
                  {sessionNetInr > 0 ? "+" : sessionNetInr < 0 ? "−" : ""}
                  {displayAmount(Math.abs(sessionNetInr))}
                </strong>
              </div>
            )}
            <div className="flex justify-between text-emerald-800">
              <span>Winning Eligible</span>
              <strong className="font-mono">{displayAmount(player.eligibleProfitOnlyInr)}</strong>
            </div>
            <div className="flex justify-between border-t border-[#E5E7EB] pt-1 text-[#A84D5F]">
              <span>Sending to Cashier</span>
              <strong className="font-mono">
                {showInr ? `${fmt(wdAmountInr)} INR (${wdChips} chips)` : formatChips(wdChips)}
              </strong>
            </div>
            <div className="flex justify-between font-bold text-[#111827]">
              <span>Remaining After</span>
              <span className="font-mono">
                {showInr
                  ? `${fmt(wdRemainingInr)} INR (${inrToChips(wdRemainingInr)} chips)`
                  : formatChips(inrToChips(wdRemainingInr))}
              </span>
            </div>
          </div>

          {wdAmountInr > 0 && needsCoinSplit && (
            <div className="space-y-2 rounded-xl border border-[#F0B8C2] bg-[#FDF2F4]/50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-[#A84D5F]">
                  Physical Coins to Confirm ({wdCoinSum} / {wdChips} chips)
                </span>
                <button
                  type="button"
                  onClick={() => setWdCoins(autoSplitCoins(wdChips))}
                  className="cursor-pointer font-semibold text-[#A84D5F] underline"
                >
                  Auto-Split
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {CLUB_COINS.map((coin) => {
                  const q = wdCoins[coin.denomination] ?? 0;
                  return (
                    <label
                      key={coin.denomination}
                      className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] ${
                        q > 0 ? "border-[#C9687A] bg-white" : "border-[#E5E7EB] bg-white/60"
                      }`}
                    >
                      <PokerChipIcon tone={coin.tone} label="" size="sm" className="h-4 w-4 shrink-0" />
                      <span className="font-semibold text-[#111827]">{coin.denomination}</span>
                      <input
                        type="number"
                        min={0}
                        max={100000}
                        value={q}
                        onChange={(e) => {
                          const val = Math.max(0, Math.floor(Number(e.target.value) || 0));
                          setWdCoins((prev) => ({ ...prev, [coin.denomination]: val }));
                        }}
                        className="ml-auto h-7 w-12 rounded border border-[#E5E7EB] px-1 text-center font-mono text-[11px] font-bold outline-none focus:border-[#C9687A]"
                      />
                    </label>
                  );
                })}
              </div>
              {!coinsExactMatch && (
                <p className="text-[10px] font-semibold text-red-700">
                  Coins total ({wdCoinSum}) must exactly equal {wdChips} chips.
                </p>
              )}
            </div>
          )}

          {/* Optional Bonus during Off Loading — GR & SUPER_ADMIN ONLY */}
          {canGiveBonus && (
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-900">
                <Trophy className="h-3.5 w-3.5 text-amber-700" />
                Bonus (Optional · GR / Super Admin Only)
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[140px_1fr]">
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={bonusChips}
                  onChange={(e) => setBonusChips(e.target.value)}
                  placeholder="Bonus chips"
                  className="h-9 rounded-lg border border-amber-200 bg-white px-2.5 font-mono text-xs font-bold outline-none focus:border-[#C9687A]"
                />
                <input
                  value={bonusReason}
                  onChange={(e) => setBonusReason(e.target.value)}
                  maxLength={200}
                  placeholder={
                    parsedBonusChips > 0
                      ? "Required: bonus reason (min 3 chars)"
                      : "Bonus reason (optional)"
                  }
                  className={`h-9 rounded-lg border bg-white px-2.5 text-xs outline-none focus:border-[#C9687A] ${
                    bonusInvalid ? "border-red-400" : "border-amber-200"
                  }`}
                />
              </div>
            </div>
          )}

          <input
            value={wdNote}
            onChange={(e) => setWdNote(e.target.value)}
            placeholder="Off loading note (optional)"
            className="h-10 w-full rounded-xl border border-[#E5E7EB] px-3 text-xs outline-none focus:border-[#C9687A]"
          />

          <Button
            type="submit"
            variant="gold"
            isLoading={submitting}
            disabled={
              !canSubmit ||
              submitting ||
              wdAmountInr <= 0 ||
              !coinsExactMatch ||
              splitMismatch ||
              bonusInvalid
            }
          >
            Send {wdCategory === "PROFIT_ONLY" ? "Winning Only" : "Full Off Loading"} (
            {wdMethod === "SPLIT" ? `SPLIT · ${walletTok}W / ${cashTok}C` : wdMethod})
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

"use client";

import * as React from "react";
import { ChevronDown, ChevronUp, History } from "lucide-react";
import { Card, CardContent, StatusBadge } from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { CoinChipLegend, PokerChipIcon, type ChipTone } from "./ChipTokenVisual";
import { MemberPhysicalChipsCard } from "./MemberPhysicalChipsCard";
import {
  TOKEN_CONVERSION_RATE_INR,
  TOKEN_TX_META,
  type TokenAllocationSummary,
  type TokenBalanceSummary,
  type TokenTransactionRecord,
} from "./types";

const EMPTY_BALANCE: TokenBalanceSummary = {
  totalAllocated: 0,
  availableTokens: 0,
  tokensAtTable: 0,
  tokensUsed: 0,
  tokensReturned: 0,
  totalAmountInr: 0,
  updatedAt: null,
};

const PLAIN_TX_LABELS: Record<TokenTransactionRecord["type"], string> = {
  ALLOCATION: "Added at Reception",
  MOVE_TO_TABLE: "Moved to Table",
  CHIPS_RECEIVED: "Returned to Wallet",
  CHIPS_RETURNED: "Cashed Out / Returned",
  CHIPS_USED: "Played at Table",
  TRANSFER_OUT: "Sent to Player",
  TRANSFER_IN: "Received from Player",
  REVERSAL: "Correction / Reversed",
};

export function MemberTokensSection() {
  const [balance, setBalance] = React.useState<TokenBalanceSummary>(EMPTY_BALANCE);
  const [allocations, setAllocations] = React.useState<TokenAllocationSummary[]>([]);
  const [transactions, setTransactions] = React.useState<TokenTransactionRecord[]>([]);
  const [showHistory, setShowHistory] = React.useState(false);

  const loadTokens = React.useCallback(async () => {
    try {
      const response = await fetch("/api/tokens/my", { cache: "no-store" });
      if (!response.ok) return;
      const result = (await response.json()) as {
        balance?: TokenBalanceSummary;
        allocations?: TokenAllocationSummary[];
        transactions?: TokenTransactionRecord[];
      };
      if (result.balance) setBalance(result.balance);
      setAllocations(result.allocations ?? []);
      setTransactions(result.transactions ?? []);
    } catch {
      // Non-blocking refresh
    }
  }, []);

  React.useEffect(() => {
    void loadTokens();
  }, [loadTokens]);

  useRealtimeRefresh(["tokens.updated", "checkin.updated"], loadTokens);

  const latestAllocation = allocations[0] ?? null;
  const totalPool = Math.max(
    1,
    balance.availableTokens +
      balance.tokensAtTable +
      balance.tokensUsed +
      balance.tokensReturned
  );
  const hasAnyTokens = balance.totalAllocated > 0 || transactions.length > 0;

  const chipCards: Array<{
    title: string;
    subtitle: string;
    count: number;
    tone: ChipTone;
    highlight?: boolean;
  }> = [
    {
      title: "Total Chips",
      subtitle: `${balance.totalAmountInr.toLocaleString("en-IN")} spent`,
      count: balance.totalAllocated,
      tone: "emerald",
    },
    {
      title: "Ready to Play",
      subtitle: `Worth ${(balance.availableTokens * TOKEN_CONVERSION_RATE_INR).toLocaleString("en-IN")}`,
      count: balance.availableTokens,
      tone: "green",
      highlight: true,
    },
    {
      title: "On Table",
      subtitle: `Worth ${(balance.tokensAtTable * TOKEN_CONVERSION_RATE_INR).toLocaleString("en-IN")}`,
      count: balance.tokensAtTable,
      tone: "gold",
    },
    {
      title: "Used / Played",
      subtitle:
        balance.tokensReturned > 0
          ? `${balance.tokensReturned} returned`
          : `Worth ${(balance.tokensUsed * TOKEN_CONVERSION_RATE_INR).toLocaleString("en-IN")}`,
      count: balance.tokensUsed,
      tone: "slate",
    },
  ];

  return (
    <div className="space-y-4">
      <MemberPhysicalChipsCard />
      {hasAnyTokens && (
      <Card className="w-full overflow-hidden rounded-2xl border-[#F6D8DD] bg-white shadow-[0_6px_22px_-10px_rgba(15,23,42,0.10)]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E5E7EB]/80 bg-[#C9687A] px-4 py-3 text-white sm:px-5 sm:py-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <PokerChipIcon tone="gold" label="100" size="sm" className="h-9 w-9 shrink-0" />
          <div className="min-w-0">
            <h2 className="font-serif text-base font-semibold leading-tight sm:text-lg">
              My Chip Tokens
            </h2>
            <p className="truncate text-[11px] text-white/85">
              1 Token = {TOKEN_CONVERSION_RATE_INR} · Live synced with Reception, Cashier, Dealer &amp; GR
            </p>
          </div>
        </div>

        {latestAllocation ? (
          <span className="shrink-0 rounded-full bg-white/18 px-3 py-1 text-[11px] font-semibold text-white tabular-nums">
            Last added: {latestAllocation.tokensAllocated} chips ({latestAllocation.amountInr.toLocaleString("en-IN")})
            {latestAllocation.givenAt
              ? ` · GR ${new Date(latestAllocation.givenAt).toLocaleTimeString("en-IN", {
                  timeZone: "Asia/Kolkata",
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: true,
                })}`
              : ""}
          </span>
        ) : (
          <span className="shrink-0 rounded-full bg-white/18 px-3 py-1 text-[11px] font-semibold text-white/95 tabular-nums">
            10,000 = 100 Chips
          </span>
        )}
      </div>

      <CardContent className="space-y-3.5 p-4 sm:space-y-4 sm:p-5">
        {/* 4 Physical Chip Token Cards */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          {chipCards.map((card) => (
            <div
              key={card.title}
              className={`flex flex-col items-center justify-between gap-2 rounded-2xl border px-3 py-3.5 text-center transition sm:p-4 ${
                card.highlight
                  ? "border-[#C9687A] bg-[#FDF2F4]/80"
                  : "border-[#E5E7EB] bg-[#F8FAFC]"
              }`}
            >
              <PokerChipIcon
                tone={card.tone}
                label={card.count > 999 ? "★" : card.count}
                size="md"
              />
              <div className="w-full space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#4B5563] sm:text-[11px]">
                  {card.title}
                </p>
                <p className="font-sans text-2xl font-extrabold leading-none text-[#111827] tabular-nums sm:text-[26px]">
                  {card.count.toLocaleString("en-IN")}
                </p>
                <p className="text-[10px] font-medium text-[#6B7280] tabular-nums sm:text-[11px]">
                  {card.subtitle}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Visual Distribution Bar */}
        {hasAnyTokens ? (
          <div className="space-y-1.5">
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
              <div
                style={{ width: `${(balance.availableTokens / totalPool) * 100}%` }}
                className="bg-[#15803D] transition-all duration-300"
                title={`Ready: ${balance.availableTokens}`}
              />
              <div
                style={{ width: `${(balance.tokensAtTable / totalPool) * 100}%` }}
                className="bg-[#D97706] transition-all duration-300"
                title={`On Table: ${balance.tokensAtTable}`}
              />
              <div
                style={{ width: `${(balance.tokensUsed / totalPool) * 100}%` }}
                className="bg-[#64748B] transition-all duration-300"
                title={`Used: ${balance.tokensUsed}`}
              />
              <div
                style={{ width: `${(balance.tokensReturned / totalPool) * 100}%` }}
                className="bg-[#DC2626] transition-all duration-300"
                title={`Returned: ${balance.tokensReturned}`}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-medium text-[#4B5563]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#15803D]" />
                Ready ({balance.availableTokens})
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#D97706]" />
                On Table ({balance.tokensAtTable})
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#64748B]" />
                Used ({balance.tokensUsed})
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#DC2626]" />
                Returned ({balance.tokensReturned})
              </span>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[#F6D8DD] bg-[#F8FAFC] px-4 py-3 text-center text-xs text-[#4B5563]">
            GR adds your chip tokens after check-in and records the exact time (example: 10,000 = 100 chips).
          </div>
        )}

        {/* Official Club Coin Colors & Prices (Purple 25,000 Big Coin) */}
        <CoinChipLegend compact />

        {/* Expandable Plain-English History */}
        <button
          type="button"
          onClick={() => setShowHistory((prev) => !prev)}
          className="flex w-full items-center justify-between rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#111827] transition hover:border-[#C9687A] hover:bg-[#F8FAFC] cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <History className="h-3.5 w-3.5 text-[#C9687A]" />
            My Chip History ({transactions.length})
          </span>
          {showHistory ? (
            <ChevronUp className="h-4 w-4 text-[#6B7280]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#6B7280]" />
          )}
        </button>

        {showHistory && (
          <div className="max-h-64 overflow-y-auto rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] divide-y divide-[#E5E7EB]">
            {transactions.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-[#4B5563]">
                No chip transactions yet.
              </p>
            ) : (
              transactions.map((tx) => {
                const meta = TOKEN_TX_META[tx.type];
                const tone: ChipTone =
                  tx.type === "ALLOCATION" || tx.type === "TRANSFER_IN"
                    ? "green"
                    : tx.type === "MOVE_TO_TABLE"
                      ? "gold"
                      : tx.type === "CHIPS_RETURNED" || tx.type === "REVERSAL"
                        ? "red"
                        : "slate";
                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <PokerChipIcon
                        tone={tone}
                        label={tx.quantity > 999 ? "★" : tx.quantity}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge
                            label={PLAIN_TX_LABELS[tx.type] || meta.label}
                            variant={meta.variant}
                          />
                          {tx.tableLabel && (
                            <span className="font-medium text-[#111827]">
                              {tx.tableLabel}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-[#6B7280]">
                          {new Date(tx.createdAt).toLocaleString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                          {tx.note ? ` · ${tx.note}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-sans">
                      <p className="font-bold text-[#111827] tabular-nums">
                        {tx.quantity} chips
                      </p>
                      <p className="text-[10px] text-[#4B5563] tabular-nums">
                        {(
                          tx.amountInr || tx.quantity * TOKEN_CONVERSION_RATE_INR
                        ).toLocaleString("en-IN")}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </CardContent>
    </Card>
      )}
    </div>
  );
}

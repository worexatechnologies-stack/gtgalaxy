"use client";

import * as React from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Clock3,
  RefreshCw,
  RotateCcw,
  Trophy,
  Wallet,
} from "lucide-react";
import { Button, Card, CardContent, CardHeader, CardTitle, StatusBadge } from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { formatIstDateTime } from "@/features/gr/chipRequestTypes";
import { formatChips, inrToChips } from "@/lib/currencyDisplay";

type WalletFilter = "ALL" | "PAYMENT" | "BALANCE" | "RETURN" | "BONUS";

interface WalletSummary {
  balanceInr: number;
  totalBonusInr: number;
  balanceUpdatedAt: string | null;
}

interface WalletTimelineItem {
  id: string;
  category: "PAYMENT" | "BALANCE" | "RETURN" | "BONUS" | "REMARK";
  title: string;
  referenceCode: string;
  paymentMethod: string | null;
  amountInr: number;
  direction: "CREDIT" | "DEBIT" | "NEUTRAL" | "CANCELLED";
  status: string;
  note: string | null;
  timestamp: string;
}

const EMPTY_SUMMARY: WalletSummary = {
  balanceInr: 0,
  totalBonusInr: 0,
  balanceUpdatedAt: null,
};

function statusBadgeVariant(
  status: string
): "success" | "warning" | "danger" | "info" | "neutral" | "gold" {
  switch (status) {
    case "PAYMENT_VERIFIED":
    case "CREDITED":
    case "CLOSED":
    case "PAID_CASH":
    case "WALLET_CREDITED":
    case "PAID_SPLIT":
      return "success";
    case "PENDING":
    case "PENDING_COUNT":
    case "APPROVED":
      return "warning";
    case "CANCELLED":
    case "PAYMENT_REJECTED":
    case "REJECTED":
    case "FAILED":
    case "DISCREPANCY_HOLD":
      return "danger";
    case "ISSUED":
      return "gold";
    default:
      return "info";
  }
}

function categoryIcon(category: WalletTimelineItem["category"]) {
  switch (category) {
    case "BALANCE":
      return <ArrowDownLeft className="h-4 w-4 text-emerald-700" />;
    case "RETURN":
      return <RotateCcw className="h-4 w-4 text-blue-700" />;
    case "BONUS":
      return <Trophy className="h-4 w-4 text-amber-700" />;
    default:
      return <ArrowUpRight className="h-4 w-4 text-[#A84D5F]" />;
  }
}

export function MemberWalletSummaryBar({
  onOpenWallet,
}: {
  onOpenWallet: () => void;
}) {
  const [summary, setSummary] = React.useState<WalletSummary>(EMPTY_SUMMARY);

  const load = React.useCallback(async () => {
    try {
      const res = await fetch("/api/chip-custody/my", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { summary?: Partial<WalletSummary> };
      if (data.summary) setSummary({ ...EMPTY_SUMMARY, ...data.summary });
    } catch {
      // Non-blocking summary fetch
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  useRealtimeRefresh(
    ["chip-requests.updated", "chip-custody.updated", "cashier.updated", "accounting.updated"],
    load
  );

  return (
    <button
      type="button"
      onClick={onOpenWallet}
      className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[#F0B8C2] bg-white p-4 text-left shadow-[0_6px_22px_-10px_rgba(15,23,42,0.10)] transition hover:-translate-y-0.5 hover:border-[#C9687A] sm:px-5"
    >
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#C9687A] to-[#A84D5F] text-white shadow-xs">
          <Wallet className="h-5 w-5" />
        </span>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A84D5F]">
            My Wallet
          </p>
          <p className="font-mono text-xl font-extrabold leading-tight text-[#111827] tabular-nums">
            {formatChips(inrToChips(summary.balanceInr))}
          </p>
        </div>
      </div>

      <span className="inline-flex h-8 shrink-0 items-center rounded-full bg-[#FDF2F4] px-3 text-xs font-semibold text-[#A84D5F]">
        History →
      </span>
    </button>
  );
}

export function MemberWalletPanel() {
  const [summary, setSummary] = React.useState<WalletSummary>(EMPTY_SUMMARY);
  const [timeline, setTimeline] = React.useState<WalletTimelineItem[]>([]);
  const [filter, setFilter] = React.useState<WalletFilter>("ALL");
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  const load = React.useCallback(async () => {
    const res = await fetch("/api/chip-custody/my", { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as {
      summary?: Partial<WalletSummary>;
      timeline?: WalletTimelineItem[];
    };
    if (data.summary) setSummary({ ...EMPTY_SUMMARY, ...data.summary });
    setTimeline(data.timeline ?? []);
  }, []);

  React.useEffect(() => {
    void load().finally(() => setLoading(false));
  }, [load]);

  useRealtimeRefresh(
    ["chip-requests.updated", "chip-custody.updated", "cashier.updated", "accounting.updated"],
    load
  );

  const filtered = React.useMemo(() => {
    if (filter === "ALL") return timeline;
    return timeline.filter((item) => item.category === filter);
  }, [filter, timeline]);

  return (
    <section aria-label="My Wallet" className="space-y-4">
      {/* Clean Single Wallet Balance Card */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#F0B8C2] bg-[#111827] px-5 py-5 text-white shadow-[0_10px_28px_-14px_rgba(15,23,42,0.28)]">
        <div className="flex items-center gap-3.5">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#C9687A] text-white">
            <Wallet className="h-6 w-6" />
          </span>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F0B8C2]">
              Wallet Balance
            </p>
            <p className="mt-0.5 font-mono text-3xl font-extrabold tabular-nums sm:text-4xl">
              {formatChips(inrToChips(summary.balanceInr))}
            </p>
            {summary.totalBonusInr > 0 && (
              <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                <Trophy className="h-3 w-3" />
                Bonus: {formatChips(inrToChips(summary.totalBonusInr))}
              </p>
            )}
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          isLoading={refreshing}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          className="border-white/25 bg-white/10 text-white hover:bg-white/20"
          onClick={() => {
            setRefreshing(true);
            void load().finally(() => setRefreshing(false));
          }}
        >
          Sync
        </Button>
      </div>

      {/* Simple History List */}
      <Card className="border-[#E5E7EB] bg-white shadow-[0_6px_22px_-12px_rgba(15,23,42,0.12)]">
        <CardHeader className="flex flex-col gap-3 border-b border-[#E5E7EB] py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2 text-base text-[#111827]">
            <Clock3 className="h-4 w-4 text-[#A84D5F]" />
            History ({filtered.length})
          </CardTitle>

          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                { id: "ALL", label: "All" },
                { id: "PAYMENT", label: "Buy-Ins" },
                { id: "RETURN", label: "Off Loading" },
                { id: "BALANCE", label: "Wallet" },
                { id: "BONUS", label: "Bonus" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`shrink-0 cursor-pointer whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                  filter === tab.id
                    ? "border-[#C9687A] bg-[#C9687A] text-white"
                    : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563] hover:border-[#C9687A]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="m-4 h-24 animate-pulse rounded-xl bg-[#FDF2F4]" />
          ) : filtered.length === 0 ? (
            <div className="px-5 py-12 text-center text-xs text-[#6B7280]">
              No history yet.
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB]">
              {filtered.map((item) => {
                const isCredit = item.direction === "CREDIT";
                const isCancelled = item.direction === "CANCELLED";
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-[#F8FAFC]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]">
                        {categoryIcon(item.category)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-bold text-[#111827]">
                            {item.title}
                          </p>
                          <StatusBadge
                            label={item.status.replaceAll("_", " ")}
                            variant={statusBadgeVariant(item.status)}
                          />
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#6B7280]">
                          {formatIstDateTime(item.timestamp)}
                          {item.paymentMethod ? ` · ${item.paymentMethod}` : ""}
                        </p>
                      </div>
                    </div>

                    <p
                      className={`shrink-0 font-mono text-sm font-extrabold tabular-nums ${
                        isCredit
                          ? "text-emerald-700"
                          : isCancelled
                            ? "text-red-600 line-through"
                            : "text-[#111827]"
                      }`}
                    >
                      {isCredit ? "+" : ""}
                      {formatChips(inrToChips(item.amountInr))}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

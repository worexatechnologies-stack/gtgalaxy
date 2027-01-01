"use client";

import * as React from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Clock3,
  Coins,
  CreditCard,
  RefreshCw,
  RotateCcw,
  Search,
  Trophy,
  Wallet,
} from "lucide-react";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, StatusBadge } from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { formatIstDateTime } from "@/features/gr/chipRequestTypes";
import { formatRupees } from "@/features/gr/ChipCustodyShared";

type WalletFilter = "ALL" | "PAYMENT" | "BALANCE" | "RETURN" | "BONUS" | "REMARK";

interface WalletSummary {
  totalRequestedInr: number;
  totalVerifiedInr: number;
  totalCashBuyInInr: number;
  totalUpiBuyInInr: number;
  totalBalanceBuyInInr?: number;
  totalIssuedInr: number;
  totalReturnedInr: number;
  totalCashPayoutInr: number;
  expectedInPlayInr: number;
  balanceInr: number;
  totalBalanceCreditedInr: number;
  balanceUpdatedAt: string | null;
  totalBonusInr: number;
  withdrawalsCount: number;
  pendingRequests: number;
  awaitingIssueCount: number;
}

interface WalletTimelineItem {
  id: string;
  category: "PAYMENT" | "BALANCE" | "RETURN" | "BONUS" | "REMARK";
  eventType: string;
  title: string;
  referenceCode: string;
  tableLabel: string | null;
  seatLabels: string[];
  paymentMethod: string | null;
  paymentReference: string | null;
  compactBreakdown: string | null;
  amountInr: number;
  direction: "CREDIT" | "DEBIT" | "NEUTRAL" | "CANCELLED";
  balanceAfterInr: number | null;
  status: string;
  note: string | null;
  timestamp: string;
  timings: Array<{ label: string; at: string }>;
}

const EMPTY_SUMMARY: WalletSummary = {
  totalRequestedInr: 0,
  totalVerifiedInr: 0,
  totalCashBuyInInr: 0,
  totalUpiBuyInInr: 0,
  totalBalanceBuyInInr: 0,
  totalIssuedInr: 0,
  totalReturnedInr: 0,
  totalCashPayoutInr: 0,
  expectedInPlayInr: 0,
  balanceInr: 0,
  totalBalanceCreditedInr: 0,
  balanceUpdatedAt: null,
  totalBonusInr: 0,
  withdrawalsCount: 0,
  pendingRequests: 0,
  awaitingIssueCount: 0,
};

function statusBadgeVariant(
  status: string
): "success" | "warning" | "danger" | "info" | "neutral" | "gold" {
  switch (status) {
    case "PAYMENT_VERIFIED":
    case "CREDITED":
    case "CLOSED":
      return "success";
    case "PENDING":
    case "PENDING_COUNT":
      return "warning";
    case "CANCELLED":
    case "PAYMENT_REJECTED":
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
    case "REMARK":
      return <AlertCircle className="h-4 w-4 text-red-700" />;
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
    ["chip-requests.updated", "chip-custody.updated", "cashier.updated", "tokens.updated"],
    load
  );

  return (
    <button
      type="button"
      onClick={onOpenWallet}
      className="flex w-full flex-col gap-3 rounded-2xl border border-[#F0B8C2] bg-white p-4 text-left shadow-[0_6px_22px_-10px_rgba(15,23,42,0.10)] transition hover:-translate-y-0.5 hover:border-[#C9687A] sm:flex-row sm:items-center sm:justify-between sm:px-5 cursor-pointer"
    >
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#C9687A] to-[#A84D5F] text-white shadow-xs">
          <Wallet className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A84D5F]">
            My Club Wallet
          </p>
          <p className="font-mono text-xl font-extrabold leading-tight text-[#111827] tabular-nums">
            {formatRupees(summary.balanceInr)}
            <span className="ml-2 text-xs font-medium text-[#6B7280]">
              saved balance
            </span>
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-900 tabular-nums">
          Buy-Ins {formatRupees(summary.totalVerifiedInr)}
        </span>
        <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-amber-900 tabular-nums">
          Bonus {formatRupees(summary.totalBonusInr)}
        </span>
        <span className="inline-flex h-8 items-center rounded-full bg-[#FDF2F4] px-3 text-xs font-semibold text-[#A84D5F]">
          Full History →
        </span>
      </div>
    </button>
  );
}

export function MemberWalletPanel() {
  const [summary, setSummary] = React.useState<WalletSummary>(EMPTY_SUMMARY);
  const [timeline, setTimeline] = React.useState<WalletTimelineItem[]>([]);
  const [filter, setFilter] = React.useState<WalletFilter>("ALL");
  const [search, setSearch] = React.useState("");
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
    ["chip-requests.updated", "chip-custody.updated", "cashier.updated", "tokens.updated"],
    load
  );

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return timeline.filter((item) => {
      const okCat = filter === "ALL" || item.category === filter;
      if (!okCat) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.referenceCode.toLowerCase().includes(q) ||
        (item.paymentReference ?? "").toLowerCase().includes(q) ||
        (item.compactBreakdown ?? "").toLowerCase().includes(q) ||
        (item.tableLabel ?? "").toLowerCase().includes(q) ||
        (item.note ?? "").toLowerCase().includes(q)
      );
    });
  }, [filter, search, timeline]);

  const counts = React.useMemo(
    () => ({
      ALL: timeline.length,
      PAYMENT: timeline.filter((t) => t.category === "PAYMENT").length,
      BALANCE: timeline.filter((t) => t.category === "BALANCE").length,
      RETURN: timeline.filter((t) => t.category === "RETURN").length,
      BONUS: timeline.filter((t) => t.category === "BONUS").length,
      REMARK: timeline.filter((t) => t.category === "REMARK").length,
    }),
    [timeline]
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <section aria-label="My Wallet and Payment History" className="space-y-4">
      {/* Wallet Hero Balance Banner */}
      <div className="overflow-hidden rounded-2xl border border-[#F0B8C2] bg-white shadow-[0_8px_28px_-14px_rgba(15,23,42,0.16)]">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#111827] px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#C9687A] text-white">
              <Wallet className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F0B8C2]">
                Personal Club Wallet · Read-Only Ledger
              </p>
              <h1 className="font-serif text-xl font-semibold sm:text-2xl">
                Balance &amp; Payment History
              </h1>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            isLoading={refreshing}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            className="border-white/25 bg-white/10 text-white hover:bg-white/20"
            onClick={() => void handleRefresh()}
          >
            Sync Live
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-[1.2fr_2fr] sm:items-center sm:p-5">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-900">
              Current Saved Balance
            </p>
            <p className="mt-1 font-mono text-3xl font-extrabold text-emerald-950 tabular-nums">
              {formatRupees(summary.balanceInr)}
            </p>
            <p className="mt-1 text-[11px] text-emerald-800">
              Total credited from leftover coins:{" "}
              <strong className="font-mono">{formatRupees(summary.totalBalanceCreditedInr)}</strong>
            </p>
            {summary.balanceUpdatedAt && (
              <p className="mt-0.5 text-[10px] text-emerald-700">
                Last updated: {formatIstDateTime(summary.balanceUpdatedAt)}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 items-stretch gap-2.5 sm:grid-cols-4">
            <div className="flex flex-col justify-between rounded-xl border border-[#F0B8C2] bg-[#FDF2F4]/60 p-3">
              <p className="text-[10px] font-semibold uppercase text-[#A84D5F]">
                Verified Buy-Ins
              </p>
              <p className="mt-1 font-mono text-base font-extrabold text-[#111827] tabular-nums">
                {formatRupees(summary.totalVerifiedInr)}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-[10px] text-[#4B5563]">
                <Banknote className="h-3 w-3 shrink-0" />
                Cash {formatRupees(summary.totalCashBuyInInr)}
                {(summary.totalBalanceBuyInInr ?? 0) > 0
                  ? ` · Bal ${formatRupees(summary.totalBalanceBuyInInr ?? 0)}`
                  : ""}
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-blue-200 bg-blue-50/60 p-3">
              <p className="text-[10px] font-semibold uppercase text-blue-900">
                UPI Payments
              </p>
              <p className="mt-1 font-mono text-base font-extrabold text-blue-950 tabular-nums">
                {formatRupees(summary.totalUpiBuyInInr)}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-[10px] text-blue-800">
                <CreditCard className="h-3 w-3 shrink-0" />
                Verified by Cage
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-amber-200 bg-amber-50/65 p-3">
              <p className="text-[10px] font-semibold uppercase text-amber-900">
                Bonuses Earned
              </p>
              <p className="mt-1 font-mono text-base font-extrabold text-amber-950 tabular-nums">
                {formatRupees(summary.totalBonusInr)}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-[10px] text-amber-800">
                <Trophy className="h-3 w-3 shrink-0" />
                Loyalty / Promo
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3">
              <p className="text-[10px] font-semibold uppercase text-[#4B5563]">
                In Play (Est.)
              </p>
              <p className="mt-1 font-mono text-base font-extrabold text-[#111827] tabular-nums">
                {formatRupees(summary.expectedInPlayInr)}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-[10px] text-[#6B7280]">
                <Coins className="h-3 w-3 shrink-0" />
                Returned {formatRupees(summary.totalReturnedInr)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* End-to-End Chronological Timeline */}
      <Card className="border-[#E5E7EB] bg-white shadow-[0_6px_22px_-12px_rgba(15,23,42,0.12)]">
        <CardHeader className="space-y-3 border-b border-[#E5E7EB] py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base text-[#111827]">
              <Clock3 className="h-4 w-4 text-[#A84D5F]" />
              End-to-End Payment &amp; Wallet History ({filtered.length})
            </CardTitle>
            {summary.pendingRequests > 0 && (
              <StatusBadge
                label={`${summary.pendingRequests} Pending Verification`}
                variant="warning"
              />
            )}
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
              placeholder="Search CR/CI/RET code, UPI ref, coin mix, note..."
              containerClassName="w-full sm:max-w-xs"
            />
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              {(
                [
                  { id: "ALL", label: `All (${counts.ALL})` },
                  { id: "PAYMENT", label: `Payments (${counts.PAYMENT})` },
                  { id: "BALANCE", label: `Balance (${counts.BALANCE})` },
                  { id: "RETURN", label: `Returns (${counts.RETURN})` },
                  { id: "BONUS", label: `Bonuses (${counts.BONUS})` },
                  { id: "REMARK", label: `Remarks (${counts.REMARK})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                    filter === tab.id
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
          ) : filtered.length === 0 ? (
            <div className="px-5 py-12 text-center text-xs text-[#6B7280]">
              No wallet or payment records match this view yet.
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB]">
              {filtered.map((item) => {
                const amtColor =
                  item.direction === "CREDIT"
                    ? "text-emerald-800"
                    : item.direction === "CANCELLED"
                      ? "text-red-700 line-through"
                      : "text-[#111827]";
                const prefix = item.direction === "CREDIT" ? "+" : "";
                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-2.5 p-4 transition hover:bg-[#F8FAFC] sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]">
                        {categoryIcon(item.category)}
                      </span>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-bold text-[#111827]">
                            {item.title}
                          </p>
                          <StatusBadge
                            label={item.status.replaceAll("_", " ")}
                            variant={statusBadgeVariant(item.status)}
                          />
                        </div>

                        <p className="font-mono text-[11px] font-semibold text-[#A84D5F]">
                          {item.referenceCode}
                          {item.paymentMethod ? ` · ${item.paymentMethod}` : ""}
                          {item.paymentReference ? ` (${item.paymentReference})` : ""}
                        </p>

                        {(item.tableLabel || item.compactBreakdown) && (
                          <p className="text-[11px] text-[#4B5563]">
                            {item.tableLabel ?? ""}
                            {item.seatLabels.length
                              ? ` · Seat ${item.seatLabels.join(", ")}`
                              : ""}
                            {item.compactBreakdown ? (
                              <span className="ml-1 font-mono font-semibold text-[#111827]">
                                · {item.compactBreakdown}
                              </span>
                            ) : null}
                          </p>
                        )}

                        {item.note && (
                          <p className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1 text-[11px] text-[#374151]">
                            {item.note}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[10px] text-[#6B7280]">
                          {item.timings.map((t, idx) => (
                            <span key={`${item.id}-t-${idx}`} className="whitespace-nowrap">
                              <strong className="font-semibold text-[#4B5563]">
                                {t.label}:
                              </strong>{" "}
                              {formatIstDateTime(t.at)}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center justify-between gap-2 pl-12 sm:flex-col sm:items-end sm:pl-0">
                      <p className={`font-mono text-base font-extrabold tabular-nums ${amtColor}`}>
                        {prefix}
                        {formatRupees(item.amountInr)}
                      </p>
                      {item.balanceAfterInr !== null && (
                        <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-900 tabular-nums">
                          Bal: {formatRupees(item.balanceAfterInr)}
                        </span>
                      )}
                      <span className="text-[10px] text-[#6B7280] whitespace-nowrap">
                        {formatIstDateTime(item.timestamp)}
                      </span>
                    </div>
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

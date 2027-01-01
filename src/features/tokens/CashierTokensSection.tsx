"use client";

import * as React from "react";
import {
  CheckCircle2,
  Coins,
  History,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  StatusBadge,
} from "@/components/ui";
import { useAuthStore } from "@/store";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import {
  TOKEN_TX_META,
  type CashierTokenRecord,
  type CashierTokenSummary,
  type TokenTransactionRecord,
} from "./types";

const EMPTY_SUMMARY: CashierTokenSummary = {
  todayAmountInr: 0,
  todayTokensAllocated: 0,
  totalWithPlayers: 0,
  totalAtTables: 0,
  totalReturned: 0,
  pendingReconciliation: 0,
  pendingReconciliationAmountInr: 0,
};

export function CashierTokensSection() {
  const user = useAuthStore((s) => s.user);
  const canReconcile = user?.role === "CASHIER" || user?.role === "SUPER_ADMIN";

  const [summary, setSummary] = React.useState<CashierTokenSummary>(EMPTY_SUMMARY);
  const [records, setRecords] = React.useState<CashierTokenRecord[]>([]);
  const [transactions, setTransactions] = React.useState<TokenTransactionRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  const [reconcileTarget, setReconcileTarget] =
    React.useState<CashierTokenRecord | null>(null);
  const [paymentRef, setPaymentRef] = React.useState("");
  const [note, setNote] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const loadCashierData = React.useCallback(async () => {
    const response = await fetch("/api/tokens/cashier", { cache: "no-store" });
    if (!response.ok) return;
    const data = (await response.json()) as {
      summary?: CashierTokenSummary;
      records?: CashierTokenRecord[];
      transactions?: TokenTransactionRecord[];
    };
    if (data.summary) setSummary(data.summary);
    setRecords(data.records ?? []);
    setTransactions(data.transactions ?? []);
  }, []);

  React.useEffect(() => {
    void loadCashierData().finally(() => setLoading(false));
  }, [loadCashierData]);

  useRealtimeRefresh(["tokens.updated", "checkin.updated"], loadCashierData);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadCashierData();
    } finally {
      setRefreshing(false);
    }
  };

  const handleReconcile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reconcileTarget || !canReconcile) return;
    setSubmitting(true);
    try {
      const response = await fetch(
        `/api/tokens/cashier/${reconcileTarget.allocationId}/reconcile`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            paymentReference: paymentRef.trim() || undefined,
            note: note.trim() || undefined,
          }),
        }
      );
      const result = (await response.json()) as {
        message?: string;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(
          result.message || result.error || "Could not reconcile allocation."
        );
      }
      toast.success(
        `Reconciled ${reconcileTarget.tokensAllocated} tokens for ${reconcileTarget.playerName}.`
      );
      setReconcileTarget(null);
      await loadCashierData();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Reconciliation failed."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section aria-label="Token Monitoring and Reconciliation" className="space-y-4">
      <Card className="border-[#F6D8DD] bg-white shadow-[0_8px_24px_-12px_rgba(15,23,42,0.12)]">
        <CardHeader className="border-[#E5E7EB] py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#C9687A] text-white">
                <Coins className="h-4.5 w-4.5" />
              </span>
              <div>
                <CardTitle className="text-base text-[#111827]">
                  Today&apos;s Token Summary &amp; Reconciliation
                </CardTitle>
                <CardDescription className="text-xs text-[#4B5563]">
                  Linked to GR chip allocations &amp; exact given time (no duplicate cash payment recorded).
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
              Sync Tokens
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4 p-4 sm:p-5">
          {/* Today's Token Summary KPIs */}
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-6">
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
                Amount Recorded
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-[#111827] tabular-nums">
                {summary.todayAmountInr.toLocaleString("en-IN")}
              </p>
            </div>
            <div className="rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#A84D5F]">
                Tokens Allocated
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-[#A84D5F] tabular-nums">
                {summary.todayTokensAllocated}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
                With Players
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-[#111827] tabular-nums">
                {summary.totalWithPlayers}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
                At Tables
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-[#111827] tabular-nums">
                {summary.totalAtTables}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
                Returned
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-[#A84D5F] tabular-nums">
                {summary.totalReturned}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-800">
                Pending Reconcile
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-amber-900 tabular-nums">
                {summary.pendingReconciliation}
              </p>
              <p className="text-[10px] text-amber-800">
                {summary.pendingReconciliationAmountInr.toLocaleString("en-IN")}
              </p>
            </div>
          </div>

          {/* Player-wise Records */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-[#111827]">
              Player-wise Token Allocations ({records.length})
            </h3>
            {loading ? (
              <div className="h-24 animate-pulse rounded-xl bg-[#FDF2F4]" />
            ) : records.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#F6D8DD] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-[#4B5563]">
                No token allocations yet. Reception allocations appear here live.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[#E5E7EB]">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#4B5563]">
                    <tr>
                      <th className="px-3 py-2.5">Player / Booking</th>
                      <th className="px-3 py-2.5 text-right">Amount</th>
                      <th className="px-3 py-2.5 text-right">Allocated</th>
                      <th className="px-3 py-2.5 text-right">Used / Avail</th>
                      <th className="px-3 py-2.5">Table</th>
                      <th className="px-3 py-2.5">GR (Time Given) / Cashier</th>
                      <th className="px-3 py-2.5">Reconciliation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB] bg-white">
                    {records.map((r) => (
                      <tr key={r.allocationId} className="hover:bg-[#F8FAFC]">
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-[#111827]">
                            {r.playerName}
                          </p>
                          <p className="font-mono text-[10px] text-[#6B7280]">
                            #{r.bookingId.slice(0, 8).toUpperCase()}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold text-[#111827] tabular-nums">
                          {r.amountInr.toLocaleString("en-IN")}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-[#A84D5F] tabular-nums">
                          {r.tokensAllocated}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-[#4B5563] tabular-nums">
                          {r.tokensUsed} / {r.availableTokens}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="font-mono font-semibold text-[#111827]">
                            {r.tableNumber}
                          </span>{" "}
                          <span className="text-[#4B5563]">{r.tableName}</span>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-[#4B5563]">
                          <p>
                            GR: {r.givenByName || r.receptionistName}
                            {r.givenAt
                              ? ` · ${new Date(r.givenAt).toLocaleString("en-IN", {
                                  timeZone: "Asia/Kolkata",
                                  day: "2-digit",
                                  month: "short",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                  hour12: true,
                                })}`
                              : ""}
                          </p>
                          <p>By: {r.dealerName || "—"}</p>
                        </td>
                        <td className="px-3 py-2.5">
                          {r.reconciledAt ? (
                            <div className="space-y-0.5">
                              <StatusBadge
                                label="Reconciled"
                                variant="success"
                              />
                              {r.paymentReference && (
                                <p className="font-mono text-[10px] text-[#4B5563]">
                                  Ref: {r.paymentReference}
                                </p>
                              )}
                            </div>
                          ) : canReconcile ? (
                            <Button
                              variant="outline"
                              size="sm"
                              leftIcon={<ShieldCheck className="h-3.5 w-3.5" />}
                              onClick={() => {
                                setReconcileTarget(r);
                                setPaymentRef(r.paymentReference ?? "");
                                setNote("");
                              }}
                            >
                              Reconcile
                            </Button>
                          ) : (
                            <StatusBadge label="Pending" variant="warning" />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Complete Immutable Transaction History */}
          <div className="space-y-2 pt-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#111827]">
              <History className="h-4 w-4 text-[#C9687A]" />
              <span>Complete Token History ({transactions.length})</span>
            </div>
            {transactions.length === 0 ? (
              <p className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-5 text-center text-xs text-[#4B5563]">
                No token history recorded yet.
              </p>
            ) : (
              <div className="max-h-72 overflow-auto rounded-xl border border-[#E5E7EB]">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="sticky top-0 border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#4B5563]">
                    <tr>
                      <th className="px-3 py-2">Date / Time</th>
                      <th className="px-3 py-2">Player</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Table</th>
                      <th className="px-3 py-2 text-right">Tokens</th>
                      <th className="px-3 py-2">Staff</th>
                      <th className="px-3 py-2">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB] bg-white">
                    {transactions.map((tx) => {
                      const meta = TOKEN_TX_META[tx.type];
                      return (
                        <tr key={tx.id} className="hover:bg-[#F8FAFC]">
                          <td className="px-3 py-2 font-mono text-[10px] text-[#4B5563] whitespace-nowrap">
                            {new Date(tx.createdAt).toLocaleString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </td>
                          <td className="px-3 py-2 font-medium text-[#111827]">
                            {tx.playerName || "—"}
                          </td>
                          <td className="px-3 py-2">
                            <StatusBadge label={meta.label} variant={meta.variant} />
                          </td>
                          <td className="px-3 py-2 text-[#4B5563]">
                            {tx.tableLabel || "—"}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-[#A84D5F] tabular-nums">
                            {tx.quantity}
                          </td>
                          <td className="px-3 py-2 text-[11px] text-[#4B5563]">
                            {tx.dealerName || tx.receptionistName || tx.cashierName || "—"}
                          </td>
                          <td className="px-3 py-2 text-[11px] text-[#4B5563]">
                            {tx.note || "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Reconcile Modal */}
      {reconcileTarget && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Reconcile token allocation"
        >
          <div
            className="fixed inset-0 bg-[#111827]/50 backdrop-blur-[2px]"
            onClick={submitting ? undefined : () => setReconcileTarget(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#C9687A] px-5 py-4 text-white">
              <div>
                <h3 className="text-base font-semibold">Reconcile Allocation</h3>
                <p className="text-[11px] text-white/80">
                  {reconcileTarget.playerName} · {reconcileTarget.amountInr.toLocaleString("en-IN")} ({reconcileTarget.tokensAllocated} tokens)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReconcileTarget(null)}
                className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleReconcile} className="space-y-4 p-5">
              <p className="rounded-xl border border-[#F6D8DD] bg-[#FDF2F4] px-3 py-2 text-xs text-[#A84D5F]">
                Links to existing payment records without creating a duplicate cash payment entry.
              </p>
              <label className="block space-y-1 text-xs font-semibold text-[#111827]">
                Existing Payment Reference (optional)
                <input
                  maxLength={80}
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="e.g. UPI-992104 or Cash Receipt #12"
                  className="h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-sm text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium text-[#4B5563]">
                Reconciliation Note (optional)
                <input
                  maxLength={240}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Verified against cage slip"
                  className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-xs text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white"
                />
              </label>
              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => setReconcileTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={submitting}
                  leftIcon={<CheckCircle2 className="h-4 w-4" />}
                >
                  Mark Reconciled
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

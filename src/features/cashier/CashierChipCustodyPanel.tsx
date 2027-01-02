"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Minus,
  PackageCheck,
  Plus,
  RefreshCw,
  ShieldAlert,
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
import { useMarkSidebarViewed } from "@/hooks/useMarkSidebarViewed";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { CLUB_COINS, PokerChipIcon } from "@/features/tokens/ChipTokenVisual";
import {
  chipsToCash,
  denomToTone,
  formatIstDateTime,
  type ChipRequestDenominationItem,
} from "@/features/gr/chipRequestTypes";

interface CustodyIssueRow {
  id: string;
  issueCode: string;
  requestCode: string;
  paymentMethod: string;
  paymentReference: string | null;
  requestedByName: string;
  playerCode: string;
  playerName: string;
  tableLabel: string;
  seatLabels: string[];
  items: ChipRequestDenominationItem[];
  investedCashInr?: number;
  totalChipValueInr: number;
  totalChipCount: number;
  issuedByName: string;
  grHandedAt?: string | null;
  grCollectedByName?: string | null;
  dealerConfirmedAt?: string | null;
  dealerConfirmedByName?: string | null;
  dealerReceiptMismatch?: boolean;
  dealerConfirmNote?: string | null;
  dealerReceivedItems?: ChipRequestDenominationItem[] | null;
  createdAt: string;
}

interface CustodyReturnRow {
  id: string;
  returnCode: string;
  playerCode: string;
  playerName: string;
  tableLabel: string;
  seatLabels: string[];
  dealerName: string;
  dealerItems: ChipRequestDenominationItem[];
  dealerTotalInr: number;
  dealerCashInr?: number;
  dealerTotalCount: number;
  dealerNote: string | null;
  settlementChoice?: "KEEP_BALANCE" | "CASH_PAYOUT" | null;
  payoutCompletedAt?: string | null;
  payoutReference?: string | null;
  issuedTotalInr: number;
  investedCashInr?: number;
  transferredInInr?: number;
  transferredOutInr?: number;
  expectedReturnInr?: number;
  countedItems: ChipRequestDenominationItem[] | null;
  countedTotalInr: number | null;
  countedCashInr?: number | null;
  cashEquivalentInr?: number;
  discrepancyInr: number | null;
  hasDenomMismatch: boolean;
  discrepancyNote: string | null;
  eligibleAmountInr: number;
  cashRedemptionAuthorized: boolean;
  status: "PENDING_COUNT" | "DISCREPANCY_HOLD" | "CLOSED" | "REJECTED";
  reconciledByName: string | null;
  supervisorApprovedByName: string | null;
  supervisorNote: string | null;
  createdAt: string;
}

interface CustodySummary {
  totalIssuedCount: number;
  totalIssuedValueInr: number;
  totalIssuedCashInr?: number;
  pendingReturns: number;
  discrepancyHolds: number;
  closedReturns: number;
  closedReturnValueInr: number;
  closedReturnCashInr?: number;
}

const EMPTY_SUMMARY: CustodySummary = {
  totalIssuedCount: 0,
  totalIssuedValueInr: 0,
  pendingReturns: 0,
  discrepancyHolds: 0,
  closedReturns: 0,
  closedReturnValueInr: 0,
};

const RETURN_STATUS_META = {
  PENDING_COUNT: { label: "Awaiting Count", variant: "warning" as const },
  DISCREPANCY_HOLD: { label: "Discrepancy Hold", variant: "danger" as const },
  CLOSED: { label: "Closed", variant: "success" as const },
  REJECTED: { label: "Rejected", variant: "neutral" as const },
};

const ISSUES_PER_PAGE = 10;

export function CashierChipCustodyPanel({
  mode = "all",
}: {
  mode?: "all" | "issues" | "returns";
}) {
  const showReturns = mode === "all" || mode === "returns";
  const showIssues = mode === "all" || mode === "issues";
  const user = useAuthStore((s) => s.user);
  const role = user?.role as string | undefined;
  const isCashier = role === "CASHIER" || role === "SUPER_ADMIN";
  const isSupervisor = role === "MANAGER" || role === "ADMIN" || role === "SUPER_ADMIN";

  const [summary, setSummary] = React.useState<CustodySummary>(EMPTY_SUMMARY);
  const [cashRedemptionEnabled, setCashRedemptionEnabled] = React.useState(false);
  const [issues, setIssues] = React.useState<CustodyIssueRow[]>([]);
  const [issuesPage, setIssuesPage] = React.useState(1);
  const [returns, setReturns] = React.useState<CustodyReturnRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  useMarkSidebarViewed(showReturns ? "cashier-returns" : null, !loading);
  const [refreshing, setRefreshing] = React.useState(false);

  const [countTarget, setCountTarget] = React.useState<CustodyReturnRow | null>(null);
  const [counts, setCounts] = React.useState<Record<number, number>>({});
  const [countNote, setCountNote] = React.useState("");
  const [creditToBalanceOverride, setCreditToBalanceOverride] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  const [supervisorTarget, setSupervisorTarget] =
    React.useState<CustodyReturnRow | null>(null);
  const [supervisorNote, setSupervisorNote] = React.useState("");

  const loadData = React.useCallback(async () => {
    const res = await fetch("/api/chip-custody", { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as {
      summary?: CustodySummary;
      compliance?: { cashRedemptionEnabled?: boolean };
      issues?: CustodyIssueRow[];
      returns?: CustodyReturnRow[];
    };
    if (data.summary) setSummary(data.summary);
    setCashRedemptionEnabled(Boolean(data.compliance?.cashRedemptionEnabled));
    setIssues(data.issues ?? []);
    setReturns(data.returns ?? []);
  }, []);

  React.useEffect(() => {
    void loadData().finally(() => setLoading(false));
  }, [loadData]);

  useRealtimeRefresh(
    ["chip-custody.updated", "chip-vault.updated", "tokens.updated"],
    loadData
  );

  const openCountModal = (row: CustodyReturnRow) => {
    const initial: Record<number, number> = {
      50: 0,
      100: 0,
      500: 0,
      1000: 0,
      5000: 0,
      25000: 0,
    };
    for (const item of row.dealerItems) {
      initial[item.denomination] = item.quantity;
    }
    setCounts(initial);
    setCountNote("");
    setCreditToBalanceOverride(
      row.settlementChoice === "CASH_PAYOUT" && !cashRedemptionEnabled
    );
    setCountTarget(row);
  };

  const countedTotal = React.useMemo(
    () =>
      CLUB_COINS.reduce(
        (sum, coin) => sum + (counts[coin.denomination] ?? 0) * coin.denomination,
        0
      ),
    [counts]
  );

  const countHasMismatch = React.useMemo(() => {
    if (!countTarget) return false;
    if (countedTotal !== countTarget.dealerTotalInr) return true;
    for (const coin of CLUB_COINS) {
      const dealerQty =
        countTarget.dealerItems.find((i) => i.denomination === coin.denomination)
          ?.quantity ?? 0;
      if ((counts[coin.denomination] ?? 0) !== dealerQty) return true;
    }
    return false;
  }, [countTarget, counts, countedTotal]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadData();
    } finally {
      setRefreshing(false);
    }
  };

  const handleReconcile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!countTarget || !isCashier) return;
    const countedItems = CLUB_COINS.map((c) => ({
      denomination: c.denomination,
      quantity: counts[c.denomination] ?? 0,
    })).filter((i) => i.quantity > 0);
    if (!countedItems.length) {
      toast.error("Enter physically counted returned chip quantities.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/chip-custody/returns/${countTarget.id}/reconcile`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          countedItems,
          note: countNote.trim() || undefined,
          ...(creditToBalanceOverride &&
          countTarget.settlementChoice === "CASH_PAYOUT" &&
          !cashRedemptionEnabled
            ? { settlementOverride: "KEEP_BALANCE" }
            : {}),
        }),
      });
      const result = (await res.json()) as {
        status?: string;
        creditedBalanceInr?: number;
        requiresSupervisor?: boolean;
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        throw new Error(result.message || result.error || "Reconciliation failed.");
      }
      if (result.requiresSupervisor) {
        toast.warning(
          `${countTarget.returnCode} placed on Discrepancy Hold — Supervisor approval required.`
        );
      } else if (result.creditedBalanceInr && result.creditedBalanceInr > 0) {
        toast.success(
          `${countTarget.returnCode} closed — Vault updated & ${result.creditedBalanceInr.toLocaleString("en-IN")} added to Player Balance.`
        );
      } else {
        toast.success(
          `${countTarget.returnCode} matched & closed. Physical vault inventory updated.`
        );
      }
      setCountTarget(null);
      await loadData();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not reconcile return."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSupervisorApprove = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supervisorTarget || !isSupervisor || supervisorNote.trim().length < 5) return;
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/chip-custody/returns/${supervisorTarget.id}/approve-discrepancy`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ supervisorNote: supervisorNote.trim() }),
        }
      );
      const result = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        throw new Error(result.message || result.error || "Approval failed.");
      }
      toast.success(`Discrepancy approved & ${supervisorTarget.returnCode} closed.`);
      setSupervisorTarget(null);
      setSupervisorNote("");
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Approval failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section aria-label="Physical Chip Custody and Return Reconciliation" className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4]/60 p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#A84D5F]">
            Physical Chips Issued
          </p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827] tabular-nums">
            {summary.totalIssuedCount}
          </p>
          <p className="text-[11px] text-[#4B5563] tabular-nums">
            {(summary.totalIssuedCashInr ?? chipsToCash(summary.totalIssuedValueInr)).toLocaleString("en-IN")} cash ({summary.totalIssuedValueInr.toLocaleString("en-IN")} pts)
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-900">
            Pending Return Count
          </p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-amber-950 tabular-nums">
            {summary.pendingReturns}
          </p>
          <p className="text-[11px] text-amber-800">GR returns awaiting count</p>
        </div>

        <div className="rounded-2xl border border-red-200 bg-red-50/70 p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-red-900">
            Discrepancy Holds
          </p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-red-950 tabular-nums">
            {summary.discrepancyHolds}
          </p>
          <p className="text-[11px] text-red-800">Need supervisor approval</p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/65 p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-900">
            Closed Returns
          </p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-950 tabular-nums">
            {summary.closedReturns}
          </p>
          <p className="text-[11px] text-emerald-800 tabular-nums">
            {(summary.closedReturnCashInr ?? chipsToCash(summary.closedReturnValueInr)).toLocaleString("en-IN")} cash ({summary.closedReturnValueInr.toLocaleString("en-IN")} pts)
          </p>
        </div>
      </div>

      {/* Compliance Guardrail Banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#F6D8DD] bg-[#FDF2F4]/55 px-4 py-2.5 text-xs text-[#4B5563]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#A84D5F]" />
        <p>
          <strong className="text-[#111827]">No Automatic Refunds:</strong>{" "}
          {cashRedemptionEnabled
            ? "Cash redemption is authorized under compliance controls."
            : "Cash redemption & refunds are disabled unless legally approved and explicitly enabled by an authorized administrator. Eligible cash shows 0."}
        </p>
      </div>

      {/* Dealer Final Chip Return Queue */}
      {showReturns && (
      <Card className="border-[#E5E7EB] bg-white shadow-[0_8px_24px_-14px_rgba(15,23,42,0.12)]">
        <CardHeader className="border-b border-[#E5E7EB] py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4.5 w-4.5 text-[#A84D5F]" />
              <div>
                <CardTitle className="text-base text-[#111827]">
                  Chip Return Requests &amp; Reconciliation ({returns.length})
                </CardTitle>
                <CardDescription className="text-xs text-[#4B5563]">
                  Count physical off loading coins returned by GR, credit Keep-in-Balance or direct Cash Payout, and hold mismatches for supervisor approval.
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
              Sync Custody
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="m-4 h-24 animate-pulse rounded-xl bg-[#FDF2F4]" />
          ) : returns.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-[#4B5563]">
              GR off loading requests appear here for physical counting, Balance credit, or direct Cash Payout.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#4B5563]">
                  <tr>
                    <th className="px-4 py-2.5">Return ID</th>
                    <th className="px-3 py-2.5">Player / GR</th>
                    <th className="px-3 py-2.5 text-right">Invested / Left</th>
                    <th className="px-3 py-2.5 text-right">GR Claimed (×100)</th>
                    <th className="px-3 py-2.5 text-right">Cashier Counted</th>
                    <th className="px-3 py-2.5">Preference</th>
                    <th className="px-3 py-2.5">Status</th>
                    {(isCashier || isSupervisor) && (
                      <th className="px-4 py-2.5 text-right">Action</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] bg-white">
                  {returns.map((row) => {
                    const meta = RETURN_STATUS_META[row.status];
                    return (
                      <tr key={row.id} className="align-top hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="font-mono font-bold text-[#A84D5F]">
                            {row.returnCode}
                          </p>
                          <p className="text-[10px] text-[#6B7280]">
                            {formatIstDateTime(row.createdAt)}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-semibold text-[#111827]">
                            {row.playerName}{" "}
                            <span className="font-mono text-[10px] text-[#A84D5F]">
                              ({row.playerCode})
                            </span>
                          </p>
                          <p className="text-[10px] text-[#4B5563]">
                            GR: {row.dealerName} · {row.tableLabel} (
                            {row.seatLabels.join(", ") || "—"})
                          </p>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-[#4B5563]">
                          <p className="font-semibold text-[#111827]">
                            {(row.investedCashInr ?? chipsToCash(row.issuedTotalInr)).toLocaleString("en-IN")}
                          </p>
                          <p className="text-[10px] text-[#6B7280]">
                            Left {(row.expectedReturnInr ?? row.issuedTotalInr).toLocaleString("en-IN")} pts
                          </p>
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <p className="font-mono font-bold text-[#111827] tabular-nums">
                            {(row.dealerCashInr ?? chipsToCash(row.dealerTotalInr)).toLocaleString("en-IN")}
                          </p>
                          <p className="text-[10px] text-[#A84D5F] tabular-nums">
                            {row.dealerTotalInr.toLocaleString("en-IN")} pts ({row.dealerTotalCount}c)
                          </p>
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          {row.countedTotalInr !== null ? (
                            <>
                              <p className="font-mono font-bold text-[#111827] tabular-nums">
                                {(row.countedCashInr ?? chipsToCash(row.countedTotalInr)).toLocaleString("en-IN")}
                              </p>
                              <p className="text-[10px] text-[#6B7280] tabular-nums">
                                {row.countedTotalInr.toLocaleString("en-IN")} pts
                              </p>
                              {row.discrepancyInr !== null &&
                                row.discrepancyInr !== 0 && (
                                  <p className="font-mono text-[10px] font-bold text-red-700">
                                    Diff {row.discrepancyInr > 0 ? "+" : ""}{row.discrepancyInr.toLocaleString("en-IN")} pts
                                  </p>
                                )}
                            </>
                          ) : (
                            <span className="text-[#6B7280]">Pending</span>
                          )}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <StatusBadge
                            label={
                              row.settlementChoice === "CASH_PAYOUT"
                                ? "Cash Payout"
                                : "Keep in Balance"
                            }
                            variant={
                              row.settlementChoice === "CASH_PAYOUT" ? "info" : "gold"
                            }
                            dot={false}
                          />
                          {row.eligibleAmountInr > 0 && (
                            <p className="mt-0.5 font-mono text-[10px] text-emerald-700">
                              Cash: {row.eligibleAmountInr.toLocaleString("en-IN")}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <StatusBadge label={meta.label} variant={meta.variant} />
                        </td>
                        {(isCashier || isSupervisor) && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {isCashier && row.status === "PENDING_COUNT" ? (
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() => openCountModal(row)}
                              >
                                Count &amp; Reconcile
                              </Button>
                            ) : isSupervisor &&
                              row.status === "DISCREPANCY_HOLD" ? (
                              <Button
                                size="sm"
                                variant="gold"
                                onClick={() => {
                                  setSupervisorTarget(row);
                                  setSupervisorNote("");
                                }}
                              >
                                Approve Hold
                              </Button>
                            ) : (
                              <span className="text-[10px] text-[#6B7280]">
                                {row.status === "DISCREPANCY_HOLD"
                                  ? "Needs Supervisor"
                                  : "Done"}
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

      {/* Issued Chip Transactions Log */}
      {showIssues && (
      <Card className="border-[#E5E7EB] bg-white shadow-[0_8px_24px_-14px_rgba(15,23,42,0.12)]">
        <CardHeader className="border-b border-[#E5E7EB] py-3">
          <div className="flex items-center gap-2">
            <PackageCheck className="h-4.5 w-4.5 text-[#A84D5F]" />
            <CardTitle className="text-sm text-[#111827]">
              Issued Physical Chip Transactions ({issues.length})
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {issues.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-[#6B7280]">
              Verified GR requests issued from the vault appear here with unique CI-transaction IDs.
            </p>
          ) : (
            (() => {
              const totalIssuePages = Math.max(
                1,
                Math.ceil(issues.length / ISSUES_PER_PAGE)
              );
              const safeIssuePage = Math.min(issuesPage, totalIssuePages);
              const issueStart = (safeIssuePage - 1) * ISSUES_PER_PAGE;
              const pageIssues = issues.slice(
                issueStart,
                issueStart + ISSUES_PER_PAGE
              );
              return (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-xs">
                      <thead className="border-b border-[#E5E7EB] bg-[#FDF2F4]/60 text-[10px] font-semibold uppercase tracking-wider text-[#A84D5F]">
                        <tr>
                          <th className="px-3.5 py-2.5">Issue ID / Req</th>
                          <th className="px-3 py-2.5">Player / Seat</th>
                          <th className="px-3 py-2.5">Denominations Issued</th>
                          <th className="px-3 py-2.5 text-right">Invested / Chips</th>
                          <th className="px-3 py-2.5">GR Handover</th>
                          <th className="px-3.5 py-2.5">Issued By</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E7EB] bg-white">
                        {pageIssues.map((iss) => (
                          <tr key={iss.id} className="align-middle hover:bg-[#F8FAFC]">
                            <td className="px-3.5 py-2.5 whitespace-nowrap">
                              <p className="font-mono font-bold text-emerald-800">
                                {iss.issueCode}
                              </p>
                              <p className="font-mono text-[10px] text-[#6B7280]">
                                {iss.requestCode} · {iss.paymentMethod === "BALANCE" ? "Club Balance" : iss.paymentMethod}
                              </p>
                            </td>
                            <td className="px-3 py-2.5">
                              <p className="font-semibold text-[#111827]">
                                {iss.playerName} ({iss.playerCode})
                              </p>
                              <p className="text-[10px] text-[#6B7280]">
                                {iss.tableLabel} ({iss.seatLabels.join(", ") || "—"})
                              </p>
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="grid max-w-[210px] grid-cols-2 gap-1">
                                {iss.items.map((it) => (
                                  <span
                                    key={it.denomination}
                                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-semibold"
                                  >
                                    <PokerChipIcon
                                      tone={denomToTone(it.denomination)}
                                      label=""
                                      size="sm"
                                      className="h-3.5 w-3.5 shrink-0"
                                    />
                                    <span className="tabular-nums">
                                      {it.quantity}× {it.denomination.toLocaleString("en-IN")}
                                    </span>
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                              <p className="font-bold text-[#111827]">
                                {(iss.investedCashInr ?? chipsToCash(iss.totalChipValueInr)).toLocaleString("en-IN")}
                              </p>
                              <p className="text-[10px] text-[#A84D5F]">
                                {iss.totalChipValueInr.toLocaleString("en-IN")} pts
                              </p>
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              {iss.grHandedAt ? (
                                <div className="space-y-0.5">
                                  <StatusBadge label="Handed (Timer Live)" variant="success" />
                                  <p className="text-[10px] text-[#6B7280]">
                                    {formatIstDateTime(iss.grHandedAt)}
                                  </p>
                                </div>
                              ) : (
                                <StatusBadge label="Awaiting GR Handover" variant="warning" />
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 text-[11px] text-[#4B5563] whitespace-nowrap">
                              <p className="font-medium text-[#111827]">{iss.issuedByName}</p>
                              <p className="text-[10px] text-[#6B7280]">
                                {formatIstDateTime(iss.createdAt)}
                              </p>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {issues.length > ISSUES_PER_PAGE && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] bg-[#F8FAFC] px-4 py-2.5 text-xs">
                      <p className="text-[#4B5563] tabular-nums">
                        Showing{" "}
                        <strong className="text-[#111827]">
                          {issueStart + 1}–{Math.min(issueStart + ISSUES_PER_PAGE, issues.length)}
                        </strong>{" "}
                        of <strong className="text-[#111827]">{issues.length}</strong>{" "}
                        issued · {ISSUES_PER_PAGE}/page
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={safeIssuePage <= 1}
                          onClick={() => setIssuesPage((p) => Math.max(1, p - 1))}
                          aria-label="Previous page"
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-semibold text-[#374151] transition hover:border-[#C9687A] hover:text-[#A84D5F] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                          Prev
                        </button>
                        <div className="flex items-center gap-1">
                          {Array.from({ length: totalIssuePages }, (_, idx) => idx + 1).map((pageNum) => (
                            <button
                              key={pageNum}
                              type="button"
                              onClick={() => setIssuesPage(pageNum)}
                              aria-label={`Page ${pageNum}`}
                              aria-current={pageNum === safeIssuePage ? "page" : undefined}
                              className={`grid h-8 min-w-8 place-items-center rounded-lg border px-2 font-mono text-xs font-bold tabular-nums transition cursor-pointer ${
                                pageNum === safeIssuePage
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
                          disabled={safeIssuePage >= totalIssuePages}
                          onClick={() => setIssuesPage((p) => Math.min(totalIssuePages, p + 1))}
                          aria-label="Next page"
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-semibold text-[#374151] transition hover:border-[#C9687A] hover:text-[#A84D5F] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                        >
                          Next
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </>
              );
            })()
          )}
        </CardContent>
      </Card>
      )}

      {/* Cashier Physical Return Count Modal */}
      {countTarget && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Physical chip return count"
        >
          <div
            className="fixed inset-0 bg-[#111827]/50 backdrop-blur-[2px]"
            onClick={submitting ? undefined : () => setCountTarget(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleReconcile}
            className="relative z-10 max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between bg-[#111827] px-5 py-4 text-white">
              <div>
                <h3 className="text-base font-semibold">
                  Physical Count · {countTarget.returnCode}
                </h3>
                <p className="text-[11px] text-white/75">
                  {countTarget.playerName} · GR {countTarget.dealerName} ·
                  Invested {(countTarget.investedCashInr ?? chipsToCash(countTarget.issuedTotalInr)).toLocaleString("en-IN")} ({countTarget.issuedTotalInr.toLocaleString("en-IN")} pts)
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setCountTarget(null)}
                className="rounded-lg p-1.5 text-white/75 hover:bg-white/15 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {CLUB_COINS.map((coin) => {
                  const dealerQty =
                    countTarget.dealerItems.find(
                      (i) => i.denomination === coin.denomination
                    )?.quantity ?? 0;
                  const countedQty = counts[coin.denomination] ?? 0;
                  const diffQty = countedQty - dealerQty;
                  return (
                    <div
                      key={coin.denomination}
                      className={`flex items-center gap-2.5 rounded-xl border p-2.5 ${
                        diffQty !== 0
                          ? "border-red-300 bg-red-50/60"
                          : "border-[#E5E7EB] bg-[#F8FAFC]"
                      }`}
                    >
                      <PokerChipIcon
                        tone={coin.tone}
                        label={coin.faceLabel}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1 text-xs">
                        <p className="font-bold text-[#111827]">
                          {coin.colorName} {coin.priceLabel}
                        </p>
                        <p className="text-[10px] text-[#6B7280]">
                          GR: {dealerQty}
                          {diffQty !== 0 && (
                            <span className="ml-1 font-bold text-red-700">
                              ({diffQty > 0 ? `+${diffQty}` : diffQty})
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCounts((p) => ({
                              ...p,
                              [coin.denomination]: Math.max(0, countedQty - 1),
                            }))
                          }
                          className="grid h-7 w-7 place-items-center rounded border border-[#E5E7EB] bg-white cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          value={countedQty}
                          onChange={(e) =>
                            setCounts((p) => ({
                              ...p,
                              [coin.denomination]: Math.max(
                                0,
                                Math.floor(Number(e.target.value) || 0)
                              ),
                            }))
                          }
                          className="h-7 w-12 rounded border border-[#E5E7EB] bg-white text-center font-mono text-xs font-bold"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setCounts((p) => ({
                              ...p,
                              [coin.denomination]: countedQty + 1,
                            }))
                          }
                          className="grid h-7 w-7 place-items-center rounded border border-[#E5E7EB] bg-white cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs ${
                  countHasMismatch
                    ? "border-red-200 bg-red-50 text-red-900"
                    : "border-emerald-200 bg-emerald-50 text-emerald-900"
                }`}
              >
                <span>
                  GR: <strong>{countTarget.dealerTotalInr.toLocaleString("en-IN")} pts ({chipsToCash(countTarget.dealerTotalInr).toLocaleString("en-IN")})</strong>{" "}
                  · Counted: <strong>{countedTotal.toLocaleString("en-IN")} pts ({chipsToCash(countedTotal).toLocaleString("en-IN")})</strong>
                </span>
                {countHasMismatch ? (
                  <span className="inline-flex items-center gap-1 font-bold">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Mismatch → Hold
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-bold">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Exact Match
                  </span>
                )}
              </div>

              {!countHasMismatch &&
                countTarget.settlementChoice === "CASH_PAYOUT" &&
                !cashRedemptionEnabled && (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                    <input
                      type="checkbox"
                      checked={creditToBalanceOverride}
                      onChange={(e) => setCreditToBalanceOverride(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#C9687A]"
                    />
                    <span>
                      <strong>Cash redemption is currently disabled.</strong>{" "}
                      Credit{" "}
                      <strong className="font-mono">
                        {chipsToCash(countedTotal).toLocaleString("en-IN")} cash
                      </strong>{" "}
                      ({countedTotal.toLocaleString("en-IN")} pts × 100) to <strong>{countTarget.playerName}&apos;s Club Balance</strong>{" "}
                      instead so no coins are ever lost.
                    </span>
                  </label>
                )}

              <input
                maxLength={280}
                value={countNote}
                onChange={(e) => setCountNote(e.target.value)}
                placeholder={
                  countHasMismatch
                    ? "Describe mismatch for supervisor review..."
                    : "Optional reconciliation note..."
                }
                className="h-10 w-full rounded-xl border border-[#E5E7EB] px-3 text-xs outline-none focus:border-[#C9687A]"
              />

              <div className="flex justify-end gap-2 border-t border-[#E5E7EB] pt-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => setCountTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant={countHasMismatch ? "gold" : "primary"}
                  isLoading={submitting}
                  disabled={
                    submitting ||
                    (!countHasMismatch &&
                      countTarget.settlementChoice === "CASH_PAYOUT" &&
                      !cashRedemptionEnabled &&
                      !creditToBalanceOverride)
                  }
                >
                  {countHasMismatch
                    ? "Hold for Supervisor Approval"
                    : creditToBalanceOverride &&
                        countTarget.settlementChoice === "CASH_PAYOUT" &&
                        !cashRedemptionEnabled
                      ? "Close & Credit Club Balance"
                      : "Verify & Close Return"}
                </Button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Supervisor Discrepancy Approval Modal (MANAGER / ADMIN only) */}
      {supervisorTarget && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Approve chip return discrepancy"
        >
          <div
            className="fixed inset-0 bg-[#111827]/50 backdrop-blur-[2px]"
            onClick={submitting ? undefined : () => setSupervisorTarget(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSupervisorApprove}
            className="relative z-10 w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-2xl"
          >
            <h3 className="text-base font-semibold text-[#111827]">
              Approve Discrepancy · {supervisorTarget.returnCode}
            </h3>
            <p className="mt-1 text-xs text-[#4B5563]">
              GR Claimed: {supervisorTarget.dealerTotalInr.toLocaleString("en-IN")} pts ({chipsToCash(supervisorTarget.dealerTotalInr).toLocaleString("en-IN")} cash){" "}
              · Cashier Counted: {(supervisorTarget.countedTotalInr ?? 0).toLocaleString("en-IN")} pts ({chipsToCash(supervisorTarget.countedTotalInr ?? 0).toLocaleString("en-IN")} cash) (Diff:{" "}
              {(supervisorTarget.discrepancyInr ?? 0).toLocaleString("en-IN")} pts)
            </p>
            <input
              required
              minLength={5}
              maxLength={280}
              value={supervisorNote}
              onChange={(e) => setSupervisorNote(e.target.value)}
              placeholder="Supervisor approval note (min 5 chars)..."
              className="mt-4 h-10 w-full rounded-xl border border-[#E5E7EB] px-3 text-xs outline-none focus:border-[#C9687A]"
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSupervisorTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="gold"
                isLoading={submitting}
                disabled={supervisorNote.trim().length < 5 || submitting}
              >
                Approve &amp; Close
              </Button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  HandCoins,
  Image as ImageIcon,
  Lock,
  PackageCheck,
  RefreshCw,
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
  StatusBadge,
} from "@/components/ui";
import { useAuthStore } from "@/store";
import { useMarkSidebarViewed } from "@/hooks/useMarkSidebarViewed";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { CLUB_COINS, PokerChipIcon } from "@/features/tokens/ChipTokenVisual";
import {
  formatChipCount,
  formatGrLabel,
  formatTableHeading,
} from "@/features/gr/ChipCustodyShared";
import {
  CHIP_REQUEST_STATUS_META,
  denomToTone,
  formatIstDateTime,
  type ChipRequestRecord,
  type ChipRequestSummary,
} from "@/features/gr/chipRequestTypes";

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

interface VaultInventoryRow {
  denomination: number;
  colorName: string;
  availableQty: number;
}

const REQUESTS_PER_PAGE = 10;

export function CashierChipRequestsPanel({
  mode = "all",
}: {
  mode?: "all" | "requests" | "issue";
}) {
  const user = useAuthStore((s) => s.user);
  const isCashierActor = user?.role === "CASHIER" || user?.role === "SUPER_ADMIN";
  const showActionCol = isCashierActor;
  const canEditChipMix = user?.role === "SUPER_ADMIN";

  const [summary, setSummary] = React.useState<ChipRequestSummary>(EMPTY_SUMMARY);
  const [requests, setRequests] = React.useState<ChipRequestRecord[]>([]);
  const [page, setPage] = React.useState(1);
  const [inventoryMap, setInventoryMap] = React.useState<Map<number, number>>(
    () => new Map()
  );
  const [loading, setLoading] = React.useState(true);
  useMarkSidebarViewed(
    mode === "issue" ? "cashier-issue" : mode === "requests" ? "cashier-requests" : null,
    !loading
  );
  const [refreshing, setRefreshing] = React.useState(false);

  const [decisionTarget, setDecisionTarget] = React.useState<{
    req: ChipRequestRecord;
    decision: "PAYMENT_VERIFIED" | "PAYMENT_REJECTED";
  } | null>(null);
  const [note, setNote] = React.useState("");
  const [refInput, setRefInput] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const [issueTarget, setIssueTarget] = React.useState<ChipRequestRecord | null>(null);
  const [issueQuantities, setIssueQuantities] = React.useState<Record<number, number>>({});
  const [physicalCountConfirmed, setPhysicalCountConfirmed] = React.useState(false);
  const [issueNote, setIssueNote] = React.useState("");
  const [issuing, setIssuing] = React.useState(false);
  const [proofPreview, setProofPreview] = React.useState<{
    requestCode: string;
    url: string;
    fileName?: string | null;
  } | null>(null);

  const openIssueModal = (req: ChipRequestRecord) => {
    if (!isCashierActor) {
      toast.error("Only Cashier can issue physical chips.");
      return;
    }
    if (req.status !== "PAYMENT_VERIFIED" || !req.verifiedAt || req.chipIssue) {
      toast.error("Cashier must approve/verify payment first before issuing chips.");
      return;
    }
    const next: Record<number, number> = {
      50: 0,
      100: 0,
      500: 0,
      1000: 0,
      5000: 0,
      25000: 0,
    };
    for (const item of req.items) {
      next[item.denomination] = item.quantity;
    }
    setIssueQuantities(next);
    setPhysicalCountConfirmed(false);
    setIssueNote("");
    setIssueTarget(req);
  };

  const loadRequests = React.useCallback(async () => {
    const [reqRes, custodyRes] = await Promise.all([
      fetch("/api/chip-requests", { cache: "no-store" }),
      fetch("/api/chip-custody", { cache: "no-store" }),
    ]);
    if (reqRes.ok) {
      const data = (await reqRes.json()) as {
        summary?: ChipRequestSummary;
        requests?: ChipRequestRecord[];
      };
      if (data.summary) setSummary(data.summary);
      setRequests(data.requests ?? []);
    }
    if (custodyRes.ok) {
      const data = (await custodyRes.json()) as { inventory?: VaultInventoryRow[] };
      const map = new Map<number, number>();
      for (const row of data.inventory ?? []) {
        map.set(row.denomination, row.availableQty);
      }
      setInventoryMap(map);
    }
  }, []);

  React.useEffect(() => {
    void loadRequests().finally(() => setLoading(false));
  }, [loadRequests]);

  useRealtimeRefresh(
    [
      "chip-requests.updated",
      "chip-custody.updated",
      "chip-vault.updated",
      "tokens.updated",
      "booking.updated",
      "checkin.updated",
    ],
    loadRequests
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadRequests();
    } finally {
      setRefreshing(false);
    }
  };

  const handleSubmitDecision = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!decisionTarget || !isCashierActor) return;
    if (
      decisionTarget.decision === "PAYMENT_REJECTED" &&
      note.trim().length < 3
    ) {
      toast.error("Enter a rejection reason (at least 3 characters).");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(
        `/api/chip-requests/${decisionTarget.req.id}/verify`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            decision: decisionTarget.decision,
            note: note.trim() || undefined,
            paymentReference: refInput.trim() || undefined,
          }),
        }
      );
      const result = (await response.json()) as { error?: string; message?: string };
      if (!response.ok) {
        throw new Error(
          result.message || result.error || "Could not update payment status."
        );
      }
      toast.success(
        `${decisionTarget.req.requestCode} marked ${
          decisionTarget.decision === "PAYMENT_VERIFIED"
            ? "Payment Verified"
            : "Payment Rejected"
        }.`
      );
      setDecisionTarget(null);
      setNote("");
      setRefInput("");
      await loadRequests();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Payment verification failed."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const issueSelectedTokens = React.useMemo(
    () =>
      CLUB_COINS.reduce(
        (sum, coin) => sum + (issueQuantities[coin.denomination] ?? 0) * coin.denomination,
        0
      ),
    [issueQuantities]
  );

  const issueSelectedCount = React.useMemo(
    () =>
      CLUB_COINS.reduce(
        (sum, coin) => sum + (issueQuantities[coin.denomination] ?? 0),
        0
      ),
    [issueQuantities]
  );

  const issueExactMatch = Boolean(
    issueTarget && issueSelectedTokens === issueTarget.totalChipValueInr && issueSelectedCount > 0
  );

  const issueStockShortage = issueTarget
    ? CLUB_COINS.some((coin) => {
        const q = issueQuantities[coin.denomination] ?? 0;
        return q > 0 && (inventoryMap.get(coin.denomination) ?? 0) < q;
      })
    : false;

  const handleIssueChips = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!issueTarget || !isCashierActor || !physicalCountConfirmed || !issueExactMatch) return;
    if (issueTarget.status !== "PAYMENT_VERIFIED" || !issueTarget.verifiedAt || issueTarget.chipIssue) {
      toast.error("Approve/verify payment first before issuing chips.");
      return;
    }
    const selectedItems = CLUB_COINS.map((coin) => ({
      denomination: coin.denomination,
      quantity: issueQuantities[coin.denomination] ?? 0,
    })).filter((i) => i.quantity > 0);
    setIssuing(true);
    try {
      const response = await fetch("/api/chip-custody/issue", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chipRequestId: issueTarget.id,
          physicalCountConfirmed: true,
          items: selectedItems,
          note: issueNote.trim() || undefined,
        }),
      });
      const result = (await response.json()) as {
        issueCode?: string;
        error?: string;
        message?: string;
      };
      if (!response.ok) {
        throw new Error(
          result.message || result.error || "Could not issue chips from vault."
        );
      }
      toast.success(
        `Issued physical coins under ${result.issueCode}. Vault inventory updated and GR notified to hand over.`
      );
      setIssueTarget(null);
      setPhysicalCountConfirmed(false);
      setIssueNote("");
      await loadRequests();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Chip issuance failed."
      );
    } finally {
      setIssuing(false);
    }
  };

  const displayedRequests = React.useMemo(() => {
    if (mode === "requests") {
      return [...requests].sort((a, b) => {
        if (a.status === "PENDING" && b.status !== "PENDING") return -1;
        if (a.status !== "PENDING" && b.status === "PENDING") return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    }
    if (mode === "issue") {
      return requests
        .filter((r) => r.status === "PAYMENT_VERIFIED" && Boolean(r.verifiedAt))
        .sort((a, b) => {
          const aOpen = !a.chipIssue;
          const bOpen = !b.chipIssue;
          if (aOpen && !bOpen) return -1;
          if (!aOpen && bOpen) return 1;
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        });
    }
    return requests;
  }, [mode, requests]);

  const totalPages = Math.max(
    1,
    Math.ceil(displayedRequests.length / REQUESTS_PER_PAGE)
  );
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * REQUESTS_PER_PAGE;
  const paginatedRequests = React.useMemo(
    () => displayedRequests.slice(pageStart, pageStart + REQUESTS_PER_PAGE),
    [displayedRequests, pageStart]
  );

  React.useEffect(() => {
    setPage(1);
  }, [mode]);

  const unissuedVerified = React.useMemo(
    () => requests.filter((r) => r.status === "PAYMENT_VERIFIED" && !r.chipIssue),
    [requests]
  );

  const missingDenoms = React.useMemo(() => {
    const needed = new Map<number, number>();
    for (const req of unissuedVerified) {
      for (const item of req.items) {
        needed.set(item.denomination, (needed.get(item.denomination) ?? 0) + item.quantity);
      }
    }
    const short: Array<{ denom: number; needed: number; available: number }> = [];
    for (const [denom, qty] of needed.entries()) {
      const available = inventoryMap.get(denom) ?? 0;
      if (available < qty) short.push({ denom, needed: qty, available });
    }
    return short.sort((a, b) => a.denom - b.denom);
  }, [unissuedVerified, inventoryMap]);

  return (
    <Card className="border-[#F0B8C2] bg-white shadow-[0_8px_24px_-12px_rgba(15,23,42,0.12)]">
      {mode === "issue" && summary.pending > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-amber-50/85 px-4 py-3 text-xs text-amber-950">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-bold">
                {summary.pending} GR request{summary.pending === 1 ? "" : "s"} waiting for Cashier approval before issuing
              </p>
              <p className="mt-0.5 text-[11px] text-amber-900">
                Approve &amp; verify payment first in GR Requests. Unapproved requests stay locked and cannot be issued.
              </p>
            </div>
          </div>
          <Link
            href="/cashier/requests"
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-amber-700 px-3 text-[11px] font-semibold text-white transition hover:bg-amber-800"
          >
            Review &amp; Approve <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}
      {missingDenoms.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-200 bg-red-50/85 px-4 py-3 text-xs text-red-950">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
            <div>
              <p className="font-bold">
                Vault stock is low/empty — cannot issue {unissuedVerified.length} verified request{unissuedVerified.length === 1 ? "" : "s"} yet
              </p>
              <p className="mt-0.5 text-[11px] text-red-900">
                Need{" "}
                {missingDenoms
                  .map(
                    (d) =>
                      `${d.denom.toLocaleString("en-IN")} (have ${d.available}, need ${d.needed})`
                  )
                  .join(" · ")}
                . Add opening stock in Vault Inventory first.
              </p>
            </div>
          </div>
          <Link
            href="/chips"
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-red-700 px-3 text-[11px] font-semibold text-white transition hover:bg-red-800"
          >
            Restock Vault <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}
      <CardHeader className="border-b border-[#E5E7EB] bg-[#FDF2F4]/55 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#C9687A] text-white">
              <CreditCard className="h-4.5 w-4.5" />
            </span>
            <div>
              <CardTitle className="text-base text-[#111827]">
                {mode === "requests"
                  ? "Incoming GR Requests & Payment Verification"
                  : mode === "issue"
                    ? "Verified Requests — Count & Issue Physical Chips"
                    : "Incoming GR Requests & Physical Chip Issue"}
              </CardTitle>
              <CardDescription className="text-xs text-[#4B5563]">
                {summary.pending} Pending ({(summary.pendingCashInr ?? summary.pendingValueInr * 100).toLocaleString("en-IN")} cash / {summary.pendingValueInr.toLocaleString("en-IN")} pts) ·{" "}
                {summary.verified} Verified · {summary.rejected} Rejected ·{" "}
                {summary.cancelled} Cancelled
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
            Sync Requests
          </Button>
        </div>
      </CardHeader>

      <CardContent className="p-0">
        {loading ? (
          <div className="m-4 h-24 animate-pulse rounded-xl bg-[#FDF2F4]" />
        ) : displayedRequests.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-[#4B5563]">
            {mode === "issue"
              ? "No Payment Verified GR requests waiting for chip issue right now."
              : "Chip requests forwarded by Game Runner (GR) appear here live for payment verification."}
          </p>
        ) : (
          <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#4B5563]">
                <tr>
                  <th className="px-3 py-2.5">Request ID</th>
                  <th className="px-3 py-2.5">Player / Seat</th>
                  <th className="px-3 py-2.5">Denominations</th>
                  <th className="px-2.5 py-2.5 text-right">Invested / Chips</th>
                  <th className="px-2.5 py-2.5">Payment</th>
                  <th className="px-2.5 py-2.5">Status / Issue</th>
                  {showActionCol && (
                    <th className="sticky right-0 border-l border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2.5 text-right">
                      Action
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] bg-white">
                {paginatedRequests.map((req) => {
                  const meta = CHIP_REQUEST_STATUS_META[req.status];
                  const issued = req.chipIssue;
                  return (
                    <tr key={req.id} className="group align-middle hover:bg-[#F8FAFC]">
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-1">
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
                        </div>
                        <p className="mt-0.5 text-[10px] text-[#6B7280]">
                          {formatGrLabel(req.requestedByName)} · {formatIstDateTime(req.givenAt)}
                        </p>
                        {req.cashierAcceptedAt && (
                          <p className="text-[10px] font-medium text-emerald-700">
                            Accepted: {formatIstDateTime(req.cashierAcceptedAt)}
                          </p>
                        )}
                      </td>

                      <td className="max-w-[200px] px-3 py-2.5">
                        <Link
                          href={`/players/${req.userId}`}
                          className="block truncate font-semibold text-[#111827] hover:text-[#A84D5F] hover:underline"
                        >
                          {req.playerName}
                        </Link>
                        <p className="truncate font-mono text-[10px] text-[#A84D5F]">
                          {req.playerCode} · {formatTableHeading(req.zone, req.tableName)}
                        </p>
                        <p className="truncate text-[10px] text-[#6B7280]">
                          Seat {req.seatLabels.join(", ") || "—"}
                          {req.playerPhone ? ` · +91 ${req.playerPhone}` : ""}
                        </p>
                        {req.playerEmail && (
                          <p className="truncate font-mono text-[10px] text-[#9CA3AF]" title={req.playerEmail}>
                            {req.playerEmail}
                          </p>
                        )}
                      </td>

                      <td className="px-3 py-2.5">
                        <div className="grid max-w-[210px] grid-cols-2 gap-1">
                          {req.items.map((item) => (
                            <span
                              key={item.denomination}
                              className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-semibold text-[#111827]"
                            >
                              <PokerChipIcon
                                tone={denomToTone(item.denomination)}
                                label=""
                                size="sm"
                                className="h-3.5 w-3.5 shrink-0"
                              />
                              <span className="tabular-nums">
                                {item.quantity}× {item.denomination.toLocaleString("en-IN")}
                              </span>
                            </span>
                          ))}
                        </div>
                      </td>

                      <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                        <p className="font-mono text-[13px] font-bold text-[#111827] tabular-nums">
                          {req.requestedAmountInr.toLocaleString("en-IN")}
                        </p>
                        <p className="font-mono text-[10px] font-semibold text-[#A84D5F] tabular-nums">
                          {req.totalChipValueInr.toLocaleString("en-IN")} pts · {formatChipCount(req.totalChipCount)}
                        </p>
                      </td>

                      <td className="px-2.5 py-2.5 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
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
                          <p className="max-w-[100px] truncate font-mono text-[10px] text-[#4B5563]" title={req.paymentReference || ""}>
                            {req.paymentReference || "—"}
                          </p>
                          {req.hasPaymentProof && req.paymentProofUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setProofPreview({
                                  requestCode: req.requestCode,
                                  url: req.paymentProofUrl!,
                                  fileName: req.paymentProofFileName,
                                })
                              }
                              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-800 hover:bg-blue-100"
                            >
                              <ImageIcon className="h-3 w-3" />
                              View Proof
                            </button>
                          )}
                        </div>
                      </td>

                      <td className="px-2.5 py-2.5 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge label={meta.label} variant={meta.variant} />
                          {issued && (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                              <PackageCheck className="h-3 w-3 shrink-0" />
                              {issued.issueCode}
                            </span>
                          )}
                        </div>
                      </td>

                      {showActionCol && (
                        <td className="sticky right-0 border-l border-[#E5E7EB]/70 bg-white px-3 py-2.5 text-right whitespace-nowrap group-hover:bg-[#F8FAFC]">
                          {!isCashierActor ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-[#F8FAFC] px-2 py-1 text-[10px] font-semibold text-[#6B7280]">
                              <Lock className="h-3 w-3" />
                              {req.status === "PENDING"
                                ? "Cashier Verify"
                                : req.status === "PAYMENT_VERIFIED" && !issued
                                  ? "Cashier Issue"
                                  : issued
                                    ? "Issued"
                                    : "Closed"}
                            </span>
                          ) : req.status === "PENDING" ? (
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <Button
                                size="sm"
                                variant="gold"
                                leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                                onClick={() => {
                                  setDecisionTarget({
                                    req,
                                    decision: "PAYMENT_VERIFIED",
                                  });
                                  setRefInput(req.paymentReference ?? "");
                                  setNote("");
                                }}
                              >
                                Approve &amp; Verify
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                leftIcon={<XCircle className="h-3.5 w-3.5 text-red-600" />}
                                onClick={() => {
                                  setDecisionTarget({
                                    req,
                                    decision: "PAYMENT_REJECTED",
                                  });
                                  setRefInput(req.paymentReference ?? "");
                                  setNote("");
                                }}
                              >
                                Reject
                              </Button>
                            </div>
                          ) : req.status === "PAYMENT_VERIFIED" && !issued ? (
                            mode === "requests" ? (
                              <Link
                                href="/cashier/issue"
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#F0B8C2] bg-[#FDF2F4] px-2.5 text-[11px] font-semibold text-[#A84D5F] transition hover:bg-[#C9687A] hover:text-white"
                              >
                                Go to Issue <ArrowRight className="h-3.5 w-3.5" />
                              </Link>
                            ) : (
                              <Button
                                size="sm"
                                variant="primary"
                                leftIcon={<HandCoins className="h-3.5 w-3.5" />}
                                onClick={() => openIssueModal(req)}
                              >
                                {req.items.some(
                                  (it) => (inventoryMap.get(it.denomination) ?? 0) < it.quantity
                                )
                                  ? "Stock Short"
                                  : "Issue Chips"}
                              </Button>
                            )
                          ) : (
                            <span className="text-[11px] font-medium text-[#6B7280]">
                              {issued ? "Issued" : "Closed"}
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

          {displayedRequests.length > REQUESTS_PER_PAGE && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] bg-[#F8FAFC] px-4 py-2.5 text-xs">
              <p className="text-[#4B5563] tabular-nums">
                Showing{" "}
                <strong className="text-[#111827]">
                  {pageStart + 1}–
                  {Math.min(pageStart + REQUESTS_PER_PAGE, displayedRequests.length)}
                </strong>{" "}
                of <strong className="text-[#111827]">{displayedRequests.length}</strong>{" "}
                requests · {REQUESTS_PER_PAGE}/page
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-semibold text-[#374151] transition hover:border-[#C9687A] hover:text-[#A84D5F] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <div className="flex items-center gap-1">
                  {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => setPage(pageNum)}
                      aria-label={`Page ${pageNum}`}
                      aria-current={pageNum === safePage ? "page" : undefined}
                      className={`grid h-8 min-w-8 place-items-center rounded-lg border px-2 font-mono text-xs font-bold tabular-nums transition cursor-pointer ${
                        pageNum === safePage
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
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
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
        )}
      </CardContent>

      {/* Verify / Reject Payment Modal */}
      {decisionTarget && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Verify chip request payment"
        >
          <div
            className="fixed inset-0 bg-[#111827]/50 backdrop-blur-[2px]"
            onClick={submitting ? undefined : () => setDecisionTarget(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSubmitDecision}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#111827]">
                  {decisionTarget.decision === "PAYMENT_VERIFIED"
                    ? `Verify Payment · ${decisionTarget.req.requestCode}`
                    : `Reject Payment · ${decisionTarget.req.requestCode}`}
                </h3>
                <p className="mt-0.5 text-xs text-[#4B5563]">
                  {decisionTarget.req.playerName} ({decisionTarget.req.playerCode}) · Invested {decisionTarget.req.requestedAmountInr.toLocaleString("en-IN")} → {decisionTarget.req.totalChipValueInr.toLocaleString("en-IN")} pts ·{" "}
                  {decisionTarget.req.paymentMethod}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDecisionTarget(null)}
                className="rounded-lg p-1.5 text-[#6B7280] hover:bg-[#FDF2F4] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {decisionTarget.req.hasPaymentProof && decisionTarget.req.paymentProofUrl && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-2.5">
                  <div className="mb-1.5 flex items-center justify-between text-[11px]">
                    <span className="inline-flex items-center gap-1 font-bold text-blue-900">
                      <ImageIcon className="h-3.5 w-3.5" />
                      UPI Payment Proof
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setProofPreview({
                          requestCode: decisionTarget.req.requestCode,
                          url: decisionTarget.req.paymentProofUrl!,
                          fileName: decisionTarget.req.paymentProofFileName,
                        })
                      }
                      className="cursor-pointer font-semibold text-blue-800 underline"
                    >
                      Open Full Size
                    </button>
                  </div>
                  <img
                    src={decisionTarget.req.paymentProofUrl}
                    alt={`UPI proof for ${decisionTarget.req.requestCode}`}
                    className="max-h-48 w-full rounded-lg border border-blue-200 bg-white object-contain"
                  />
                </div>
              )}
              <div>
                <label className="text-xs font-semibold text-[#374151]">
                  Payment Reference
                </label>
                <input
                  maxLength={80}
                  value={refInput}
                  onChange={(e) => setRefInput(e.target.value)}
                  placeholder="Optional receipt / UTR update"
                  className="mt-1 h-10 w-full rounded-xl border border-[#E5E7EB] px-3 font-mono text-xs outline-none focus:border-[#C9687A]"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[#374151]">
                  {decisionTarget.decision === "PAYMENT_REJECTED" ? (
                    <>
                      Rejection Reason <span className="text-red-600">*</span>
                    </>
                  ) : (
                    "Verification Note (optional)"
                  )}
                </label>
                <input
                  maxLength={280}
                  required={decisionTarget.decision === "PAYMENT_REJECTED"}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={
                    decisionTarget.decision === "PAYMENT_REJECTED"
                      ? "Why payment could not be verified..."
                      : "Bank / cash drawer verified..."
                  }
                  className="mt-1 h-10 w-full rounded-xl border border-[#E5E7EB] px-3 text-xs outline-none focus:border-[#C9687A]"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => setDecisionTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant={
                  decisionTarget.decision === "PAYMENT_VERIFIED"
                    ? "gold"
                    : "primary"
                }
                isLoading={submitting}
                disabled={
                  submitting ||
                  (decisionTarget.decision === "PAYMENT_REJECTED" &&
                    note.trim().length < 3)
                }
              >
                {decisionTarget.decision === "PAYMENT_VERIFIED"
                  ? "Confirm Verified"
                  : "Confirm Rejected"}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Physical Chip Count & Issue Modal — Compact with Always-Visible Footer */}
      {issueTarget && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Issue physical chips from vault"
        >
          <div
            className="fixed inset-0 bg-[#111827]/50 backdrop-blur-[2px]"
            onClick={issuing ? undefined : () => setIssueTarget(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleIssueChips}
            className="relative z-10 flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl"
          >
            {/* Fixed Compact Header */}
            <div className="flex shrink-0 items-center justify-between gap-2 bg-[#C9687A] px-4 py-3 text-white">
              <div className="min-w-0">
                <h3 className="text-sm font-bold leading-tight">
                  Count &amp; Issue Chips
                </h3>
                <p className="truncate text-[11px] text-white/90">
                  {issueTarget.requestCode} · {issueTarget.playerName} ({issueTarget.playerCode}) ·{" "}
                  {issueTarget.requestedAmountInr.toLocaleString("en-IN")} cash →{" "}
                  {issueTarget.totalChipValueInr.toLocaleString("en-IN")} chips
                </p>
              </div>
              <button
                type="button"
                disabled={issuing}
                onClick={() => setIssueTarget(null)}
                aria-label="Close modal"
                className="shrink-0 cursor-pointer rounded-lg p-1.5 text-white/85 hover:bg-white/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Compact Body */}
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#374151]">
                  {canEditChipMix ? "Coin Mix" : "GR Coin Mix"} (exact{" "}
                  <span className="font-mono font-bold text-[#A84D5F]">
                    {issueTarget.totalChipValueInr.toLocaleString("en-IN")} chips
                  </span>
                  )
                </p>
                {canEditChipMix ? (
                  <button
                    type="button"
                    onClick={() => openIssueModal(issueTarget)}
                    className="cursor-pointer text-[11px] font-semibold text-[#A84D5F] hover:underline"
                  >
                    Reset to GR Mix
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                    <Lock className="h-3 w-3" />
                    Locked — ask GR / Super Admin to change
                  </span>
                )}
              </div>

              {/* Compact 2×3 Official Coins Grid */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {CLUB_COINS.map((coin) => {
                  const qty = issueQuantities[coin.denomination] ?? 0;
                  const available = inventoryMap.get(coin.denomination) ?? 0;
                  const short = qty > 0 && available < qty;
                  return (
                    <div
                      key={coin.denomination}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs ${
                        short
                          ? "border-red-300 bg-red-50/70"
                          : qty > 0
                            ? "border-[#F0B8C2] bg-[#FDF2F4]/60"
                            : "border-[#E5E7EB] bg-white"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <PokerChipIcon
                          tone={coin.tone}
                          label=""
                          size="sm"
                          className="h-5 w-5 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-bold leading-tight text-[#111827]">
                            {coin.colorName} {coin.priceLabel}
                          </p>
                          <p
                            className={`font-mono text-[10px] font-semibold leading-tight ${
                              short ? "text-red-700" : "text-emerald-700"
                            }`}
                          >
                            Vault: {available} {short ? "Short!" : "OK"}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {canEditChipMix ? (
                          <input
                            type="number"
                            min={0}
                            aria-label={`${coin.colorName} ${coin.priceLabel} issue qty`}
                            value={qty}
                            onChange={(e) => {
                              const v = Math.max(
                                0,
                                Math.min(100_000, Math.floor(Number(e.target.value) || 0))
                              );
                              setIssueQuantities((prev) => ({ ...prev, [coin.denomination]: v }));
                            }}
                            className="h-7 w-12 rounded-md border border-[#E5E7EB] bg-white px-1 text-center font-mono text-xs font-bold outline-none focus:border-[#C9687A]"
                          />
                        ) : (
                          <span
                            className={`inline-flex h-7 w-11 items-center justify-center rounded-md border font-mono text-xs font-bold ${
                              qty > 0
                                ? "border-[#F0B8C2] bg-white text-[#A84D5F]"
                                : "border-[#E5E7EB] bg-[#F8FAFC] text-[#9CA3AF]"
                            }`}
                          >
                            {qty}
                          </span>
                        )}
                        <span className="w-12 text-right font-mono text-[10px] font-semibold text-[#4B5563] tabular-nums">
                          = {(qty * coin.denomination).toLocaleString("en-IN")}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  issueExactMatch
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-red-200 bg-red-50 text-red-900"
                }`}
              >
                <span>
                  Total: <strong className="font-mono">{issueSelectedTokens.toLocaleString("en-IN")}</strong>{" "}
                  chips ({issueSelectedCount} {issueSelectedCount === 1 ? "coin" : "coins"})
                </span>
                <span>
                  {issueExactMatch
                    ? "Exact Match"
                    : issueSelectedTokens > issueTarget.totalChipValueInr
                      ? `Over by ${(issueSelectedTokens - issueTarget.totalChipValueInr).toLocaleString("en-IN")}`
                      : `Under by ${(issueTarget.totalChipValueInr - issueSelectedTokens).toLocaleString("en-IN")}`}
                </span>
              </div>

              {issueStockShortage && (
                <p className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-semibold text-red-800">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Not enough coins in Vault. Restock first.
                </p>
              )}

              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#F0B8C2] bg-[#FDF2F4]/60 px-3 py-2 text-xs text-[#111827]">
                <input
                  type="checkbox"
                  checked={physicalCountConfirmed}
                  onChange={(e) => setPhysicalCountConfirmed(e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-[#C9687A]"
                />
                <span>
                  Counted <strong>{issueSelectedCount} {issueSelectedCount === 1 ? "coin" : "coins"}</strong> ({issueSelectedTokens.toLocaleString("en-IN")} chips for{" "}
                  <strong>{issueTarget.requestedAmountInr.toLocaleString("en-IN")} cash</strong>) — payment verified.
                </span>
              </label>

              <input
                maxLength={280}
                value={issueNote}
                onChange={(e) => setIssueNote(e.target.value)}
                placeholder="Optional handover note..."
                className="h-9 w-full rounded-lg border border-[#E5E7EB] px-3 text-xs outline-none focus:border-[#C9687A]"
              />
            </div>

            {/* Always-Visible Sticky Footer */}
            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={issuing}
                onClick={() => setIssueTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={issuing}
                disabled={!physicalCountConfirmed || !issueExactMatch || issueStockShortage || issuing}
                leftIcon={<HandCoins className="h-4 w-4" />}
              >
                Confirm &amp; Issue Chips
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* UPI Proof Image Lightbox */}
      {proofPreview && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="UPI payment proof preview"
        >
          <div
            className="fixed inset-0 bg-[#111827]/70 backdrop-blur-[2px]"
            onClick={() => setProofPreview(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-2xl overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#111827]">
                  UPI Payment Proof · {proofPreview.requestCode}
                </h3>
                {proofPreview.fileName && (
                  <p className="text-[11px] text-[#6B7280]">{proofPreview.fileName}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setProofPreview(null)}
                className="cursor-pointer rounded-lg p-1.5 text-[#6B7280] hover:bg-[#FDF2F4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={proofPreview.url}
              alt={`UPI proof for ${proofPreview.requestCode}`}
              className="max-h-[75vh] w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] object-contain"
            />
          </div>
        </div>
      )}
    </Card>
  );
}

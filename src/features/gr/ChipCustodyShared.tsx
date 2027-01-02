"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PokerChipIcon } from "@/features/tokens/ChipTokenVisual";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { denomToTone, type ChipRequestDenominationItem, type PnlStatus } from "./chipRequestTypes";

export interface CustodyInventoryRow {
  denomination: number;
  colorName: string;
  label: string;
  isBigCoin: boolean;
  availableQty: number;
  availableValueInr: number;
  issuedToPlayersQty: number;
  allocatedToDealersQty: number;
  returnedQty: number;
  damagedQty: number;
  missingQty: number;
}

export interface CustodyIssueRow {
  id: string;
  issueCode: string;
  chipRequestId: string;
  requestCode: string;
  roundNumber?: number;
  isExtraRequest: boolean;
  paymentMethod: "CASH" | "UPI" | "BALANCE";
  paymentReference: string | null;
  requestedByName: string;
  requestedAt?: string;
  cashierAcceptedAt?: string | null;
  seatBookingId: string;
  playerId?: string;
  playerCode: string;
  playerName: string;
  playerPhone?: string;
  playerEmail?: string;
  playerKycStatus?: string;
  playerBalanceInr?: number;
  profilePhotoUrl: string | null;
  tableLabel: string;
  seatLabels: string[];
  items: ChipRequestDenominationItem[];
  compactBreakdown?: string;
  investedCashInr?: number;
  totalChipValueInr: number;
  totalChipCount: number;
  issuedByName: string;
  handedToGrByName?: string;
  note: string | null;
  grCollectedByName?: string | null;
  grHandedAt?: string | null;
  grHandoverNote?: string | null;
  dealerConfirmedAt: string | null;
  dealerConfirmedByName: string | null;
  dealerReceivedItems: ChipRequestDenominationItem[] | null;
  dealerConfirmNote: string | null;
  dealerReceiptMismatch: boolean;
  bookingSeatInAt?: string | null;
  bookingPlannedMinutes?: number | null;
  createdAt: string;
}

export interface CustodyReturnRow {
  id: string;
  returnCode: string;
  seatBookingId: string;
  playerId?: string;
  playerCode: string;
  playerName: string;
  playerPhone?: string;
  playerBalanceInr?: number;
  profilePhotoUrl: string | null;
  tableLabel: string;
  seatLabels: string[];
  submittedByRole?: string;
  dealerName: string;
  dealerItems: ChipRequestDenominationItem[];
  compactBreakdown?: string;
  dealerTotalInr: number;
  dealerCashInr?: number;
  dealerTotalCount: number;
  dealerNote: string | null;
  settlementChoice?: "KEEP_BALANCE" | "CASH_PAYOUT" | null;
  payoutCompletedAt?: string | null;
  payoutCompletedByName?: string | null;
  payoutReference?: string | null;
  issuedTotalInr: number;
  investedCashInr?: number;
  transferredInInr: number;
  transferredOutInr: number;
  expectedReturnInr: number;
  countedItems: ChipRequestDenominationItem[] | null;
  countedTotalInr: number | null;
  countedCashInr?: number | null;
  cashEquivalentInr?: number;
  countedTotalCount: number | null;
  discrepancyInr: number | null;
  hasDenomMismatch: boolean;
  discrepancyNote: string | null;
  eligibleAmountInr: number;
  cashRedemptionAuthorized: boolean;
  status: "PENDING_COUNT" | "DISCREPANCY_HOLD" | "CLOSED" | "REJECTED";
  reconciledByName: string | null;
  reconciledAt: string | null;
  supervisorApprovedByName: string | null;
  supervisorApprovedAt: string | null;
  supervisorNote: string | null;
  createdAt: string;
}

export interface AwaitingIssueRequestRow {
  id: string;
  requestCode: string;
  seatBookingId: string;
  playerCode: string;
  playerName: string;
  tableLabel: string;
  seatLabels: string[];
  isExtraRequest: boolean;
  paymentMethod: "CASH" | "UPI" | "BALANCE";
  paymentReference: string | null;
  requestedByName: string;
  status: "PENDING" | "PAYMENT_VERIFIED";
  items: ChipRequestDenominationItem[];
  totalChipValueInr: number;
  totalChipCount: number;
  createdAt: string;
}

export interface CustodyActiveSession {
  seatBookingId: string;
  playerId: string;
  playerCode: string;
  playerName: string;
  profilePhotoUrl: string | null;
  tableId: string;
  tableName: string;
  tableNumber: string;
  zone: "VIP" | "NORMAL";
  chairs: string[];
  checkedInAt: string | null;
  seatInAt?: string | null;
  playerBalanceInr?: number;
  pendingRequestCount: number;
  pendingRequestInr: number;
  awaitingIssueCount: number;
  awaitingIssueInr: number;
  investedCashInr?: number;
  issuedTotalInr: number;
  confirmedReceivedInr: number;
  pendingReceiptCount: number;
  pendingReceiptInr: number;
  transferredInInr: number;
  transferredOutInr: number;
  priorReturnedInr: number;
  priorReturnedCashInr?: number;
  pendingReturnCount: number;
  pendingReturnInr?: number;
  expectedRemainingInr: number;
  expectedRemainingCashInr?: number;
  netPnlCashInr?: number;
  netPnlChips?: number;
  pnlStatus?: PnlStatus;
  issuedByDenom: Record<string, number>;
  remainingByDenom?: Record<string, number>;
}

export interface CustodySummary {
  totalIssuedCount: number;
  totalIssuedValueInr: number;
  totalIssuedCashInr?: number;
  pendingRequestCount: number;
  pendingRequestValueInr: number;
  pendingRequestCashInr?: number;
  awaitingIssueCount: number;
  awaitingIssueValueInr: number;
  awaitingIssueCashInr?: number;
  pendingGrHandovers?: number;
  pendingGrHandoverValueInr?: number;
  grHandedCount?: number;
  pendingDealerReceipts: number;
  pendingDealerReceiptValueInr: number;
  dealerConfirmedCount: number;
  dealerMismatchCount: number;
  pendingReturns: number;
  discrepancyHolds: number;
  closedReturns: number;
  closedReturnValueInr: number;
  closedReturnCashInr?: number;
}

export const EMPTY_CUSTODY_SUMMARY: CustodySummary = {
  totalIssuedCount: 0,
  totalIssuedValueInr: 0,
  pendingRequestCount: 0,
  pendingRequestValueInr: 0,
  awaitingIssueCount: 0,
  awaitingIssueValueInr: 0,
  pendingDealerReceipts: 0,
  pendingDealerReceiptValueInr: 0,
  dealerConfirmedCount: 0,
  dealerMismatchCount: 0,
  pendingReturns: 0,
  discrepancyHolds: 0,
  closedReturns: 0,
  closedReturnValueInr: 0,
};

export const RETURN_STATUS_META = {
  PENDING_COUNT: { label: "Awaiting Count", variant: "warning" as const },
  DISCREPANCY_HOLD: { label: "Discrepancy Hold", variant: "danger" as const },
  CLOSED: { label: "Closed", variant: "success" as const },
  REJECTED: { label: "Rejected", variant: "neutral" as const },
};

export function formatRupees(value: number): string {
  return `${Math.round(value || 0).toLocaleString("en-IN")}`;
}

/** Prevents duplicate prefixes like "VIP VIP Table 1". */
export function formatTableHeading(
  zone: string | undefined | null,
  tableName: string | undefined | null
): string {
  const z = (zone ?? "").trim();
  const n = (tableName ?? "").trim();
  if (!n) return z || "Table";
  if (!z) return n;
  if (n.toUpperCase().startsWith(z.toUpperCase())) return n;
  return `${z} · ${n}`;
}

/** Prevents duplicate labels like "GR GR". */
export function formatGrLabel(name: string | undefined | null): string {
  const clean = (name ?? "").trim();
  if (!clean) return "GR";
  if (/^gr(\s|$)/i.test(clean)) return clean;
  return `GR · ${clean}`;
}

export function formatChipCount(count: number): string {
  return `${count} ${count === 1 ? "chip" : "chips"}`;
}

export function CoinBreakdownPills({
  items,
}: {
  items: ChipRequestDenominationItem[];
}) {
  if (!items.length) {
    return <span className="text-[11px] text-[#6B7280]">No coins</span>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <span
          key={item.denomination}
          className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-semibold text-[#111827] whitespace-nowrap"
        >
          <PokerChipIcon
            tone={denomToTone(item.denomination)}
            label=""
            size="sm"
            className="h-3.5 w-3.5"
          />
          {item.quantity}× {item.colorName} {item.denomination.toLocaleString("en-IN")}
        </span>
      ))}
    </div>
  );
}

export function SectionNavPills({
  items,
}: {
  items: Array<{ href: string; label: string; count?: number }>;
}) {
  const pathname = usePathname();
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-[#E5E7EB] pb-3">
      {items.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              active
                ? "border-[#C9687A] bg-[#C9687A] text-white shadow-xs"
                : "border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#F0B8C2] hover:bg-[#FDF2F4] hover:text-[#111827]"
            }`}
          >
            <span>{item.label}</span>
            {typeof item.count === "number" && item.count > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                  active ? "bg-white/25 text-white" : "bg-[#FDF2F4] text-[#A84D5F]"
                }`}
              >
                {item.count}
              </span>
            )}
          </Link>
        );
      })}
    </div>
  );
}

export function useCustodyData() {
  const [summary, setSummary] = React.useState<CustodySummary>(EMPTY_CUSTODY_SUMMARY);
  const [inventory, setInventory] = React.useState<CustodyInventoryRow[]>([]);
  const [awaitingIssueRequests, setAwaitingIssueRequests] = React.useState<
    AwaitingIssueRequestRow[]
  >([]);
  const [issues, setIssues] = React.useState<CustodyIssueRow[]>([]);
  const [returns, setReturns] = React.useState<CustodyReturnRow[]>([]);
  const [activeSessions, setActiveSessions] = React.useState<CustodyActiveSession[]>([]);
  const [compliance, setCompliance] = React.useState<{
    cashRedemptionEnabled: boolean;
    refundsEnabled: boolean;
    legalApprovalNote: string | null;
  }>({ cashRedemptionEnabled: false, refundsEnabled: false, legalApprovalNote: null });
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    try {
      const res = await fetch("/api/chip-custody", { cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message || `Failed to load chip custody (${res.status}).`);
      }
      const data = (await res.json()) as {
        summary?: CustodySummary;
        inventory?: CustodyInventoryRow[];
        awaitingIssueRequests?: AwaitingIssueRequestRow[];
        issues?: CustodyIssueRow[];
        returns?: CustodyReturnRow[];
        activeSessions?: CustodyActiveSession[];
        compliance?: {
          cashRedemptionEnabled: boolean;
          refundsEnabled: boolean;
          legalApprovalNote: string | null;
        };
      };
      if (data.summary) setSummary(data.summary);
      setInventory(data.inventory ?? []);
      setAwaitingIssueRequests(data.awaitingIssueRequests ?? []);
      setIssues(data.issues ?? []);
      setReturns(data.returns ?? []);
      setActiveSessions(data.activeSessions ?? []);
      if (data.compliance) setCompliance(data.compliance);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load chip custody.");
    }
  }, []);

  React.useEffect(() => {
    void load().finally(() => setLoading(false));
  }, [load]);

  useRealtimeRefresh(
    [
      "chip-custody.updated",
      "chip-requests.updated",
      "chip-vault.updated",
      "tokens.updated",
      "checkin.updated",
      "booking.updated",
    ],
    load
  );

  return {
    summary,
    inventory,
    awaitingIssueRequests,
    issues,
    returns,
    activeSessions,
    compliance,
    loading,
    error,
    reload: load,
  };
}

"use client";

import { useQuery } from "@tanstack/react-query";
import type { PnlStatus } from "@/features/gr/chipRequestTypes";

export interface ReferenceSheetRow {
  seatBookingId: string;
  playerId: string;
  playerCode: string;
  playerName: string;
  playerPhone: string;
  playerBalanceInr: number;
  tableLabel: string;
  seatLabels: string[];
  dealerName: string | null;
  grNames: string[];
  cashierNames: string[];
  checkedInAt: string | null;
  seatInAt: string | null;
  checkedOutAt: string | null;
  playSeconds: number;
  roundsCount: number;
  verifiedBuyInInr: number;
  issuedInr: number;
  issuedChips: number;
  cashBuyInInr: number;
  upiBuyInInr: number;
  balanceBuyInInr: number;
  leftoverInr: number;
  leftoverChips: number;
  keptBalanceInr: number;
  cashPayoutInr: number;
  bonusInr: number;
  remarksCount: number;
  remarksSummary: string;
  netVarianceInr: number;
  netPnlCashInr: number;
  netPnlChips: number;
  pnlStatus: PnlStatus;
}

export interface ReferenceSheetResponse {
  date: string;
  totals: {
    sessions: number;
    totalBuyInInr: number;
    totalCashInr: number;
    totalUpiInr: number;
    totalBalanceInr: number;
    totalIssuedInr: number;
    totalIssuedChips: number;
    totalLeftoverInr: number;
    totalLeftoverChips: number;
    totalKeptBalanceInr: number;
    totalCashPayoutInr: number;
    totalProfitInr: number;
    totalLossInr: number;
    totalBonusInr: number;
    totalRemarks: number;
  };
  rows: ReferenceSheetRow[];
}

export interface CashierRoundRow {
  id: string;
  requestCode: string;
  roundNumber: number;
  isExtraRequest: boolean;
  playerId: string;
  playerCode: string;
  playerName: string;
  playerPhone: string;
  profilePhotoUrl: string | null;
  playerBalanceInr: number;
  tableLabel: string;
  seatLabels: string[];
  requestedAmountInr: number;
  totalChipValueInr: number;
  totalChipCount: number;
  compactBreakdown: string;
  paymentMethod: "CASH" | "UPI" | "BALANCE";
  paymentReference: string | null;
  status: string;
  isWithdrawal: boolean;
  withdrawalRemark: string | null;
  requestedByName: string;
  requestedAt: string;
  verifiedByName: string | null;
  cashierAcceptedAt: string | null;
  issueCode: string | null;
  issuedToGrAt: string | null;
  grHandedAt: string | null;
  checkedInAt: string | null;
  seatInAt: string | null;
}

export interface CashierPlayerTotalRow {
  playerId: string;
  playerCode: string;
  playerName: string;
  profilePhotoUrl: string | null;
  roundsCount: number;
  gameRoundsCount: number;
  verifiedInr: number;
  issuedInr: number;
  winsInr: number;
  lossesInr: number;
  netPlayerPnlInr: number;
  paidCashInr: number;
  paidWalletInr: number;
  bonusInr: number;
  remainingBalanceInr: number;
  playerStatus: "LOST_ALL" | "LOSS" | "PROFIT" | "SETTLED" | "ACTIVE";
  cancelledCount: number;
}

export interface CashierRoundsResponse {
  date: string | null;
  summary: {
    totalRounds: number;
    totalGameRounds: number;
    uniquePlayers: number;
    totalPendingInr: number;
    totalBuyInInr: number;
    totalIssuedInr: number;
    totalPlayerWinsInr: number;
    totalPlayerLossesInr: number;
    netClubGamePnlInr: number;
    totalCashPayoutInr: number;
    totalWalletPayoutInr: number;
    totalPayoutInr: number;
    totalBonusInr: number;
    activePlayerLiabilityInr: number;
    netCageCashFlowInr: number;
    strictReconciliationDiffInr: number;
    cancelledCount: number;
  };
  playerTotals: CashierPlayerTotalRow[];
  rounds: CashierRoundRow[];
}

export const cashierKeys = {
  all: ["cashier"] as const,
  referenceSheet: (date: string) => ["cashier", "reference-sheet", date] as const,
  rounds: (date: string, search: string) => ["cashier", "rounds", date, search] as const,
  pendingCounts: () => ["cashier", "pending-counts"] as const,
};

export function useCashierRoundsQuery(date: string, search: string) {
  return useQuery({
    queryKey: cashierKeys.rounds(date, search),
    staleTime: 3_000,
    queryFn: async (): Promise<CashierRoundsResponse> => {
      const params = new URLSearchParams();
      if (date) params.set("date", date);
      if (search.trim()) params.set("search", search.trim());
      const res = await fetch(`/api/cashier/rounds?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Could not load daily amount & P&L ledger.");
      return (await res.json()) as CashierRoundsResponse;
    },
  });
}

export function useReferenceSheetQuery(date: string) {
  return useQuery({
    queryKey: cashierKeys.referenceSheet(date),
    staleTime: 3_000,
    queryFn: async (): Promise<ReferenceSheetResponse> => {
      const res = await fetch(
        `/api/cashier/reference-sheet?date=${encodeURIComponent(date)}`,
        { cache: "no-store" }
      );
      if (!res.ok) throw new Error("Could not load daily reference sheet.");
      return (await res.json()) as ReferenceSheetResponse;
    },
  });
}

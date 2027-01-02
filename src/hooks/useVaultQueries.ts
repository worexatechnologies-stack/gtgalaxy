"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ChipDenomination } from "@/types";

export type VaultTxType =
  | "RESTOCK"
  | "ISSUE_TO_PLAYER"
  | "ALLOCATE_TO_DEALER"
  | "RETURN_FROM_PLAYER"
  | "RETURN_FROM_DEALER"
  | "MARK_DAMAGED"
  | "MARK_MISSING"
  | "RECOVER_MISSING"
  | "REQUEST_LOG";

export interface VaultInventoryRow {
  denomination: ChipDenomination;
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
  updatedByName: string | null;
  updatedAt: string;
}

export interface VaultSummary {
  availableQty: number;
  availableValueInr: number;
  issuedToPlayersQty: number;
  issuedToPlayersValueInr: number;
  allocatedToDealersQty: number;
  allocatedToDealersValueInr: number;
  returnedQty: number;
  returnedValueInr: number;
  damagedQty: number;
  damagedValueInr: number;
  missingQty: number;
  missingValueInr: number;
}

export interface VaultTxRow {
  id: string;
  denomination: number;
  type: VaultTxType;
  quantity: number;
  source: string | null;
  totalValueInr: number;
  paymentStatus: string;
  actorName: string;
  actorRole: string;
  playerName: string | null;
  dealerName: string | null;
  tableLabel: string | null;
  note: string | null;
  createdAt: string;
}

export interface VaultResponse {
  inventory: VaultInventoryRow[];
  summary: VaultSummary;
  compliance: {
    cashRedemptionEnabled: boolean;
    refundsEnabled: boolean;
    legalApprovalNote: string | null;
    approvedAt: string | null;
    updatedByName: string | null;
  };
  transactions: VaultTxRow[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  options: {
    dealers: { id: string; fullName: string; role: string; employeeId: string | null }[];
    players: { id: string; fullName: string; phone: string | null }[];
    tables: { id: string; number: string; name: string; zone: string }[];
  };
}

export interface DailyReportCoinRow {
  denomination: number;
  colorName: string;
  label: string;
  isBigCoin: boolean;
  currentAvailableQty: number;
  restockedQty: number;
  issuedQty: number;
  returnedQty: number;
  damagedQty: number;
  missingQty: number;
  recoveredQty: number;
}

export interface DailyReportMovement {
  id: string;
  code: string;
  direction: "ISSUED" | "RETURNED" | "VAULT";
  actionLabel: string;
  timestamp: string;
  tableLabel: string | null;
  seatLabels: string[];
  playerId: string | null;
  playerCode: string | null;
  playerName: string | null;
  dealerName: string | null;
  grName: string | null;
  cashierName: string | null;
  chips: number;
  cashInr: number;
  coinCount: number;
  breakdown: string;
  paymentMethod: string | null;
  note: string | null;
}

export interface DailyChipReportResponse {
  date: string;
  totals: {
    currentVaultQty: number;
    currentVaultChips: number;
    currentVaultCashInr: number;
    restockedQty: number;
    restockedChips: number;
    restockedCashInr: number;
    issuedQty: number;
    issuedChips: number;
    issuedCashInr: number;
    returnedQty: number;
    returnedChips: number;
    returnedCashInr: number;
    damagedQty: number;
    missingQty: number;
    netOutChips: number;
  };
  activeDealers: Array<{
    tableId: string;
    dealerId: string;
    dealerName: string;
    dealerCode: string;
    lastRoundAt: string;
  }>;
  perCoin: DailyReportCoinRow[];
  movements: DailyReportMovement[];
}

export const vaultKeys = {
  all: ["vault"] as const,
  ledger: (denom: string, type: string, page: number) =>
    ["vault", "ledger", denom, type, page] as const,
  dailyReport: (date: string) => ["vault", "daily-report", date] as const,
};

export function useVaultQuery(denom: string, type: string, page: number, limit = 25) {
  return useQuery({
    queryKey: vaultKeys.ledger(denom, type, page),
    staleTime: 3_000,
    queryFn: async (): Promise<VaultResponse> => {
      const qs = new URLSearchParams({
        denomination: denom,
        type,
        page: String(page),
        limit: String(limit),
      });
      const res = await fetch(`/api/chip-vault?${qs.toString()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load chip vault inventory.");
      return (await res.json()) as VaultResponse;
    },
  });
}

export function useDailyChipReportQuery(date: string, enabled = true) {
  return useQuery({
    queryKey: vaultKeys.dailyReport(date),
    enabled,
    staleTime: 3_000,
    queryFn: async (): Promise<DailyChipReportResponse> => {
      const res = await fetch(
        `/api/chip-vault/daily-report?date=${encodeURIComponent(date)}`,
        { cache: "no-store" }
      );
      if (!res.ok) throw new Error("Could not load daily chip report.");
      return (await res.json()) as DailyChipReportResponse;
    },
  });
}

export function useVaultActionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      denomination: number;
      type: VaultTxType;
      quantity: number;
      note?: string;
    }) => {
      const res = await fetch("/api/chip-vault/transactions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!res.ok) throw new Error(data.message || data.error || "Could not update vault.");
      return data;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: vaultKeys.all }),
        qc.invalidateQueries({ queryKey: ["chip-custody"] }),
      ]);
    },
  });
}

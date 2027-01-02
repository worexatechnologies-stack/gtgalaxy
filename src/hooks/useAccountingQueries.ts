"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { OffLoadingPlayerCandidate } from "@/features/gr/OffLoadingSettlementCard";

export interface ActiveSessionBooking extends OffLoadingPlayerCandidate {
  phone: string;
  profilePhotoUrl?: string | null;
  zone?: string;
  tableId: string;
  chairs?: string[];
  seatInAt?: string | null;
  checkedInAt?: string | null;
  plannedMinutes?: number | null;
  playSeconds?: number;
  remainingSeconds?: number | null;
  callTimeDone?: boolean;
  pausedReason?: "CALL_TIME_DONE" | "OUT_OF_CHIPS" | "MANUAL_BREAK" | null;
  onBreak?: boolean;
  activeBreakStartedAt?: string | null;
  activeBreakByName?: string | null;
  waitingForChips?: boolean;
  outOfChips?: boolean;
  pendingRebuyCount?: number;
  pendingRebuyTokens?: number;
  pendingHandoverCount?: number;
  pendingHandoverTokens?: number;
  suggestedOpeningTokens: number;
  suggestedClosingTokens: number;
  roundsCount: number;
  roundsWinInr: number;
  roundsLossInr: number;
}

export interface WithdrawalSettlementRow {
  id: string;
  settlementCode: string;
  playerId: string;
  playerCode: string;
  playerName: string;
  category: string;
  paymentMethod: string;
  tokenQty: number;
  amountInr: number;
  requestedCashTokens?: number | null;
  requestedWalletTokens?: number | null;
  requestedCashInr?: number | null;
  requestedWalletInr?: number | null;
  returnedChipBreakdown?: Array<{ denomination: number; quantity: number }>;
  status: string;
  paymentReference: string | null;
  grName: string | null;
  createdAt: string;
}

export interface ActiveBreakPlayer {
  seatBookingId: string;
  playerId: string;
  playerCode: string;
  playerName: string;
  tableId: string;
  tableName: string;
  tableLabel: string;
  chairs: string[];
  seatInAt: string | null;
  plannedMinutes: number | null;
  remainingSeconds?: number | null;
  callTimeDone?: boolean;
  pausedReason?: "CALL_TIME_DONE" | "OUT_OF_CHIPS" | "MANUAL_BREAK" | null;
  checkedInAt: string | null;
  onBreak: boolean;
  activeBreakStartedAt: string | null;
  activeBreakByName: string | null;
  playSeconds: number;
}

export interface SeatMapChair {
  id: string;
  chairNumber: number;
  label: string;
  occupied: boolean;
  occupiedBy: {
    bookingId: string;
    playerCode: string;
    playerName: string;
    checkedIn: boolean;
  } | null;
}

export interface SeatMapTable {
  id: string;
  number: string;
  name: string;
  zone: string;
  game: string;
  stakes: string;
  seats: number;
  openCount: number;
  chairs: SeatMapChair[];
}

export const accountingKeys = {
  all: ["accounting"] as const,
  gameSessions: () => ["accounting", "game-sessions"] as const,
  withdrawals: () => ["accounting", "withdrawals"] as const,
  playerStatement: (playerId: string, period?: string) =>
    ["accounting", "player-statement", playerId, period ?? "all"] as const,
  activeBreaks: () => ["active-breaks"] as const,
  seatMap: () => ["seat-map"] as const,
};

export function useGameSessionsQuery(enabled = true) {
  return useQuery({
    queryKey: accountingKeys.gameSessions(),
    enabled,
    staleTime: 3_000,
    queryFn: async (): Promise<ActiveSessionBooking[]> => {
      const res = await fetch("/api/accounting/game-sessions", { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load active player sessions.");
      const data = (await res.json()) as { bookings?: ActiveSessionBooking[] };
      return data.bookings ?? [];
    },
  });
}

export function useWithdrawalsQuery(enabled = true) {
  return useQuery({
    queryKey: accountingKeys.withdrawals(),
    enabled,
    staleTime: 3_000,
    queryFn: async (): Promise<WithdrawalSettlementRow[]> => {
      const res = await fetch("/api/accounting/withdrawals", { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load off loading queue.");
      const data = (await res.json()) as { withdrawals?: WithdrawalSettlementRow[] };
      return data.withdrawals ?? [];
    },
  });
}

export function useActiveBreaksQuery(enabled = true) {
  return useQuery({
    queryKey: accountingKeys.activeBreaks(),
    enabled,
    staleTime: 3_000,
    queryFn: async (): Promise<ActiveBreakPlayer[]> => {
      const res = await fetch("/api/reception/active-players-breaks", { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load active players.");
      const data = (await res.json()) as { players?: ActiveBreakPlayer[] };
      return data.players ?? [];
    },
  });
}

export function useRecordRoundMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      seatBookingId: string;
      outcome: "WIN" | "LOSS" | "DRAW";
      inputMode: "INR" | "TOKENS";
      amount: number;
      note?: string;
    }) => {
      const res = await fetch("/api/accounting/rounds", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
        pausedOutOfChips?: boolean;
        remainingBalanceInr?: number;
        remainingTokens?: number;
        round?: { roundCode?: string; roundNumber?: number };
      };
      if (!res.ok) throw new Error(result.message || result.error || "Could not record round.");
      return result;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: accountingKeys.all }),
        qc.invalidateQueries({ queryKey: accountingKeys.activeBreaks() }),
        qc.invalidateQueries({ queryKey: ["chip-custody"] }),
      ]);
    },
  });
}

export function useCreateWithdrawalMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      playerId: string;
      seatBookingId: string;
      category: "PROFIT_ONLY" | "FULL_BALANCE";
      paymentMethod: "CASH" | "WALLET" | "SPLIT";
      amountInr: number;
      walletTokens?: number;
      cashTokens?: number;
      returnedChipBreakdown?: Array<{ denomination: number; quantity: number }>;
      bonusChips?: number;
      bonusReason?: string;
      note?: string;
    }) => {
      const res = await fetch("/api/accounting/withdrawals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await res.json().catch(() => ({}))) as {
        message?: string;
        withdrawal?: { settlementCode?: string };
      };
      if (!res.ok) throw new Error(result.message || "Could not submit off loading.");
      return result;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: accountingKeys.all }),
        qc.invalidateQueries({ queryKey: ["chip-custody"] }),
        qc.invalidateQueries({ queryKey: ["chip-requests"] }),
      ]);
    },
  });
}

export function useToggleBreakMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { seatBookingId: string; onBreak: boolean }) => {
      const endpoint = payload.onBreak
        ? `/api/reception/bookings/${payload.seatBookingId}/break/end`
        : `/api/reception/bookings/${payload.seatBookingId}/break/start`;
      const res = await fetch(endpoint, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) throw new Error(data.message || "Could not update break.");
      return data;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: accountingKeys.activeBreaks() }),
        qc.invalidateQueries({ queryKey: accountingKeys.gameSessions() }),
      ]);
    },
  });
}

export function useExtendPlannedHoursMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      seatBookingId: string;
      addHours?: number;
      addMinutes?: number;
      plannedHours?: number | null;
      plannedMinutes?: number | null;
      callTimeMinutes?: number | null;
    }) => {
      const res = await fetch(
        `/api/reception/bookings/${payload.seatBookingId}/planned-hours`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            ...(payload.addMinutes !== undefined ? { addMinutes: payload.addMinutes } : {}),
            ...(payload.addHours !== undefined ? { addHours: payload.addHours } : {}),
            ...(payload.callTimeMinutes !== undefined
              ? { callTimeMinutes: payload.callTimeMinutes }
              : {}),
            ...(payload.plannedMinutes !== undefined
              ? { plannedMinutes: payload.plannedMinutes }
              : {}),
            ...(payload.plannedHours !== undefined ? { plannedHours: payload.plannedHours } : {}),
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        plannedMinutes?: number | null;
        callTimeLabel?: string;
        resumedFromCallTime?: boolean;
      };
      if (!res.ok) throw new Error(data.message || "Could not update Call Time.");
      return data;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: accountingKeys.activeBreaks() }),
        qc.invalidateQueries({ queryKey: accountingKeys.gameSessions() }),
      ]);
    },
  });
}

export function useSeatMapQuery(enabled = true) {
  return useQuery({
    queryKey: accountingKeys.seatMap(),
    enabled,
    staleTime: 2_000,
    queryFn: async (): Promise<SeatMapTable[]> => {
      const res = await fetch("/api/reception/seat-map", { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load live seat map.");
      const data = (await res.json()) as { tables?: SeatMapTable[] };
      return data.tables ?? [];
    },
  });
}

export function useChangeSeatMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      seatBookingId: string;
      tableId: string;
      chairId: string;
      reason: string;
    }) => {
      const res = await fetch(
        `/api/reception/bookings/${payload.seatBookingId}/change-seat`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            tableId: payload.tableId,
            chairId: payload.chairId,
            reason: payload.reason,
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
        tableLabel?: string;
        seatLabels?: string[];
        oldTableLabel?: string;
        oldSeats?: string[];
      };
      if (!res.ok) {
        throw new Error(data.message || data.error || "Could not change player seat.");
      }
      return data;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: accountingKeys.seatMap() }),
        qc.invalidateQueries({ queryKey: accountingKeys.all }),
        qc.invalidateQueries({ queryKey: accountingKeys.activeBreaks() }),
        qc.invalidateQueries({ queryKey: ["chip-custody"] }),
        qc.invalidateQueries({ queryKey: ["chip-requests"] }),
      ]);
    },
  });
}

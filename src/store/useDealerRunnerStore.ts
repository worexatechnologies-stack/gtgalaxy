"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  ChipRunnerVerificationEntry,
  ChipWorkflowTransaction,
  DealerActivityEntry,
  DealerPlayerSession,
  DenominationCounts,
} from "@/types";
import {
  INITIAL_DEALER_ACTIVITY,
  INITIAL_DEALER_SESSIONS,
  INITIAL_RUNNER_VERIFICATIONS,
} from "@/mock-data";

interface DealerRunnerState {
  sessions: DealerPlayerSession[];
  activityHistory: DealerActivityEntry[];
  runnerVerifications: ChipRunnerVerificationEntry[];
  hasHydrated: boolean;
  setHasHydrated: (hydrated: boolean) => void;

  startPlayerSession: (params: {
    playerId: string;
    playerName: string;
    tableId: string;
    tableNumber: string;
    tableName: string;
    seatNumber: number;
    dealerName: string;
    buyInReference: number;
    notes?: string;
  }) => { success: boolean; session?: DealerPlayerSession; error?: string };

  recordSessionActivity: (params: {
    sessionId: string;
    handsDelta: number;
    notes?: string;
    dealerName: string;
  }) => { success: boolean; error?: string };

  recordSeatChangeActivity: (params: {
    sessionId: string;
    toSeat: number;
    notes?: string;
    dealerName: string;
  }) => { success: boolean; error?: string };

  recordDealerTip: (params: {
    sessionId: string;
    tipAmount: number;
    notes?: string;
    dealerName: string;
  }) => { success: boolean; error?: string };

  endPlayerSession: (params: {
    sessionId: string;
    dealerName: string;
    notes?: string;
  }) => { success: boolean; session?: DealerPlayerSession; error?: string };

  endActiveSessionForPlayer: (params: {
    playerId: string;
    tableId: string;
    performedBy: string;
    notes?: string;
  }) => DealerPlayerSession | null;

  submitRunnerVerification: (params: {
    transaction: ChipWorkflowTransaction;
    runnerCounts: DenominationCounts;
    isDiscrepancy: boolean;
    verifiedBy: string;
    notes?: string;
  }) => {
    success: boolean;
    verification?: ChipRunnerVerificationEntry;
    error?: string;
  };

  resetDemoDealerRunner: () => void;
}

function nowDisplay(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

function nextId(prefix: string, ids: string[], base: number): string {
  const maxNum = ids.reduce((max, item) => {
    const match = new RegExp(`${prefix}-(\\d+)`).exec(item);
    const num = match ? Number.parseInt(match[1], 10) : base;
    return Number.isFinite(num) && num > max ? num : max;
  }, base);
  return `${prefix}-${maxNum + 1}`;
}

export function computeCountsTotal(counts: DenominationCounts): number {
  return (
    counts[100] * 100 +
    counts[500] * 500 +
    counts[1000] * 1000 +
    counts[5000] * 5000
  );
}

export const useDealerRunnerStore = create<DealerRunnerState>()(
  persist(
    (set, get) => ({
      sessions: INITIAL_DEALER_SESSIONS,
      activityHistory: INITIAL_DEALER_ACTIVITY,
      runnerVerifications: INITIAL_RUNNER_VERIFICATIONS,
      hasHydrated: false,
      setHasHydrated: (hydrated) => set({ hasHydrated: hydrated }),

      startPlayerSession: ({
        playerId,
        playerName,
        tableId,
        tableNumber,
        tableName,
        seatNumber,
        dealerName,
        buyInReference,
        notes,
      }) => {
        const existingActive = get().sessions.find(
          (s) =>
            s.playerId.toLowerCase() === playerId.toLowerCase() &&
            s.status === "ACTIVE"
        );
        if (existingActive) {
          return {
            success: false,
            error: `${playerName} already has an active dealer session (${existingActive.id}).`,
          };
        }

        const iso = new Date().toISOString();
        const timestamp = nowDisplay();
        const sessionId = nextId(
          "DSES",
          get().sessions.map((s) => s.id),
          6000
        );

        const newSession: DealerPlayerSession = {
          id: sessionId,
          playerId,
          playerName,
          tableId,
          tableNumber,
          tableName,
          seatNumber,
          dealerName,
          startTime: timestamp,
          startTimestampIso: iso,
          status: "ACTIVE",
          handsPlayed: 0,
          tipsCollected: 0,
          buyInReference,
        };

        const activity: DealerActivityEntry = {
          id: nextId(
            "DA",
            get().activityHistory.map((a) => a.id),
            7000
          ),
          sessionId,
          playerId,
          playerName,
          tableId,
          tableNumber,
          tableName,
          seatNumber,
          actionType: "SESSION_STARTED",
          notes: notes?.trim() || "Session started at table.",
          timestamp,
          dealerName,
        };

        set((state) => ({
          sessions: [newSession, ...state.sessions],
          activityHistory: [activity, ...state.activityHistory],
        }));

        return { success: true, session: newSession };
      },

      recordSessionActivity: ({ sessionId, handsDelta, notes, dealerName }) => {
        const session = get().sessions.find((s) => s.id === sessionId);
        if (!session || session.status !== "ACTIVE") {
          return { success: false, error: "Active dealer session not found." };
        }

        const timestamp = nowDisplay();
        const hasHands = handsDelta > 0;
        const activity: DealerActivityEntry = {
          id: nextId(
            "DA",
            get().activityHistory.map((a) => a.id),
            7000
          ),
          sessionId: session.id,
          playerId: session.playerId,
          playerName: session.playerName,
          tableId: session.tableId,
          tableNumber: session.tableNumber,
          tableName: session.tableName,
          seatNumber: session.seatNumber,
          actionType: hasHands ? "HANDS_RECORDED" : "GAME_NOTE",
          handsDelta: hasHands ? handsDelta : undefined,
          notes:
            notes?.trim() ||
            (hasHands ? `Recorded ${handsDelta} hands played.` : "Game note logged."),
          timestamp,
          dealerName,
        };

        set((state) => ({
          sessions: state.sessions.map((s) =>
            s.id === sessionId
              ? { ...s, handsPlayed: s.handsPlayed + Math.max(0, handsDelta) }
              : s
          ),
          activityHistory: [activity, ...state.activityHistory],
        }));

        return { success: true };
      },

      recordSeatChangeActivity: ({ sessionId, toSeat, notes, dealerName }) => {
        const session = get().sessions.find((s) => s.id === sessionId);
        if (!session || session.status !== "ACTIVE") {
          return { success: false, error: "Active dealer session not found." };
        }

        const fromSeat = session.seatNumber;
        const timestamp = nowDisplay();
        const activity: DealerActivityEntry = {
          id: nextId(
            "DA",
            get().activityHistory.map((a) => a.id),
            7000
          ),
          sessionId: session.id,
          playerId: session.playerId,
          playerName: session.playerName,
          tableId: session.tableId,
          tableNumber: session.tableNumber,
          tableName: session.tableName,
          seatNumber: toSeat,
          actionType: "SEAT_CHANGE",
          fromSeat,
          toSeat,
          notes:
            notes?.trim() || `Moved from Seat ${fromSeat} to Seat ${toSeat}.`,
          timestamp,
          dealerName,
        };

        set((state) => ({
          sessions: state.sessions.map((s) =>
            s.id === sessionId ? { ...s, seatNumber: toSeat } : s
          ),
          activityHistory: [activity, ...state.activityHistory],
        }));

        return { success: true };
      },

      recordDealerTip: ({ sessionId, tipAmount, notes, dealerName }) => {
        const session = get().sessions.find((s) => s.id === sessionId);
        if (!session || session.status !== "ACTIVE") {
          return { success: false, error: "Active dealer session not found." };
        }
        if (tipAmount <= 0) {
          return { success: false, error: "Tip amount must be greater than 0." };
        }

        const timestamp = nowDisplay();
        const activity: DealerActivityEntry = {
          id: nextId(
            "DA",
            get().activityHistory.map((a) => a.id),
            7000
          ),
          sessionId: session.id,
          playerId: session.playerId,
          playerName: session.playerName,
          tableId: session.tableId,
          tableNumber: session.tableNumber,
          tableName: session.tableName,
          seatNumber: session.seatNumber,
          actionType: "TIP_RECORDED",
          tipAmount,
          notes: notes?.trim() || `Dealer tip recorded (₹${tipAmount}).`,
          timestamp,
          dealerName,
        };

        set((state) => ({
          sessions: state.sessions.map((s) =>
            s.id === sessionId
              ? { ...s, tipsCollected: s.tipsCollected + tipAmount }
              : s
          ),
          activityHistory: [activity, ...state.activityHistory],
        }));

        return { success: true };
      },

      endPlayerSession: ({ sessionId, dealerName, notes }) => {
        const session = get().sessions.find((s) => s.id === sessionId);
        if (!session || session.status !== "ACTIVE") {
          return { success: false, error: "Active dealer session not found." };
        }

        const timestamp = nowDisplay();
        let endedSession: DealerPlayerSession | undefined;

        const nextSessions = get().sessions.map((s) => {
          if (s.id !== sessionId) return s;
          endedSession = {
            ...s,
            status: "ENDED",
            endTime: timestamp,
          };
          return endedSession;
        });

        const activity: DealerActivityEntry = {
          id: nextId(
            "DA",
            get().activityHistory.map((a) => a.id),
            7000
          ),
          sessionId: session.id,
          playerId: session.playerId,
          playerName: session.playerName,
          tableId: session.tableId,
          tableNumber: session.tableNumber,
          tableName: session.tableName,
          seatNumber: session.seatNumber,
          actionType: "SESSION_ENDED",
          notes:
            notes?.trim() ||
            `Ended session (${session.handsPlayed} hands, ₹${session.tipsCollected} tips).`,
          timestamp,
          dealerName,
        };

        set((state) => ({
          sessions: nextSessions,
          activityHistory: [activity, ...state.activityHistory],
        }));

        return { success: true, session: endedSession };
      },

      endActiveSessionForPlayer: ({
        playerId,
        tableId,
        performedBy,
        notes,
      }) => {
        const active = get().sessions.find(
          (s) =>
            s.playerId.toLowerCase() === playerId.toLowerCase() &&
            s.tableId === tableId &&
            s.status === "ACTIVE"
        );
        if (!active) return null;

        const timestamp = nowDisplay();
        let ended: DealerPlayerSession | null = null;

        const nextSessions = get().sessions.map((s) => {
          if (s.id !== active.id) return s;
          ended = { ...s, status: "ENDED", endTime: timestamp };
          return ended;
        });

        const activity: DealerActivityEntry = {
          id: nextId(
            "DA",
            get().activityHistory.map((a) => a.id),
            7000
          ),
          sessionId: active.id,
          playerId: active.playerId,
          playerName: active.playerName,
          tableId: active.tableId,
          tableNumber: active.tableNumber,
          tableName: active.tableName,
          seatNumber: active.seatNumber,
          actionType: "SESSION_ENDED",
          notes:
            notes?.trim() ||
            "Session automatically ended upon settlement completion.",
          timestamp,
          dealerName: performedBy,
        };

        set((state) => ({
          sessions: nextSessions,
          activityHistory: [activity, ...state.activityHistory],
        }));

        return ended;
      },

      submitRunnerVerification: ({
        transaction,
        runnerCounts,
        isDiscrepancy,
        verifiedBy,
        notes,
      }) => {
        const runnerTotalValue = computeCountsTotal(runnerCounts);
        const varianceAmount = runnerTotalValue - transaction.totalValue;
        const status =
          isDiscrepancy || varianceAmount !== 0
            ? ("DISCREPANCY_REPORTED" as const)
            : ("VERIFIED_MATCH" as const);

        if (status === "DISCREPANCY_REPORTED" && !notes?.trim()) {
          return {
            success: false,
            error: "Please enter a discrepancy note explaining the variance.",
          };
        }

        const timestamp = nowDisplay();
        const entry: ChipRunnerVerificationEntry = {
          id: nextId(
            "CRV",
            get().runnerVerifications.map((v) => v.id),
            8000
          ),
          transactionId: transaction.id,
          playerId: transaction.playerId,
          playerName: transaction.playerName,
          tableNumber: transaction.tableNumber,
          tableName: transaction.tableName,
          seatNumber: transaction.seatNumber,
          expectedDenomination: transaction.denomination,
          expectedQuantity: transaction.quantity,
          expectedTotalValue: transaction.totalValue,
          runnerCounts,
          runnerTotalValue,
          varianceAmount,
          status,
          verifiedBy,
          verifiedAt: timestamp,
          notes:
            notes?.trim() ||
            `Independent count matched ${transaction.quantity} × ₹${transaction.denomination}.`,
        };

        set((state) => ({
          runnerVerifications: [
            entry,
            ...state.runnerVerifications.filter(
              (v) => v.transactionId !== transaction.id
            ),
          ],
        }));

        return { success: true, verification: entry };
      },

      resetDemoDealerRunner: () =>
        set({
          sessions: INITIAL_DEALER_SESSIONS,
          activityHistory: INITIAL_DEALER_ACTIVITY,
          runnerVerifications: INITIAL_RUNNER_VERIFICATIONS,
        }),
    }),
    {
      name: "poker-club-dealer-runner-storage",
      version: 2,
      migrate: () => ({
        sessions: [],
        activityHistory: [],
        runnerVerifications: [],
      }),
      partialize: (state) => ({
        sessions: state.sessions,
        activityHistory: state.activityHistory,
        runnerVerifications: state.runnerVerifications,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);

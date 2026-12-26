"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  DenominationCounts,
  PlayerSettlementRecord,
  SettlementStatus,
} from "@/types";
import { INITIAL_SETTLEMENTS } from "@/mock-data";
import { computeCountsTotal } from "./useDealerRunnerStore";
import { useNotificationsStore } from "./useNotificationsStore";

interface ActorMeta {
  name: string;
  role: string;
}

export interface CreateSettlementInput {
  playerId: string;
  playerName: string;
  playerMobile?: string;
  tableId: string;
  tableNumber: string;
  tableName: string;
  seatNumber: number;
  originalChipIssuance: number;
  additionalChipTransactionsTotal: number;
  additionalChipTransactionsCount: number;
  actor: ActorMeta;
  submitImmediately?: boolean;
  notes?: string;
}

interface SettlementsState {
  settlements: PlayerSettlementRecord[];
  hasHydrated: boolean;
  setHasHydrated: (hydrated: boolean) => void;

  getActiveSettlementForSeat: (
    tableId: string,
    seatNumber: number
  ) => PlayerSettlementRecord | undefined;

  createSettlement: (
    input: CreateSettlementInput
  ) => { success: boolean; settlement?: PlayerSettlementRecord; error?: string };

  submitDraftSettlement: (
    settlementId: string,
    actor: ActorMeta
  ) => { success: boolean; error?: string };

  recordManagerChipCount: (params: {
    settlementId: string;
    counts: DenominationCounts;
    actor: ActorMeta;
    notes?: string;
  }) => { success: boolean; error?: string };

  submitRunnerSettlementVerification: (params: {
    settlementId: string;
    counts: DenominationCounts;
    isDisputed: boolean;
    actor: ActorMeta;
    notes?: string;
  }) => { success: boolean; error?: string };

  resolveDisputedOrRejected: (params: {
    settlementId: string;
    counts: DenominationCounts;
    actor: ActorMeta;
    notes?: string;
  }) => { success: boolean; error?: string };

  cashierApproveSettlement: (params: {
    settlementId: string;
    actor: ActorMeta;
    notes?: string;
  }) => { success: boolean; error?: string };

  cashierRejectSettlement: (params: {
    settlementId: string;
    reason: string;
    actor: ActorMeta;
  }) => { success: boolean; error?: string };

  recordDemoPayoutHandover: (params: {
    settlementId: string;
    payoutMethod: "Demo Cash Handover" | "Demo Cage Voucher" | "No Payout Due";
    payoutReference: string;
    actor: ActorMeta;
    notes?: string;
  }) => { success: boolean; error?: string };

  recordCollectionConfirmation: (params: {
    settlementId: string;
    confirmedBy: string;
    actor: ActorMeta;
    notes?: string;
  }) => { success: boolean; error?: string };

  completeSettlement: (params: {
    settlementId: string;
    actor: ActorMeta;
    notes?: string;
  }) => {
    success: boolean;
    settlement?: PlayerSettlementRecord;
    error?: string;
  };

  resetDemoSettlements: () => void;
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

function nextSettlementId(list: PlayerSettlementRecord[]): string {
  const maxNum = list.reduce((max, s) => {
    const match = /SET-(\d+)/.exec(s.id);
    const num = match ? Number.parseInt(match[1], 10) : 9000;
    return Number.isFinite(num) && num > max ? num : max;
  }, 9000);
  return `SET-${maxNum + 1}`;
}

function sumCounts(counts: DenominationCounts): number {
  return counts[100] + counts[500] + counts[1000] + counts[5000];
}

export const useSettlementsStore = create<SettlementsState>()(
  persist(
    (set, get) => ({
      settlements: INITIAL_SETTLEMENTS,
      hasHydrated: false,
      setHasHydrated: (hydrated) => set({ hasHydrated: hydrated }),

      getActiveSettlementForSeat: (tableId, seatNumber) => {
        return get().settlements.find(
          (s) =>
            s.tableId === tableId &&
            s.seatNumber === seatNumber &&
            s.status !== "COMPLETED"
        );
      },

      createSettlement: (input) => {
        const existing = get().getActiveSettlementForSeat(
          input.tableId,
          input.seatNumber
        );
        if (existing) {
          return {
            success: false,
            error: `Active settlement ${existing.id} already exists for Table #${input.tableNumber}, Seat ${input.seatNumber}.`,
          };
        }

        const timestamp = nowDisplay();
        const initialStatus: SettlementStatus = input.submitImmediately
          ? "SUBMITTED"
          : "DRAFT";

        const record: PlayerSettlementRecord = {
          id: nextSettlementId(get().settlements),
          playerId: input.playerId,
          playerName: input.playerName,
          playerMobile: input.playerMobile,
          tableId: input.tableId,
          tableNumber: input.tableNumber,
          tableName: input.tableName,
          seatNumber: input.seatNumber,
          originalChipIssuance: input.originalChipIssuance,
          additionalChipTransactionsTotal:
            input.additionalChipTransactionsTotal,
          additionalChipTransactionsCount:
            input.additionalChipTransactionsCount,
          returnedChipCountTotal: 0,
          returnedCounts: { 100: 0, 500: 0, 1000: 0, 5000: 0 },
          finalChipValue: 0,
          status: initialStatus,
          createdAt: timestamp,
          createdBy: input.actor.name,
          managerVerification: { verified: false },
          chipRunnerVerification: { verified: false },
          collectionConfirmed: false,
          seatReleased: false,
          auditHistory: [
            {
              id: `sa-${Date.now()}`,
              status: initialStatus,
              actionLabel:
                initialStatus === "SUBMITTED"
                  ? "Settlement Created & Submitted"
                  : "Draft Settlement Created",
              actorName: input.actor.name,
              actorRole: input.actor.role,
              timestamp,
              notes:
                input.notes?.trim() ||
                `Player requested to leave Table #${input.tableNumber}, Seat ${input.seatNumber}.`,
            },
          ],
        };

        set((state) => ({ settlements: [record, ...state.settlements] }));
        if (initialStatus === "SUBMITTED") {
          useNotificationsStore.getState().pushNotification({
            eventType: "SETTLEMENT_SUBMITTED",
            category: "Settlements",
            title: "Settlement Submitted",
            message: `${record.id} submitted for ${record.playerName} (Table #${record.tableNumber}, Seat ${record.seatNumber}).`,
            href: "/settlements",
            actorName: input.actor.name,
          });
        }
        return { success: true, settlement: record };
      },

      submitDraftSettlement: (settlementId, actor) => {
        const s = get().settlements.find((item) => item.id === settlementId);
        if (!s || s.status !== "DRAFT") {
          return { success: false, error: "Only Draft settlements can be submitted." };
        }
        const timestamp = nowDisplay();
        set((state) => ({
          settlements: state.settlements.map((item) =>
            item.id === settlementId
              ? {
                  ...item,
                  status: "SUBMITTED",
                  auditHistory: [
                    ...item.auditHistory,
                    {
                      id: `sa-${Date.now()}`,
                      status: "SUBMITTED",
                      actionLabel: "Settlement Submitted",
                      actorName: actor.name,
                      actorRole: actor.role,
                      timestamp,
                      notes: "Submitted for Receptionist chip count.",
                    },
                  ],
                }
              : item
          ),
        }));
        useNotificationsStore.getState().pushNotification({
          eventType: "SETTLEMENT_SUBMITTED",
          category: "Settlements",
          title: "Settlement Submitted",
          message: `${s.id} submitted for ${s.playerName} (Table #${s.tableNumber}, Seat ${s.seatNumber}).`,
          href: "/settlements",
          actorName: actor.name,
        });
        return { success: true };
      },

      recordManagerChipCount: ({ settlementId, counts, actor, notes }) => {
        const s = get().settlements.find((item) => item.id === settlementId);
        if (!s) return { success: false, error: "Settlement not found." };
        if (s.status !== "DRAFT" && s.status !== "SUBMITTED") {
          return {
            success: false,
            error: "Manager chip count can only be recorded for Draft or Submitted settlements.",
          };
        }

        const totalQty = sumCounts(counts);
        const totalValue = computeCountsTotal(counts);
        const timestamp = nowDisplay();

        set((state) => ({
          settlements: state.settlements.map((item) =>
            item.id === settlementId
              ? {
                  ...item,
                  returnedCounts: counts,
                  returnedChipCountTotal: totalQty,
                  finalChipValue: totalValue,
                  status: "AWAITING_VERIFICATION",
                  managerVerification: {
                    verified: true,
                    actorName: actor.name,
                    actorRole: actor.role,
                    timestamp,
                    counts,
                    totalValue,
                    notes: notes?.trim(),
                  },
                  auditHistory: [
                    ...item.auditHistory,
                    {
                      id: `sa-${Date.now()}`,
                      status: "AWAITING_VERIFICATION",
                      actionLabel: "Manager Chip Count Recorded",
                      actorName: actor.name,
                      actorRole: actor.role,
                      timestamp,
                      notes:
                        notes?.trim() ||
                        `Recorded ${totalQty} returned chips (₹${totalValue.toLocaleString("en-IN")}).`,
                    },
                  ],
                }
              : item
          ),
        }));

        return { success: true };
      },

      submitRunnerSettlementVerification: ({
        settlementId,
        counts,
        isDisputed,
        actor,
        notes,
      }) => {
        const s = get().settlements.find((item) => item.id === settlementId);
        if (!s || s.status !== "AWAITING_VERIFICATION") {
          return {
            success: false,
            error: "Settlement is not awaiting Chip Runner verification.",
          };
        }

        const runnerValue = computeCountsTotal(counts);
        const managerValue = s.managerVerification.totalValue ?? s.finalChipValue;
        const mismatch = runnerValue !== managerValue;

        if ((isDisputed || mismatch) && !notes?.trim()) {
          return {
            success: false,
            error:
              "Enter a dispute note explaining the chip count discrepancy.",
          };
        }

        const timestamp = nowDisplay();
        const nextStatus: SettlementStatus =
          isDisputed || mismatch ? "DISPUTED" : "AWAITING_CASHIER_APPROVAL";

        set((state) => ({
          settlements: state.settlements.map((item) =>
            item.id === settlementId
              ? {
                  ...item,
                  status: nextStatus,
                  disputeReason:
                    nextStatus === "DISPUTED" ? notes?.trim() : undefined,
                  chipRunnerVerification: {
                    verified: nextStatus === "AWAITING_CASHIER_APPROVAL",
                    actorName: actor.name,
                    actorRole: actor.role,
                    timestamp,
                    counts,
                    totalValue: runnerValue,
                    notes: notes?.trim(),
                  },
                  auditHistory: [
                    ...item.auditHistory,
                    {
                      id: `sa-${Date.now()}`,
                      status: nextStatus,
                      actionLabel:
                        nextStatus === "DISPUTED"
                          ? "Chip Runner Flagged Discrepancy"
                          : "Chip Runner Independent Verification Passed",
                      actorName: actor.name,
                      actorRole: actor.role,
                      timestamp,
                      notes:
                        notes?.trim() ||
                        `Runner verified ₹${runnerValue.toLocaleString("en-IN")}. Sent to Cashier.`,
                    },
                  ],
                }
              : item
          ),
        }));

        return { success: true };
      },

      resolveDisputedOrRejected: ({ settlementId, counts, actor, notes }) => {
        const s = get().settlements.find((item) => item.id === settlementId);
        if (!s || (s.status !== "DISPUTED" && s.status !== "REJECTED")) {
          return {
            success: false,
            error: "Only Disputed or Rejected settlements can be re-submitted.",
          };
        }

        const totalQty = sumCounts(counts);
        const totalValue = computeCountsTotal(counts);
        const timestamp = nowDisplay();

        set((state) => ({
          settlements: state.settlements.map((item) =>
            item.id === settlementId
              ? {
                  ...item,
                  returnedCounts: counts,
                  returnedChipCountTotal: totalQty,
                  finalChipValue: totalValue,
                  status: "AWAITING_VERIFICATION",
                  rejectionReason: undefined,
                  disputeReason: undefined,
                  managerVerification: {
                    verified: true,
                    actorName: actor.name,
                    actorRole: actor.role,
                    timestamp,
                    counts,
                    totalValue,
                    notes: notes?.trim(),
                  },
                  chipRunnerVerification: { verified: false },
                  auditHistory: [
                    ...item.auditHistory,
                    {
                      id: `sa-${Date.now()}`,
                      status: "AWAITING_VERIFICATION",
                      actionLabel: "Reconciled & Resubmitted by Manager",
                      actorName: actor.name,
                      actorRole: actor.role,
                      timestamp,
                      notes:
                        notes?.trim() ||
                        `Updated chip count to ₹${totalValue.toLocaleString("en-IN")}.`,
                    },
                  ],
                }
              : item
          ),
        }));

        return { success: true };
      },

      cashierApproveSettlement: ({ settlementId, actor, notes }) => {
        const s = get().settlements.find((item) => item.id === settlementId);
        if (!s) return { success: false, error: "Settlement not found." };
        if (s.status !== "AWAITING_CASHIER_APPROVAL") {
          return {
            success: false,
            error: `Duplicate or invalid approval blocked: current status is ${s.status}.`,
          };
        }

        const timestamp = nowDisplay();
        const payoutApplicable = s.finalChipValue > 0;
        const nextStatus: SettlementStatus = payoutApplicable
          ? "PAYMENT_READY"
          : "APPROVED";

        set((state) => ({
          settlements: state.settlements.map((item) =>
            item.id === settlementId
              ? {
                  ...item,
                  status: nextStatus,
                  cashierReviewedBy: actor.name,
                  cashierReviewedAt: timestamp,
                  auditHistory: [
                    ...item.auditHistory,
                    {
                      id: `sa-${Date.now()}-1`,
                      status: "APPROVED",
                      actionLabel: "Cashier Approved Settlement",
                      actorName: actor.name,
                      actorRole: actor.role,
                      timestamp,
                      notes:
                        notes?.trim() ||
                        "All chip issuances, rebuys, and verifications matched.",
                    },
                    ...(payoutApplicable
                      ? [
                          {
                            id: `sa-${Date.now()}-2`,
                            status: "PAYMENT_READY" as const,
                            actionLabel: "Payout Marked Ready",
                            actorName: actor.name,
                            actorRole: actor.role,
                            timestamp,
                            notes: `Ready for demo cash handover of ₹${item.finalChipValue.toLocaleString("en-IN")}.`,
                          },
                        ]
                      : []),
                  ],
                }
              : item
          ),
        }));

        useNotificationsStore.getState().pushNotification({
          eventType: "SETTLEMENT_APPROVED",
          category: "Settlements",
          title: "Settlement Approved",
          message: `${s.id} for ${s.playerName} approved by Cashier.`,
          href: "/settlements",
          actorName: actor.name,
        });

        if (payoutApplicable) {
          useNotificationsStore.getState().pushNotification({
            eventType: "PAYMENT_READY",
            category: "Settlements",
            title: "Payment Ready",
            message: `Demo payout of ₹${s.finalChipValue.toLocaleString("en-IN")} is ready for ${s.playerName} (${s.id}).`,
            href: "/settlements",
            actorName: actor.name,
          });
        }

        return { success: true };
      },

      cashierRejectSettlement: ({ settlementId, reason, actor }) => {
        const s = get().settlements.find((item) => item.id === settlementId);
        if (!s) return { success: false, error: "Settlement not found." };
        if (s.status !== "AWAITING_CASHIER_APPROVAL") {
          return {
            success: false,
            error: "Only settlements awaiting Cashier approval can be rejected.",
          };
        }

        const timestamp = nowDisplay();
        set((state) => ({
          settlements: state.settlements.map((item) =>
            item.id === settlementId
              ? {
                  ...item,
                  status: "REJECTED",
                  cashierReviewedBy: actor.name,
                  cashierReviewedAt: timestamp,
                  rejectionReason: reason.trim(),
                  auditHistory: [
                    ...item.auditHistory,
                    {
                      id: `sa-${Date.now()}`,
                      status: "REJECTED",
                      actionLabel: "Rejected by Cashier",
                      actorName: actor.name,
                      actorRole: actor.role,
                      timestamp,
                      notes: reason.trim(),
                    },
                  ],
                }
              : item
          ),
        }));

        return { success: true };
      },

      recordDemoPayoutHandover: ({
        settlementId,
        payoutMethod,
        payoutReference,
        actor,
        notes,
      }) => {
        const s = get().settlements.find((item) => item.id === settlementId);
        if (!s) return { success: false, error: "Settlement not found." };
        if (s.status !== "PAYMENT_READY" && s.status !== "APPROVED") {
          return {
            success: false,
            error: "Cashier must approve the settlement before recording payout.",
          };
        }

        const timestamp = nowDisplay();
        set((state) => ({
          settlements: state.settlements.map((item) =>
            item.id === settlementId
              ? {
                  ...item,
                  status: "PAID",
                  payoutMethod,
                  payoutReference: payoutReference.trim(),
                  payoutRecordedBy: actor.name,
                  payoutRecordedAt: timestamp,
                  auditHistory: [
                    ...item.auditHistory,
                    {
                      id: `sa-${Date.now()}`,
                      status: "PAID",
                      actionLabel: "Demo Cash Handover Recorded",
                      actorName: actor.name,
                      actorRole: actor.role,
                      timestamp,
                      notes:
                        notes?.trim() ||
                        `${payoutMethod} recorded (Ref: ${payoutReference.trim()}) for ₹${item.finalChipValue.toLocaleString("en-IN")}.`,
                    },
                  ],
                }
              : item
          ),
        }));

        return { success: true };
      },

      recordCollectionConfirmation: ({
        settlementId,
        confirmedBy,
        actor,
        notes,
      }) => {
        const s = get().settlements.find((item) => item.id === settlementId);
        if (!s) return { success: false, error: "Settlement not found." };
        if (s.status !== "PAID" && !(s.status === "APPROVED" && s.finalChipValue === 0)) {
          return {
            success: false,
            error:
              "Payout handover must be recorded before collection confirmation.",
          };
        }

        const timestamp = nowDisplay();
        set((state) => ({
          settlements: state.settlements.map((item) =>
            item.id === settlementId
              ? {
                  ...item,
                  collectionConfirmed: true,
                  collectionConfirmedBy: confirmedBy.trim(),
                  collectionConfirmedAt: timestamp,
                  auditHistory: [
                    ...item.auditHistory,
                    {
                      id: `sa-${Date.now()}`,
                      status: item.status,
                      actionLabel: "Collection Confirmation Recorded",
                      actorName: actor.name,
                      actorRole: actor.role,
                      timestamp,
                      notes:
                        notes?.trim() ||
                        `Confirmed receipt/sign-off by ${confirmedBy.trim()}.`,
                    },
                  ],
                }
              : item
          ),
        }));

        useNotificationsStore.getState().pushNotification({
          eventType: "PAYMENT_COLLECTED",
          category: "Settlements",
          title: "Payment Collected",
          message: `${confirmedBy.trim()} confirmed collection for ${s.id} (₹${s.finalChipValue.toLocaleString("en-IN")}).`,
          href: "/settlements",
          actorName: actor.name,
        });

        return { success: true };
      },

      completeSettlement: ({ settlementId, actor, notes }) => {
        const s = get().settlements.find((item) => item.id === settlementId);
        if (!s) return { success: false, error: "Settlement not found." };

        if (
          !s.managerVerification.verified ||
          !s.chipRunnerVerification.verified
        ) {
          return {
            success: false,
            error:
              "Cannot complete settlement or release seat before Manager and Chip Runner verification.",
          };
        }

        if (s.finalChipValue > 0 && s.status !== "PAID") {
          return {
            success: false,
            error:
              "Cannot complete settlement before Cashier payout handover is recorded.",
          };
        }

        if (!s.collectionConfirmed) {
          return {
            success: false,
            error:
              "Cannot complete settlement before recording collection confirmation.",
          };
        }

        const timestamp = nowDisplay();
        let completedRecord: PlayerSettlementRecord | undefined;

        set((state) => ({
          settlements: state.settlements.map((item) => {
            if (item.id !== settlementId) return item;
            completedRecord = {
              ...item,
              status: "COMPLETED",
              completedAt: timestamp,
              seatReleased: true,
              auditHistory: [
                ...item.auditHistory,
                {
                  id: `sa-${Date.now()}`,
                  status: "COMPLETED",
                  actionLabel: "Settlement Completed & Seat Released",
                  actorName: actor.name,
                  actorRole: actor.role,
                  timestamp,
                  notes:
                    notes?.trim() ||
                    `Seat ${item.seatNumber} at Table #${item.tableNumber} released automatically.`,
                },
              ],
            };
            return completedRecord;
          }),
        }));

        return { success: true, settlement: completedRecord };
      },

      resetDemoSettlements: () => set({ settlements: INITIAL_SETTLEMENTS }),
    }),
    {
      name: "poker-club-settlements-storage",
      version: 2,
      migrate: () => ({ settlements: [] }),
      partialize: (state) => ({
        settlements: state.settlements,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);

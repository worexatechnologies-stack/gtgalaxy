"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  ChipDenomination,
  ChipInventoryItem,
  ChipWorkflowTransaction,
  DemoPaymentMethod,
} from "@/types";
import {
  INITIAL_CHIP_INVENTORY,
  INITIAL_CHIP_TRANSACTIONS,
} from "@/mock-data";
import { useNotificationsStore } from "./useNotificationsStore";

export interface CreateChipWorkflowInput {
  playerId: string;
  playerName: string;
  playerMobile?: string;
  tableId: string;
  tableNumber: string;
  tableName: string;
  seatNumber: number;
  denomination: ChipDenomination;
  quantity: number;
  requestedBy: string;
  requestedByRole?: string;
  notes?: string;
}

interface ActorMeta {
  name: string;
  role: string;
}

interface ChipsCashierState {
  inventory: ChipInventoryItem[];
  transactions: ChipWorkflowTransaction[];
  hasHydrated: boolean;
  setHasHydrated: (hydrated: boolean) => void;
  createChipRequest: (
    input: CreateChipWorkflowInput
  ) => { success: boolean; transaction?: ChipWorkflowTransaction; error?: string };
  approveChipRequest: (params: {
    transactionId: string;
    paymentMethod: DemoPaymentMethod;
    paymentReference: string;
    actor: ActorMeta;
  }) => { success: boolean; transaction?: ChipWorkflowTransaction; error?: string };
  rejectChipRequest: (params: {
    transactionId: string;
    reason: string;
    actor: ActorMeta;
  }) => { success: boolean; error?: string };
  confirmManagerReceipt: (params: {
    transactionId: string;
    actor: ActorMeta;
    notes?: string;
  }) => { success: boolean; error?: string };
  confirmPlayerHandover: (params: {
    transactionId: string;
    actor: ActorMeta;
    notes?: string;
  }) => { success: boolean; transaction?: ChipWorkflowTransaction; error?: string };
  recordReturnedChips: (params: {
    denomination: ChipDenomination;
    quantity: number;
  }) => { success: boolean; error?: string };
  returnSettlementCountsToVault: (counts: Record<ChipDenomination, number>) => void;
  resetDemoChipsAndCashier: () => void;
}

function nowFormatted(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

function generateNextTxId(transactions: ChipWorkflowTransaction[]): string {
  const maxNum = transactions.reduce((max, tx) => {
    const match = /CTX-(\d+)/.exec(tx.id);
    const num = match ? Number.parseInt(match[1], 10) : 5000;
    return Number.isFinite(num) && num > max ? num : max;
  }, 5000);
  return `CTX-${maxNum + 1}`;
}

export const useChipsCashierStore = create<ChipsCashierState>()(
  persist(
    (set, get) => ({
      inventory: INITIAL_CHIP_INVENTORY,
      transactions: INITIAL_CHIP_TRANSACTIONS,
      hasHydrated: false,
      setHasHydrated: (hydrated) => set({ hasHydrated: hydrated }),

      createChipRequest: (input) => {
        const state = get();
        const stock = state.inventory.find(
          (i) => i.denomination === input.denomination
        );
        if (!stock) {
          return { success: false, error: "Invalid chip denomination." };
        }
        if (input.quantity <= 0) {
          return { success: false, error: "Quantity must be at least 1." };
        }
        if (input.quantity > stock.availableQty) {
          return {
            success: false,
            error: `Only ${stock.availableQty} × ₹${input.denomination.toLocaleString("en-IN")} chips available in vault.`,
          };
        }

        const timestamp = nowFormatted();
        const totalValue = input.denomination * input.quantity;
        const tx: ChipWorkflowTransaction = {
          id: generateNextTxId(state.transactions),
          playerId: input.playerId,
          playerName: input.playerName,
          playerMobile: input.playerMobile,
          tableId: input.tableId,
          tableNumber: input.tableNumber,
          tableName: input.tableName,
          seatNumber: input.seatNumber,
          denomination: input.denomination,
          quantity: input.quantity,
          totalValue,
          status: "PENDING_CASHIER",
          requestedAt: timestamp,
          requestedBy: input.requestedBy,
          notes: input.notes?.trim() || undefined,
          timeline: [
            {
              id: `tl-${Date.now()}`,
              status: "PENDING_CASHIER",
              actionLabel: "Chip Request Created",
              actorName: input.requestedBy,
              actorRole: input.requestedByRole ?? "Receptionist",
              timestamp,
              notes: `Requested ${input.quantity} × ₹${input.denomination.toLocaleString("en-IN")} chips (₹${totalValue.toLocaleString("en-IN")}).`,
            },
          ],
        };

        set({ transactions: [tx, ...state.transactions] });
        useNotificationsStore.getState().pushNotification({
          eventType: "CHIP_REQUEST_RECEIVED",
          category: "Chips & Cashier",
          title: "Chip Request Received",
          message: `${tx.playerName} requested ${tx.quantity} × ₹${tx.denomination.toLocaleString("en-IN")} (₹${tx.totalValue.toLocaleString("en-IN")}) at Table #${tx.tableNumber}, Seat ${tx.seatNumber}.`,
          href: "/cashier",
          actorName: input.requestedBy,
        });
        return { success: true, transaction: tx };
      },

      approveChipRequest: ({
        transactionId,
        paymentMethod,
        paymentReference,
        actor,
      }) => {
        const state = get();
        const tx = state.transactions.find((t) => t.id === transactionId);
        if (!tx) {
          return { success: false, error: "Chip request not found." };
        }

        // Prevent duplicate approval actions
        if (tx.status !== "PENDING_CASHIER") {
          return {
            success: false,
            error: `Duplicate action blocked: ${tx.id} is already ${tx.status.replace("_", " ")}.`,
          };
        }

        const stock = state.inventory.find(
          (i) => i.denomination === tx.denomination
        );
        if (!stock || stock.availableQty < tx.quantity) {
          return {
            success: false,
            error: "Insufficient vault chip quantity to approve this request.",
          };
        }

        const timestamp = nowFormatted();
        const cleanRef = paymentReference.trim();
        let updatedTx: ChipWorkflowTransaction | undefined;

        const nextTransactions = state.transactions.map((item) => {
          if (item.id !== transactionId) return item;
          updatedTx = {
            ...item,
            status: "APPROVED",
            paymentMethod,
            paymentReference: cleanRef,
            cashierActionBy: actor.name,
            cashierActionAt: timestamp,
            timeline: [
              ...item.timeline,
              {
                id: `tl-${Date.now()}`,
                status: "APPROVED",
                actionLabel: "Approved by Cashier",
                actorName: actor.name,
                actorRole: actor.role,
                timestamp,
                notes: `${paymentMethod} verified (Ref: ${cleanRef}).`,
              },
            ],
          };
          return updatedTx;
        });

        set({ transactions: nextTransactions });
        if (updatedTx) {
          useNotificationsStore.getState().pushNotification({
            eventType: "CHIP_REQUEST_APPROVED",
            category: "Chips & Cashier",
            title: "Chip Request Approved",
            message: `Cashier approved ${updatedTx.id} (₹${updatedTx.totalValue.toLocaleString("en-IN")} via ${paymentMethod}) for ${updatedTx.playerName}.`,
            href: "/chips",
            actorName: actor.name,
          });
        }
        return { success: true, transaction: updatedTx };
      },

      rejectChipRequest: ({ transactionId, reason, actor }) => {
        const state = get();
        const tx = state.transactions.find((t) => t.id === transactionId);
        if (!tx) {
          return { success: false, error: "Chip request not found." };
        }

        if (tx.status !== "PENDING_CASHIER") {
          return {
            success: false,
            error: `Duplicate action blocked: ${tx.id} is already ${tx.status.replace("_", " ")}.`,
          };
        }

        const timestamp = nowFormatted();
        const cleanReason = reason.trim();

        set({
          transactions: state.transactions.map((item) =>
            item.id === transactionId
              ? {
                  ...item,
                  status: "REJECTED",
                  cashierActionBy: actor.name,
                  cashierActionAt: timestamp,
                  rejectionReason: cleanReason,
                  timeline: [
                    ...item.timeline,
                    {
                      id: `tl-${Date.now()}`,
                      status: "REJECTED",
                      actionLabel: "Rejected by Cashier",
                      actorName: actor.name,
                      actorRole: actor.role,
                      timestamp,
                      notes: cleanReason,
                    },
                  ],
                }
              : item
          ),
        });

        return { success: true };
      },

      confirmManagerReceipt: ({ transactionId, actor, notes }) => {
        const state = get();
        const tx = state.transactions.find((t) => t.id === transactionId);
        if (!tx) {
          return { success: false, error: "Chip transaction not found." };
        }

        if (tx.status !== "APPROVED") {
          return {
            success: false,
            error: `Receipt can only be confirmed for Approved requests (current: ${tx.status}).`,
          };
        }

        const timestamp = nowFormatted();
        set({
          transactions: state.transactions.map((item) =>
            item.id === transactionId
              ? {
                  ...item,
                  status: "RECEIPT_CONFIRMED",
                  receiptConfirmedBy: actor.name,
                  receiptConfirmedAt: timestamp,
                  timeline: [
                    ...item.timeline,
                    {
                      id: `tl-${Date.now()}`,
                      status: "RECEIPT_CONFIRMED",
                      actionLabel: "Manager Confirmed Chip Receipt",
                      actorName: actor.name,
                      actorRole: actor.role,
                      timestamp,
                      notes:
                        notes?.trim() ||
                        `Verified ${item.quantity} × ₹${item.denomination.toLocaleString("en-IN")} chips from cage.`,
                    },
                  ],
                }
              : item
          ),
        });

        return { success: true };
      },

      confirmPlayerHandover: ({ transactionId, actor, notes }) => {
        const state = get();
        const tx = state.transactions.find((t) => t.id === transactionId);
        if (!tx) {
          return { success: false, error: "Chip transaction not found." };
        }

        if (tx.status !== "RECEIPT_CONFIRMED") {
          return {
            success: false,
            error:
              "Confirm manager chip receipt before completing player handover.",
          };
        }

        const stock = state.inventory.find(
          (i) => i.denomination === tx.denomination
        );
        if (!stock || stock.availableQty < tx.quantity) {
          return {
            success: false,
            error: `Insufficient vault stock for ₹${tx.denomination.toLocaleString("en-IN")} chips.`,
          };
        }

        const timestamp = nowFormatted();
        let completedTx: ChipWorkflowTransaction | undefined;

        const nextInventory = state.inventory.map((item) =>
          item.denomination === tx.denomination
            ? {
                ...item,
                availableQty: item.availableQty - tx.quantity,
                issuedQty: item.issuedQty + tx.quantity,
              }
            : item
        );

        const nextTransactions = state.transactions.map((item) => {
          if (item.id !== transactionId) return item;
          completedTx = {
            ...item,
            status: "COMPLETED",
            handoverConfirmedBy: actor.name,
            handoverConfirmedAt: timestamp,
            timeline: [
              ...item.timeline,
              {
                id: `tl-${Date.now()}`,
                status: "COMPLETED",
                actionLabel: "Player Handover Completed",
                actorName: actor.name,
                actorRole: actor.role,
                timestamp,
                notes:
                  notes?.trim() ||
                  `Delivered ${item.quantity} × ₹${item.denomination.toLocaleString("en-IN")} chips to ${item.playerName} at Seat ${item.seatNumber}.`,
              },
            ],
          };
          return completedTx;
        });

        set({
          inventory: nextInventory,
          transactions: nextTransactions,
        });

        return { success: true, transaction: completedTx };
      },

      recordReturnedChips: ({ denomination, quantity }) => {
        if (quantity <= 0) {
          return { success: false, error: "Quantity must be at least 1." };
        }
        const stock = get().inventory.find(
          (i) => i.denomination === denomination
        );
        if (!stock) {
          return { success: false, error: "Invalid denomination." };
        }

        set((state) => ({
          inventory: state.inventory.map((item) =>
            item.denomination === denomination
              ? {
                  ...item,
                  availableQty: item.availableQty + quantity,
                  issuedQty: Math.max(0, item.issuedQty - quantity),
                  returnedQty: item.returnedQty + quantity,
                }
              : item
          ),
        }));

        return { success: true };
      },

      returnSettlementCountsToVault: (counts) => {
        set((state) => ({
          inventory: state.inventory.map((item) => {
            const returned = counts[item.denomination] ?? 0;
            if (returned <= 0) return item;
            return {
              ...item,
              availableQty: item.availableQty + returned,
              issuedQty: Math.max(0, item.issuedQty - returned),
              returnedQty: item.returnedQty + returned,
            };
          }),
        }));
      },

      resetDemoChipsAndCashier: () =>
        set({
          inventory: INITIAL_CHIP_INVENTORY,
          transactions: INITIAL_CHIP_TRANSACTIONS,
        }),
    }),
    {
      name: "poker-club-chips-cashier-storage",
      version: 2,
      migrate: () => ({
        inventory: INITIAL_CHIP_INVENTORY,
        transactions: [],
      }),
      partialize: (state) => ({
        inventory: state.inventory,
        transactions: state.transactions,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);

"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  IdentityDocumentType,
  KycStatus,
  Player,
  PlayerDocument,
  PlayerStatus,
} from "@/types";
import { useNotificationsStore } from "./useNotificationsStore";

const DEMO_PLAYER_RECORD_IDS = new Set([
  "plr-1",
  "plr-2",
  "plr-3",
  "plr-4",
  "plr-5",
  "plr-6",
  "plr-7",
  "plr-8",
  "plr-9",
  "plr-10",
  "plr-11",
  "plr-12",
]);
const SERVER_PLAYER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface RegisterPlayerPayload {
  fullName: string;
  mobileNumber: string;
  email: string;
  dateOfBirth: string;
  address: string;
  documentType: IdentityDocumentType;
  documentNumber: string;
  fileName: string;
  fileSize: string;
  fileType: string;
  previewDataUrl?: string;
  notes?: string;
}

export interface UpdatePlayerPayload extends RegisterPlayerPayload {
  playerStatus: PlayerStatus;
}

interface ReviewerMeta {
  name: string;
  role: string;
}

interface PlayersState {
  players: Player[];
  hasHydrated: boolean;
  setHasHydrated: (hydrated: boolean) => void;
  removeSeededDemoPlayers: () => void;
  removePlayer: (playerId: string) => void;
  syncServerPlayers: (serverPlayers: Player[]) => void;
  addPlayer: (payload: RegisterPlayerPayload, reviewer: ReviewerMeta) => Player;
  updatePlayer: (
    playerId: string,
    payload: UpdatePlayerPayload,
    reviewer: ReviewerMeta
  ) => Player | null;
  updatePlayerStatus: (playerId: string, status: PlayerStatus) => void;
  recordClubCheckIn: (params: {
    playerId: string;
    visitId: string;
    checkInAt: string;
    entryType: "Member" | "VIP Pass" | "Guest Pass";
    deskStaff: string;
  }) => void;
  recordClubCheckOut: (params: {
    playerId: string;
    restoreStatus: PlayerStatus;
    checkOutAt: string;
  }) => void;
  recordPlayerSettlement: (params: {
    playerId: string;
    settlementId?: string;
    shiftDate: string;
    totalBuyIn: number;
    totalCashOut: number;
  }) => void;
  recordPlayerChipAndPayment: (params: {
    playerId: string;
    amount: number;
    tableLabel: string;
    paymentMethod: "Cash" | "UPI";
    paymentReference: string;
    cashierName: string;
    handledBy: string;
  }) => void;
  addPlayerGameSession: (params: {
    playerId: string;
    tableName: string;
    gameType: string;
    stakes: string;
    seatNumber: number;
    buyInTotal: number;
    duration: string;
  }) => void;
  startKycReview: (playerId: string, reviewer: ReviewerMeta) => void;
  approveKyc: (playerId: string, reviewer: ReviewerMeta, notes?: string) => void;
  rejectKyc: (playerId: string, reviewer: ReviewerMeta, reason: string) => void;
  markKycExpired: (
    playerId: string,
    reviewer: ReviewerMeta,
    notes?: string
  ) => void;
  resubmitKycDocument: (
    playerId: string,
    doc: Partial<PlayerDocument>,
    reviewer: ReviewerMeta
  ) => void;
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

function todayFormatted(): string {
  return nowFormatted().slice(0, 10);
}

function generateNextPlayerId(players: Player[]): string {
  const maxNum = players.reduce((max, p) => {
    const match = /PK-(\d+)/.exec(p.playerId);
    const num = match ? Number.parseInt(match[1], 10) : 1000;
    return Number.isFinite(num) && num > max ? num : max;
  }, 1012);
  return `PK-${maxNum + 1}`;
}

export const usePlayersStore = create<PlayersState>()(
  persist(
    (set, get) => ({
      players: [],
      hasHydrated: false,
      setHasHydrated: (hydrated) => set({ hasHydrated: hydrated }),
      removeSeededDemoPlayers: () =>
        set((state) => ({
          players: state.players.filter(
            (player) => !DEMO_PLAYER_RECORD_IDS.has(player.id)
          ),
        })),
      removePlayer: (playerId) =>
        set((state) => ({
          players: state.players.filter((player) => player.id !== playerId),
        })),

      syncServerPlayers: (serverPlayers) =>
        set((state) => {
          const serverById = new Map(serverPlayers.map((p) => [p.id, p]));
          const existingById = new Map(state.players.map((p) => [p.id, p]));
          const mergedServer = serverPlayers.map((sp) => {
            const local = existingById.get(sp.id);
            if (!local) return sp;
            return {
              ...sp,
              clubVisits: local.clubVisits.length ? local.clubVisits : sp.clubVisits,
              gameSessions: local.gameSessions,
              chipTransactions: local.chipTransactions,
              payments: local.payments,
              settlementHistory: local.settlementHistory,
            };
          });
          const localOnly = state.players.filter(
            (p) => !serverById.has(p.id) && !SERVER_PLAYER_ID_PATTERN.test(p.id)
          );
          return { players: [...mergedServer, ...localOnly] };
        }),

      addPlayer: (payload, reviewer) => {
        const existing = get().players;
        const playerId = generateNextPlayerId(existing);
        const timestamp = nowFormatted();

        const newPlayer: Player = {
          id: `plr-${Date.now()}`,
          playerId,
          fullName: payload.fullName.trim(),
          mobileNumber: payload.mobileNumber.trim(),
          email: payload.email.trim(),
          dateOfBirth: payload.dateOfBirth,
          address: payload.address.trim(),
          kycStatus: "PENDING",
          playerStatus: "ACTIVE",
          registrationDate: todayFormatted(),
          loyaltyTier: "Bronze",
          notes: payload.notes?.trim() || undefined,
          document: {
            documentType: payload.documentType,
            documentNumber: payload.documentNumber.trim().toUpperCase(),
            fileName: payload.fileName,
            fileSize: payload.fileSize,
            fileType: payload.fileType,
            uploadedAt: timestamp,
            previewDataUrl: payload.previewDataUrl,
          },
          kycHistory: [
            {
              id: `kyc-h-${Date.now()}`,
              status: "PENDING",
              actionLabel: "Player Registered & ID Uploaded",
              reviewerName: reviewer.name,
              reviewerRole: reviewer.role,
              timestamp,
              notes: `${payload.documentType.replace("_", " ")} (${payload.documentNumber.trim().toUpperCase()}) queued for verification.`,
            },
          ],
          clubVisits: [],
          gameSessions: [],
          chipTransactions: [],
          payments: [],
          settlementHistory: [],
        };

        set({ players: [newPlayer, ...existing] });
        useNotificationsStore.getState().pushNotification({
          eventType: "PLAYER_REGISTERED",
          category: "Players & KYC",
          title: "Player Registered",
          message: `${newPlayer.fullName} (${newPlayer.playerId}) registered and queued for KYC.`,
          href: `/players/${newPlayer.playerId}`,
          actorName: reviewer.name,
        });
        return newPlayer;
      },

      updatePlayer: (playerId, payload, reviewer) => {
        let updated: Player | null = null;
        const timestamp = nowFormatted();

        set((state) => ({
          players: state.players.map((p) => {
            if (p.playerId !== playerId && p.id !== playerId) return p;

            const docChanged =
              p.document.documentNumber !==
                payload.documentNumber.trim().toUpperCase() ||
              p.document.documentType !== payload.documentType ||
              p.document.fileName !== payload.fileName;

            updated = {
              ...p,
              fullName: payload.fullName.trim(),
              mobileNumber: payload.mobileNumber.trim(),
              email: payload.email.trim(),
              dateOfBirth: payload.dateOfBirth,
              address: payload.address.trim(),
              playerStatus: payload.playerStatus,
              notes: payload.notes?.trim() || undefined,
              kycStatus: docChanged ? "PENDING" : p.kycStatus,
              document: {
                ...p.document,
                documentType: payload.documentType,
                documentNumber: payload.documentNumber.trim().toUpperCase(),
                fileName: payload.fileName,
                fileSize: payload.fileSize,
                fileType: payload.fileType,
                uploadedAt: docChanged ? timestamp : p.document.uploadedAt,
                previewDataUrl:
                  payload.previewDataUrl ?? p.document.previewDataUrl,
              },
              kycHistory: docChanged
                ? [
                    ...p.kycHistory,
                    {
                      id: `kyc-h-${Date.now()}`,
                      status: "PENDING",
                      actionLabel: "Identity Document Updated",
                      reviewerName: reviewer.name,
                      reviewerRole: reviewer.role,
                      timestamp,
                      notes: "Re-queued for KYC verification after profile edit.",
                    },
                  ]
                : p.kycHistory,
            };

            return updated;
          }),
        }));

        return updated;
      },

      updatePlayerStatus: (playerId, status) => {
        set((state) => ({
          players: state.players.map((p) =>
            p.playerId === playerId || p.id === playerId
              ? { ...p, playerStatus: status }
              : p
          ),
        }));
      },

      recordClubCheckIn: ({
        playerId,
        visitId,
        checkInAt,
        entryType,
        deskStaff,
      }) => {
        set((state) => ({
          players: state.players.map((p) =>
            p.playerId === playerId || p.id === playerId
              ? {
                  ...p,
                  playerStatus: "INSIDE_CLUB",
                  clubVisits: [
                    {
                      id: visitId,
                      checkInAt,
                      entryType,
                      deskStaff,
                      status: "Active",
                    },
                    ...p.clubVisits,
                  ],
                }
              : p
          ),
        }));
      },

      recordClubCheckOut: ({ playerId, restoreStatus, checkOutAt }) => {
        set((state) => ({
          players: state.players.map((p) => {
            if (p.playerId !== playerId && p.id !== playerId) return p;
            return {
              ...p,
              playerStatus:
                restoreStatus === "INSIDE_CLUB" || restoreStatus === "SEATED"
                  ? "ACTIVE"
                  : restoreStatus,
              clubVisits: p.clubVisits.map((v) =>
                v.status === "Active"
                  ? { ...v, status: "Completed", checkOutAt }
                  : v
              ),
            };
          }),
        }));
      },

      recordPlayerSettlement: ({
        playerId,
        settlementId,
        shiftDate,
        totalBuyIn,
        totalCashOut,
      }) => {
        const nowStamp = Date.now();
        set((state) => ({
          players: state.players.map((p) => {
            if (p.playerId !== playerId && p.id !== playerId) return p;
            return {
              ...p,
              settlementHistory: [
                {
                  id: `stl-${nowStamp}`,
                  shiftDate,
                  settlementId:
                    settlementId ?? `STL-${nowStamp.toString().slice(-6)}`,
                  totalBuyIn,
                  totalCashOut,
                  netPosition: totalCashOut - totalBuyIn,
                  status: "Reconciled",
                },
                ...p.settlementHistory,
              ],
            };
          }),
        }));
      },

      recordPlayerChipAndPayment: ({
        playerId,
        amount,
        tableLabel,
        paymentMethod,
        paymentReference,
        cashierName,
        handledBy,
      }) => {
        const timestamp = nowFormatted();
        const stamp = Date.now();
        set((state) => ({
          players: state.players.map((p) => {
            if (p.playerId !== playerId && p.id !== playerId) return p;
            return {
              ...p,
              chipTransactions: [
                {
                  id: `chp-${stamp}`,
                  timestamp,
                  type: "Buy-In",
                  amount,
                  location: tableLabel,
                  handledBy,
                  status: "Completed",
                },
                ...p.chipTransactions,
              ],
              payments: [
                {
                  id: `pay-${stamp}`,
                  timestamp,
                  method:
                    paymentMethod === "UPI" ? "Wire Transfer" : "Cash",
                  direction: "Inbound",
                  amount,
                  reference: paymentReference,
                  cashierName,
                  status: "Settled",
                },
                ...p.payments,
              ],
            };
          }),
        }));
      },

      addPlayerGameSession: ({
        playerId,
        tableName,
        gameType,
        stakes,
        seatNumber,
        buyInTotal,
        duration,
      }) => {
        const date = todayFormatted();
        const stamp = Date.now();
        set((state) => ({
          players: state.players.map((p) => {
            if (p.playerId !== playerId && p.id !== playerId) return p;
            return {
              ...p,
              gameSessions: [
                {
                  id: `ses-${stamp}`,
                  date,
                  tableName,
                  gameType,
                  stakes,
                  seatNumber,
                  buyInTotal,
                  cashOutTotal: buyInTotal,
                  duration,
                  netResult: 0,
                },
                ...p.gameSessions,
              ],
            };
          }),
        }));
      },

      startKycReview: (playerId, reviewer) => {
        const timestamp = nowFormatted();
        set((state) => ({
          players: state.players.map((p) =>
            p.playerId === playerId || p.id === playerId
              ? {
                  ...p,
                  kycStatus: "UNDER_REVIEW",
                  kycHistory: [
                    ...p.kycHistory,
                    {
                      id: `kyc-h-${Date.now()}`,
                      status: "UNDER_REVIEW",
                      actionLabel: "Review Started",
                      reviewerName: reviewer.name,
                      reviewerRole: reviewer.role,
                      timestamp,
                      notes: "Opened for compliance document inspection.",
                    },
                  ],
                }
              : p
          ),
        }));
      },

      approveKyc: (playerId, reviewer, notes) => {
        const timestamp = nowFormatted();
        const target = get().players.find(
          (p) => p.playerId === playerId || p.id === playerId
        );
        set((state) => ({
          players: state.players.map((p) =>
            p.playerId === playerId || p.id === playerId
              ? {
                  ...p,
                  kycStatus: "VERIFIED",
                  playerStatus:
                    p.playerStatus === "INACTIVE" ? "ACTIVE" : p.playerStatus,
                  kycHistory: [
                    ...p.kycHistory,
                    {
                      id: `kyc-h-${Date.now()}`,
                      status: "VERIFIED",
                      actionLabel: "KYC Approved",
                      reviewerName: reviewer.name,
                      reviewerRole: reviewer.role,
                      timestamp,
                      notes:
                        notes?.trim() ||
                        "Identity document verified and approved for club entry.",
                    },
                  ],
                }
              : p
          ),
        }));

        if (target) {
          useNotificationsStore.getState().pushNotification({
            eventType: "KYC_APPROVED",
            category: "Players & KYC",
            title: "KYC Approved",
            message: `${target.fullName} (${target.playerId}) passed identity verification.`,
            href: `/kyc/${target.playerId}`,
            actorName: reviewer.name,
          });
        }
      },

      rejectKyc: (playerId, reviewer, reason) => {
        const timestamp = nowFormatted();
        set((state) => ({
          players: state.players.map((p) =>
            p.playerId === playerId || p.id === playerId
              ? {
                  ...p,
                  kycStatus: "REJECTED",
                  kycHistory: [
                    ...p.kycHistory,
                    {
                      id: `kyc-h-${Date.now()}`,
                      status: "REJECTED",
                      actionLabel: "KYC Rejected",
                      reviewerName: reviewer.name,
                      reviewerRole: reviewer.role,
                      timestamp,
                      notes: reason.trim(),
                    },
                  ],
                }
              : p
          ),
        }));
      },

      markKycExpired: (playerId, reviewer, notes) => {
        const timestamp = nowFormatted();
        set((state) => ({
          players: state.players.map((p) =>
            p.playerId === playerId || p.id === playerId
              ? {
                  ...p,
                  kycStatus: "EXPIRED",
                  kycHistory: [
                    ...p.kycHistory,
                    {
                      id: `kyc-h-${Date.now()}`,
                      status: "EXPIRED",
                      actionLabel: "Marked as Expired",
                      reviewerName: reviewer.name,
                      reviewerRole: reviewer.role,
                      timestamp,
                      notes:
                        notes?.trim() ||
                        "Document expired; player must submit updated identification.",
                    },
                  ],
                }
              : p
          ),
        }));
      },

      resubmitKycDocument: (playerId, doc, reviewer) => {
        const timestamp = nowFormatted();
        set((state) => ({
          players: state.players.map((p) =>
            p.playerId === playerId || p.id === playerId
              ? {
                  ...p,
                  kycStatus: "PENDING" as KycStatus,
                  document: {
                    ...p.document,
                    ...doc,
                    uploadedAt: timestamp,
                  },
                  kycHistory: [
                    ...p.kycHistory,
                    {
                      id: `kyc-h-${Date.now()}`,
                      status: "PENDING",
                      actionLabel: "Document Re-submitted",
                      reviewerName: reviewer.name,
                      reviewerRole: reviewer.role,
                      timestamp,
                      notes: "New document uploaded for verification.",
                    },
                  ],
                }
              : p
          ),
        }));
      },

    }),
    {
      name: "poker-club-players-storage",
      version: 2,
      migrate: () => ({ players: [] }),
      partialize: (state) => ({
        players: state.players,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;

        if (
          state.players.some((player) =>
            DEMO_PLAYER_RECORD_IDS.has(player.id)
          )
        ) {
          state.removeSeededDemoPlayers();
        }

        state.setHasHydrated(true);
      },
    }
  )
);

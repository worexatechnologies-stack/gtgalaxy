"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  ClubEntryRecord,
  ClubEntryType,
  Player,
  PokerTableSeatMap,
  SeatingHistoryEntry,
  TableChipRequest,
} from "@/types";
import {
  INITIAL_CHIP_REQUESTS,
  INITIAL_CLUB_ENTRIES,
  INITIAL_SEATING_HISTORY,
  INITIAL_TABLES_SEAT_MAP,
} from "@/mock-data";
import { useNotificationsStore } from "./useNotificationsStore";

export interface RegisterClubEntryInput {
  player: Player;
  entryType: ClubEntryType;
  preferredGame: string;
  checkedInBy: string;
  entryTimestampIso?: string;
  notes?: string;
}

export interface CreateChipRequestInput {
  tableId: string;
  seatNumber: number;
  playerId: string;
  playerName: string;
  amount: number;
  requestType: TableChipRequest["requestType"];
  paymentMethod: TableChipRequest["paymentMethod"];
  requestedBy: string;
  notes?: string;
}

interface ClubOperationsState {
  entries: ClubEntryRecord[];
  tables: PokerTableSeatMap[];
  seatingHistory: SeatingHistoryEntry[];
  chipRequests: TableChipRequest[];
  hasHydrated: boolean;
  setHasHydrated: (hydrated: boolean) => void;
  getActiveEntryForPlayer: (playerId: string) => ClubEntryRecord | undefined;
  isPlayerSeatedAnywhere: (playerId: string) => {
    seated: boolean;
    tableName?: string;
    seatNumber?: number;
  };
  registerClubEntry: (
    input: RegisterClubEntryInput
  ) => { success: boolean; entry?: ClubEntryRecord; error?: string };
  assignPlayerToTableSeat: (params: {
    entryId: string;
    tableId: string;
    seatNumber: number;
    performedBy?: string;
    notes?: string;
  }) => { success: boolean; error?: string };
  reserveSeat: (params: {
    tableId: string;
    seatNumber: number;
    playerId: string;
    playerName: string;
    playerMobile?: string;
    performedBy: string;
    notes?: string;
  }) => { success: boolean; error?: string };
  releaseReservedSeat: (tableId: string, seatNumber: number) => void;
  initiateSeatSettlement: (params: {
    tableId: string;
    seatNumber: number;
    performedBy: string;
    notes?: string;
  }) => { success: boolean; error?: string };
  completeSeatSettlementAndUnseat: (params: {
    tableId: string;
    seatNumber: number;
    cashOutAmount: number;
    performedBy: string;
    postUnseatDestination: "LOUNGE" | "CHECKED_OUT";
    notes?: string;
  }) => {
    success: boolean;
    playerId?: string;
    playerName?: string;
    buyInAmount?: number;
    tableName?: string;
    error?: string;
  };
  createChipRequest: (
    input: CreateChipRequestInput
  ) => { success: boolean; request?: TableChipRequest; error?: string };
  addBuyInToSeat: (params: {
    tableId: string;
    seatNumber: number;
    playerId: string;
    amount: number;
  }) => void;
  moveSeatedPlayerSeat: (params: {
    tableId: string;
    fromSeat: number;
    toSeat: number;
  }) => { success: boolean; error?: string };
  checkOutPlayer: (entryId: string) => ClubEntryRecord | null;
  resetDemoOperations: () => void;
}

function formatDisplay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

function generateNextId(prefix: string, ids: string[], base: number): string {
  const maxNum = ids.reduce((max, item) => {
    const match = new RegExp(`${prefix}-(\\d+)`).exec(item);
    const num = match ? Number.parseInt(match[1], 10) : base;
    return Number.isFinite(num) && num > max ? num : max;
  }, base);
  return `${prefix}-${maxNum + 1}`;
}

export function getTableOccupancyStats(table: PokerTableSeatMap | undefined) {
  const seatValues = Object.values(table?.seats ?? {});
  const occupiedCount = seatValues.filter(
    (s) => s.status === "OCCUPIED" || s.status === "SETTLEMENT_PENDING"
  ).length;
  const reservedCount = seatValues.filter((s) => s.status === "RESERVED").length;
  const availableCount = seatValues.filter(
    (s) => s.status === "AVAILABLE"
  ).length;
  return { occupiedCount, reservedCount, availableCount };
}

export const useClubOperationsStore = create<ClubOperationsState>()(
  persist(
    (set, get) => ({
      entries: INITIAL_CLUB_ENTRIES,
      tables: INITIAL_TABLES_SEAT_MAP,
      seatingHistory: INITIAL_SEATING_HISTORY,
      chipRequests: INITIAL_CHIP_REQUESTS,
      hasHydrated: false,
      setHasHydrated: (hydrated) => set({ hasHydrated: hydrated }),

      getActiveEntryForPlayer: (playerId) => {
        return get().entries.find(
          (entry) =>
            entry.playerId.toLowerCase() === playerId.toLowerCase() &&
            entry.loungeStatus !== "CHECKED_OUT"
        );
      },

      isPlayerSeatedAnywhere: (playerId) => {
        for (const table of get().tables) {
          for (const seat of Object.values(table?.seats ?? {})) {
            if (
              seat.playerId?.toLowerCase() === playerId.toLowerCase() &&
              (seat.status === "OCCUPIED" ||
                seat.status === "SETTLEMENT_PENDING")
            ) {
              return {
                seated: true,
                tableName: `Table #${table.tableNumber} · ${table.tableName}`,
                seatNumber: seat.seatNumber,
              };
            }
          }
        }
        return { seated: false };
      },

      registerClubEntry: ({
        player,
        entryType,
        preferredGame,
        checkedInBy,
        entryTimestampIso,
        notes,
      }) => {
        if (player.kycStatus !== "VERIFIED") {
          return {
            success: false,
            error: `Cannot check in ${player.fullName}: KYC status is ${player.kycStatus.replace("_", " ")}.`,
          };
        }

        if (
          player.playerStatus === "SUSPENDED" ||
          player.playerStatus === "INACTIVE"
        ) {
          return {
            success: false,
            error: `Cannot check in ${player.fullName}: Player account is ${player.playerStatus}.`,
          };
        }

        const existingActive = get().getActiveEntryForPlayer(player.playerId);
        if (existingActive) {
          return {
            success: false,
            error: `${player.fullName} (${player.playerId}) already has an active club entry (${existingActive.id}).`,
          };
        }

        const iso = entryTimestampIso ?? new Date().toISOString();
        const newEntry: ClubEntryRecord = {
          id: generateNextId(
            "ENT",
            get().entries.map((e) => e.id),
            2000
          ),
          playerId: player.playerId,
          playerName: player.fullName,
          mobileNumber: player.mobileNumber,
          kycStatus: player.kycStatus,
          loyaltyTier: player.loyaltyTier,
          previousPlayerStatus:
            player.playerStatus === "INSIDE_CLUB" ||
            player.playerStatus === "SEATED"
              ? "ACTIVE"
              : player.playerStatus,
          entryType,
          preferredGame,
          entryTimestamp: iso,
          entryDateDisplay: formatDisplay(iso),
          checkedInBy,
          loungeStatus: "WAITING",
          notes: notes?.trim() || undefined,
        };

        set((state) => ({
          entries: [newEntry, ...state.entries],
        }));

        useNotificationsStore.getState().pushNotification({
          eventType: "PLAYER_ENTERED",
          category: "Entry & Lounge",
          title: "Player Entered Club",
          message: `${player.fullName} (${player.playerId}) checked in via ${entryType}.`,
          href: "/club-entry",
          actorName: checkedInBy,
        });

        useNotificationsStore.getState().pushNotification({
          eventType: "PLAYER_WAITING_SEATING",
          category: "Entry & Lounge",
          title: "Player Waiting for Seating",
          message: `${player.fullName} (${player.playerId}) is waiting in Lounge for ${preferredGame}.`,
          href: "/lounge",
          actorName: checkedInBy,
        });

        return { success: true, entry: newEntry };
      },

      assignPlayerToTableSeat: ({
        entryId,
        tableId,
        seatNumber,
        performedBy = "Receptionist",
        notes,
      }) => {
        const state = get();
        const entry = state.entries.find((e) => e.id === entryId);
        const table = state.tables.find((t) => t.id === tableId);

        if (!entry || entry.loungeStatus === "CHECKED_OUT") {
          return { success: false, error: "Active lounge entry not found." };
        }

        if (!table) {
          return { success: false, error: "Selected table not found." };
        }

        const seat = table.seats[seatNumber];
        if (!seat) {
          return {
            success: false,
            error: `Seat ${seatNumber} is invalid for Table #${table.tableNumber}.`,
          };
        }

        // Prevent double seat allocation: player cannot already hold an active seat
        const alreadySeated = state.isPlayerSeatedAnywhere(entry.playerId);
        if (alreadySeated.seated) {
          return {
            success: false,
            error: `${entry.playerName} is already seated at ${alreadySeated.tableName} (Seat ${alreadySeated.seatNumber}). Complete settlement first to unseat.`,
          };
        }

        if (seat.status !== "AVAILABLE") {
          return {
            success: false,
            error: `Seat ${seatNumber} at Table #${table.tableNumber} is currently ${seat.status.replace("_", " ").toLowerCase()}.`,
          };
        }

        const nowDisplay = formatDisplay(new Date().toISOString());

        const updatedTables = state.tables.map((t) => {
          if (t.id !== tableId) return t;
          const nextSeats = {
            ...t.seats,
            [seatNumber]: {
              seatNumber,
              status: "OCCUPIED" as const,
              playerId: entry.playerId,
              playerName: entry.playerName,
              playerMobile: entry.mobileNumber,
              kycStatus: entry.kycStatus,
              loyaltyTier: entry.loyaltyTier,
              seatedAt: nowDisplay,
              buyInAmount: 0,
              notes: notes?.trim() || undefined,
            },
          };

          const { availableCount } = getTableOccupancyStats({
            ...t,
            seats: nextSeats,
          });

          return {
            ...t,
            status:
              availableCount === 0
                ? ("Full" as const)
                : t.status === "Open"
                  ? ("Active" as const)
                  : t.status,
            seats: nextSeats,
          };
        });

        const updatedEntries = state.entries.map((e) =>
          e.id === entryId
            ? {
                ...e,
                loungeStatus: "SEATED" as const,
                assignedTableId: table.id,
                assignedTableName: `Table #${table.tableNumber} · ${table.tableName}`,
                assignedSeatNumber: seatNumber,
                seatedAt: nowDisplay,
              }
            : e
        );

        const newHistory: SeatingHistoryEntry = {
          id: generateNextId(
            "SH",
            state.seatingHistory.map((h) => h.id),
            3000
          ),
          playerId: entry.playerId,
          playerName: entry.playerName,
          tableId: table.id,
          tableNumber: table.tableNumber,
          tableName: table.tableName,
          seatNumber,
          action: "SEATED",
          timestamp: nowDisplay,
          performedBy,
          notes: notes?.trim() || "Seated via Receptionist workflow.",
        };

        set({
          tables: updatedTables,
          entries: updatedEntries,
          seatingHistory: [newHistory, ...state.seatingHistory],
        });

        useNotificationsStore.getState().pushNotification({
          eventType: "SEAT_ASSIGNED",
          category: "Tables & Seats",
          title: "Seat Assigned",
          message: `${entry.playerName} (${entry.playerId}) assigned to Table #${table.tableNumber} · ${table.tableName}, Seat ${seatNumber}.`,
          href: `/tables/${table.id}`,
          actorName: performedBy,
        });

        return { success: true };
      },

      reserveSeat: ({
        tableId,
        seatNumber,
        playerId,
        playerName,
        playerMobile,
        performedBy,
        notes,
      }) => {
        const state = get();
        const table = state.tables.find((t) => t.id === tableId);
        if (!table) return { success: false, error: "Table not found." };

        const seat = table.seats[seatNumber];
        if (!seat || seat.status !== "AVAILABLE") {
          return {
            success: false,
            error: `Seat ${seatNumber} is not available for reservation.`,
          };
        }

        const nowDisplay = formatDisplay(new Date().toISOString());

        const updatedTables = state.tables.map((t) =>
          t.id === tableId
            ? {
                ...t,
                seats: {
                  ...t.seats,
                  [seatNumber]: {
                    seatNumber,
                    status: "RESERVED" as const,
                    playerId,
                    playerName,
                    playerMobile,
                    kycStatus: "VERIFIED" as const,
                    reservedUntil: "15 mins hold",
                    notes: notes?.trim() || "Reserved by Receptionist.",
                  },
                },
              }
            : t
        );

        const newHistory: SeatingHistoryEntry = {
          id: generateNextId(
            "SH",
            state.seatingHistory.map((h) => h.id),
            3000
          ),
          playerId,
          playerName,
          tableId: table.id,
          tableNumber: table.tableNumber,
          tableName: table.tableName,
          seatNumber,
          action: "RESERVED",
          timestamp: nowDisplay,
          performedBy,
          notes: notes?.trim() || "Seat reserved (15 min hold).",
        };

        set({
          tables: updatedTables,
          seatingHistory: [newHistory, ...state.seatingHistory],
        });

        return { success: true };
      },

      releaseReservedSeat: (tableId, seatNumber) => {
        set((state) => ({
          tables: state.tables.map((t) => {
            if (t.id !== tableId) return t;
            const seat = t.seats[seatNumber];
            if (!seat || seat.status !== "RESERVED") return t;
            return {
              ...t,
              seats: {
                ...t.seats,
                [seatNumber]: {
                  seatNumber,
                  status: "AVAILABLE" as const,
                },
              },
            };
          }),
        }));
      },

      initiateSeatSettlement: ({ tableId, seatNumber, performedBy, notes }) => {
        const state = get();
        const table = state.tables.find((t) => t.id === tableId);
        if (!table) return { success: false, error: "Table not found." };

        const seat = table.seats[seatNumber];
        if (!seat || seat.status !== "OCCUPIED") {
          return {
            success: false,
            error: "Only an occupied seat can initiate settlement.",
          };
        }

        const nowDisplay = formatDisplay(new Date().toISOString());

        const updatedTables = state.tables.map((t) =>
          t.id === tableId
            ? {
                ...t,
                seats: {
                  ...t.seats,
                  [seatNumber]: {
                    ...seat,
                    status: "SETTLEMENT_PENDING" as const,
                    notes:
                      notes?.trim() ||
                      "Settlement initiated; unseating locked until completed.",
                  },
                },
              }
            : t
        );

        const newHistory: SeatingHistoryEntry = {
          id: generateNextId(
            "SH",
            state.seatingHistory.map((h) => h.id),
            3000
          ),
          playerId: seat.playerId ?? "UNKNOWN",
          playerName: seat.playerName ?? "Player",
          tableId: table.id,
          tableNumber: table.tableNumber,
          tableName: table.tableName,
          seatNumber,
          action: "SETTLEMENT_INITIATED",
          timestamp: nowDisplay,
          performedBy,
          notes: notes?.trim() || "Settlement workflow initiated.",
        };

        set({
          tables: updatedTables,
          seatingHistory: [newHistory, ...state.seatingHistory],
        });

        return { success: true };
      },

      completeSeatSettlementAndUnseat: ({
        tableId,
        seatNumber,
        cashOutAmount,
        performedBy,
        postUnseatDestination,
        notes,
      }) => {
        const state = get();
        const table = state.tables.find((t) => t.id === tableId);
        if (!table) return { success: false, error: "Table not found." };

        const seat = table.seats[seatNumber];
        if (
          !seat ||
          (seat.status !== "SETTLEMENT_PENDING" && seat.status !== "OCCUPIED")
        ) {
          return {
            success: false,
            error: "No active or settlement-pending player in this seat.",
          };
        }

        const playerId = seat.playerId ?? "";
        const playerName = seat.playerName ?? "Player";
        const buyInAmount = seat.buyInAmount ?? 0;
        const nowDisplay = formatDisplay(new Date().toISOString());

        const updatedTables = state.tables.map((t) => {
          if (t.id !== tableId) return t;
          const nextSeats = {
            ...t.seats,
            [seatNumber]: {
              seatNumber,
              status: "AVAILABLE" as const,
            },
          };
          return {
            ...t,
            status: t.status === "Full" ? ("Active" as const) : t.status,
            seats: nextSeats,
          };
        });

        const updatedEntries = state.entries.map((e) => {
          if (
            e.playerId.toLowerCase() !== playerId.toLowerCase() ||
            e.loungeStatus === "CHECKED_OUT"
          ) {
            return e;
          }
          if (postUnseatDestination === "CHECKED_OUT") {
            return {
              ...e,
              loungeStatus: "CHECKED_OUT" as const,
              checkedOutAt: nowDisplay,
              assignedTableId: undefined,
              assignedTableName: undefined,
              assignedSeatNumber: undefined,
            };
          }
          return {
            ...e,
            loungeStatus: "WAITING" as const,
            assignedTableId: undefined,
            assignedTableName: undefined,
            assignedSeatNumber: undefined,
            seatedAt: undefined,
          };
        });

        const newHistory: SeatingHistoryEntry = {
          id: generateNextId(
            "SH",
            state.seatingHistory.map((h) => h.id),
            3000
          ),
          playerId,
          playerName,
          tableId: table.id,
          tableNumber: table.tableNumber,
          tableName: table.tableName,
          seatNumber,
          action: "UNSEATED_VIA_SETTLEMENT",
          timestamp: nowDisplay,
          performedBy,
          notes:
            notes?.trim() ||
            `Settled $${cashOutAmount.toLocaleString()} cash-out and unseated.`,
        };

        set({
          tables: updatedTables,
          entries: updatedEntries,
          seatingHistory: [newHistory, ...state.seatingHistory],
        });

        return {
          success: true,
          playerId,
          playerName,
          buyInAmount,
          tableName: `Table #${table.tableNumber} · ${table.tableName}`,
        };
      },

      createChipRequest: ({
        tableId,
        seatNumber,
        playerId,
        playerName,
        amount,
        requestType,
        paymentMethod,
        requestedBy,
        notes,
      }) => {
        const state = get();
        const table = state.tables.find((t) => t.id === tableId);
        if (!table) return { success: false, error: "Table not found." };

        const nowDisplay = formatDisplay(new Date().toISOString());
        const req: TableChipRequest = {
          id: generateNextId(
            "CR",
            state.chipRequests.map((c) => c.id),
            4000
          ),
          tableId: table.id,
          tableNumber: table.tableNumber,
          tableName: table.tableName,
          seatNumber,
          playerId,
          playerName,
          amount,
          requestType,
          paymentMethod,
          status: "Pending Runner",
          requestedAt: nowDisplay,
          requestedBy,
          notes: notes?.trim() || undefined,
        };

        const updatedTables = state.tables.map((t) => {
          if (t.id !== tableId) return t;
          const seat = t.seats[seatNumber];
          if (!seat || seat.playerId !== playerId) return t;
          return {
            ...t,
            seats: {
              ...t.seats,
              [seatNumber]: {
                ...seat,
                buyInAmount: (seat.buyInAmount ?? 0) + amount,
              },
            },
          };
        });

        set({
          tables: updatedTables,
          chipRequests: [req, ...state.chipRequests],
        });

        return { success: true, request: req };
      },

      addBuyInToSeat: ({ tableId, seatNumber, playerId, amount }) => {
        set((state) => ({
          tables: state.tables.map((t) => {
            if (t.id !== tableId) return t;
            const seat = t.seats[seatNumber];
            if (!seat || seat.playerId !== playerId) return t;
            return {
              ...t,
              seats: {
                ...t.seats,
                [seatNumber]: {
                  ...seat,
                  buyInAmount: (seat.buyInAmount ?? 0) + amount,
                },
              },
            };
          }),
        }));
      },

      moveSeatedPlayerSeat: ({ tableId, fromSeat, toSeat }) => {
        const state = get();
        const table = state.tables.find((t) => t.id === tableId);
        if (!table) return { success: false, error: "Table not found." };

        const currentSeat = table.seats[fromSeat];
        const targetSeat = table.seats[toSeat];
        if (!currentSeat || currentSeat.status !== "OCCUPIED") {
          return {
            success: false,
            error: `Seat ${fromSeat} is not currently occupied.`,
          };
        }
        if (!targetSeat || targetSeat.status !== "AVAILABLE") {
          return {
            success: false,
            error: `Seat ${toSeat} is not available.`,
          };
        }

        const updatedTables = state.tables.map((t) => {
          if (t.id !== tableId) return t;
          return {
            ...t,
            seats: {
              ...t.seats,
              [fromSeat]: { seatNumber: fromSeat, status: "AVAILABLE" as const },
              [toSeat]: {
                ...currentSeat,
                seatNumber: toSeat,
              },
            },
          };
        });

        const updatedEntries = state.entries.map((e) =>
          e.playerId === currentSeat.playerId && e.loungeStatus === "SEATED"
            ? { ...e, assignedSeatNumber: toSeat }
            : e
        );

        set({ tables: updatedTables, entries: updatedEntries });
        return { success: true };
      },

      checkOutPlayer: (entryId) => {
        const state = get();
        const entry = state.entries.find((e) => e.id === entryId);
        if (!entry) return null;

        // If seated, cannot directly unseat without settlement
        const seatedCheck = state.isPlayerSeatedAnywhere(entry.playerId);
        if (seatedCheck.seated) {
          return null;
        }

        const nowDisplay = formatDisplay(new Date().toISOString());

        let checkedOutEntry: ClubEntryRecord | null = null;
        const updatedEntries = state.entries.map((e) => {
          if (e.id !== entryId) return e;
          checkedOutEntry = {
            ...e,
            loungeStatus: "CHECKED_OUT" as const,
            checkedOutAt: nowDisplay,
          };
          return checkedOutEntry;
        });

        set({ entries: updatedEntries });
        return checkedOutEntry;
      },

      resetDemoOperations: () =>
        set({
          entries: INITIAL_CLUB_ENTRIES,
          tables: INITIAL_TABLES_SEAT_MAP,
          seatingHistory: INITIAL_SEATING_HISTORY,
          chipRequests: INITIAL_CHIP_REQUESTS,
        }),
    }),
    {
      name: "poker-club-operations-storage",
      version: 3,
      partialize: (state) => ({
        entries: state.entries,
        tables: state.tables,
        seatingHistory: state.seatingHistory,
        chipRequests: state.chipRequests,
      }),
      migrate: () => ({
        entries: [],
        tables: [],
        seatingHistory: [],
        chipRequests: [],
      }),
      merge: (persistedState, currentState) => {
        const raw = persistedState as Partial<ClubOperationsState> | undefined;
        return {
          ...currentState,
          entries: Array.isArray(raw?.entries) ? raw.entries : [],
          tables: Array.isArray(raw?.tables) ? raw.tables : [],
          seatingHistory: Array.isArray(raw?.seatingHistory)
            ? raw.seatingHistory
            : [],
          chipRequests: Array.isArray(raw?.chipRequests) ? raw.chipRequests : [],
        };
      },
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);

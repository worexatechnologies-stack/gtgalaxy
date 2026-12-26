import type { KycStatus, Player, PlayerStatus } from "./player";

export type ClubEntryType = "Member" | "VIP Pass" | "Guest Pass";

export type LoungeStatus = "WAITING" | "SEATED" | "CHECKED_OUT";

export type SeatStatus =
  | "AVAILABLE"
  | "RESERVED"
  | "OCCUPIED"
  | "SETTLEMENT_PENDING";

export type ClubTableStatus = "Active" | "Filling" | "Open" | "Full" | "Paused";

export interface ClubEntryRecord {
  id: string;
  playerId: string;
  playerName: string;
  mobileNumber: string;
  kycStatus: KycStatus;
  loyaltyTier: Player["loyaltyTier"];
  previousPlayerStatus: PlayerStatus;
  entryType: ClubEntryType;
  preferredGame: string;
  entryTimestamp: string;
  entryDateDisplay: string;
  checkedInBy: string;
  loungeStatus: LoungeStatus;
  assignedTableId?: string;
  assignedTableName?: string;
  assignedSeatNumber?: number;
  seatedAt?: string;
  checkedOutAt?: string;
  notes?: string;
}

export interface TableSeat {
  seatNumber: number;
  status: SeatStatus;
  playerId?: string;
  playerName?: string;
  playerMobile?: string;
  kycStatus?: KycStatus;
  loyaltyTier?: Player["loyaltyTier"];
  seatedAt?: string;
  reservedUntil?: string;
  buyInAmount?: number;
  notes?: string;
}

export interface PokerTableSeatMap {
  id: string;
  tableNumber: string;
  tableName: string;
  pitArea: string;
  gameType: string;
  stakes: string;
  maxSeats: number;
  dealerName: string;
  status: ClubTableStatus;
  seats: Record<number, TableSeat>;
}

export interface SeatingHistoryEntry {
  id: string;
  playerId: string;
  playerName: string;
  tableId: string;
  tableNumber: string;
  tableName: string;
  seatNumber: number;
  action:
    | "SEATED"
    | "RESERVED"
    | "SETTLEMENT_INITIATED"
    | "UNSEATED_VIA_SETTLEMENT";
  timestamp: string;
  performedBy: string;
  notes?: string;
}

export interface TableChipRequest {
  id: string;
  tableId: string;
  tableNumber: string;
  tableName: string;
  seatNumber: number;
  playerId: string;
  playerName: string;
  amount: number;
  requestType: "Initial Buy-In" | "Table Rebuy" | "Chip Fill";
  paymentMethod: "Cash" | "Cage Credit" | "Wire / Deposit";
  status: "Pending Runner" | "Dispatched" | "Delivered";
  requestedAt: string;
  requestedBy: string;
  notes?: string;
}

import type { ChipDenomination } from "./chips";

export type DealerSessionStatus = "ACTIVE" | "ENDED";

export type DealerActivityType =
  | "SESSION_STARTED"
  | "HANDS_RECORDED"
  | "SEAT_CHANGE"
  | "TIP_RECORDED"
  | "GAME_NOTE"
  | "SESSION_ENDED";

export interface DealerPlayerSession {
  id: string;
  playerId: string;
  playerName: string;
  tableId: string;
  tableNumber: string;
  tableName: string;
  seatNumber: number;
  dealerName: string;
  startTime: string;
  startTimestampIso: string;
  endTime?: string;
  status: DealerSessionStatus;
  handsPlayed: number;
  tipsCollected: number;
  buyInReference: number;
}

export interface DealerActivityEntry {
  id: string;
  sessionId: string;
  playerId: string;
  playerName: string;
  tableId: string;
  tableNumber: string;
  tableName: string;
  seatNumber: number;
  actionType: DealerActivityType;
  handsDelta?: number;
  tipAmount?: number;
  fromSeat?: number;
  toSeat?: number;
  notes?: string;
  timestamp: string;
  dealerName: string;
}

export type RunnerVerificationStatus =
  | "PENDING_VERIFICATION"
  | "VERIFIED_MATCH"
  | "DISCREPANCY_REPORTED";

export type DenominationCounts = Record<ChipDenomination, number>;

export interface ChipRunnerVerificationEntry {
  id: string;
  transactionId: string;
  playerId: string;
  playerName: string;
  tableNumber: string;
  tableName: string;
  seatNumber: number;
  expectedDenomination: ChipDenomination;
  expectedQuantity: number;
  expectedTotalValue: number;
  runnerCounts: DenominationCounts;
  runnerTotalValue: number;
  varianceAmount: number;
  status: Exclude<RunnerVerificationStatus, "PENDING_VERIFICATION">;
  verifiedBy: string;
  verifiedAt: string;
  notes?: string;
}

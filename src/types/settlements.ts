import type { DenominationCounts } from "./dealerRunner";

export type SettlementStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "AWAITING_VERIFICATION"
  | "AWAITING_CASHIER_APPROVAL"
  | "APPROVED"
  | "PAYMENT_READY"
  | "PAID"
  | "REJECTED"
  | "DISPUTED"
  | "COMPLETED";

export interface SettlementVerificationRecord {
  verified: boolean;
  actorName?: string;
  actorRole?: string;
  timestamp?: string;
  counts?: DenominationCounts;
  totalValue?: number;
  notes?: string;
}

export interface SettlementAuditEntry {
  id: string;
  status: SettlementStatus;
  actionLabel: string;
  actorName: string;
  actorRole: string;
  timestamp: string;
  notes?: string;
}

export interface PlayerSettlementRecord {
  id: string;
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
  returnedChipCountTotal: number;
  returnedCounts: DenominationCounts;
  finalChipValue: number;
  status: SettlementStatus;
  createdAt: string;
  createdBy: string;
  managerVerification: SettlementVerificationRecord;
  chipRunnerVerification: SettlementVerificationRecord;
  cashierReviewedBy?: string;
  cashierReviewedAt?: string;
  rejectionReason?: string;
  disputeReason?: string;
  payoutMethod?: "Demo Cash Handover" | "Demo Cage Voucher" | "No Payout Due";
  payoutReference?: string;
  payoutRecordedBy?: string;
  payoutRecordedAt?: string;
  collectionConfirmed: boolean;
  collectionConfirmedBy?: string;
  collectionConfirmedAt?: string;
  completedAt?: string;
  seatReleased: boolean;
  auditHistory: SettlementAuditEntry[];
}

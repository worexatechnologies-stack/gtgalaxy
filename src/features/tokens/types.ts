export const TOKEN_CONVERSION_RATE_INR = 100;

export type TokenTransactionType =
  | "ALLOCATION"
  | "MOVE_TO_TABLE"
  | "CHIPS_RECEIVED"
  | "CHIPS_RETURNED"
  | "CHIPS_USED"
  | "TRANSFER_OUT"
  | "TRANSFER_IN"
  | "REVERSAL";

export interface TokenBalanceSummary {
  totalAllocated: number;
  availableTokens: number;
  tokensAtTable: number;
  tokensUsed: number;
  tokensReturned: number;
  totalAmountInr: number;
  updatedAt: string | null;
}

export interface TokenAllocationSummary {
  id: string;
  seatBookingId: string;
  tableLabel?: string;
  amountInr: number;
  conversionRateInr: number;
  tokensAllocated: number;
  receptionistName: string;
  givenByName?: string | null;
  givenAt?: string | null;
  dealerName: string | null;
  reconciledAt?: string | null;
  paymentReference?: string | null;
  createdAt: string;
}

export interface TokenTransactionRecord {
  id: string;
  userId: string;
  playerName: string | null;
  seatBookingId: string | null;
  allocationId: string | null;
  tableId: string | null;
  tableLabel: string | null;
  receptionistId: string | null;
  receptionistName: string | null;
  dealerId: string | null;
  dealerName: string | null;
  cashierId: string | null;
  cashierName: string | null;
  counterpartyUserId: string | null;
  counterpartyName: string | null;
  reversalOfId: string | null;
  isReversed: boolean;
  type: TokenTransactionType;
  quantity: number;
  amountInr: number;
  source: string | null;
  note: string | null;
  createdAt: string;
}

export interface DealerPlayerTokenRow {
  seatBookingId: string;
  playerId: string;
  playerCode: string;
  playerName: string;
  profilePhotoUrl: string | null;
  tableId: string;
  tableNumber: string;
  tableName: string;
  zone: string;
  chairs: string[];
  checkedInAt: string | null;
  allocationId: string | null;
  amountInr: number;
  bookingAllocatedTokens: number;
  receptionistName: string | null;
  givenByName?: string | null;
  givenAt?: string | null;
  dealerName: string | null;
  allocatedTokens: number;
  availableTokens: number;
  tokensAtTable: number;
  tokensUsed: number;
  tokensReturned: number;
  sessionTokensAtTable: number;
}

export interface TableTokenTotalRow {
  tableId: string;
  tableNumber: string;
  tableName: string;
  zone: string;
  activePlayers: number;
  totalAllocated: number;
  totalAtTable: number;
  totalAvailable: number;
}

export interface CashierTokenSummary {
  todayAmountInr: number;
  todayTokensAllocated: number;
  totalWithPlayers: number;
  totalAtTables: number;
  totalReturned: number;
  pendingReconciliation: number;
  pendingReconciliationAmountInr: number;
}

export interface CashierTokenRecord {
  allocationId: string;
  bookingId: string;
  userId: string;
  playerName: string;
  amountInr: number;
  tokensAllocated: number;
  tokensUsed: number;
  availableTokens: number;
  tokensAtTable: number;
  tokensReturned: number;
  tableNumber: string;
  tableName: string;
  receptionistName: string;
  givenByName?: string | null;
  givenAt?: string | null;
  dealerName: string | null;
  paymentReference: string | null;
  reconciledAt: string | null;
  reconciledByName: string | null;
  createdAt: string;
}

export const TOKEN_TX_META: Record<
  TokenTransactionType,
  { label: string; variant: "success" | "info" | "warning" | "danger" | "gold" | "neutral" }
> = {
  ALLOCATION: { label: "Allocated", variant: "success" },
  MOVE_TO_TABLE: { label: "Moved to Table", variant: "gold" },
  CHIPS_RECEIVED: { label: "Chips Received", variant: "info" },
  CHIPS_RETURNED: { label: "Chips Returned", variant: "neutral" },
  CHIPS_USED: { label: "Chips Used", variant: "warning" },
  TRANSFER_OUT: { label: "Transfer Sent", variant: "danger" },
  TRANSFER_IN: { label: "Transfer Received", variant: "success" },
  REVERSAL: { label: "Reversal", variant: "danger" },
};

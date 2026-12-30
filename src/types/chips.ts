export type ChipDenomination = 50 | 100 | 500 | 1000 | 5000 | 25000;

export type DemoPaymentMethod = "Cash" | "UPI";

export type ChipTransactionStatus =
  | "PENDING_CASHIER"
  | "APPROVED"
  | "REJECTED"
  | "RECEIPT_CONFIRMED"
  | "COMPLETED";

export interface ChipInventoryItem {
  denomination: ChipDenomination;
  label: string;
  chipColor: string;
  availableQty: number;
  issuedQty: number;
  returnedQty: number;
}

export interface ChipWorkflowTimelineEntry {
  id: string;
  status: ChipTransactionStatus;
  actionLabel: string;
  actorName: string;
  actorRole: string;
  timestamp: string;
  notes?: string;
}

export interface ChipWorkflowTransaction {
  id: string;
  playerId: string;
  playerName: string;
  playerMobile?: string;
  tableId: string;
  tableNumber: string;
  tableName: string;
  seatNumber: number;
  denomination: ChipDenomination;
  quantity: number;
  totalValue: number;
  status: ChipTransactionStatus;
  requestedAt: string;
  requestedBy: string;
  paymentMethod?: DemoPaymentMethod;
  paymentReference?: string;
  cashierActionBy?: string;
  cashierActionAt?: string;
  rejectionReason?: string;
  receiptConfirmedBy?: string;
  receiptConfirmedAt?: string;
  handoverConfirmedBy?: string;
  handoverConfirmedAt?: string;
  notes?: string;
  timeline: ChipWorkflowTimelineEntry[];
}

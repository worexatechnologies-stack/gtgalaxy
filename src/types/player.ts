export type KycStatus =
  | "PENDING"
  | "UNDER_REVIEW"
  | "VERIFIED"
  | "REJECTED"
  | "EXPIRED";

export type PlayerStatus =
  | "ACTIVE"
  | "INSIDE_CLUB"
  | "SEATED"
  | "VIP"
  | "INACTIVE"
  | "SUSPENDED";

export type IdentityDocumentType =
  | "PASSPORT"
  | "DRIVERS_LICENSE"
  | "NATIONAL_ID"
  | "VOTER_ID";

export interface PlayerDocument {
  documentType: IdentityDocumentType;
  documentNumber: string;
  fileName: string;
  fileSize: string;
  fileType: string;
  uploadedAt: string;
  expiryDate?: string;
  previewDataUrl?: string;
}

export interface KycHistoryEntry {
  id: string;
  status: KycStatus;
  actionLabel: string;
  reviewerName: string;
  reviewerRole: string;
  timestamp: string;
  notes?: string;
}

export interface ClubVisitEntry {
  id: string;
  checkInAt: string;
  checkOutAt?: string;
  entryType: "Member" | "VIP Pass" | "Guest Pass";
  deskStaff: string;
  status: "Active" | "Completed";
}

export interface GameSessionEntry {
  id: string;
  date: string;
  tableName: string;
  gameType: string;
  stakes: string;
  seatNumber: number;
  buyInTotal: number;
  cashOutTotal: number;
  duration: string;
  netResult: number;
}

export interface ChipTransactionEntry {
  id: string;
  timestamp: string;
  type: "Buy-In" | "Rebuy" | "Color-Up" | "Cash-Out" | "Table Transfer";
  amount: number;
  location: string;
  handledBy: string;
  status: "Completed" | "Pending";
}

export interface PaymentEntry {
  id: string;
  timestamp: string;
  method: "Cash" | "Wire Transfer" | "Card / POS" | "Club Marker";
  direction: "Inbound" | "Outbound";
  amount: number;
  reference: string;
  cashierName: string;
  status: "Settled" | "Pending";
}

export interface SettlementEntry {
  id: string;
  shiftDate: string;
  settlementId: string;
  totalBuyIn: number;
  totalCashOut: number;
  netPosition: number;
  status: "Reconciled" | "Under Review";
}

export interface UploadedMemberDocument {
  field: string;
  label: string;
  fileName: string;
  mimeType: string;
  size: number;
  url: string;
}

export interface MemberActiveBooking {
  id: string;
  zone: "VIP" | "NORMAL";
  tableLabel: string;
  chairs: string[];
  checkedInAt: string | null;
  createdAt: string;
}

export interface MemberFoodOrderSummary {
  id: string;
  ticketNumber?: number;
  tableLabel: string;
  seatLabel: string | null;
  status:
    | "NEW"
    | "ACCEPTED"
    | "PREPARING"
    | "READY"
    | "SERVED"
    | "COMPLETED"
    | "CANCELLED";
  note: string | null;
  createdAt: string;
  items: Array<{ id?: string; item_name: string; quantity: number }>;
}

export interface Player {
  id: string;
  playerId: string;
  fullName: string;
  mobileNumber: string;
  email: string;
  dateOfBirth: string;
  address: string;
  profilePhotoUrl?: string | null;
  kycStatus: KycStatus;
  playerStatus: PlayerStatus;
  registrationDate: string;
  loyaltyTier: "Bronze" | "Silver" | "Gold" | "Platinum";
  notes?: string;
  uploadedDocuments?: UploadedMemberDocument[];
  activeBooking?: MemberActiveBooking | null;
  foodOrders?: MemberFoodOrderSummary[];
  document: PlayerDocument;
  kycHistory: KycHistoryEntry[];
  clubVisits: ClubVisitEntry[];
  gameSessions: GameSessionEntry[];
  chipTransactions: ChipTransactionEntry[];
  payments: PaymentEntry[];
  settlementHistory: SettlementEntry[];
}

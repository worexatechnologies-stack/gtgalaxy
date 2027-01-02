export const CHIP_CASH_RATIO = 100;
export const MIN_CASH_BUYIN_INR = 5_000;
export const CASH_BUYIN_STEP_INR = 5_000;

export type PnlStatus = "IN_PLAY" | "PROFIT" | "LOSS" | "EVEN";

export function cashToChips(cashInr: number): number {
  return Math.round(cashInr / CHIP_CASH_RATIO);
}

export function chipsToCash(chipPoints: number): number {
  return Math.round(chipPoints * CHIP_CASH_RATIO);
}

export function formatPnlLabel(
  pnlStatus: PnlStatus | undefined,
  netPnlCashInr: number | undefined
): string {
  const amt = Math.abs(netPnlCashInr ?? 0).toLocaleString("en-IN");
  if (pnlStatus === "PROFIT") return `Profit +${amt}`;
  if (pnlStatus === "LOSS") return `Loss -${amt}`;
  if (pnlStatus === "EVEN") return "Even 0";
  return "In Play";
}

export type ChipPaymentMethod = "CASH" | "UPI" | "BALANCE";

export type ChipRequestStatus =
  | "PENDING"
  | "PAYMENT_VERIFIED"
  | "PAYMENT_REJECTED"
  | "CANCELLED";

export interface ChipRequestDenominationItem {
  denomination: number;
  colorName: string;
  label: string;
  isBigCoin: boolean;
  quantity: number;
  subtotalInr: number;
}

export interface ChipRequestActivePlayer {
  seatBookingId: string;
  bookingCode: string;
  playerId: string;
  playerCode: string;
  fullName: string;
  phone: string;
  profilePhotoUrl: string | null;
  tableId: string;
  tableNumber: string;
  tableName: string;
  zone: "VIP" | "NORMAL";
  chairs: string[];
  checkedInAt: string | null;
  seatInAt?: string | null;
  plannedMinutes?: number | null;
  balanceInr?: number;
  priorRequestCount: number;
  priorPendingCount: number;
  priorVerifiedInr: number;
}

export interface ChipRequestRecord {
  id: string;
  requestCode: string;
  seatBookingId: string;
  bookingCode: string;
  userId: string;
  playerCode: string;
  playerName: string;
  playerPhone: string;
  playerEmail?: string;
  playerKycStatus?: string;
  playerBalanceInr?: number;
  profilePhotoUrl: string | null;
  tableId: string;
  tableNumber: string;
  tableName: string;
  tableLabel: string;
  zone: "VIP" | "NORMAL";
  seatLabels: string[];
  roundNumber?: number;
  isExtraRequest: boolean;
  requestedAmountInr: number;
  cashAmountInr?: number;
  items: ChipRequestDenominationItem[];
  compactBreakdown?: string;
  totalChipValueInr: number;
  chipPoints?: number;
  totalChipCount: number;
  paymentMethod: ChipPaymentMethod;
  paymentReference: string | null;
  hasPaymentProof?: boolean;
  paymentProofUrl?: string | null;
  paymentProofFileName?: string | null;
  paymentProofSize?: number | null;
  givenAt: string;
  checkedInAt?: string | null;
  seatInAt?: string | null;
  note: string | null;
  status: ChipRequestStatus;
  requestedById: string;
  requestedByName: string;
  verifiedById: string | null;
  verifiedByName: string | null;
  verifiedAt: string | null;
  cashierAcceptedAt?: string | null;
  verificationNote: string | null;
  isWithdrawal?: boolean;
  withdrawalRemark?: string | null;
  cancelledByName: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  chipIssue?: {
    id: string;
    issueCode: string;
    issuedByName: string;
    createdAt: string;
    grHandedAt?: string | null;
    grCollectedByName?: string | null;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChipRequestSummary {
  total: number;
  pending: number;
  verified: number;
  rejected: number;
  cancelled: number;
  extraCount: number;
  pendingValueInr: number;
  verifiedValueInr: number;
  pendingCashInr?: number;
  verifiedCashInr?: number;
}

export const CHIP_REQUEST_STATUS_META: Record<
  ChipRequestStatus,
  { label: string; variant: "warning" | "success" | "danger" | "neutral" }
> = {
  PENDING: { label: "Pending", variant: "warning" },
  PAYMENT_VERIFIED: { label: "Payment Verified", variant: "success" },
  PAYMENT_REJECTED: { label: "Payment Rejected", variant: "danger" },
  CANCELLED: { label: "Cancelled", variant: "neutral" },
};

export function nowIstDateTimeInput(): string {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  const yyyy = ist.getUTCFullYear();
  const mm = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(ist.getUTCDate()).padStart(2, "0");
  const hh = String(ist.getUTCHours()).padStart(2, "0");
  const mi = String(ist.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

export function formatIstDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

export function formatIstLiveClock(ms: number): string {
  return `${new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(new Date(ms))} IST`;
}

export function denomToTone(denom: number) {
  switch (denom) {
    case 50:
      return "black" as const;
    case 100:
      return "white" as const;
    case 500:
      return "blue" as const;
    case 1000:
      return "green" as const;
    case 5000:
      return "pink" as const;
    case 25000:
      return "purple" as const;
    default:
      return "gold" as const;
  }
}

import type { UserRole } from "./auth";
import type { ChipDenomination } from "./chips";

export type NotificationEventType =
  | "PLAYER_REGISTERED"
  | "KYC_APPROVED"
  | "PLAYER_ENTERED"
  | "PLAYER_WAITING_SEATING"
  | "SEAT_ASSIGNED"
  | "CHIP_REQUEST_RECEIVED"
  | "CHIP_REQUEST_APPROVED"
  | "SETTLEMENT_SUBMITTED"
  | "SETTLEMENT_APPROVED"
  | "PAYMENT_READY"
  | "PAYMENT_COLLECTED";

export type NotificationCategory =
  | "Players & KYC"
  | "Entry & Lounge"
  | "Tables & Seats"
  | "Chips & Cashier"
  | "Settlements";

export interface AppNotification {
  id: string;
  eventType: NotificationEventType;
  category: NotificationCategory;
  title: string;
  message: string;
  timestamp: string;
  unread: boolean;
  href: string;
  actorName?: string;
}

export type EmployeeStatus = "ACTIVE" | "INACTIVE";

export interface EmployeeActivityLog {
  id: string;
  action: string;
  timestamp: string;
  performedBy: string;
  details?: string;
}

export interface EmployeeRecord {
  id: string;
  employeeId: string;
  name: string;
  email: string;
  mobile: string;
  role: UserRole;
  shift: string;
  status: EmployeeStatus;
  joinedDate: string;
  activityHistory: EmployeeActivityLog[];
}

export interface ClubSettingsStateData {
  clubProfile: {
    clubName: string;
    tagline: string;
    legalEntity: string;
    address: string;
    contactPhone: string;
    supportEmail: string;
    operatingHours: string;
  };
  logoDataUrl?: string;
  tableConfig: {
    defaultStakes: string;
    minBuyIn: number;
    maxBuyIn: number;
    lockSeatOnSettlement: boolean;
    autoStartDealerSession: boolean;
  };
  seatConfig: {
    defaultMaxSeats: 8 | 9;
    reservationHoldMinutes: number;
    preventDoubleSeating: boolean;
  };
  chipDenominations: Record<
    ChipDenomination,
    { enabled: boolean; label: string; colorName: string }
  >;
  appConfig: {
    enableToastAlerts: boolean;
    loungeRefreshSeconds: number;
    requireConfirmationDialogs: boolean;
    currencyLabel: string;
  };
}

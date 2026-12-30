import type {
  AppNotification,
  ClubSettingsStateData,
  EmployeeRecord,
} from "@/types";

export const INITIAL_APP_NOTIFICATIONS: AppNotification[] = [];

export const INITIAL_EMPLOYEES: EmployeeRecord[] = [];

export const INITIAL_CLUB_SETTINGS: ClubSettingsStateData = {
  clubProfile: {
    clubName: "GT Galaxy",
    tagline: "Live Poker & Hospitality",
    legalEntity: "GT Galaxy",
    address: "Gandhi Bazaar",
    contactPhone: "",
    supportEmail: "support@gtgalaxy.com",
    operatingHours: "",
  },
  tableConfig: {
    defaultStakes: "Normal",
    minBuyIn: 0,
    maxBuyIn: 0,
    lockSeatOnSettlement: true,
    autoStartDealerSession: false,
  },
  seatConfig: {
    defaultMaxSeats: 8,
    reservationHoldMinutes: 15,
    preventDoubleSeating: true,
  },
  chipDenominations: {
    50: { enabled: true, label: "₹50 Chip", colorName: "Black" },
    100: { enabled: true, label: "₹100 Chip", colorName: "White" },
    500: { enabled: true, label: "₹500 Chip", colorName: "Blue" },
    1000: { enabled: true, label: "₹1,000 Chip", colorName: "Green" },
    5000: { enabled: true, label: "₹5,000 Chip", colorName: "Pink" },
    25000: { enabled: true, label: "₹25,000 Big Coin", colorName: "Purple" },
  },
  appConfig: {
    enableToastAlerts: true,
    loungeRefreshSeconds: 30,
    requireConfirmationDialogs: true,
    currencyLabel: "INR (₹)",
  },
};

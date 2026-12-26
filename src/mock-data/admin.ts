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
    100: { enabled: true, label: "₹100 Chip", colorName: "Slate / Navy" },
    500: { enabled: true, label: "₹500 Chip", colorName: "Emerald / Gold" },
    1000: { enabled: true, label: "₹1,000 Chip", colorName: "Crimson / Gold" },
    5000: {
      enabled: true,
      label: "₹5,000 Plaque",
      colorName: "Rose Gold / Espresso",
    },
  },
  appConfig: {
    enableToastAlerts: true,
    loungeRefreshSeconds: 30,
    requireConfirmationDialogs: true,
    currencyLabel: "INR (₹)",
  },
};

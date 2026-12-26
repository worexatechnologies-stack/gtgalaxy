import type { ClubNotification, QuickSearchItem, StaffUser } from "@/types";
import { NAV_ITEMS } from "@/lib/navigation";

export const CURRENT_STAFF_USER: StaffUser = {
  id: "",
  name: "Staff",
  email: "",
  role: "Receptionist",
  shift: "",
  avatarInitials: "ST",
};

export const INITIAL_NOTIFICATIONS: ClubNotification[] = [];

export interface DashboardTablePreview {
  id: string;
  tableName: string;
  gameType: string;
  stakes: string;
  seatsOccupied: number;
  maxSeats: number;
  dealerName: string;
  tableBank: number;
  status: "Active" | "Filling" | "Waitlist" | "Closed";
}

export const DASHBOARD_TABLES_PREVIEW: DashboardTablePreview[] = [];

export const QUICK_SEARCH_ITEMS: QuickSearchItem[] = NAV_ITEMS.map((item) => ({
  id: `nav-${item.id}`,
  title: item.label,
  subtitle: item.description,
  category: "Navigation" as const,
  href: item.href,
}));

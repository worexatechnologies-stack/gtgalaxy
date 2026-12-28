export type StatusVariant =
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "neutral"
  | "gold";

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export interface NavItem {
  id: string;
  order: number;
  label: string;
  href: string;
  description: string;
  iconName:
    | "LayoutDashboard"
    | "Users"
    | "ShieldCheck"
    | "DoorOpen"
    | "Armchair"
    | "Grid2x2"
    | "Coins"
    | "Spade"
    | "Footprints"
    | "Landmark"
    | "Scale"
    | "BarChart3"
    | "Bell"
    | "UserCog"
    | "UserCheck"
    | "Settings"
    | "Coffee"
    | "Trophy";
  section:
    | "Overview"
    | "Front Desk & Floor"
    | "Table Operations"
    | "Cage & Settlements"
    | "Administration";
  badge?: string;
}

export interface StaffUser {
  id: string;
  name: string;
  email: string;
  role: string;
  shift: string;
  avatarInitials: string;
}

export interface ClubNotification {
  id: string;
  title: string;
  message: string;
  timeAgo: string;
  category: "KYC" | "Tables" | "Cashier" | "System";
  unread: boolean;
  href: string;
}

export interface QuickSearchItem {
  id: string;
  title: string;
  subtitle: string;
  category: "Navigation" | "Player" | "Table";
  href: string;
}

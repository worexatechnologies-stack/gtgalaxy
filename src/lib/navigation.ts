import type { NavItem } from "@/types";

export const NAV_ITEMS: NavItem[] = [
  {
    id: "dashboard",
    order: 1,
    label: "Dashboard",
    href: "/dashboard",
    description: "Live floor metrics, table utilization, and daily club overview",
    iconName: "LayoutDashboard",
    section: "Overview",
  },
  {
    id: "reception",
    order: 2,
    label: "Reception Check-In",
    href: "/reception",
    description: "Live guest check-in, profile photos, table bookings, and pre-orders",
    iconName: "UserCheck",
    section: "Front Desk & Floor",
  },
  {
    id: "players",
    order: 2,
    label: "Players",
    href: "/players",
    description: "Member directory, loyalty tiers, and player profiles",
    iconName: "Users",
    section: "Front Desk & Floor",
  },
  {
    id: "kyc",
    order: 3,
    label: "KYC Verification",
    href: "/kyc",
    description: "Identity verification queue, ID checks, and compliance status",
    iconName: "ShieldCheck",
    section: "Front Desk & Floor",
  },
  {
    id: "club-entry",
    order: 4,
    label: "Club Entry",
    href: "/club-entry",
    description: "Check-in desk, guest passes, and active floor occupancy",
    iconName: "DoorOpen",
    section: "Front Desk & Floor",
  },
  {
    id: "front-desk",
    order: 5,
    label: "Front Desk",
    href: "/front-desk",
    description: "Member mobile lookup and front-desk check-in and check-out",
    iconName: "DoorOpen",
    section: "Front Desk & Floor",
  },
  {
    id: "lounge",
    order: 6,
    label: "Lounge",
    href: "/lounge",
    description: "Waitlists, table requests, and hospitality seating",
    iconName: "Armchair",
    section: "Front Desk & Floor",
  },
  {
    id: "tables",
    order: 6,
    label: "Tables & Seats",
    href: "/tables",
    description: "Live poker tables, seat assignments, stakes, and blinds",
    iconName: "Grid2x2",
    section: "Table Operations",
  },
  {
    id: "chips",
    order: 7,
    label: "Chip Management",
    href: "/chips",
    description: "Vault inventory, chip trays, denominations, and fills",
    iconName: "Coins",
    section: "Table Operations",
  },
  {
    id: "dealer",
    order: 8,
    label: "Dealer",
    href: "/dealer",
    description: "Dealer rotations, table pushes, down logs, and tokes",
    iconName: "Spade",
    section: "Table Operations",
  },
  {
    id: "chip-runner",
    order: 9,
    label: "Chip Runner",
    href: "/chip-runner",
    description: "Runner dispatch queue, table buy-in fills, and pickups",
    iconName: "Footprints",
    section: "Table Operations",
  },
  {
    id: "cashier",
    order: 10,
    label: "Cashier",
    href: "/cashier",
    description: "Cage buy-ins, cash-outs, markers, and drawer reconciliation",
    iconName: "Landmark",
    section: "Cage & Settlements",
  },
  {
    id: "kitchen",
    order: 11,
    label: "Kitchen Dashboard",
    href: "/kitchen",
    description: "Live member food and drink tickets, preparation, and menu stock",
    iconName: "Coffee",
    section: "Cage & Settlements",
  },
  {
    id: "settlements",
    order: 12,
    label: "Settlements",
    href: "/settlements",
    description: "End-of-shift balancing, rake reconciliation, and payouts",
    iconName: "Scale",
    section: "Cage & Settlements",
  },
  {
    id: "reports",
    order: 13,
    label: "Reports",
    href: "/reports",
    description: "Financial summaries, table drop analytics, and audit exports",
    iconName: "BarChart3",
    section: "Cage & Settlements",
  },
  {
    id: "notifications",
    order: 14,
    label: "Notifications",
    href: "/notifications",
    description: "Floor alerts, compliance reminders, and shift handoff notes",
    iconName: "Bell",
    section: "Administration",
  },
  {
    id: "employees",
    order: 15,
    label: "Employees",
    href: "/employees",
    description: "Staff roster, role permissions, and floor shift schedules",
    iconName: "UserCog",
    section: "Administration",
  },
  {
    id: "settings",
    order: 16,
    label: "Settings",
    href: "/settings",
    description: "Club rules, stake presets, chip colors, and system preferences",
    iconName: "Settings",
    section: "Administration",
  },
  {
    id: "superadmin",
    order: 17,
    label: "Super Admin",
    href: "/superadmin",
    description: "Review member KYC applications and manage club access",
    iconName: "ShieldCheck",
    section: "Administration",
  },
];

export const NAV_SECTIONS: NavItem["section"][] = [
  "Overview",
  "Front Desk & Floor",
  "Table Operations",
  "Cage & Settlements",
  "Administration",
];

export function getNavItemByPathname(pathname: string): NavItem {
  const exact = NAV_ITEMS.find((item) => item.href === pathname);
  if (exact) return exact;

  const prefix = NAV_ITEMS.find(
    (item) =>
      item.href !== "/" &&
      item.href !== "/dashboard" &&
      pathname.startsWith(`${item.href}/`)
  );
  return prefix ?? NAV_ITEMS[0];
}

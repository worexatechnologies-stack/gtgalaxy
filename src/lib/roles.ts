import type {
  AuthRole,
  RoleDefinition,
  UserRole,
} from "@/types";

export const ALL_MODULE_ROUTES = [
  "/dashboard",
  "/reception",
  "/players",
  "/leaderboard",
  "/kyc",
  "/club-entry",
  "/front-desk",
  "/bouncer",
  "/lounge",
  "/tables",
  "/chips",
  "/dealer",
  "/dealer-rounds",
  "/chip-runner",
  "/gr",
  "/cashier",
  "/kitchen",
  "/settlements",
  "/reports",
  "/notifications",
  "/employees",
  "/settings",
];

export const ROLE_DEFINITIONS: Record<AuthRole, RoleDefinition> = {
  SUPER_ADMIN: {
    role: "SUPER_ADMIN",
    label: "Super Admin",
    shortDescription: "Full executive oversight across guest check-in, tables, kitchen, staff, and view-only KYC.",
    permissionsSummary: "Reception Check-In, Players, Tables, Kitchen, Staff, Reports, Settings, and View-Only KYC",
    defaultRoute: "/reception",
    allowedRoutes: [...ALL_MODULE_ROUTES, "/superadmin"],
    badgeVariant: "gold",
  },
  MANAGER: {
    role: "MANAGER",
    label: "Manager (Supervisor)",
    shortDescription: "Supervisor oversight and chip return discrepancy approvals.",
    permissionsSummary: "Cashier Returns, Chip Custody, Vault Inventory, Activity Log, and Notifications",
    defaultRoute: "/cashier/returns",
    allowedRoutes: ["/cashier", "/gr", "/players", "/chips", "/dealer-rounds", "/reception/activity", "/notifications"],
    badgeVariant: "gold",
  },
  RECEPTIONIST: {
    role: "RECEPTIONIST",
    label: "Receptionist",
    shortDescription: "Door check-in, KYC approvals, customer photo & ID verification, and booked tables.",
    permissionsSummary: "Reception Check-In, KYC Verification & Approvals, Players, Leaderboard, and Tables",
    defaultRoute: "/reception",
    allowedRoutes: ["/reception", "/bouncer", "/players", "/leaderboard", "/kyc", "/club-entry", "/front-desk", "/lounge", "/tables", "/chips"],
    badgeVariant: "gold",
  },
  DEALER: {
    role: "DEALER",
    label: "Dealer",
    shortDescription: "Large round buzzer button that tracks exact game rounds played live for GR & Super Admin.",
    permissionsSummary: "Dealer Round Buzzer",
    defaultRoute: "/dealer/rounds",
    allowedRoutes: ["/dealer/rounds", "/dealer"],
    badgeVariant: "gold",
  },
  CHIP_RUNNER: {
    role: "CHIP_RUNNER",
    label: "Chip Runner",
    shortDescription:
      "Table chip fills, independent verification, and handover.",
    permissionsSummary: "Chip Verification, Handover, and Settlements",
    defaultRoute: "/chip-runner",
    allowedRoutes: ["/chips", "/chip-runner", "/settlements"],
    badgeVariant: "warning",
  },
  GAME_RUNNER: {
    role: "GAME_RUNNER",
    label: "Game Runner (GR)",
    shortDescription: "Table chip requests, handover queue (timer start), leftover returns, and live floor alerts.",
    permissionsSummary: "Game Runner (GR) Dashboard, Player Profiles, and Live Notifications",
    defaultRoute: "/gr",
    allowedRoutes: ["/gr", "/dealer-rounds", "/players", "/chips", "/notifications"],
    badgeVariant: "info",
  },
  CASHIER: {
    role: "CASHIER",
    label: "Cashier",
    shortDescription: "GR chip verification, issue to GR, leftover returns, Amount, Reference Sheet, Bonus, Remark & Balance.",
    permissionsSummary: "Cashier Dashboard, Vault, Player Profiles, and Live Notifications",
    defaultRoute: "/cashier",
    allowedRoutes: ["/cashier", "/players", "/chips", "/settlements", "/notifications"],
    badgeVariant: "success",
  },
  KITCHEN_STAFF: {
    role: "KITCHEN_STAFF",
    label: "Kitchen Staff",
    shortDescription: "Live food & drink tickets, prep workflow, and menu stock.",
    permissionsSummary: "Kitchen Order Queue and Menu Availability",
    defaultRoute: "/kitchen",
    allowedRoutes: ["/kitchen"],
    badgeVariant: "warning",
  },
  LEADERBOARD: {
    role: "LEADERBOARD",
    label: "Leaderboard",
    shortDescription: "Read-only weekly playing time rankings display.",
    permissionsSummary: "Weekly Players Leaderboard only",
    defaultRoute: "/leaderboard",
    allowedRoutes: ["/leaderboard"],
    badgeVariant: "gold",
  },
  BOUNCER: {
    role: "BOUNCER",
    label: "Bouncer",
    shortDescription: "Door security gate displaying entering player profiles, photos, KYC status & seat entry times.",
    permissionsSummary: "Read-only Door Gate Player Profiles",
    defaultRoute: "/bouncer",
    allowedRoutes: ["/bouncer"],
    badgeVariant: "info",
  },
  PLAYER: {
    role: "PLAYER",
    label: "Club Member",
    shortDescription: "Member access after identity verification.",
    permissionsSummary: "Personal member dashboard",
    defaultRoute: "/member-kyc",
    allowedRoutes: ["/member-kyc", "/member-dashboard", "/menu"],
    badgeVariant: "info",
  },
};

export const ROLE_ORDER: UserRole[] = [
  "SUPER_ADMIN",
  "MANAGER",
  "RECEPTIONIST",
  "GAME_RUNNER",
  "CASHIER",
  "DEALER",
  "CHIP_RUNNER",
  "KITCHEN_STAFF",
  "LEADERBOARD",
  "BOUNCER",
];

export function getRoleConfig(role: AuthRole): RoleDefinition {
  return ROLE_DEFINITIONS[role];
}

export function getDefaultRouteForRole(role: AuthRole): string {
  return ROLE_DEFINITIONS[role].defaultRoute;
}

export function canAccessRoute(role: AuthRole, pathname: string): boolean {
  const allowed = ROLE_DEFINITIONS[role].allowedRoutes;
  if (allowed.includes(pathname)) return true;

  return allowed.some(
    (route) => route !== "/" && pathname.startsWith(`${route}/`)
  );
}

export type UserRole =
  | "SUPER_ADMIN"
  | "MANAGER"
  | "RECEPTIONIST"
  | "DEALER"
  | "CHIP_RUNNER"
  | "GAME_RUNNER"
  | "CASHIER"
  | "KITCHEN_STAFF"
  | "LEADERBOARD"
  | "BOUNCER";

export type AuthRole = UserRole | "PLAYER";

export type MemberKycStatus =
  | "KYC_REQUIRED"
  | "PENDING_REVIEW"
  | "APPROVED"
  | "REJECTED";

export interface MemberKycApplication {
  id: string;
  mobileNumber: string;
  fullName: string;
  email: string;
  panNumber: string;
  address?: string;
  profilePhotoUrl?: string;
  documents?: Partial<Record<KycDocumentField, KycDocumentAttachment>>;
  status: Exclude<MemberKycStatus, "KYC_REQUIRED">;
  submittedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewedByName?: string;
}

export type KycDocumentField =
  | "photo"
  | "pan"
  | "aadhaar"
  | "drivingLicense"
  | "passport";

export interface KycDocumentAttachment {
  fileName: string;
  mimeType: string;
  size: number;
  url: string;
}

export interface MemberKycSubmission {
  fullName: string;
  email: string;
  panNumber: string;
}

export interface RoleDefinition {
  role: AuthRole;
  label: string;
  shortDescription: string;
  permissionsSummary: string;
  defaultRoute: string;
  allowedRoutes: string[];
  badgeVariant: "gold" | "info" | "success" | "warning" | "neutral";
}

export interface AuthUser {
  id: string;
  employeeId: string;
  name: string;
  email: string;
  role: AuthRole;
  roleLabel: string;
  shift: string;
  avatarInitials: string;
  mobileNumber?: string;
  profilePhotoUrl?: string;
  memberKycStatus?: MemberKycStatus;
}

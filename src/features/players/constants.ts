import type {
  IdentityDocumentType,
  KycStatus,
  PlayerStatus,
  StatusVariant,
} from "@/types";

export const KYC_STATUS_META: Record<
  KycStatus,
  { label: string; variant: StatusVariant }
> = {
  PENDING: { label: "Pending KYC", variant: "warning" },
  UNDER_REVIEW: { label: "Under Review", variant: "info" },
  VERIFIED: { label: "Verified", variant: "success" },
  REJECTED: { label: "Rejected", variant: "danger" },
  EXPIRED: { label: "Expired", variant: "neutral" },
};

export const PLAYER_STATUS_META: Record<
  PlayerStatus,
  { label: string; variant: StatusVariant }
> = {
  ACTIVE: { label: "Active", variant: "success" },
  INSIDE_CLUB: { label: "Inside Club", variant: "info" },
  SEATED: { label: "Seated", variant: "gold" },
  VIP: { label: "VIP", variant: "gold" },
  INACTIVE: { label: "Inactive", variant: "neutral" },
  SUSPENDED: { label: "Suspended", variant: "danger" },
};

export const DOCUMENT_TYPE_LABELS: Record<IdentityDocumentType, string> = {
  PASSPORT: "Passport",
  DRIVERS_LICENSE: "Driver's License",
  NATIONAL_ID: "National ID Card",
  VOTER_ID: "Voter ID",
};

export const DOCUMENT_TYPE_OPTIONS = [
  { value: "PASSPORT", label: "Passport" },
  { value: "DRIVERS_LICENSE", label: "Driver's License" },
  { value: "NATIONAL_ID", label: "National ID Card" },
  { value: "VOTER_ID", label: "Voter ID" },
];

export function getPlayerInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 0) return "PK";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

import type { SettlementStatus, StatusVariant } from "@/types";

export const SETTLEMENT_STATUS_ORDER: SettlementStatus[] = [
  "DRAFT",
  "SUBMITTED",
  "AWAITING_VERIFICATION",
  "AWAITING_CASHIER_APPROVAL",
  "APPROVED",
  "PAYMENT_READY",
  "PAID",
  "REJECTED",
  "DISPUTED",
  "COMPLETED",
];

export const SETTLEMENT_STATUS_META: Record<
  SettlementStatus,
  { label: string; variant: StatusVariant }
> = {
  DRAFT: { label: "Draft", variant: "neutral" },
  SUBMITTED: { label: "Submitted", variant: "info" },
  AWAITING_VERIFICATION: { label: "Awaiting Verification", variant: "warning" },
  AWAITING_CASHIER_APPROVAL: {
    label: "Awaiting Cashier Approval",
    variant: "gold",
  },
  APPROVED: { label: "Approved", variant: "info" },
  PAYMENT_READY: { label: "Payment Ready", variant: "gold" },
  PAID: { label: "Paid", variant: "success" },
  REJECTED: { label: "Rejected", variant: "danger" },
  DISPUTED: { label: "Disputed", variant: "danger" },
  COMPLETED: { label: "Completed", variant: "success" },
};

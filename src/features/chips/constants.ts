import type {
  ChipDenomination,
  ChipTransactionStatus,
  StatusVariant,
} from "@/types";

export const CHIP_DENOMINATIONS: ChipDenomination[] = [100, 500, 1000, 5000];

export const CHIP_DENOMINATION_META: Record<
  ChipDenomination,
  { label: string; badgeClass: string; ringClass: string }
> = {
  100: {
    label: "₹100",
    badgeClass: "bg-navy-900 text-white border-navy-800",
    ringClass: "border-slate-300",
  },
  500: {
    label: "₹500",
    badgeClass: "bg-emerald-800 text-white border-emerald-700",
    ringClass: "border-emerald-300",
  },
  1000: {
    label: "₹1,000",
    badgeClass: "bg-rose-800 text-white border-rose-700",
    ringClass: "border-rose-300",
  },
  5000: {
    label: "₹5,000",
    badgeClass: "bg-gold-500 text-navy-950 border-gold-600",
    ringClass: "border-gold-300",
  },
};

export const CHIP_TX_STATUS_META: Record<
  ChipTransactionStatus,
  { label: string; variant: StatusVariant }
> = {
  PENDING_CASHIER: { label: "Pending Cashier", variant: "warning" },
  APPROVED: { label: "Approved · Awaiting Receipt", variant: "info" },
  REJECTED: { label: "Rejected", variant: "danger" },
  RECEIPT_CONFIRMED: { label: "Receipt Confirmed", variant: "gold" },
  COMPLETED: { label: "Completed", variant: "success" },
};

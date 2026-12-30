import type {
  ChipDenomination,
  ChipTransactionStatus,
  StatusVariant,
} from "@/types";
import type { ChipTone } from "@/features/tokens/ChipTokenVisual";

export const CHIP_DENOMINATIONS: ChipDenomination[] = [
  50,
  100,
  500,
  1000,
  5000,
  25000,
];

export const CHIP_DENOMINATION_META: Record<
  ChipDenomination,
  {
    label: string;
    shortFace: string;
    colorName: string;
    tone: ChipTone;
    isBigCoin?: boolean;
    badgeClass: string;
    ringClass: string;
  }
> = {
  50: {
    label: "₹50",
    shortFace: "50",
    colorName: "Black",
    tone: "black",
    badgeClass: "bg-zinc-900 text-white border-zinc-700",
    ringClass: "border-zinc-900",
  },
  100: {
    label: "₹100",
    shortFace: "100",
    colorName: "White",
    tone: "white",
    badgeClass: "bg-white text-slate-900 border-slate-400",
    ringClass: "border-slate-400",
  },
  500: {
    label: "₹500",
    shortFace: "500",
    colorName: "Blue",
    tone: "blue",
    badgeClass: "bg-blue-700 text-white border-blue-800",
    ringClass: "border-blue-600",
  },
  1000: {
    label: "₹1,000",
    shortFace: "1K",
    colorName: "Green",
    tone: "green",
    badgeClass: "bg-emerald-700 text-white border-emerald-800",
    ringClass: "border-emerald-600",
  },
  5000: {
    label: "₹5,000",
    shortFace: "5K",
    colorName: "Pink",
    tone: "pink",
    badgeClass: "bg-pink-600 text-white border-pink-700",
    ringClass: "border-pink-500",
  },
  25000: {
    label: "₹25,000",
    shortFace: "25K",
    colorName: "Purple",
    tone: "purple",
    isBigCoin: true,
    badgeClass: "bg-purple-700 text-white border-amber-400",
    ringClass: "border-purple-600",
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

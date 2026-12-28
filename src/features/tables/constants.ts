import type {
  ClubTableStatus,
  SeatStatus,
  SeatingHistoryEntry,
  StatusVariant,
} from "@/types";

export const SEAT_STATUS_META: Record<
  SeatStatus,
  { label: string; variant: StatusVariant; nodeClasses: string }
> = {
  AVAILABLE: {
    label: "Available",
    variant: "success",
    nodeClasses:
      "border-[#F0B8C2] bg-[#FEF2F2] text-[#111827] hover:border-[#C9687A]",
  },
  RESERVED: {
    label: "Reserved",
    variant: "info",
    nodeClasses:
      "border-[#F0B8C2] bg-[#FEF2F2] text-[#111827] hover:border-[#C9687A]",
  },
  OCCUPIED: {
    label: "Occupied",
    variant: "navy" as unknown as StatusVariant,
    nodeClasses:
      "border-[#A84D5F] bg-[#A84D5F] text-white hover:border-[#F0B8C2]",
  },
  SETTLEMENT_PENDING: {
    label: "Settlement Pending",
    variant: "warning",
    nodeClasses:
      "border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F] hover:border-[#C9687A]",
  },
};

export function getSeatBadgeVariant(status: SeatStatus): StatusVariant {
  switch (status) {
    case "AVAILABLE":
      return "success";
    case "RESERVED":
      return "info";
    case "OCCUPIED":
      return "gold";
    case "SETTLEMENT_PENDING":
      return "warning";
  }
}

export const TABLE_STATUS_META: Record<
  ClubTableStatus,
  { label: string; variant: StatusVariant }
> = {
  Active: { label: "Active", variant: "success" },
  Filling: { label: "Filling", variant: "gold" },
  Open: { label: "Open", variant: "info" },
  Full: { label: "Full", variant: "danger" },
  Paused: { label: "Paused", variant: "neutral" },
};

export const SEATING_ACTION_META: Record<
  SeatingHistoryEntry["action"],
  { label: string; variant: StatusVariant }
> = {
  SEATED: { label: "Seated", variant: "success" },
  RESERVED: { label: "Reserved", variant: "info" },
  SETTLEMENT_INITIATED: { label: "Settlement Initiated", variant: "warning" },
  UNSEATED_VIA_SETTLEMENT: { label: "Unseated (Settled)", variant: "neutral" },
};

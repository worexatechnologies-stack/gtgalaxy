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
      "border-[#D9A0A8] bg-[#FDF2F3] text-[#49363A] hover:border-[#B76E79]",
  },
  RESERVED: {
    label: "Reserved",
    variant: "info",
    nodeClasses:
      "border-[#D9A0A8] bg-[#FDF2F3] text-[#49363A] hover:border-[#B76E79]",
  },
  OCCUPIED: {
    label: "Occupied",
    variant: "navy" as unknown as StatusVariant,
    nodeClasses:
      "border-[#92505B] bg-[#92505B] text-white hover:border-[#D9A0A8]",
  },
  SETTLEMENT_PENDING: {
    label: "Settlement Pending",
    variant: "warning",
    nodeClasses:
      "border-[#D9A0A8] bg-[#F5EBDD] text-[#92505B] hover:border-[#B76E79]",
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

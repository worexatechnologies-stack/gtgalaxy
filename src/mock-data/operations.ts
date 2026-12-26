import type {
  ClubEntryRecord,
  PokerTableSeatMap,
  SeatingHistoryEntry,
  TableChipRequest,
} from "@/types";

export const INITIAL_CLUB_ENTRIES: ClubEntryRecord[] = [];

export const INITIAL_TABLES_SEAT_MAP: PokerTableSeatMap[] = [];

export const INITIAL_SEATING_HISTORY: SeatingHistoryEntry[] = [];

export const INITIAL_CHIP_REQUESTS: TableChipRequest[] = [];

export const PREFERRED_GAME_OPTIONS = [
  { value: "VIP Zone", label: "VIP Zone" },
  { value: "Normal Zone", label: "Normal Zone" },
  { value: "Any Available Table", label: "Any Available Table" },
];

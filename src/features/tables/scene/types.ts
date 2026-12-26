export type ChairStatus =
  | "AVAILABLE"
  | "BOOKED"
  | "RESERVED"
  | "UNAVAILABLE";

export type ChairVisualState =
  | "AVAILABLE"
  | "HOVERED"
  | "SELECTED"
  | "MINE"
  | "BOOKED"
  | "RESERVED"
  | "HELD_BY_ME"
  | "UNAVAILABLE"
  | "LOCKED";

export type FloorChair = {
  id: string;
  chairNumber: number;
  label: string;
  status: ChairStatus;
  price?: number;
  holdExpiresAt?: string | null;
  heldByMe?: boolean;
  bookedByMe?: boolean;
  bookedByUserId?: string | null;
  bookedByName?: string | null;
  bookedByPhotoUrl?: string | null;
  bookedByPhone?: string | null;
};

export type FloorTable = {
  id: string;
  number: string;
  name: string;
  zone: "VIP" | "NORMAL";
  game: string;
  stakes: string;
  seats: number;
  active: boolean;
  seatPrice?: number;
  chairs: FloorChair[];
};

export type HoveredChairInfo = {
  chairId: string;
  label: string;
  chairNumber: number;
  tableId: string;
  tableName: string;
  zone: "VIP" | "NORMAL";
  price: number;
  status: ChairVisualState;
  holdExpiresAt: string | null;
  bookedByUserId: string | null;
  bookedByName: string | null;
  bookedByPhotoUrl: string | null;
  bookedByPhone: string | null;
  screenX: number;
  screenY: number;
  tooltipLeft: number;
  tooltipTop: number;
};

export type MemberProfileModalData = {
  userId: string;
  name: string;
  photoUrl: string | null;
  phone: string | null;
  chairLabel: string;
  tableName: string;
};

export const CHAIR_STATUS_LABELS: Record<ChairVisualState, string> = {
  AVAILABLE: "Available",
  HOVERED: "Available",
  SELECTED: "Selected",
  MINE: "Your Seat",
  BOOKED: "Booked",
  RESERVED: "Held",
  HELD_BY_ME: "Held by You",
  UNAVAILABLE: "Unavailable",
  LOCKED: "Unavailable",
};

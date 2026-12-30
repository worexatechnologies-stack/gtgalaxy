export interface MenuItem {
  id: string;
  name: string;
  description: string;
  category: "FOOD" | "DRINK";
  price: number;
  image_url?: string | null;
  is_available: boolean;
  currently_available?: boolean;
  created_at: string;
  updated_at?: string;
}

export interface OrderItem {
  id: string;
  order_id?: string;
  menu_item_id: string;
  item_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export type OrderZone = "VIP" | "NORMAL" | "LOUNGE";

export interface OrderRow {
  id: string;
  ticket_number?: number;
  user_id: string;
  customer_name: string;
  customer_phone: string;
  customer_photo_url?: string | null;
  table_label: string;
  zone?: OrderZone;
  seat_label: string | null;
  note: string | null;
  total: number;
  status: "NEW" | "PREPARING" | "SERVED" | "COMPLETED";
  created_at: string;
  preparing_at?: string | null;
  served_at?: string | null;
  completed_at?: string | null;
}

export type MemberOrder = OrderRow & { items: OrderItem[] };

export interface KitchenOrderCounts {
  active: number;
  newCount: number;
  preparingCount: number;
  servedCount: number;
  completedCount: number;
  completedTodayCount: number;
  activeValue: number;
}

export interface KitchenPrepSummaryItem {
  itemName: string;
  category: "FOOD" | "DRINK";
  quantity: number;
  orderCount: number;
}

export interface KitchenOrdersResponse {
  orders: MemberOrder[];
  menuItems: MenuItem[];
  menuVersion?: string;
  menuUpdatedAt?: string | null;
  menuAvailableCount?: number;
  total: number;
  page: number;
  limit: number;
  counts: KitchenOrderCounts;
  prepSummary: KitchenPrepSummaryItem[];
}

export function formatClubCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatTicketNumber(order: Pick<OrderRow, "id" | "ticket_number">) {
  if (typeof order.ticket_number === "number" && Number.isFinite(order.ticket_number)) {
    return `#${order.ticket_number}`;
  }
  return `#${order.id.slice(0, 4).toUpperCase()}`;
}

export function parseTableParts(tableLabel: string): {
  code: string;
  name: string;
} {
  const clean = tableLabel.trim();
  if (/^VIP Table \d+$/i.test(clean) || /^Table \d+$/i.test(clean)) {
    return { code: clean, name: "" };
  }
  const parts = clean
    .split("·")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 3 && /^(VIP|NORMAL)$/i.test(parts[0])) {
    return { code: parts[2].split(" (")[0] || parts[1], name: parts[1] };
  }
  if (parts.length >= 2) {
    return { code: parts[1].split(" (")[0] || parts[0], name: "" };
  }
  return { code: clean || "Lounge", name: "" };
}

export const ORDER_STATUS_LABELS: Record<OrderRow["status"], string> = {
  NEW: "New",
  PREPARING: "Preparing",
  SERVED: "Served",
  COMPLETED: "Completed",
};

export const ORDER_STATUS_VARIANTS: Record<
  OrderRow["status"],
  "danger" | "warning" | "success" | "neutral"
> = {
  NEW: "danger",
  PREPARING: "warning",
  SERVED: "success",
  COMPLETED: "neutral",
};

export function nextOrderStatus(
  status: OrderRow["status"]
): "PREPARING" | "SERVED" | "COMPLETED" | null {
  if (status === "NEW") return "PREPARING";
  if (status === "PREPARING") return "SERVED";
  if (status === "SERVED") return "COMPLETED";
  return null;
}

export function nextOrderActionLabel(status: OrderRow["status"]): string | null {
  if (status === "NEW") return "Start";
  if (status === "PREPARING") return "Serve";
  if (status === "SERVED") return "Done";
  return null;
}

export function nextOrderFullActionLabel(status: OrderRow["status"]): string | null {
  if (status === "NEW") return "Start Preparing";
  if (status === "PREPARING") return "Mark Served";
  if (status === "SERVED") return "Complete Order";
  return null;
}

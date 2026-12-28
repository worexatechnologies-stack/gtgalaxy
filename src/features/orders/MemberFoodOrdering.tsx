"use client";

import * as React from "react";
import {
  Minus,
  Plus,
  QrCode,
  RefreshCw,
  ScanLine,
  ShoppingBag,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  LoadingState,
  StatusBadge,
} from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import type { ClubTableSummary } from "@/features/tables/MemberTableRequest";
import { FoodThumbnail } from "./FoodThumbnail";
import { MenuQrCodeModal } from "./MenuQrCodeModal";
import { MenuQrScannerModal } from "./MenuQrScannerModal";
import {
  MenuItem,
  MemberOrder,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_VARIANTS,
} from "./types";

type CategoryFilter = "ALL" | "FOOD" | "DRINK";

async function fetchMemberOrderingData() {
  const response = await fetch("/api/member/orders", { cache: "no-store" });
  const data = (await response.json()) as {
    menu?: MenuItem[];
    orders?: MemberOrder[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || "Could not load menu and orders.");
  }
  return { menu: data.menu ?? [], orders: data.orders ?? [] };
}

interface MemberFoodOrderingProps {
  clubTables?: ClubTableSummary[];
  bookedTableLabel?: string;
  bookedSeatsLabel?: string;
}

export function MemberFoodOrdering({
  clubTables = [],
  bookedTableLabel = "",
  bookedSeatsLabel = "",
}: MemberFoodOrderingProps) {
  const [menu, setMenu] = React.useState<MenuItem[]>([]);
  const [orders, setOrders] = React.useState<MemberOrder[]>([]);
  const [cart, setCart] = React.useState<Record<string, number>>({});
  const [category, setCategory] = React.useState<CategoryFilter>("ALL");
  const [customTableLabel, setCustomTableLabel] = React.useState<string | null>(
    null
  );
  const tableLabel =
    bookedTableLabel || customTableLabel || "Lounge / Bar";
  const [note, setNote] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(true);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [loadError, setLoadError] = React.useState("");
  const [qrModalOpen, setQrModalOpen] = React.useState(false);
  const [scannerOpen, setScannerOpen] = React.useState(false);

  const loadData = React.useCallback(async () => {
    const data = await fetchMemberOrderingData();
    setLoadError("");
    setMenu(data.menu);
    setOrders(data.orders);
  }, []);
  useRealtimeRefresh(["orders.updated", "menu.updated"], loadData);

  React.useEffect(() => {
    let active = true;
    void fetchMemberOrderingData()
      .then((data) => {
        if (!active) return;
        setMenu(data.menu);
        setOrders(data.orders);
      })
      .catch((error: unknown) => {
        console.error("Could not load member menu and orders.", error);
        if (active) setLoadError("Menu and order history could not be loaded.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const filteredMenu = React.useMemo(() => {
    if (category === "ALL") return menu;
    return menu.filter((item) => item.category === category);
  }, [category, menu]);

  const cartItems = menu
    .filter((item) => (cart[item.id] ?? 0) > 0)
    .map((item) => ({ item, quantity: cart[item.id] }));
  const cartCount = cartItems.reduce((sum, entry) => sum + entry.quantity, 0);

  const quickTables = React.useMemo(() => {
    const list = clubTables.map((t) => t.name);
    if (bookedTableLabel && !list.includes(bookedTableLabel)) {
      list.unshift(bookedTableLabel);
    }
    list.push("Lounge / Bar");
    return list;
  }, [bookedTableLabel, clubTables]);

  const changeQuantity = (itemId: string, change: number) => {
    setCart((current) => {
      const quantity = Math.min(20, Math.max(0, (current[itemId] ?? 0) + change));
      const next = { ...current };
      if (quantity === 0) delete next[itemId];
      else next[itemId] = quantity;
      return next;
    });
  };

  const refreshOrders = async () => {
    setIsRefreshing(true);
    try {
      await loadData();
    } catch (error) {
      console.error("Could not refresh member orders.", error);
      toast.error("Your order history could not be refreshed.");
    } finally {
      setIsRefreshing(false);
    }
  };

  const submitOrder = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!tableLabel.trim()) {
      toast.error("Select or enter your table or Lounge.");
      return;
    }
    if (cartItems.length === 0) {
      toast.error("Add at least one item to your order.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/member/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tableLabel: tableLabel.trim(),
          seatLabel: (bookedSeatsLabel || "").trim(),
          note: note.trim(),
          items: cartItems.map(({ item, quantity }) => ({
            menuItemId: item.id,
            quantity,
          })),
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not place order.");

      setCart({});
      setNote("");
      toast.success("Order sent to the club kitchen & bar.");
      try {
        await loadData();
      } catch (refreshError) {
        console.error(
          "Order was placed but its history could not refresh.",
          refreshError
        );
        toast.error("Order sent. Refresh your order history to see its status.");
      }
    } catch (error) {
      console.error("Could not place member order.", error);
      toast.error(
        "Your order could not be placed. Refresh and try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <LoadingState
        title="Loading Club Menu"
        description="Checking available food, drinks, and your recent orders..."
      />
    );
  }

  return (
    <section
      id="food-orders"
      aria-label="Food, drink, and member orders"
      className={`space-y-4 ${cartItems.length > 0 ? "pb-20 lg:pb-0" : ""}`}
    >
      {loadError && (
        <p
          role="alert"
          className="rounded-xl border border-[#F0B8C2] bg-[#FEF2F2] px-4 py-3 text-sm text-[#A84D5F]"
        >
          {loadError}
        </p>
      )}

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-12">
        {/* Menu & Checkout */}
        <Card className="min-w-0 border-[#E5E7EB] bg-white shadow-[0_6px_22px_-10px_rgba(15,23,42,0.12)] lg:col-span-8">
          <CardHeader className="border-[#E5E7EB] py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base text-[#111827]">
                  Club Menu &amp; Table Delivery
                </CardTitle>
                <CardDescription className="mt-0.5 text-xs text-[#4B5563]">
                  Complimentary food &amp; drinks delivered fresh to your table or lounge seat.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<QrCode className="h-3.5 w-3.5" />}
                  onClick={() => setQrModalOpen(true)}
                >
                  Menu QR
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<ScanLine className="h-3.5 w-3.5" />}
                  onClick={() => setScannerOpen(true)}
                >
                  Scan QR
                </Button>
                <div className="inline-flex rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-1">
                {(
                  [
                    { id: "ALL", label: "All" },
                    { id: "FOOD", label: "Food" },
                    { id: "DRINK", label: "Drinks" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCategory(tab.id)}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                      category === tab.id
                        ? "bg-[#C9687A] text-white shadow-2xs"
                        : "text-[#4B5563] hover:text-[#111827]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
                </div>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4 p-3 sm:p-5">
            {filteredMenu.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#F6D8DD] bg-[#F8FAFC] px-4 py-10 text-center">
                <ShoppingBag className="mx-auto h-6 w-6 text-[#C9687A]" />
                <h3 className="mt-3 text-sm font-semibold text-[#111827]">
                  Menu is being updated
                </h3>
                <p className="mt-1 text-xs text-[#4B5563]">
                  Available food and drink items will appear here.
                </p>
              </div>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {filteredMenu.map((item) => {
                  const qty = cart[item.id] ?? 0;
                  return (
                    <article
                      key={item.id}
                      className={`flex min-w-0 items-center justify-between gap-3 rounded-xl border p-3 transition ${
                        qty > 0
                          ? "border-[#C9687A] bg-[#FDF2F4]/55"
                          : "border-[#E5E7EB] bg-white hover:border-[#F0B8C2]"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <FoodThumbnail
                          src={item.image_url}
                          name={item.name}
                          category={item.category}
                          size="lg"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#111827]">
                            {item.name}
                          </p>
                          {item.description && (
                            <p className="mt-0.5 line-clamp-2 text-xs text-[#4B5563]">
                              {item.description}
                            </p>
                          )}
                          <span className="mt-1.5 inline-flex items-center rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-2 py-0.5 text-[10px] font-semibold text-[#A84D5F]">
                            Free · Complimentary
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Remove one ${item.name}`}
                          disabled={!qty}
                          onClick={() => changeQuantity(item.id, -1)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] text-[#111827] transition hover:bg-[#FDF2F4] disabled:opacity-40 cursor-pointer"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-5 text-center text-sm font-bold text-[#111827] tabular-nums">
                          {qty}
                        </span>
                        <button
                          type="button"
                          aria-label={`Add one ${item.name}`}
                          disabled={qty >= 20}
                          onClick={() => changeQuantity(item.id, 1)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#C9687A] text-white transition hover:bg-[#A84D5F] disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <form
              id="member-food-order-form"
              onSubmit={submitOrder}
              className="space-y-3.5 border-t border-[#E5E7EB] pt-4"
            >
              {bookedTableLabel ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F6D8DD] bg-[#F8FAFC] px-3.5 py-2.5 text-xs">
                  <div>
                    <span className="text-[#4B5563]">Delivering to your booked table:</span>{" "}
                    <strong className="font-semibold text-[#111827]">
                      {bookedTableLabel}
                    </strong>
                    {bookedSeatsLabel && (
                      <span className="ml-2 rounded bg-[#C9687A] px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                        {bookedSeatsLabel}
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                quickTables.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-[#111827]">
                      Deliver to
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {quickTables.map((option) => (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setCustomTableLabel(option)}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                            tableLabel === option
                              ? "border-[#C9687A] bg-[#C9687A] text-white"
                              : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563] hover:bg-[#FDF2F4] hover:text-[#111827]"
                          }`}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              )}

              <label className="block space-y-1.5 text-xs font-medium text-[#111827]">
                Order note (optional)
                <input
                  maxLength={500}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="No ice, extra spicy, etc."
                  className="w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 text-sm text-[#111827] placeholder:text-[#6B7280] outline-none focus:border-[#C9687A] focus:bg-[#FFFFFF] focus:ring-2 focus:ring-[#C9687A]/15"
                />
              </label>

              <div className="flex flex-col items-stretch justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5 sm:flex-row sm:items-center">
                <div>
                  <p className="text-xs text-[#4B5563]">
                    {cartCount} {cartCount === 1 ? "item" : "items"} selected
                  </p>
                  <p className="text-sm font-semibold text-[#A84D5F]">
                    Complimentary · Free
                  </p>
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  isLoading={isSubmitting}
                  disabled={menu.length === 0 || cartItems.length === 0}
                  leftIcon={<ShoppingBag className="h-4 w-4" />}
                >
                  {isSubmitting ? "Sending..." : "Place Order"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* My Orders */}
        <Card className="min-w-0 border-[#E5E7EB] bg-white shadow-[0_6px_22px_-10px_rgba(15,23,42,0.12)] lg:col-span-4 lg:sticky lg:top-20">
          <CardHeader className="border-[#E5E7EB] py-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base text-[#111827]">My Orders</CardTitle>
                <CardDescription className="mt-0.5 text-xs text-[#4B5563]">
                  Live kitchen status
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={isRefreshing}
                isLoading={isRefreshing}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={() => void refreshOrders()}
              >
                Refresh
              </Button>
            </div>
          </CardHeader>

          <CardContent className="p-3 sm:p-4">
            {orders.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] px-3 py-6 text-center text-xs text-[#4B5563]">
                Your orders and their live status will appear here.
              </p>
            ) : (
              <div className="space-y-2.5">
                {orders.map((order) => (
                  <article
                    key={order.id}
                    className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-[#111827]">
                          {order.table_label}
                          {order.seat_label ? ` · ${order.seat_label}` : ""}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#4B5563]">
                          {new Date(order.created_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>
                      <StatusBadge
                        label={ORDER_STATUS_LABELS[order.status]}
                        variant={ORDER_STATUS_VARIANTS[order.status]}
                      />
                    </div>
                    <ul className="mt-2.5 space-y-1 border-t border-[#E5E7EB] pt-2">
                      {order.items.map((item) => (
                        <li
                          key={item.id}
                          className="flex items-center gap-2 text-xs text-[#111827]"
                        >
                          <span className="rounded bg-[#FDF2F4] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#A84D5F]">
                            {item.quantity}×
                          </span>
                          <span className="truncate">{item.item_name}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-2 flex items-center justify-between border-t border-[#E5E7EB] pt-2 text-[11px]">
                      <span className="text-[#4B5563]">Service</span>
                      <span className="font-semibold text-[#A84D5F]">
                        Complimentary
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Mobile Sticky Order Bar (sits cleanly above mobile bottom nav) */}
      {cartItems.length > 0 && (
        <div className="fixed inset-x-0 bottom-[56px] z-30 border-t border-[#F6D8DD] bg-white/95 px-3 py-2.5 shadow-[0_-8px_24px_-8px_rgba(15,23,42,0.16)] backdrop-blur-md md:bottom-0 lg:hidden">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[#111827]">
                {cartCount} {cartCount === 1 ? "item" : "items"} ·{" "}
                <span className="text-[#A84D5F]">Free</span>
              </p>
              <p className="truncate text-[11px] text-[#4B5563]">
                To: {tableLabel}
              </p>
            </div>
            <Button
              type="submit"
              form="member-food-order-form"
              variant="primary"
              size="sm"
              isLoading={isSubmitting}
              leftIcon={<ShoppingBag className="h-3.5 w-3.5" />}
            >
              {isSubmitting ? "Sending..." : "Place Order"}
            </Button>
          </div>
        </div>
      )}

      <MenuQrCodeModal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        defaultTableLabel={bookedTableLabel}
        defaultSeatLabel={bookedSeatsLabel}
      />

      <MenuQrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
      />
    </section>
  );
}

"use client";

import * as React from "react";
import {
  Minus,
  Plus,
  RefreshCw,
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
          className="rounded-xl border border-[#D9A0A8] bg-[#FDF2F3] px-4 py-3 text-sm text-[#92505B]"
        >
          {loadError}
        </p>
      )}

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-12">
        {/* Menu & Checkout */}
        <Card className="min-w-0 border-[#E8D5CF] bg-[#FFFCF8] shadow-[0_6px_22px_-10px_rgba(146,80,91,0.12)] lg:col-span-8">
          <CardHeader className="border-[#E8D5CF] py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base text-[#49363A]">
                  Club Menu &amp; Table Delivery
                </CardTitle>
                <CardDescription className="mt-0.5 text-xs text-[#806C6D]">
                  Complimentary food &amp; drinks delivered fresh to your table or lounge seat.
                </CardDescription>
              </div>
              <div className="inline-flex rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-1">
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
                        ? "bg-[#B76E79] text-white shadow-2xs"
                        : "text-[#806C6D] hover:text-[#49363A]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4 p-3 sm:p-5">
            {filteredMenu.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#E8C6BE] bg-[#FFF8F0] px-4 py-10 text-center">
                <ShoppingBag className="mx-auto h-6 w-6 text-[#B76E79]" />
                <h3 className="mt-3 text-sm font-semibold text-[#49363A]">
                  Menu is being updated
                </h3>
                <p className="mt-1 text-xs text-[#806C6D]">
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
                          ? "border-[#B76E79] bg-[#F5EBDD]/55"
                          : "border-[#E8D5CF] bg-[#FFFCF8] hover:border-[#D9A0A8]"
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
                          <p className="truncate text-sm font-semibold text-[#49363A]">
                            {item.name}
                          </p>
                          {item.description && (
                            <p className="mt-0.5 line-clamp-2 text-xs text-[#806C6D]">
                              {item.description}
                            </p>
                          )}
                          <span className="mt-1.5 inline-flex items-center rounded-full border border-[#D9A0A8] bg-[#F5EBDD] px-2 py-0.5 text-[10px] font-semibold text-[#92505B]">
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
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] text-[#49363A] transition hover:bg-[#F5EBDD] disabled:opacity-40 cursor-pointer"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-5 text-center text-sm font-bold text-[#49363A] tabular-nums">
                          {qty}
                        </span>
                        <button
                          type="button"
                          aria-label={`Add one ${item.name}`}
                          disabled={qty >= 20}
                          onClick={() => changeQuantity(item.id, 1)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#B76E79] text-white transition hover:bg-[#92505B] disabled:opacity-40 cursor-pointer"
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
              className="space-y-3.5 border-t border-[#E8D5CF] pt-4"
            >
              {bookedTableLabel ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E8C6BE] bg-[#FFF8F0] px-3.5 py-2.5 text-xs">
                  <div>
                    <span className="text-[#806C6D]">Delivering to your booked table:</span>{" "}
                    <strong className="font-semibold text-[#49363A]">
                      {bookedTableLabel}
                    </strong>
                    {bookedSeatsLabel && (
                      <span className="ml-2 rounded bg-[#B76E79] px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                        {bookedSeatsLabel}
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                quickTables.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-[#49363A]">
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
                              ? "border-[#B76E79] bg-[#B76E79] text-white"
                              : "border-[#E8D5CF] bg-[#FFF8F0] text-[#806C6D] hover:bg-[#F5EBDD] hover:text-[#49363A]"
                          }`}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              )}

              <label className="block space-y-1.5 text-xs font-medium text-[#49363A]">
                Order note (optional)
                <input
                  maxLength={500}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="No ice, extra spicy, etc."
                  className="w-full rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] px-3 py-2 text-sm text-[#49363A] placeholder:text-[#A18B8C] outline-none focus:border-[#B76E79] focus:bg-[#FFFFFF] focus:ring-2 focus:ring-[#B76E79]/15"
                />
              </label>

              <div className="flex flex-col items-stretch justify-between gap-3 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-3.5 sm:flex-row sm:items-center">
                <div>
                  <p className="text-xs text-[#806C6D]">
                    {cartCount} {cartCount === 1 ? "item" : "items"} selected
                  </p>
                  <p className="text-sm font-semibold text-[#92505B]">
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
        <Card className="min-w-0 border-[#E8D5CF] bg-[#FFFCF8] shadow-[0_6px_22px_-10px_rgba(146,80,91,0.12)] lg:col-span-4 lg:sticky lg:top-20">
          <CardHeader className="border-[#E8D5CF] py-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base text-[#49363A]">My Orders</CardTitle>
                <CardDescription className="mt-0.5 text-xs text-[#806C6D]">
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
              <p className="rounded-xl border border-dashed border-[#E8D5CF] bg-[#FFF8F0] px-3 py-6 text-center text-xs text-[#806C6D]">
                Your orders and their live status will appear here.
              </p>
            ) : (
              <div className="space-y-2.5">
                {orders.map((order) => (
                  <article
                    key={order.id}
                    className="rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-[#49363A]">
                          {order.table_label}
                          {order.seat_label ? ` · ${order.seat_label}` : ""}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#806C6D]">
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
                    <ul className="mt-2.5 space-y-1 border-t border-[#E8D5CF] pt-2">
                      {order.items.map((item) => (
                        <li
                          key={item.id}
                          className="flex items-center gap-2 text-xs text-[#49363A]"
                        >
                          <span className="rounded bg-[#F5EBDD] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#92505B]">
                            {item.quantity}×
                          </span>
                          <span className="truncate">{item.item_name}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-2 flex items-center justify-between border-t border-[#E8D5CF] pt-2 text-[11px]">
                      <span className="text-[#806C6D]">Service</span>
                      <span className="font-semibold text-[#92505B]">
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
        <div className="fixed inset-x-0 bottom-[56px] z-30 border-t border-[#E8C6BE] bg-[#FFFCF8]/95 px-3 py-2.5 shadow-[0_-8px_24px_-8px_rgba(146,80,91,0.16)] backdrop-blur-md md:bottom-0 lg:hidden">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[#49363A]">
                {cartCount} {cartCount === 1 ? "item" : "items"} ·{" "}
                <span className="text-[#92505B]">Free</span>
              </p>
              <p className="truncate text-[11px] text-[#806C6D]">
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
    </section>
  );
}

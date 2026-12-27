"use client";

import * as React from "react";
import {
  CheckCircle2,
  Coffee,
  PackageCheck,
  Plus,
  RefreshCw,
  Utensils,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  LoadingState,
  StatusBadge,
  SummaryCard,
  ViewProfilePhotoButton,
} from "@/components/ui";
import { useAuthStore } from "@/store";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { FoodThumbnail } from "./FoodThumbnail";
import {
  MenuItem,
  MemberOrder,
  nextOrderActionLabel,
  nextOrderStatus,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_VARIANTS,
} from "./types";

type MenuItemRow = MenuItem;
type MenuCategory = MenuItem["category"];

async function fetchStaffOrderData(isSuperAdmin: boolean) {
    void isSuperAdmin;
    const response = await fetch("/api/orders", { cache: "no-store" });
    const data = await response.json() as { orders?: MemberOrder[]; menuItems?: MenuItemRow[]; error?: string };
    if (!response.ok) throw new Error(data.error || "Could not load club orders.");
    return { orders: data.orders ?? [], menuItems: data.menuItems ?? [] };
}

export function StaffOrderManagement() {
  const user = useAuthStore((state) => state.user);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [orders, setOrders] = React.useState<MemberOrder[]>([]);
  const [menuItems, setMenuItems] = React.useState<MenuItemRow[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [isSavingMenuItem, setIsSavingMenuItem] = React.useState(false);
  const [updatingOrderId, setUpdatingOrderId] = React.useState<string | null>(
    null
  );
  const [menuName, setMenuName] = React.useState("");
  const [menuDescription, setMenuDescription] = React.useState("");
  const [menuCategory, setMenuCategory] =
    React.useState<MenuCategory>("FOOD");
  const [menuPhoto, setMenuPhoto] = React.useState<File | null>(null);

  const loadData = React.useCallback(async () => {
    const data = await fetchStaffOrderData(user?.role === "SUPER_ADMIN");
    setOrders(data.orders);
    setMenuItems(data.menuItems);
  }, [user?.role]);
  useRealtimeRefresh(["orders.updated", "menu.updated"], loadData);

  React.useEffect(() => {
    if (!hasHydrated || !user) return;
    let active = true;
    void fetchStaffOrderData(user.role === "SUPER_ADMIN")
      .then((data) => {
        if (!active) return;
        setOrders(data.orders);
        setMenuItems(data.menuItems);
      })
      .catch((error: unknown) => {
        console.error("Could not load club orders.", error);
        if (active) toast.error("Club orders could not be loaded.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hasHydrated, user]);

  const refresh = async () => {
    setIsRefreshing(true);
    try {
      await loadData();
      toast.success("Orders refreshed.");
    } catch (error) {
      console.error("Could not refresh club orders.", error);
      toast.error("Orders could not be refreshed.");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleCreateMenuItem = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    if (!menuName.trim()) {
      toast.error("Enter a menu item name.");
      return;
    }

    setIsSavingMenuItem(true);
    try {
      const formData = new FormData();
      formData.set("name", menuName.trim());
      formData.set("description", menuDescription.trim());
      formData.set("category", menuCategory);
      if (menuPhoto) formData.set("photo", menuPhoto);
      const response = await fetch("/api/menu-items", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json()) as {
        item?: MenuItemRow;
        error?: string;
      };
      if (!response.ok || !data.item) {
        throw new Error(data.error || "Could not add menu item.");
      }
      setMenuItems((current) => [data.item!, ...current]);
      setMenuName("");
      setMenuDescription("");
      setMenuPhoto(null);
      toast.success("Free menu item added.");
    } catch (error) {
      console.error("Could not add menu item.", error);
      toast.error("Menu item could not be saved.");
    } finally {
      setIsSavingMenuItem(false);
    }
  };

  const toggleMenuItem = async (item: MenuItemRow) => {
    try {
      const response = await fetch(`/api/menu-items/${item.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ isAvailable: !item.is_available }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not update menu availability.");
      setMenuItems((current) =>
        current.map((entry) =>
          entry.id === item.id
            ? { ...entry, is_available: !entry.is_available }
            : entry
        )
      );
    } catch (error) {
      console.error("Could not update menu item availability.", error);
      toast.error("Menu item availability could not be updated.");
    }
  };

  const advanceOrder = async (order: MemberOrder) => {
    const status = nextOrderStatus(order.status);
    if (!status) return;
    setUpdatingOrderId(order.id);
    try {
      const response = await fetch(`/api/orders/${order.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not update order.");
      toast.success(`Order moved to ${ORDER_STATUS_LABELS[status].toLowerCase()}.`);
      try {
        await loadData();
      } catch (refreshError) {
        console.error("Order status changed but the queue could not refresh.", refreshError);
        toast.error("Status updated. Refresh the queue to see the latest order.");
      }
    } catch (error) {
      console.error("Could not update order status.", error);
      toast.error("Order status could not be updated.");
    } finally {
      setUpdatingOrderId(null);
    }
  };

  if (!hasHydrated || !user || isLoading) {
    return (
      <LoadingState
        title="Loading Club Orders"
        description="Checking the secure staff order queue..."
      />
    );
  }

  const newCount = orders.filter((order) => order.status === "NEW").length;
  const preparingCount = orders.filter(
    (order) => order.status === "PREPARING"
  ).length;
  const servedCount = orders.filter((order) => order.status === "SERVED").length;

  return (
    <div className="space-y-6">
      <section
        aria-label="Order queue summary"
        className="grid gap-4 sm:grid-cols-3"
      >
        <SummaryCard
          title="New Orders"
          value={newCount}
          subtitle="Waiting to be prepared"
          icon={<PackageCheck className="h-4 w-4" />}
          accent="gold"
        />
        <SummaryCard
          title="Preparing"
          value={preparingCount}
          subtitle="Currently being prepared"
          icon={<Utensils className="h-4 w-4" />}
        />
        <SummaryCard
          title="Ready / Served"
          value={servedCount}
          subtitle="Waiting to be completed"
          icon={<CheckCircle2 className="h-4 w-4" />}
          accent="gold"
        />
      </section>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Member Food &amp; Drink Orders</CardTitle>
              <p className="mt-1 text-sm text-[#806C6D]">
                Orders are delivered to the member&apos;s table or seat.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              isLoading={isRefreshing}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void refresh()}
            >
              Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {orders.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D9A0A8] bg-[#FDF2F3] px-4 py-10 text-center">
              <p className="text-sm font-semibold text-[#49363A]">
                No member orders yet
              </p>
              <p className="mt-1 text-xs text-[#806C6D]">
                New orders will appear here after members submit them.
              </p>
            </div>
          ) : (
            orders.map((order) => {
              const actionLabel = nextOrderActionLabel(order.status);
              return (
                <article
                  key={order.id}
                  className="rounded-xl border border-[#E8C6BE] bg-white p-4 sm:p-5"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <ViewProfilePhotoButton
                        src={order.customer_photo_url}
                        name={order.customer_name}
                        size="md"
                        rounded="xl"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-[#49363A]">
                            {order.customer_name}
                          </h3>
                          <StatusBadge
                            label={ORDER_STATUS_LABELS[order.status]}
                            variant={ORDER_STATUS_VARIANTS[order.status]}
                          />
                        </div>
                        <p className="mt-1 text-xs text-[#806C6D]">
                          {order.customer_phone} · {order.table_label}
                          {order.seat_label ? ` · ${order.seat_label}` : ""}
                        </p>
                        <p className="mt-1 text-[11px] text-[#A18B8C]">
                          {new Date(order.created_at).toLocaleString()}
                        </p>
                        {order.note && (
                          <p className="mt-2 rounded-lg border border-[#E8C6BE] bg-[#F5EBDD] px-3 py-2 text-xs text-[#92505B]">
                            Note: {order.note}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="min-w-0 lg:w-80">
                      <ul className="space-y-1">
                        {order.items.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-center gap-2 text-xs text-[#806C6D]"
                          >
                            <span className="rounded bg-[#F5EBDD] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#92505B]">
                              {item.quantity}×
                            </span>
                            <span className="truncate">{item.item_name}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 border-t border-[#F5EBDD] pt-2 text-xs font-semibold text-[#92505B]">
                        Complimentary (Free)
                      </p>
                    </div>
                    {actionLabel && (
                      <Button
                        size="sm"
                        isLoading={updatingOrderId === order.id}
                        disabled={Boolean(updatingOrderId)}
                        onClick={() => void advanceOrder(order)}
                      >
                        {actionLabel}
                      </Button>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </CardContent>
      </Card>

      {user.role === "SUPER_ADMIN" && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Coffee className="h-4 w-4 text-[#92505B]" />
              <CardTitle>Food &amp; Drink Menu</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <form
              onSubmit={handleCreateMenuItem}
              className="grid gap-3 rounded-xl bg-[#FFF8F0] p-4 md:grid-cols-2"
            >
              <Input
                label="Item name"
                required
                maxLength={100}
                value={menuName}
                onChange={(event) => setMenuName(event.target.value)}
                placeholder="Enter item name"
              />
              <Input
                label="Description"
                maxLength={300}
                value={menuDescription}
                onChange={(event) => setMenuDescription(event.target.value)}
                placeholder="Optional details"
              />
              <label className="space-y-1.5 text-xs font-medium text-[#49363A]">
                Category
                <select
                  value={menuCategory}
                  onChange={(event) =>
                    setMenuCategory(event.target.value as MenuCategory)
                  }
                  className="w-full rounded-lg border border-[#E8D5CF] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#B76E79] focus:ring-2 focus:ring-[#B76E79]/10"
                >
                  <option value="FOOD">Food</option>
                  <option value="DRINK">Drink</option>
                </select>
              </label>
              <label className="space-y-1.5 text-xs font-medium text-[#49363A]">
                Food Photo (JPG, PNG, or WebP)
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) =>
                    setMenuPhoto(event.target.files?.[0] ?? null)
                  }
                  className="block w-full rounded-lg border border-[#E8D5CF] bg-white px-3 py-2 text-xs text-[#49363A]"
                />
              </label>
              <div className="md:col-span-2 flex flex-wrap items-center gap-3">
                <Button
                  type="submit"
                  isLoading={isSavingMenuItem}
                  leftIcon={<Plus className="h-4 w-4" />}
                >
                  Add Free Menu Item
                </Button>
                <span className="text-xs font-semibold text-[#92505B]">
                  Complimentary · No charge for members
                </span>
              </div>
            </form>

            {menuItems.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[#E8C6BE] px-4 py-6 text-center text-xs text-[#806C6D]">
                Add complimentary food &amp; drink items with photos here. Members only see items marked available.
              </p>
            ) : (
              <div className="divide-y divide-[#F5EBDD]">
                {menuItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <FoodThumbnail
                        src={item.image_url}
                        name={item.name}
                        category={item.category}
                        size="md"
                      />
                      <div>
                        <p className="text-sm font-semibold text-[#49363A]">
                          {item.name}
                        </p>
                        <p className="mt-0.5 text-xs text-[#806C6D]">
                          {item.category === "FOOD" ? "Food" : "Drink"} · Free
                          {item.description ? ` · ${item.description}` : ""}
                        </p>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant={item.is_available ? "outline" : "primary"}
                      onClick={() => void toggleMenuItem(item)}
                    >
                      {item.is_available ? "Mark unavailable" : "Make available"}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

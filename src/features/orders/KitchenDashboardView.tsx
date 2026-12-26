"use client";

import * as React from "react";
import {
  Camera,
  CheckCircle2,
  ChefHat,
  Coffee,
  Flame,
  ImagePlus,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  Utensils,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  LoadingState,
  Select,
  StatusBadge,
} from "@/components/ui";
import { useAuthStore } from "@/store";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { readUrlParam, setUrlParams } from "@/hooks/useUrlQueryState";
import { FoodThumbnail } from "./FoodThumbnail";
import { KitchenOrdersTable } from "./KitchenOrdersTable";
import { KitchenPrepSummary } from "./KitchenPrepSummary";
import { OrderDetailDrawer } from "./OrderDetailDrawer";
import {
  type KitchenOrderCounts,
  type KitchenOrdersResponse,
  type KitchenPrepSummaryItem,
  type MemberOrder,
  type MenuItem,
  nextOrderStatus,
  ORDER_STATUS_LABELS,
} from "./types";

type KitchenTab = "ACTIVE" | "NEW" | "PREPARING" | "SERVED" | "COMPLETED" | "MENU";
const KITCHEN_TABS: readonly KitchenTab[] = [
  "ACTIVE",
  "NEW",
  "PREPARING",
  "SERVED",
  "COMPLETED",
  "MENU",
];
type DatePreset = "all" | "today" | "yesterday" | "7d";
type MenuCategory = MenuItem["category"];

const EMPTY_COUNTS: KitchenOrderCounts = {
  active: 0,
  newCount: 0,
  preparingCount: 0,
  servedCount: 0,
  completedCount: 0,
  completedTodayCount: 0,
  activeValue: 0,
};

function getLocalDateBounds(preset: DatePreset): {
  dateFrom?: string;
  dateTo?: string;
} {
  if (preset === "all") return {};
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (preset === "today") {
    return { dateFrom: start.toISOString() };
  }
  if (preset === "yesterday") {
    const end = new Date(start);
    start.setDate(start.getDate() - 1);
    return { dateFrom: start.toISOString(), dateTo: end.toISOString() };
  }
  start.setDate(start.getDate() - 6);
  return { dateFrom: start.toISOString() };
}

export function KitchenDashboardView() {
  const user = useAuthStore((state) => state.user);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);

  const [orders, setOrders] = React.useState<MemberOrder[]>([]);
  const [menuItems, setMenuItems] = React.useState<MenuItem[]>([]);
  const [counts, setCounts] = React.useState<KitchenOrderCounts>(EMPTY_COUNTS);
  const [prepSummary, setPrepSummary] = React.useState<KitchenPrepSummaryItem[]>(
    []
  );
  const [total, setTotal] = React.useState(0);

  const [activeTab, setActiveTab] = React.useState<KitchenTab>("ACTIVE");
  const [searchInput, setSearchInput] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [zoneFilter, setZoneFilter] = React.useState("ALL");
  const [categoryFilter, setCategoryFilter] = React.useState("ALL");
  const [datePreset, setDatePreset] = React.useState<DatePreset>("all");
  const [sortKey, setSortKey] = React.useState("createdAt");
  const [sortDirection, setSortDirection] = React.useState<"asc" | "desc">(
    "asc"
  );
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(25);

  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [inspectedOrder, setInspectedOrder] =
    React.useState<MemberOrder | null>(null);

  const [isLoading, setIsLoading] = React.useState(true);
  const [isTableLoading, setIsTableLoading] = React.useState(false);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [lastSyncedAt, setLastSyncedAt] = React.useState<Date | null>(null);
  const [nowMs, setNowMs] = React.useState(() => Date.now());
  const [updatingOrderId, setUpdatingOrderId] = React.useState<string | null>(
    null
  );
  const [bulkUpdating, setBulkUpdating] = React.useState(false);
  const [togglingItemId, setTogglingItemId] = React.useState<string | null>(
    null
  );
  const [uploadingPhotoId, setUploadingPhotoId] = React.useState<string | null>(
    null
  );
  const [isSavingMenuItem, setIsSavingMenuItem] = React.useState(false);

  const [menuName, setMenuName] = React.useState("");
  const [menuDescription, setMenuDescription] = React.useState("");
  const [menuCategory, setMenuCategory] = React.useState<MenuCategory>("FOOD");
  const [menuPhotoFile, setMenuPhotoFile] = React.useState<File | null>(null);
  const [menuPhotoPreview, setMenuPhotoPreview] = React.useState<string | null>(
    null
  );
  const addPhotoInputRef = React.useRef<HTMLInputElement | null>(null);

  const prevNewCountRef = React.useRef<number | null>(null);
  const realtimeTimerRef = React.useRef<number | null>(null);
  const requestSeqRef = React.useRef(0);
  const queryRef = React.useRef({
    activeTab,
    debouncedSearch,
    zoneFilter,
    categoryFilter,
    datePreset,
    sortKey,
    sortDirection,
    page,
    pageSize,
  });

  React.useEffect(() => {
    queryRef.current = {
      activeTab,
      debouncedSearch,
      zoneFilter,
      categoryFilter,
      datePreset,
      sortKey,
      sortDirection,
      page,
      pageSize,
    };
  }, [
    activeTab,
    debouncedSearch,
    zoneFilter,
    categoryFilter,
    datePreset,
    sortKey,
    sortDirection,
    page,
    pageSize,
  ]);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev === next) return prev;
        setPage(1);
        return next;
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchOrders = React.useCallback(async () => {
    const seq = ++requestSeqRef.current;
    const q = queryRef.current;
    const statusParam = q.activeTab === "MENU" ? "ACTIVE" : q.activeTab;
    const params = new URLSearchParams({
      status: statusParam,
      zone: q.zoneFilter,
      category: q.categoryFilter,
      date: q.datePreset,
      sortBy: q.sortKey,
      sortDir: q.sortDirection,
      page: String(q.page),
      limit: String(q.pageSize),
    });
    if (q.debouncedSearch) params.set("search", q.debouncedSearch);
    const bounds = getLocalDateBounds(q.datePreset);
    if (bounds.dateFrom) params.set("dateFrom", bounds.dateFrom);
    if (bounds.dateTo) params.set("dateTo", bounds.dateTo);

    const response = await fetch(`/api/orders?${params.toString()}`, {
      cache: "no-store",
    });
    const data = (await response.json()) as Partial<KitchenOrdersResponse> & {
      error?: string;
    };
    if (!response.ok) {
      throw new Error(data.error || "Could not load kitchen orders.");
    }
    if (seq !== requestSeqRef.current) return;

    const nextCounts = data.counts ?? EMPTY_COUNTS;
    if (
      prevNewCountRef.current !== null &&
      nextCounts.newCount > prevNewCountRef.current
    ) {
      const diff = nextCounts.newCount - prevNewCountRef.current;
      toast.info(
        diff === 1
          ? "New kitchen order ticket arrived!"
          : `${diff} new kitchen order tickets arrived!`
      );
    }
    prevNewCountRef.current = nextCounts.newCount;

    const nextOrders = data.orders ?? [];
    setOrders(nextOrders);
    setMenuItems(data.menuItems ?? []);
    setCounts(nextCounts);
    setPrepSummary(data.prepSummary ?? []);
    setTotal(data.total ?? nextOrders.length);
    setLastSyncedAt(new Date());
    setNowMs(Date.now());
    setInspectedOrder((current) =>
      current
        ? nextOrders.find((entry) => entry.id === current.id) ?? current
        : null
    );
    setSelectedIds((current) =>
      current.filter((id) => nextOrders.some((order) => order.id === id))
    );
  }, []);

  const scheduleDebouncedRefresh = React.useCallback(() => {
    if (realtimeTimerRef.current) {
      window.clearTimeout(realtimeTimerRef.current);
    }
    realtimeTimerRef.current = window.setTimeout(() => {
      void fetchOrders().catch(() => undefined);
    }, 300);
  }, [fetchOrders]);

  useRealtimeRefresh(
    ["orders.updated", "menu.updated", "booking.updated", "seat.updated"],
    scheduleDebouncedRefresh
  );

  React.useEffect(() => {
    if (!hasHydrated || !user) return;
    let active = true;
    void fetchOrders()
      .catch((error: unknown) => {
        console.error("Could not load kitchen orders.", error);
        if (active) toast.error("Kitchen orders could not be loaded.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    const pollTimer = window.setInterval(() => {
      void fetchOrders().catch(() => undefined);
    }, 10_000);
    const clockTimer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);

    return () => {
      active = false;
      window.clearInterval(pollTimer);
      window.clearInterval(clockTimer);
      if (realtimeTimerRef.current) {
        window.clearTimeout(realtimeTimerRef.current);
      }
    };
  }, [fetchOrders, hasHydrated, user]);

  // Refetch immediately whenever tab/filter/sort/pagination changes after initial load
  const initialMountRef = React.useRef(true);
  React.useEffect(() => {
    if (initialMountRef.current) {
      initialMountRef.current = false;
      return;
    }
    if (!hasHydrated || !user || activeTab === "MENU") return;
    let active = true;
    void Promise.resolve()
      .then(() => {
        if (active) setIsTableLoading(true);
        return fetchOrders();
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setIsTableLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    activeTab,
    debouncedSearch,
    zoneFilter,
    categoryFilter,
    datePreset,
    sortKey,
    sortDirection,
    page,
    pageSize,
    fetchOrders,
    hasHydrated,
    user,
  ]);

  React.useEffect(() => {
    const syncFromUrl = () => {
      const nextTab = readUrlParam("tab", KITCHEN_TABS, "ACTIVE");
      setActiveTab(nextTab);
      if (nextTab === "COMPLETED") {
        setDatePreset("today");
        setSortKey("createdAt");
        setSortDirection("desc");
      }
    };
    void Promise.resolve().then(syncFromUrl);
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  const switchTab = (tab: KitchenTab) => {
    setActiveTab(tab);
    setSelectedIds([]);
    setPage(1);
    setUrlParams({ tab: tab === "ACTIVE" ? null : tab });
    if (tab === "COMPLETED") {
      setDatePreset("today");
      setSortKey("createdAt");
      setSortDirection("desc");
    } else if (tab !== "MENU") {
      setDatePreset("all");
      setSortKey("createdAt");
      setSortDirection("asc");
    }
  };

  const refresh = async () => {
    setIsRefreshing(true);
    try {
      await fetchOrders();
      toast.success("Kitchen queue synced.");
    } catch {
      toast.error("Could not refresh kitchen orders.");
    } finally {
      setIsRefreshing(false);
    }
  };

  const advanceOrder = async (order: MemberOrder) => {
    const status = nextOrderStatus(order.status);
    if (!status) return;
    setUpdatingOrderId(order.id);
    try {
      const response = await fetch(`/api/orders/${order.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || "Could not update order status.");
      }
      toast.success(`Order moved to ${ORDER_STATUS_LABELS[status]}.`);
      if (status === "COMPLETED") {
        setInspectedOrder(null);
      }
      await fetchOrders();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not update order."
      );
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const bulkAdvance = async (
    targetStatus: "PREPARING" | "SERVED" | "COMPLETED"
  ) => {
    const neededPrev =
      targetStatus === "PREPARING"
        ? "NEW"
        : targetStatus === "SERVED"
          ? "PREPARING"
          : "SERVED";
    const eligibleIds = orders
      .filter((o) => selectedIds.includes(o.id) && o.status === neededPrev)
      .map((o) => o.id);
    if (!eligibleIds.length) return;

    setBulkUpdating(true);
    try {
      const response = await fetch("/api/orders/bulk-status", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: eligibleIds, status: targetStatus }),
      });
      const result = (await response.json()) as {
        updatedCount?: number;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(result.error || "Could not update selected orders.");
      }
      setSelectedIds((prev) => prev.filter((id) => !eligibleIds.includes(id)));
      toast.success(
        `${result.updatedCount ?? eligibleIds.length} order(s) moved to ${ORDER_STATUS_LABELS[targetStatus]}.`
      );
      await fetchOrders();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not update selected orders."
      );
    } finally {
      setBulkUpdating(false);
    }
  };

  const toggleMenuItem = async (item: MenuItem) => {
    setTogglingItemId(item.id);
    try {
      const response = await fetch(`/api/menu-items/${item.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ isAvailable: !item.is_available }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || "Could not update item stock.");
      }
      setMenuItems((current) =>
        current.map((entry) =>
          entry.id === item.id
            ? { ...entry, is_available: !entry.is_available }
            : entry
        )
      );
      toast.success(
        `${item.name} marked ${item.is_available ? "out of stock" : "available"}.`
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not update menu item."
      );
    } finally {
      setTogglingItemId(null);
    }
  };

  const handlePickMenuPhoto = (file?: File | null) => {
    if (menuPhotoPreview) URL.revokeObjectURL(menuPhotoPreview);
    if (!file) {
      setMenuPhotoFile(null);
      setMenuPhotoPreview(null);
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Choose a JPG, PNG, or WEBP food photo.");
      setMenuPhotoFile(null);
      setMenuPhotoPreview(null);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Food photo must be 5 MB or smaller.");
      setMenuPhotoFile(null);
      setMenuPhotoPreview(null);
      return;
    }
    setMenuPhotoFile(file);
    setMenuPhotoPreview(URL.createObjectURL(file));
  };

  React.useEffect(() => {
    return () => {
      if (menuPhotoPreview) URL.revokeObjectURL(menuPhotoPreview);
    };
  }, [menuPhotoPreview]);

  const handleUploadExistingPhoto = async (item: MenuItem, file?: File | null) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Choose a JPG, PNG, or WEBP food photo.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Food photo must be 5 MB or smaller.");
      return;
    }
    setUploadingPhotoId(item.id);
    try {
      const formData = new FormData();
      formData.set("photo", file);
      const response = await fetch(`/api/menu-items/${item.id}/photo`, {
        method: "PATCH",
        body: formData,
      });
      const data = (await response.json()) as {
        item?: MenuItem;
        error?: string;
      };
      if (!response.ok || !data.item) {
        throw new Error(data.error || "Could not upload food photo.");
      }
      setMenuItems((current) =>
        current.map((entry) => (entry.id === item.id ? data.item! : entry))
      );
      toast.success(`Photo updated for ${item.name}.`);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not upload food photo."
      );
    } finally {
      setUploadingPhotoId(null);
    }
  };

  const handleCreateMenuItem = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    if (!menuName.trim()) {
      toast.error("Enter a food or drink name.");
      return;
    }

    setIsSavingMenuItem(true);
    try {
      const formData = new FormData();
      formData.set("name", menuName.trim());
      formData.set("description", menuDescription.trim());
      formData.set("category", menuCategory);
      if (menuPhotoFile) {
        formData.set("photo", menuPhotoFile);
      }

      const response = await fetch("/api/menu-items", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json()) as {
        item?: MenuItem;
        error?: string;
      };
      if (!response.ok || !data.item) {
        throw new Error(data.error || "Could not add menu item.");
      }
      setMenuItems((current) => [data.item!, ...current]);
      setMenuName("");
      setMenuDescription("");
      handlePickMenuPhoto(null);
      if (addPhotoInputRef.current) addPhotoInputRef.current.value = "";
      toast.success(`${data.item.name} added to the complimentary menu.`);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not save menu item."
      );
    } finally {
      setIsSavingMenuItem(false);
    }
  };

  const handleSortChange = (
    key: string,
    direction: "asc" | "desc" | null
  ) => {
    setSortKey(key);
    setSortDirection(direction ?? "asc");
    setPage(1);
  };

  const clearFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setZoneFilter("ALL");
    setCategoryFilter("ALL");
    setDatePreset(activeTab === "COMPLETED" ? "today" : "all");
    setPage(1);
  };

  if (!hasHydrated || !user || isLoading) {
    return (
      <LoadingState
        title="Loading Kitchen Dashboard"
        description="Connecting to live food & drink order tickets..."
      />
    );
  }

  const hasFilters =
    debouncedSearch !== "" ||
    zoneFilter !== "ALL" ||
    categoryFilter !== "ALL" ||
    (activeTab === "COMPLETED" ? datePreset !== "today" : datePreset !== "all");

  const tabs: Array<{
    id: KitchenTab;
    label: string;
    count: number;
    icon: React.ReactNode;
  }> = [
    {
      id: "ACTIVE",
      label: "Active",
      count: counts.active,
      icon: <Utensils className="h-3.5 w-3.5" />,
    },
    {
      id: "NEW",
      label: "New",
      count: counts.newCount,
      icon: <Flame className="h-3.5 w-3.5" />,
    },
    {
      id: "PREPARING",
      label: "Preparing",
      count: counts.preparingCount,
      icon: <Utensils className="h-3.5 w-3.5" />,
    },
    {
      id: "SERVED",
      label: "Served",
      count: counts.servedCount,
      icon: <PackageCheck className="h-3.5 w-3.5" />,
    },
    {
      id: "COMPLETED",
      label: "Completed",
      count: counts.completedCount,
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
    },
    {
      id: "MENU",
      label: "Menu & Stock",
      count: menuItems.length,
      icon: <Coffee className="h-3.5 w-3.5" />,
    },
  ];

  const toolbarContent = (
    <div className="flex w-full flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
      <Input
        value={searchInput}
        onChange={(e) => setSearchInput(e.target.value)}
        leftIcon={<Search className="h-4 w-4" />}
        placeholder="Search #order, guest, table, phone, or dish..."
        containerClassName="w-full lg:max-w-sm"
      />

      <div className="flex flex-wrap items-center gap-2">
        <Select
          aria-label="Filter by zone"
          value={zoneFilter}
          onChange={(e) => {
            setZoneFilter(e.target.value);
            setPage(1);
          }}
          containerClassName="w-[126px]"
          className="h-9 text-xs"
          options={[
            { value: "ALL", label: "All Zones" },
            { value: "VIP", label: "VIP Zone" },
            { value: "NORMAL", label: "Normal" },
            { value: "LOUNGE", label: "Lounge / Bar" },
          ]}
        />

        <Select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          containerClassName="w-[128px]"
          className="h-9 text-xs"
          options={[
            { value: "ALL", label: "Food & Drinks" },
            { value: "FOOD", label: "Food Only" },
            { value: "DRINK", label: "Drinks Only" },
          ]}
        />

        <Select
          aria-label="Filter by date"
          value={datePreset}
          onChange={(e) => {
            setDatePreset(e.target.value as DatePreset);
            setPage(1);
          }}
          containerClassName="w-[124px]"
          className="h-9 text-xs"
          options={[
            { value: "today", label: "Today" },
            { value: "yesterday", label: "Yesterday" },
            { value: "7d", label: "Last 7 days" },
            { value: "all", label: "All dates" },
          ]}
        />

        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            Reset
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <main className="mx-auto w-full max-w-[1440px] space-y-4 pb-8">
      {/* Compact Luxury Header */}
      <header className="relative isolate overflow-hidden rounded-2xl border border-[#E8C6BE] bg-gradient-to-br from-[#FFFCF8] via-[#FFF8F0] to-[#F5EBDD] px-5 py-4 text-[#49363A] shadow-[0_8px_24px_-10px_rgba(146,80,91,0.14)] sm:px-6">
        <div
          aria-hidden="true"
          className="absolute -right-14 -top-20 -z-10 h-52 w-52 rounded-full bg-[#E8C6BE]/35 blur-3xl"
        />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#B76E79] to-[#92505B] text-white shadow-sm">
              <ChefHat className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#92505B]">
                  Kitchen &amp; Bar Operations
                </p>
                {lastSyncedAt && (
                  <span className="font-mono text-[10px] text-[#806C6D]">
                    Updated{" "}
                    {lastSyncedAt.toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </span>
                )}
              </div>
              <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-[#49363A] sm:text-xl">
                Kitchen Order Queue
              </h1>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            isLoading={isRefreshing}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => void refresh()}
          >
            Sync Now
          </Button>
        </div>
      </header>

      {/* Clickable KPI Strip */}
      <section
        aria-label="Live kitchen metrics"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <button
          type="button"
          onClick={() => switchTab("NEW")}
          className={`flex items-center justify-between rounded-xl border p-3.5 text-left transition cursor-pointer ${
            activeTab === "NEW"
              ? "border-[#92505B] bg-[#FDF2F4] ring-1 ring-[#92505B]/30"
              : "border-[#E8C6BE] bg-[#FDF2F4]/80 hover:border-[#92505B]"
          }`}
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#92505B]">
              1 · New Incoming
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-[#92505B] tabular-nums">
              {counts.newCount}
            </p>
          </div>
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#92505B] text-white">
            <Flame className="h-4 w-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => switchTab("PREPARING")}
          className={`flex items-center justify-between rounded-xl border p-3.5 text-left transition cursor-pointer ${
            activeTab === "PREPARING"
              ? "border-[#B76E79] bg-[#FFF8F0] ring-1 ring-[#B76E79]/30"
              : "border-[#E8C6BE] bg-[#FFF8F0]/85 hover:border-[#B76E79]"
          }`}
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#92505B]">
              2 · Preparing
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-[#92505B] tabular-nums">
              {counts.preparingCount}
            </p>
          </div>
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#D9A0A8] text-white">
            <Utensils className="h-4 w-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => switchTab("SERVED")}
          className={`flex items-center justify-between rounded-xl border p-3.5 text-left transition cursor-pointer ${
            activeTab === "SERVED"
              ? "border-[#B76E79] bg-[#F5EBDD] ring-1 ring-[#B76E79]/30"
              : "border-[#D9A0A8] bg-[#F5EBDD]/75 hover:border-[#B76E79]"
          }`}
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#92505B]">
              3 · Served
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-[#92505B] tabular-nums">
              {counts.servedCount}
            </p>
          </div>
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#B76E79] text-white">
            <PackageCheck className="h-4 w-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => switchTab("COMPLETED")}
          className={`flex items-center justify-between rounded-xl border p-3.5 text-left transition cursor-pointer ${
            activeTab === "COMPLETED"
              ? "border-[#B76E79] bg-[#FFFCF8] ring-1 ring-[#B76E79]/30"
              : "border-[#E8D5CF] bg-[#FFFCF8] hover:border-[#B76E79]"
          }`}
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#806C6D]">
              Completed Today
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-[#49363A] tabular-nums">
              {counts.completedTodayCount}
            </p>
          </div>
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#B76E79] text-white">
            <CheckCircle2 className="h-4 w-4" />
          </span>
        </button>
      </section>

      {/* Scrollable Stage Tabs */}
      <div
        role="tablist"
        aria-label="Kitchen order status tabs"
        className="flex gap-1 overflow-x-auto rounded-xl border border-[#E8D5CF] bg-[#FFFCF8] p-1 shadow-2xs"
      >
        {tabs.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => switchTab(tab.id)}
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition cursor-pointer sm:px-3.5 ${
                isSelected
                  ? "bg-[#B76E79] text-white shadow-2xs"
                  : "text-[#806C6D] hover:bg-[#F5EBDD] hover:text-[#49363A]"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                  isSelected
                    ? "bg-white/95 text-[#92505B]"
                    : "bg-[#F5EBDD] text-[#92505B]"
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Collapsible All-Day Prep Strip (active tabs) */}
      {activeTab !== "COMPLETED" && activeTab !== "MENU" && (
        <KitchenPrepSummary
          items={prepSummary}
          activeSearch={searchInput}
          onFilterDish={(dish) => {
            setSearchInput(dish);
            setPage(1);
          }}
        />
      )}

      {/* Main Orders DataTable OR Menu & Stock */}
      {activeTab !== "MENU" ? (
        <KitchenOrdersTable
          orders={orders}
          total={total}
          page={page}
          pageSize={pageSize}
          sortKey={sortKey}
          sortDirection={sortDirection}
          isLoading={isTableLoading}
          isCompletedTab={activeTab === "COMPLETED"}
          nowMs={nowMs}
          updatingOrderId={updatingOrderId}
          bulkUpdating={bulkUpdating}
          selectedIds={selectedIds}
          toolbar={toolbarContent}
          emptyTitle={
            hasFilters
              ? "No orders match your filters"
              : activeTab === "COMPLETED"
                ? "No completed orders for this period"
                : "Queue is all clear"
          }
          emptyDescription={
            hasFilters
              ? "Try clearing the search query or adjusting your zone/date filters."
              : activeTab === "COMPLETED"
                ? "Switch the date filter to All dates to see older completed orders."
                : "New table and lounge orders will appear here live."
          }
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          onSortChange={handleSortChange}
          onToggleSelect={(id) =>
            setSelectedIds((prev) =>
              prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
            )
          }
          onToggleSelectAllVisible={(checked) => {
            if (checked) {
              setSelectedIds(
                orders.filter((o) => o.status !== "COMPLETED").map((o) => o.id)
              );
            } else {
              setSelectedIds([]);
            }
          }}
          onClearSelection={() => setSelectedIds([])}
          onBulkAdvance={(target) => void bulkAdvance(target)}
          onAdvanceOrder={(order) => void advanceOrder(order)}
          onSelectOrder={setInspectedOrder}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add Menu Item</CardTitle>
              <CardDescription>
                Upload a dish photo and details. All club food &amp; drinks are complimentary (free).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateMenuItem} className="space-y-4">
                <Input
                  label="Item name"
                  required
                  maxLength={100}
                  value={menuName}
                  onChange={(event) => setMenuName(event.target.value)}
                  placeholder="e.g. Paneer Tikka Wrap"
                />
                <Input
                  label="Description"
                  maxLength={300}
                  value={menuDescription}
                  onChange={(event) => setMenuDescription(event.target.value)}
                  placeholder="Short description for members"
                />
                <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
                  <label className="space-y-1.5 text-xs font-medium text-[#49363A]">
                    Category
                    <select
                      value={menuCategory}
                      onChange={(event) =>
                        setMenuCategory(event.target.value as MenuCategory)
                      }
                      className="h-9.5 w-full rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] px-3 text-sm text-[#49363A] outline-none focus:border-[#B76E79] focus:bg-white focus:ring-2 focus:ring-[#B76E79]/20"
                    >
                      <option value="FOOD">Food</option>
                      <option value="DRINK">Drink</option>
                    </select>
                  </label>
                  <div className="flex h-9.5 items-center justify-center rounded-lg border border-[#D9A0A8] bg-[#F5EBDD] px-3 text-xs font-semibold text-[#92505B]">
                    Complimentary · Free for Members
                  </div>
                </div>

                {/* Food Photo Upload */}
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#49363A]">
                    Food Photo (JPG, PNG, or WebP · max 5 MB)
                  </span>
                  <input
                    ref={addPhotoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) =>
                      handlePickMenuPhoto(e.target.files?.[0] ?? null)
                    }
                    className="sr-only"
                  />
                  {menuPhotoPreview ? (
                    <div className="flex items-center gap-3 rounded-xl border border-[#D9A0A8] bg-[#FFF8F0] p-2.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={menuPhotoPreview}
                        alt="New dish preview"
                        className="h-16 w-16 shrink-0 rounded-lg border border-[#E8D5CF] object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-[#49363A]">
                          {menuPhotoFile?.name}
                        </p>
                        <button
                          type="button"
                          onClick={() => addPhotoInputRef.current?.click()}
                          className="mt-1 text-[11px] font-semibold text-[#92505B] hover:underline cursor-pointer"
                        >
                          Change photo
                        </button>
                      </div>
                      <button
                        type="button"
                        aria-label="Remove food photo"
                        onClick={() => {
                          handlePickMenuPhoto(null);
                          if (addPhotoInputRef.current) {
                            addPhotoInputRef.current.value = "";
                          }
                        }}
                        className="rounded-lg p-1.5 text-[#806C6D] hover:bg-[#F5EBDD] hover:text-[#49363A] cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => addPhotoInputRef.current?.click()}
                      className="flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#D9A0A8] bg-[#FFF8F0] px-4 py-5 text-center transition hover:border-[#B76E79] hover:bg-[#F5EBDD]/60 cursor-pointer"
                    >
                      <ImagePlus className="h-5 w-5 text-[#B76E79]" />
                      <span className="text-xs font-semibold text-[#49363A]">
                        Click to upload dish photo
                      </span>
                      <span className="text-[11px] text-[#806C6D]">
                        Members see this photo when ordering food
                      </span>
                    </button>
                  )}
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  isLoading={isSavingMenuItem}
                  leftIcon={<Plus className="h-4 w-4" />}
                >
                  Add Free Item to Menu
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Live Menu Stock</CardTitle>
              <CardDescription>
                Add or update dish photos and toggle stock availability. All items are complimentary.
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-[#E8D5CF]/60">
              {menuItems.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <FoodThumbnail
                      src={item.image_url}
                      name={item.name}
                      category={item.category}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-[#49363A]">
                          {item.name}
                        </p>
                        <StatusBadge
                          label={item.is_available ? "In stock" : "Out of stock"}
                          variant={item.is_available ? "success" : "danger"}
                        />
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#806C6D]">
                        {item.category === "FOOD" ? "Food" : "Drink"} · Free
                        {item.description ? ` · ${item.description}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <label
                      className={`inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#D9A0A8] bg-[#FFF8F0] px-2.5 text-xs font-medium text-[#92505B] transition hover:bg-[#F5EBDD] cursor-pointer ${
                        uploadingPhotoId === item.id ? "opacity-60 pointer-events-none" : ""
                      }`}
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <span>
                        {uploadingPhotoId === item.id
                          ? "Saving..."
                          : item.image_url
                            ? "Change Photo"
                            : "Add Photo"}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        disabled={uploadingPhotoId === item.id}
                        onChange={(e) => {
                          const file = e.target.files?.[0] ?? null;
                          e.target.value = "";
                          void handleUploadExistingPhoto(item, file);
                        }}
                      />
                    </label>
                    <Button
                      size="sm"
                      variant={item.is_available ? "outline" : "primary"}
                      isLoading={togglingItemId === item.id}
                      disabled={Boolean(togglingItemId)}
                      onClick={() => void toggleMenuItem(item)}
                    >
                      {item.is_available ? "Out of Stock" : "Make Available"}
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Slide-Over Detail Drawer (bottom sheet on mobile) */}
      <OrderDetailDrawer
        order={inspectedOrder}
        updating={inspectedOrder ? updatingOrderId === inspectedOrder.id : false}
        onClose={() => setInspectedOrder(null)}
        onAdvance={(order) => void advanceOrder(order)}
      />
    </main>
  );
}

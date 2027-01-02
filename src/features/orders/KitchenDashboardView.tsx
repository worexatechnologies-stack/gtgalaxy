"use client";

import * as React from "react";
import QRCode from "qrcode";
import {
  CalendarDays,
  Camera,
  CheckCircle2,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Flame,
  ImagePlus,
  PackageCheck,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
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
  ConfirmDialog,
  Input,
  LoadingState,
  Modal,
  Select,
  StatusBadge,
} from "@/components/ui";
import { useAuthStore } from "@/store";
import { useMarkSidebarViewed } from "@/hooks/useMarkSidebarViewed";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { readUrlParam, setUrlParams } from "@/hooks/useUrlQueryState";
import { LiveNotificationBell } from "@/features/notifications/LiveNotificationBell";
import { FoodThumbnail } from "./FoodThumbnail";
import { KitchenOrdersTable } from "./KitchenOrdersTable";
import { KitchenPrepSummary } from "./KitchenPrepSummary";
import { buildMenuQrUrl } from "./menuQr";
import { MenuQrCodeModal } from "./MenuQrCodeModal";
import { OrderDetailDrawer } from "./OrderDetailDrawer";
import {
  formatPrepDuration,
  type KitchenOrderCounts,
  type KitchenOrdersResponse,
  type KitchenPrepSummaryItem,
  type MemberOrder,
  type MenuItem,
  type MenuSnapshotSummary,
  nextOrderStatus,
  ORDER_STATUS_LABELS,
} from "./types";

type KitchenTab =
  | "ACTIVE"
  | "NEW"
  | "ACCEPTED"
  | "PREPARING"
  | "READY"
  | "SERVED"
  | "CANCELLED"
  | "HISTORY"
  | "MENU";
const KITCHEN_TABS: readonly KitchenTab[] = [
  "ACTIVE",
  "NEW",
  "ACCEPTED",
  "PREPARING",
  "READY",
  "SERVED",
  "CANCELLED",
  "HISTORY",
  "MENU",
];
type DatePreset = "all" | "today" | "yesterday" | "7d" | "custom";
type MenuCategory = MenuItem["category"];

const EMPTY_COUNTS: KitchenOrderCounts = {
  active: 0,
  newCount: 0,
  acceptedCount: 0,
  preparingCount: 0,
  readyCount: 0,
  servedCount: 0,
  completedCount: 0,
  cancelledCount: 0,
  historyCount: 0,
  completedTodayCount: 0,
  avgPrepSeconds: 0,
  activeValue: 0,
};

function todayIstDateKey(): string {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return todayIstDateKey();
  }
  const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
}

function formatReadableDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return dateKey;
  }
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

function getLocalDateBounds(
  preset: DatePreset,
  selectedDate: string
): {
  dateFrom?: string;
  dateTo?: string;
} {
  if (preset === "all") return {};
  const istToday = todayIstDateKey();
  if (preset === "custom" && /^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) {
    const startUtc = new Date(`${selectedDate}T00:00:00+05:30`);
    const endUtc = new Date(`${shiftDateKey(selectedDate, 1)}T00:00:00+05:30`);
    return {
      dateFrom: startUtc.toISOString(),
      dateTo: endUtc.toISOString(),
    };
  }
  if (preset === "today") {
    const startUtc = new Date(`${istToday}T00:00:00+05:30`);
    const endUtc = new Date(`${shiftDateKey(istToday, 1)}T00:00:00+05:30`);
    return {
      dateFrom: startUtc.toISOString(),
      dateTo: endUtc.toISOString(),
    };
  }
  if (preset === "yesterday") {
    const yKey = shiftDateKey(istToday, -1);
    const startUtc = new Date(`${yKey}T00:00:00+05:30`);
    const endUtc = new Date(`${istToday}T00:00:00+05:30`);
    return {
      dateFrom: startUtc.toISOString(),
      dateTo: endUtc.toISOString(),
    };
  }
  const weekAgo = shiftDateKey(istToday, -6);
  return {
    dateFrom: new Date(`${weekAgo}T00:00:00+05:30`).toISOString(),
  };
}

export function KitchenDashboardView() {
  const user = useAuthStore((state) => state.user);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const isReadOnly = user?.role !== "KITCHEN_STAFF" && user?.role !== "SUPER_ADMIN";

  const [orders, setOrders] = React.useState<MemberOrder[]>([]);
  const [menuItems, setMenuItems] = React.useState<MenuItem[]>([]);
  const [menuVersion, setMenuVersion] = React.useState<string>("");
  const [menuUpdatedAt, setMenuUpdatedAt] = React.useState<string | null>(null);
  const [menuAvailableCount, setMenuAvailableCount] = React.useState<number>(0);
  const [miniQrDataUrl, setMiniQrDataUrl] = React.useState<string | null>(null);
  const [menuQrImageUrl, setMenuQrImageUrl] = React.useState<string>("");
  const [menuQrOrigin, setMenuQrOrigin] = React.useState<string>("");
  const [storedQrs, setStoredQrs] = React.useState<MenuSnapshotSummary[]>([]);
  const [qrFlash, setQrFlash] = React.useState(false);
  const prevMenuVersionRef = React.useRef<string>("");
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
  const [selectedDate, setSelectedDate] = React.useState<string>(() =>
    todayIstDateKey()
  );
  const [sortKey, setSortKey] = React.useState("createdAt");
  const [sortDirection, setSortDirection] = React.useState<"asc" | "desc">(
    "asc"
  );
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(15);

  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [inspectedOrder, setInspectedOrder] =
    React.useState<MemberOrder | null>(null);
  const [qrModalOpen, setQrModalOpen] = React.useState(false);
  const [qrTableOptions, setQrTableOptions] = React.useState<string[]>([]);

  React.useEffect(() => {
    if (!qrModalOpen || qrTableOptions.length > 0) return;
    void fetch("/api/public/overview", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { tables?: Array<{ name: string }> } | null) => {
        const names = (data?.tables ?? []).map((t) => t.name);
        if (!names.includes("Lounge / Bar")) names.push("Lounge / Bar");
        setQrTableOptions(names);
      })
      .catch(() => undefined);
  }, [qrModalOpen, qrTableOptions.length]);

  const [isLoading, setIsLoading] = React.useState(true);
  useMarkSidebarViewed("kitchen", !isLoading);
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
  const [editingItem, setEditingItem] = React.useState<MenuItem | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editDescription, setEditDescription] = React.useState("");
  const [editCategory, setEditCategory] = React.useState<MenuCategory>("FOOD");
  const [isUpdatingMenuItem, setIsUpdatingMenuItem] = React.useState(false);
  const [deletingItem, setDeletingItem] = React.useState<MenuItem | null>(null);
  const [isDeletingMenuItem, setIsDeletingMenuItem] = React.useState(false);

  const fetchStoredQrs = React.useCallback(async () => {
    try {
      const res = await fetch("/api/menu-snapshots", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        currentVersion?: string;
        currentQrImageUrl?: string;
        currentQrUrl?: string;
        snapshots?: MenuSnapshotSummary[];
      };
      if (data.currentQrImageUrl) setMenuQrImageUrl(data.currentQrImageUrl);
      if (data.currentQrUrl) {
        try {
          setMenuQrOrigin(new URL(data.currentQrUrl).origin);
        } catch {
          // Ignore invalid URL
        }
      }
      if (Array.isArray(data.snapshots)) setStoredQrs(data.snapshots);
    } catch {
      // Keep last known stored QR history
    }
  }, []);

  React.useEffect(() => {
    if (!hasHydrated || !user) return;
    void fetchStoredQrs();
  }, [fetchStoredQrs, hasHydrated, user, menuVersion]);

  const applyMenuVersionMeta = React.useCallback(
    (
      nextVersion?: string,
      nextUpdatedAt?: string | null,
      nextCount?: number,
      triggerFlash = false
    ) => {
      if (nextVersion) {
        if (
          triggerFlash &&
          prevMenuVersionRef.current &&
          prevMenuVersionRef.current !== nextVersion
        ) {
          setQrFlash(true);
          window.setTimeout(() => setQrFlash(false), 2600);
        }
        prevMenuVersionRef.current = nextVersion;
        setMenuVersion(nextVersion);
        setMenuQrImageUrl(`/api/public/menu-qr/${nextVersion}`);
      }
      if (nextUpdatedAt !== undefined) setMenuUpdatedAt(nextUpdatedAt);
      if (typeof nextCount === "number") setMenuAvailableCount(nextCount);
    },
    []
  );

  React.useEffect(() => {
    if (!menuVersion || typeof window === "undefined") return;
    let active = true;
    const baseOrigin = menuQrOrigin || window.location.origin;
    const qrUrl = buildMenuQrUrl(baseOrigin, "", "", menuVersion);
    QRCode.toDataURL(qrUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#000000", light: "#FFFFFF" },
    })
      .then((url) => {
        if (active) setMiniQrDataUrl(url);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [menuVersion, menuQrOrigin]);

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
    selectedDate,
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
      selectedDate,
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
    selectedDate,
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
    const bounds = getLocalDateBounds(q.datePreset, q.selectedDate);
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
    applyMenuVersionMeta(
      data.menuVersion,
      data.menuUpdatedAt,
      data.menuAvailableCount ??
        (data.menuItems ?? []).filter((entry) => entry.is_available).length,
      true
    );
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
    selectedDate,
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
      const urlDate =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("date")
          : null;
      if (urlDate && /^\d{4}-\d{2}-\d{2}$/.test(urlDate)) {
        setSelectedDate(urlDate);
        setDatePreset("custom");
      } else if (nextTab === "HISTORY") {
        setSelectedDate(todayIstDateKey());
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
    if (tab === "HISTORY" || tab === "CANCELLED" || tab === "SERVED") {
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
      if (status === "COMPLETED" || status === "SERVED") {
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

  const cancelOrder = async (order: MemberOrder, reason: string) => {
    setUpdatingOrderId(order.id);
    try {
      const response = await fetch(`/api/orders/${order.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "CANCELLED", reason }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || "Could not cancel order.");
      }
      toast.info(`Order cancelled & player notified.`);
      setInspectedOrder(null);
      await fetchOrders();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not cancel order."
      );
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const bulkAdvance = async (
    targetStatus: "ACCEPTED" | "PREPARING" | "READY" | "SERVED" | "COMPLETED"
  ) => {
    const neededPrev =
      targetStatus === "ACCEPTED"
        ? "NEW"
        : targetStatus === "PREPARING"
          ? "ACCEPTED"
          : targetStatus === "READY"
            ? "PREPARING"
            : targetStatus === "SERVED"
              ? "READY"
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
      const result = (await response.json()) as {
        item?: MenuItem;
        menuVersion?: string;
        menuUpdatedAt?: string | null;
        itemCount?: number;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(result.error || "Could not update item stock.");
      }
      setMenuItems((current) =>
        current.map((entry) =>
          entry.id === item.id
            ? result.item ?? { ...entry, is_available: !entry.is_available }
            : entry
        )
      );
      applyMenuVersionMeta(
        result.menuVersion,
        result.menuUpdatedAt,
        result.itemCount,
        true
      );
      toast.success(
        `${item.name} marked ${item.is_available ? "out of stock" : "available"}${
          result.menuVersion ? ` · QR updated (v.${result.menuVersion})` : "."
        }`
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
        menuVersion?: string;
        menuUpdatedAt?: string | null;
        itemCount?: number;
        error?: string;
      };
      if (!response.ok || !data.item) {
        throw new Error(data.error || "Could not upload food photo.");
      }
      setMenuItems((current) =>
        current.map((entry) => (entry.id === item.id ? data.item! : entry))
      );
      applyMenuVersionMeta(
        data.menuVersion,
        data.menuUpdatedAt,
        data.itemCount,
        true
      );
      toast.success(
        `Photo updated for ${item.name}${
          data.menuVersion ? ` · QR updated (v.${data.menuVersion})` : "."
        }`
      );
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
        menuVersion?: string;
        menuUpdatedAt?: string | null;
        itemCount?: number;
        error?: string;
      };
      if (!response.ok || !data.item) {
        throw new Error(data.error || "Could not add menu item.");
      }
      setMenuItems((current) => [data.item!, ...current]);
      applyMenuVersionMeta(
        data.menuVersion,
        data.menuUpdatedAt,
        data.itemCount,
        true
      );
      setMenuName("");
      setMenuDescription("");
      handlePickMenuPhoto(null);
      if (addPhotoInputRef.current) addPhotoInputRef.current.value = "";
      toast.success(
        `${data.item.name} added to menu${
          data.menuVersion ? ` · QR regenerated (v.${data.menuVersion})` : "."
        }`
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not save menu item."
      );
    } finally {
      setIsSavingMenuItem(false);
    }
  };

  const openEditMenuItem = (item: MenuItem) => {
    setEditingItem(item);
    setEditName(item.name);
    setEditDescription(item.description ?? "");
    setEditCategory(item.category);
  };

  const handleSaveEditMenuItem = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    if (!editingItem) return;
    if (!editName.trim()) {
      toast.error("Enter a food or drink name.");
      return;
    }
    setIsUpdatingMenuItem(true);
    try {
      const response = await fetch(`/api/menu-items/${editingItem.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          description: editDescription.trim(),
          category: editCategory,
        }),
      });
      const data = (await response.json()) as {
        item?: MenuItem;
        menuVersion?: string;
        menuUpdatedAt?: string | null;
        itemCount?: number;
        error?: string;
      };
      if (!response.ok || !data.item) {
        throw new Error(data.error || "Could not update menu item.");
      }
      setMenuItems((current) =>
        current.map((entry) => (entry.id === editingItem.id ? data.item! : entry))
      );
      applyMenuVersionMeta(
        data.menuVersion,
        data.menuUpdatedAt,
        data.itemCount,
        true
      );
      setEditingItem(null);
      toast.success(
        `${data.item.name} updated${
          data.menuVersion ? ` · QR regenerated (v.${data.menuVersion})` : "."
        }`
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not update menu item."
      );
    } finally {
      setIsUpdatingMenuItem(false);
    }
  };

  const handleConfirmDeleteMenuItem = async () => {
    if (!deletingItem) return;
    setIsDeletingMenuItem(true);
    try {
      const response = await fetch(`/api/menu-items/${deletingItem.id}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as {
        deletedId?: string;
        menuVersion?: string;
        menuUpdatedAt?: string | null;
        itemCount?: number;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || "Could not delete menu item.");
      }
      const deletedName = deletingItem.name;
      setMenuItems((current) =>
        current.filter((entry) => entry.id !== deletingItem.id)
      );
      applyMenuVersionMeta(
        data.menuVersion,
        data.menuUpdatedAt,
        data.itemCount,
        true
      );
      setDeletingItem(null);
      toast.success(
        `${deletedName} deleted${
          data.menuVersion ? ` · QR regenerated (v.${data.menuVersion})` : "."
        }`
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not delete menu item."
      );
    } finally {
      setIsDeletingMenuItem(false);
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

  const applySpecificDate = (dateKey: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
    setSelectedDate(dateKey);
    const today = todayIstDateKey();
    const yesterday = shiftDateKey(today, -1);
    setDatePreset(
      dateKey === today
        ? "today"
        : dateKey === yesterday
          ? "yesterday"
          : "custom"
    );
    setUrlParams({ date: dateKey });
    setPage(1);
  };

  const clearFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setZoneFilter("ALL");
    setCategoryFilter("ALL");
    setSelectedDate(todayIstDateKey());
    setDatePreset(activeTab === "HISTORY" ? "today" : "all");
    setUrlParams({ date: null });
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
    (activeTab === "HISTORY" ? datePreset !== "today" : datePreset !== "all");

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
      id: "ACCEPTED",
      label: "Accepted",
      count: counts.acceptedCount ?? 0,
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
    },
    {
      id: "PREPARING",
      label: "Preparing",
      count: counts.preparingCount,
      icon: <Utensils className="h-3.5 w-3.5" />,
    },
    {
      id: "READY",
      label: "Ready",
      count: counts.readyCount ?? 0,
      icon: <PackageCheck className="h-3.5 w-3.5" />,
    },
    {
      id: "SERVED",
      label: "Served",
      count: counts.servedCount,
      icon: <PackageCheck className="h-3.5 w-3.5" />,
    },
    {
      id: "CANCELLED",
      label: "Cancelled",
      count: counts.cancelledCount ?? 0,
      icon: <X className="h-3.5 w-3.5" />,
    },
    {
      id: "HISTORY",
      label: "History",
      count: counts.historyCount ?? counts.completedCount,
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
    <div className="flex w-full flex-col gap-2.5">
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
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
            containerClassName="w-[122px]"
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
            aria-label="Filter by date range"
            value={datePreset}
            onChange={(e) => {
              const next = e.target.value as DatePreset;
              setDatePreset(next);
              const today = todayIstDateKey();
              if (next === "today") {
                setSelectedDate(today);
                setUrlParams({ date: today });
              } else if (next === "yesterday") {
                const yKey = shiftDateKey(today, -1);
                setSelectedDate(yKey);
                setUrlParams({ date: yKey });
              } else if (next === "custom") {
                setUrlParams({ date: selectedDate });
              } else {
                setUrlParams({ date: null });
              }
              setPage(1);
            }}
            containerClassName="w-[124px]"
            className="h-9 text-xs"
            options={[
              { value: "all", label: "All dates" },
              { value: "today", label: "Today" },
              { value: "yesterday", label: "Yesterday" },
              { value: "7d", label: "Last 7 days" },
              { value: "custom", label: "Pick date" },
            ]}
          />

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Reset
            </Button>
          )}
        </div>
      </div>

      {/* Day-by-Day Calendar Date Navigator */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#A84D5F]">
            <CalendarDays className="h-3.5 w-3.5" />
            Day Filter:
          </span>

          <button
            type="button"
            aria-label="Previous day"
            onClick={() =>
              applySpecificDate(
                shiftDateKey(
                  datePreset === "all" || datePreset === "7d"
                    ? todayIstDateKey()
                    : selectedDate,
                  -1
                )
              )
            }
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#A84D5F] transition hover:border-[#C9687A] hover:bg-[#FDF2F4] cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <input
            type="date"
            aria-label="Filter orders by specific date"
            value={selectedDate}
            max={todayIstDateKey()}
            onChange={(e) => {
              if (e.target.value) applySpecificDate(e.target.value);
            }}
            className="h-8 rounded-lg border border-[#F0B8C2] bg-white px-2.5 font-mono text-xs font-semibold text-[#111827] outline-none focus:border-[#C9687A] focus:ring-2 focus:ring-[#C9687A]/15"
          />

          <button
            type="button"
            aria-label="Next day"
            disabled={selectedDate >= todayIstDateKey()}
            onClick={() =>
              applySpecificDate(
                shiftDateKey(
                  datePreset === "all" || datePreset === "7d"
                    ? todayIstDateKey()
                    : selectedDate,
                  1
                )
              )
            }
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#A84D5F] transition hover:border-[#C9687A] hover:bg-[#FDF2F4] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => applySpecificDate(todayIstDateKey())}
            className={`h-8 rounded-lg border px-2.5 text-[11px] font-semibold transition cursor-pointer ${
              datePreset === "today"
                ? "border-[#C9687A] bg-[#C9687A] text-white"
                : "border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#C9687A] hover:text-[#111827]"
            }`}
          >
            Today
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          {datePreset === "custom" ||
          datePreset === "today" ||
          datePreset === "yesterday" ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-2.5 py-1 font-semibold text-[#A84D5F]">
              Showing: {formatReadableDate(selectedDate)}
              <button
                type="button"
                aria-label="Clear selected date"
                onClick={() => {
                  setDatePreset("all");
                  setUrlParams({ date: null });
                  setPage(1);
                }}
                className="rounded-full p-0.5 hover:bg-white cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ) : (
            <span className="text-[#6B7280]">
              {datePreset === "7d" ? "Showing last 7 days" : "Showing all dates"} · 15 per page
            </span>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <main className="mx-auto w-full max-w-[1440px] space-y-4 pb-8">
      {/* Compact Luxury Header (overflow-visible so Alerts dropdown never clips!) */}
      <header className="relative z-30 rounded-2xl border border-[#F6D8DD] bg-gradient-to-br from-[#FFFCF8] via-[#F8FAFC] to-[#FDF2F4] px-5 py-4 text-[#111827] shadow-[0_8px_24px_-10px_rgba(15,23,42,0.14)] sm:px-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-2xl"
        >
          <div className="absolute -right-14 -top-20 h-52 w-52 rounded-full bg-[#F6D8DD]/40 blur-3xl" />
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#C9687A] to-[#A84D5F] text-white shadow-sm">
              <ChefHat className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#A84D5F]">
                  Kitchen &amp; Bar Operations
                </p>
                {lastSyncedAt && (
                  <span className="font-mono text-[10px] text-[#4B5563]">
                    Updated{" "}
                    {lastSyncedAt.toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </span>
                )}
              </div>
              <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-[#111827] sm:text-xl">
                Kitchen Order Queue
              </h1>
              <p className="mt-0.5 text-[11px] font-medium text-[#6B7280]">
                New → Accepted → Preparing → Ready → Served
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <LiveNotificationBell enableSoundToggle label="Alerts" />
            <Button
              variant="primary"
              size="sm"
              leftIcon={<QrCode className="h-3.5 w-3.5" />}
              onClick={() => {
                void fetchStoredQrs();
                setQrModalOpen(true);
              }}
            >
              <span>Menu QR</span>
              {menuVersion && (
                <span className="ml-1 hidden rounded bg-white/20 px-1.5 py-0.5 font-mono text-[10px] font-bold sm:inline">
                  v.{menuVersion.slice(0, 6)}
                </span>
              )}
            </Button>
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
        </div>
      </header>

      {/* Complete 6-Stage Workflow KPI Strip — Matches Exact Kitchen Flow */}
      <section
        aria-label="Live kitchen metrics"
        className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6"
      >
        <button
          type="button"
          onClick={() => switchTab("NEW")}
          className={`flex h-full items-center justify-between gap-2 rounded-xl border p-3 text-left transition cursor-pointer ${
            activeTab === "NEW"
              ? "border-[#A84D5F] bg-[#FDF2F4] ring-1 ring-[#A84D5F]/30"
              : "border-[#F6D8DD] bg-[#FDF2F4]/80 hover:border-[#A84D5F]"
          }`}
        >
          <div className="min-w-0">
            <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-[#A84D5F]">
              1 · New
            </p>
            <p className="mt-1 font-mono text-2xl font-bold leading-none text-[#A84D5F] tabular-nums">
              {counts.newCount}
            </p>
          </div>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#A84D5F] text-white">
            <Flame className="h-4 w-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => switchTab("ACCEPTED")}
          className={`flex h-full items-center justify-between gap-2 rounded-xl border p-3 text-left transition cursor-pointer ${
            activeTab === "ACCEPTED"
              ? "border-blue-500 bg-blue-50 ring-1 ring-blue-400/40"
              : "border-blue-200 bg-blue-50/70 hover:border-blue-400"
          }`}
        >
          <div className="min-w-0">
            <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-blue-800">
              2 · Accepted
            </p>
            <p className="mt-1 font-mono text-2xl font-bold leading-none text-blue-900 tabular-nums">
              {counts.acceptedCount ?? 0}
            </p>
          </div>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-600 text-white">
            <CheckCircle2 className="h-4 w-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => switchTab("PREPARING")}
          className={`flex h-full items-center justify-between gap-2 rounded-xl border p-3 text-left transition cursor-pointer ${
            activeTab === "PREPARING"
              ? "border-amber-500 bg-amber-50 ring-1 ring-amber-400/40"
              : "border-amber-200 bg-amber-50/70 hover:border-amber-400"
          }`}
        >
          <div className="min-w-0">
            <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-amber-800">
              3 · Preparing
            </p>
            <p className="mt-1 font-mono text-2xl font-bold leading-none text-amber-900 tabular-nums">
              {counts.preparingCount}
            </p>
          </div>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-500 text-white">
            <Utensils className="h-4 w-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => switchTab("READY")}
          className={`flex h-full items-center justify-between gap-2 rounded-xl border p-3 text-left transition cursor-pointer ${
            activeTab === "READY"
              ? "border-[#C9687A] bg-[#FDF2F4] ring-1 ring-[#C9687A]/40"
              : "border-[#F0B8C2] bg-[#FDF2F4]/70 hover:border-[#C9687A]"
          }`}
        >
          <div className="min-w-0">
            <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-[#A84D5F]">
              4 · Ready
            </p>
            <p className="mt-1 font-mono text-2xl font-bold leading-none text-[#A84D5F] tabular-nums">
              {counts.readyCount ?? 0}
            </p>
          </div>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#C9687A] text-white">
            <PackageCheck className="h-4 w-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => switchTab("SERVED")}
          className={`flex h-full items-center justify-between gap-2 rounded-xl border p-3 text-left transition cursor-pointer ${
            activeTab === "SERVED"
              ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-400/40"
              : "border-emerald-200 bg-emerald-50/70 hover:border-emerald-400"
          }`}
        >
          <div className="min-w-0">
            <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-emerald-800">
              5 · Served
            </p>
            <p className="mt-1 font-mono text-2xl font-bold leading-none text-emerald-900 tabular-nums">
              {counts.servedCount}
            </p>
          </div>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-emerald-600 text-white">
            <CheckCircle2 className="h-4 w-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => switchTab("HISTORY")}
          className={`flex h-full items-center justify-between gap-2 rounded-xl border p-3 text-left transition cursor-pointer ${
            activeTab === "HISTORY"
              ? "border-[#111827] bg-[#F8FAFC] ring-1 ring-[#111827]/20"
              : "border-[#E5E7EB] bg-white hover:border-[#C9687A]"
          }`}
        >
          <div className="min-w-0">
            <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-[#4B5563]">
              Today · Avg Prep
            </p>
            <p className="mt-1 flex items-baseline gap-1.5 font-mono leading-none tabular-nums">
              <span className="text-2xl font-bold text-[#111827]">
                {counts.completedTodayCount}
              </span>
              <span className="text-[11px] font-semibold text-[#A84D5F]">
                {formatPrepDuration(counts.avgPrepSeconds)}
              </span>
            </p>
          </div>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#111827] text-white">
            <CheckCircle2 className="h-4 w-4" />
          </span>
        </button>
      </section>

      {/* Scrollable Stage Tabs */}
      <div
        role="tablist"
        aria-label="Kitchen order status tabs"
        className="flex gap-1 overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white p-1 shadow-2xs"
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
                  ? "bg-[#C9687A] text-white shadow-2xs"
                  : "text-[#4B5563] hover:bg-[#FDF2F4] hover:text-[#111827]"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                  isSelected
                    ? "bg-white/95 text-[#A84D5F]"
                    : "bg-[#FDF2F4] text-[#A84D5F]"
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Collapsible All-Day Prep Strip (active tabs) */}
      {activeTab !== "HISTORY" && activeTab !== "CANCELLED" && activeTab !== "MENU" && (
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
          isCompletedTab={activeTab === "HISTORY" || activeTab === "CANCELLED" || activeTab === "SERVED"}
          readOnly={isReadOnly}
          nowMs={nowMs}
          updatingOrderId={updatingOrderId}
          bulkUpdating={bulkUpdating}
          selectedIds={selectedIds}
          toolbar={toolbarContent}
          emptyTitle={
            hasFilters
              ? "No orders match your filters"
              : activeTab === "HISTORY"
                ? "No order history for this period"
                : "Queue is all clear"
          }
          emptyDescription={
            hasFilters
              ? "Try clearing the search query or adjusting your zone/date filters."
              : activeTab === "HISTORY"
                ? "Switch the date filter to All dates to see older served or cancelled orders."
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
        <div className="space-y-4">
          {/* Live Auto-Regenerating QR Preview Strip */}
          <div
            className={`flex flex-col gap-4 rounded-2xl border p-4 transition sm:flex-row sm:items-center sm:justify-between ${
              qrFlash
                ? "border-[#C9687A] bg-[#FDF2F4] ring-2 ring-[#C9687A]/25"
                : "border-[#F6D8DD] bg-white"
            }`}
          >
            <div className="flex items-center gap-4">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-[#F0B8C2] bg-white p-1.5 shadow-2xs">
                {menuQrImageUrl || miniQrDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={menuQrImageUrl || miniQrDataUrl || ""}
                    alt="Live auto-regenerating menu QR code stored in database"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="h-full w-full animate-pulse rounded-lg bg-[#FDF2F4]" />
                )}
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-[#111827]">
                    Auto-Regenerating Menu QR
                  </p>
                  {menuVersion && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                        qrFlash
                          ? "border-[#C9687A] bg-[#C9687A] text-white"
                          : "border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          qrFlash ? "bg-white animate-ping" : "bg-[#C9687A]"
                        }`}
                      />
                      {qrFlash ? "Regenerated · " : ""}v.{menuVersion}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#4B5563]">
                  Every time you add, edit, change a photo, toggle stock, or
                  delete an item, this QR code and every member dashboard QR
                  automatically regenerate.
                </p>
                <p className="font-mono text-[11px] text-[#6B7280]">
                  {menuAvailableCount} active item
                  {menuAvailableCount === 1 ? "" : "s"} in QR menu
                  {menuUpdatedAt
                    ? ` · Last updated ${new Date(menuUpdatedAt).toLocaleTimeString(
                        [],
                        { hour: "2-digit", minute: "2-digit", second: "2-digit" }
                      )}`
                    : ""}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {menuQrImageUrl && (
                <a
                  href={menuQrImageUrl}
                  download={`gt-galaxy-menu-qr-${menuVersion || "live"}.png`}
                  className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-[#111827] transition hover:border-[#C9687A] hover:text-[#A84D5F]"
                >
                  Download Stored QR
                </a>
              )}
              <Button
                variant="primary"
                size="sm"
                leftIcon={<QrCode className="h-3.5 w-3.5" />}
                onClick={() => setQrModalOpen(true)}
              >
                Open / Print QR
              </Button>
            </div>
          </div>

          {/* Stored QR Code History (Saved Automatically in PostgreSQL on Every Edit) */}
          {storedQrs.length > 0 && (
            <Card className="overflow-hidden border-[#E5E7EB] bg-white">
              <CardHeader className="flex flex-row items-center justify-between border-b border-[#E5E7EB] bg-[#F8FAFC] py-3">
                <div>
                  <CardTitle className="text-sm text-[#111827]">
                    Stored Menu QR Codes ({storedQrs.length})
                  </CardTitle>
                  <CardDescription className="text-[11px]">
                    Every add, edit, photo change, stock toggle, or delete automatically generates and saves a new QR image in PostgreSQL.
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void fetchStoredQrs()}
                >
                  Refresh History
                </Button>
              </CardHeader>
              <CardContent className="p-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {storedQrs.slice(0, 8).map((snap) => (
                    <div
                      key={snap.version}
                      className={`flex items-center gap-3 rounded-xl border p-2.5 text-xs ${
                        snap.isLatest
                          ? "border-[#C9687A] bg-[#FDF2F4]/60"
                          : "border-[#E5E7EB] bg-white"
                      }`}
                    >
                      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-[#E5E7EB] bg-white p-1">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={snap.qrImageUrl}
                          alt={`Stored QR v.${snap.version}`}
                          className="h-full w-full object-contain"
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-mono font-bold text-[#111827]">
                            v.{snap.version}
                          </span>
                          <StatusBadge
                            label={snap.isLatest ? "CURRENT" : "OLD"}
                            variant={snap.isLatest ? "success" : "neutral"}
                            dot={false}
                          />
                        </div>
                        <p className="text-[10px] text-[#4B5563]">
                          {snap.itemCount} items ·{" "}
                          {new Date(snap.createdAt).toLocaleString("en-IN", {
                            timeZone: "Asia/Kolkata",
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                        <a
                          href={snap.qrImageUrl}
                          download={`gt-galaxy-menu-qr-${snap.version}.png`}
                          className="inline-block text-[10px] font-semibold text-[#A84D5F] hover:underline"
                        >
                          Download PNG
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          <div className={isReadOnly ? "grid gap-5" : "grid gap-5 lg:grid-cols-[0.9fr_1.1fr]"}>
          {!isReadOnly && (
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
                  <label className="space-y-1.5 text-xs font-medium text-[#111827]">
                    Category
                    <select
                      value={menuCategory}
                      onChange={(event) =>
                        setMenuCategory(event.target.value as MenuCategory)
                      }
                      className="h-9.5 w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-sm text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white focus:ring-2 focus:ring-[#C9687A]/20"
                    >
                      <option value="FOOD">Food</option>
                      <option value="DRINK">Drink</option>
                    </select>
                  </label>
                  <div className="flex h-9.5 items-center justify-center rounded-lg border border-[#F0B8C2] bg-[#FDF2F4] px-3 text-xs font-semibold text-[#A84D5F]">
                    Complimentary · Free for Members
                  </div>
                </div>

                {/* Food Photo Upload */}
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#111827]">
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
                    <div className="flex items-center gap-3 rounded-xl border border-[#F0B8C2] bg-[#F8FAFC] p-2.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={menuPhotoPreview}
                        alt="New dish preview"
                        className="h-16 w-16 shrink-0 rounded-lg border border-[#E5E7EB] object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-[#111827]">
                          {menuPhotoFile?.name}
                        </p>
                        <button
                          type="button"
                          onClick={() => addPhotoInputRef.current?.click()}
                          className="mt-1 text-[11px] font-semibold text-[#A84D5F] hover:underline cursor-pointer"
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
                        className="rounded-lg p-1.5 text-[#4B5563] hover:bg-[#FDF2F4] hover:text-[#111827] cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => addPhotoInputRef.current?.click()}
                      className="flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#F0B8C2] bg-[#F8FAFC] px-4 py-5 text-center transition hover:border-[#C9687A] hover:bg-[#FDF2F4]/60 cursor-pointer"
                    >
                      <ImagePlus className="h-5 w-5 text-[#C9687A]" />
                      <span className="text-xs font-semibold text-[#111827]">
                        Click to upload dish photo
                      </span>
                      <span className="text-[11px] text-[#4B5563]">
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
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Live Menu Stock</CardTitle>
              <CardDescription>
                Add or update dish photos and toggle stock availability. All items are complimentary.
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-[#E5E7EB]/60">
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
                        <p className="truncate text-sm font-semibold text-[#111827]">
                          {item.name}
                        </p>
                        <StatusBadge
                          label={item.is_available ? "In stock" : "Out of stock"}
                          variant={item.is_available ? "success" : "danger"}
                        />
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#4B5563]">
                        {item.category === "FOOD" ? "Food" : "Drink"} · Free
                        {item.description ? ` · ${item.description}` : ""}
                      </p>
                    </div>
                  </div>
                  {!isReadOnly ? (
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Edit ${item.name}`}
                      leftIcon={<Pencil className="h-3.5 w-3.5" />}
                      onClick={() => openEditMenuItem(item)}
                    >
                      Edit
                    </Button>
                    <label
                      className={`inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#F0B8C2] bg-[#F8FAFC] px-2.5 text-xs font-medium text-[#A84D5F] transition hover:bg-[#FDF2F4] cursor-pointer ${
                        uploadingPhotoId === item.id ? "opacity-60 pointer-events-none" : ""
                      }`}
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <span>
                        {uploadingPhotoId === item.id
                          ? "Saving..."
                          : item.image_url
                            ? "Photo"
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
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete ${item.name}`}
                      className="text-red-600 hover:bg-red-50 hover:text-red-700"
                      onClick={() => setDeletingItem(item)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  ) : null}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
        </div>
      )}

      {/* Slide-Over Detail Drawer (bottom sheet on mobile) */}
      <OrderDetailDrawer
        order={inspectedOrder}
        updating={inspectedOrder ? updatingOrderId === inspectedOrder.id : false}
        readOnly={isReadOnly}
        onClose={() => setInspectedOrder(null)}
        onAdvance={(order) => void advanceOrder(order)}
        onCancel={(order, reason) => void cancelOrder(order, reason)}
      />

      <MenuQrCodeModal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        allowTablePicker
        tableOptions={qrTableOptions}
        title="Club Food & Drinks QR"
        menuVersion={menuVersion}
        menuUpdatedAt={menuUpdatedAt}
        itemCount={menuAvailableCount}
      />

      <Modal
        open={Boolean(editingItem)}
        onClose={() => {
          if (!isUpdatingMenuItem) setEditingItem(null);
        }}
        title="Edit Menu Item"
        description="Saving changes automatically updates the menu and regenerates the QR code."
        size="sm"
      >
        <form onSubmit={handleSaveEditMenuItem} className="space-y-4">
          <Input
            label="Item name"
            required
            maxLength={100}
            value={editName}
            onChange={(event) => setEditName(event.target.value)}
            placeholder="e.g. Paneer Tikka Wrap"
          />
          <Input
            label="Description"
            maxLength={300}
            value={editDescription}
            onChange={(event) => setEditDescription(event.target.value)}
            placeholder="Short description for members"
          />
          <label className="block space-y-1.5 text-xs font-medium text-[#111827]">
            Category
            <select
              value={editCategory}
              onChange={(event) =>
                setEditCategory(event.target.value as MenuCategory)
              }
              className="h-9.5 w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-sm text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white focus:ring-2 focus:ring-[#C9687A]/20"
            >
              <option value="FOOD">Food</option>
              <option value="DRINK">Drink</option>
            </select>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={isUpdatingMenuItem}
              onClick={() => setEditingItem(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isUpdatingMenuItem}
            >
              Save &amp; Regenerate QR
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingItem)}
        onClose={() => {
          if (!isDeletingMenuItem) setDeletingItem(null);
        }}
        onConfirm={() => void handleConfirmDeleteMenuItem()}
        title={deletingItem ? `Delete "${deletingItem.name}"?` : "Delete item?"}
        description="This removes the item from the live menu and automatically regenerates the menu QR code. Past kitchen orders remain intact."
        confirmLabel="Delete & Regenerate QR"
        tone="danger"
        isLoading={isDeletingMenuItem}
      />
    </main>
  );
}

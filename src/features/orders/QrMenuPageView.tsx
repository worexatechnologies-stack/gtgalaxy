"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Coffee,
  Lock,
  LogIn,
  Minus,
  Plus,
  QrCode,
  ScanLine,
  Search,
  ShoppingBag,
  Utensils,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button, ClubLogo, LoadingState, StatusBadge } from "@/components/ui";
import { useAuthStore, useBrandingStore } from "@/store";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { LiveNotificationBell } from "@/features/notifications/LiveNotificationBell";
import { FoodThumbnail } from "./FoodThumbnail";
import { MenuQrScannerModal } from "./MenuQrScannerModal";
import {
  clearScannedMenuVersion,
  saveScannedMenuVersion,
} from "./menuQr";
import {
  type MenuItem,
  type MemberOrder,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_VARIANTS,
} from "./types";

type CategoryFilter = "ALL" | "FOOD" | "DRINK";

export function QrMenuPageView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const user = useAuthStore((state) => state.user);
  const clubName = useBrandingStore((state) => state.clubName) || "GT Galaxy";

  const qrTable = (searchParams.get("table") ?? "").trim().slice(0, 80);
  const qrSeat = (searchParams.get("seat") ?? "").trim().slice(0, 40);
  const qrVersion = (searchParams.get("v") ?? "").trim().slice(0, 32);

  const [menu, setMenu] = React.useState<MenuItem[]>([]);
  const [menuVersion, setMenuVersion] = React.useState<string>("");
  const [snapshotInfo, setSnapshotInfo] = React.useState<{
    isSnapshot: boolean;
    isOutdated: boolean;
    snapshotMissing: boolean;
    requestedVersion?: string;
    latestMenuVersion?: string;
    menuUpdatedAt?: string | null;
  } | null>(null);
  const [orders, setOrders] = React.useState<MemberOrder[]>([]);
  const [tableOptions, setTableOptions] = React.useState<string[]>([]);
  const [bookedTable, setBookedTable] = React.useState<string>("");
  const [bookedSeat, setBookedSeat] = React.useState<string>("");
  const [isCheckedIn, setIsCheckedIn] = React.useState<boolean | null>(null);
  const [customTable, setCustomTable] = React.useState<string>("");
  const [scannerOpen, setScannerOpen] = React.useState(false);

  const [cart, setCart] = React.useState<Record<string, number>>({});
  const [category, setCategory] = React.useState<CategoryFilter>("ALL");
  const [search, setSearch] = React.useState("");
  const [note, setNote] = React.useState("");

  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [ordersDrawerOpen, setOrdersDrawerOpen] = React.useState(false);
  const [lastOrderSent, setLastOrderSent] = React.useState<string | null>(null);

  const isPlayer = user?.role === "PLAYER";
  const isApprovedPlayer = isPlayer && user?.memberKycStatus === "APPROVED";

  const resolvedTable =
    qrTable || customTable || bookedTable || tableOptions[0] || "Lounge / Bar";
  const resolvedSeat = qrTable ? qrSeat : customTable ? "" : bookedSeat;

  const loadMenu = React.useCallback(async () => {
    const menuEndpoint = qrVersion
      ? `/api/public/menu?v=${encodeURIComponent(qrVersion)}`
      : "/api/public/menu";
    const menuRes = await fetch(menuEndpoint, { cache: "no-store" });
    let menuData: {
      menu?: MenuItem[];
      menuVersion?: string;
      menuUpdatedAt?: string | null;
      isSnapshot?: boolean;
      isOutdated?: boolean;
      snapshotMissing?: boolean;
      requestedVersion?: string;
      latestMenuVersion?: string;
      error?: string;
    };
    try {
      menuData = (await menuRes.json()) as typeof menuData;
    } catch {
      throw new Error("The menu service returned an unreadable response.");
    }
    if (!menuRes.ok) {
      throw new Error(menuData.error || "Could not load food menu.");
    }
    if (!Array.isArray(menuData.menu)) {
      throw new Error("The menu service returned invalid menu data.");
    }
    setMenu(menuData.menu);
    if (menuData.menuVersion) setMenuVersion(menuData.menuVersion);
    setSnapshotInfo({
      isSnapshot: Boolean(menuData.isSnapshot),
      isOutdated: Boolean(menuData.isOutdated),
      snapshotMissing: Boolean(menuData.snapshotMissing),
      requestedVersion: menuData.requestedVersion,
      latestMenuVersion: menuData.latestMenuVersion,
      menuUpdatedAt: menuData.menuUpdatedAt ?? null,
    });

    // Table suggestions load independently. A slow floor-plan lookup should
    // never delay the public menu, and its failure should not hide the menu.
    setLoadError("");
    void fetch("/api/public/overview", { cache: "no-store" })
      .then(async (overviewRes) => {
        if (!overviewRes.ok) throw new Error("Could not load table suggestions.");
        const ov = (await overviewRes.json()) as {
          tables?: Array<{ name?: unknown }>;
        };
        const names = Array.isArray(ov.tables)
          ? ov.tables
              .map((table) => table?.name)
              .filter(
                (name): name is string =>
                  typeof name === "string" && name.trim() !== ""
              )
          : [];
        if (!names.includes("Lounge / Bar")) names.push("Lounge / Bar");
        setTableOptions(names);
      })
      .catch(() => setTableOptions(["Lounge / Bar"]));
  }, [qrVersion]);

  const loadPlayerContext = React.useCallback(async () => {
    if (!isApprovedPlayer) {
      setOrders([]);
      setBookedTable("");
      setBookedSeat("");
      setIsCheckedIn(null);
      return;
    }
    const [ordersResult, floorResult] = await Promise.allSettled([
      fetch("/api/member/orders", { cache: "no-store" }),
      fetch("/api/bookings/floor-plan", { cache: "no-store" }),
    ]);
    if (ordersResult.status === "fulfilled" && ordersResult.value.ok) {
      try {
        const oData = (await ordersResult.value.json()) as { orders?: unknown };
        setOrders(
          Array.isArray(oData.orders) ? (oData.orders as MemberOrder[]) : []
        );
      } catch {
        setOrders([]);
      }
    }
    if (floorResult.status === "fulfilled" && floorResult.value.ok) {
      try {
        const fData = (await floorResult.value.json()) as {
          myBookings?: Array<{
            tableLabel?: unknown;
            chairs?: unknown;
            checkedInAt?: string | null;
          }>;
        };
        const first = Array.isArray(fData.myBookings)
          ? fData.myBookings[0]
          : null;
        setIsCheckedIn(Boolean(first?.checkedInAt));
        if (first && typeof first.tableLabel === "string") {
          const chairs = Array.isArray(first.chairs)
            ? first.chairs.filter((chair): chair is string => typeof chair === "string")
            : [];
          setBookedTable(first.tableLabel);
          setBookedSeat(chairs.join(", "));
        } else {
          setBookedTable("");
          setBookedSeat("");
        }
      } catch {
        setIsCheckedIn(false);
        setBookedTable("");
        setBookedSeat("");
      }
    } else {
      setIsCheckedIn(false);
    }
  }, [isApprovedPlayer]);

  React.useEffect(() => {
    let active = true;
    void Promise.resolve()
      .then(() => loadMenu())
      .then(() => {
        if (active) return loadPlayerContext();
      })
      .catch((error) => {
        console.error("Failed to load QR menu page.", error);
        if (active) setLoadError("Could not load menu items. Please retry.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadMenu, loadPlayerContext]);

  useRealtimeRefresh(
    ["menu.updated", "orders.updated", "checkin.updated"],
    React.useCallback(() => {
      void loadMenu();
      void loadPlayerContext();
    }, [loadMenu, loadPlayerContext])
  );

  const playerQrMatchesLatest =
    !isPlayer ||
    (Boolean(qrVersion) &&
      Boolean(snapshotInfo?.latestMenuVersion) &&
      qrVersion === snapshotInfo?.latestMenuVersion);

  React.useEffect(() => {
    if (!isPlayer || loading) return;
    if (isCheckedIn && playerQrMatchesLatest && qrVersion) {
      saveScannedMenuVersion(qrVersion);
    } else if (isCheckedIn && qrVersion && snapshotInfo?.latestMenuVersion && qrVersion !== snapshotInfo.latestMenuVersion) {
      clearScannedMenuVersion();
    }
  }, [isCheckedIn, isPlayer, loading, playerQrMatchesLatest, qrVersion, snapshotInfo?.latestMenuVersion]);

  const visibleMenu = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return menu.filter((item) => {
      if (category !== "ALL" && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [menu, category, search]);

  const cartItems = React.useMemo(
    () =>
      menu
        .filter((item) => (cart[item.id] ?? 0) > 0)
        .map((item) => ({ item, quantity: cart[item.id] })),
    [menu, cart]
  );
  const cartCount = cartItems.reduce((sum, entry) => sum + entry.quantity, 0);

  const changeQty = (id: string, delta: number) => {
    setCart((prev) => {
      const nextQty = Math.min(20, Math.max(0, (prev[id] ?? 0) + delta));
      const next = { ...prev };
      if (nextQty === 0) delete next[id];
      else next[id] = nextQty;
      return next;
    });
  };

  const loginReturnUrl = React.useMemo(() => {
    const qs = new URLSearchParams();
    if (qrTable) qs.set("table", qrTable);
    if (qrSeat) qs.set("seat", qrSeat);
    if (qrVersion) qs.set("v", qrVersion);
    const nextPath = qs.toString() ? `/menu?${qs.toString()}` : "/menu";
    return `/member-login?next=${encodeURIComponent(nextPath)}`;
  }, [qrTable, qrSeat, qrVersion]);

  const handlePlaceOrder = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (cartItems.length === 0) {
      toast.error("Add at least one item to place an order.");
      return;
    }
    if (!user) {
      toast.info("Sign in with your mobile number to send this order.");
      router.push(loginReturnUrl);
      return;
    }
    if (!isApprovedPlayer) {
      toast.error("Complete member KYC verification to order food & drinks.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/member/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tableLabel: resolvedTable.trim(),
          seatLabel: resolvedSeat.trim(),
          note: note.trim(),
          items: cartItems.map(({ item, quantity }) => ({
            menuItemId: item.id,
            quantity,
          })),
        }),
      });
      const result = (await response.json()) as { error?: string; id?: string };
      if (!response.ok) {
        throw new Error(result.error || "Could not place order.");
      }

      setCart({});
      setNote("");
      setLastOrderSent(resolvedTable);
      toast.success(`Order sent to kitchen for ${resolvedTable}!`);
      await loadPlayerContext();
    } catch (error) {
      console.error("QR menu order failed.", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not send order. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-start justify-center bg-white px-4 py-10">
        <div className="w-full max-w-3xl">
          <LoadingState
            title="Loading Food & Drinks Menu"
            description="Fetching live complimentary menu items..."
          />
        </div>
      </div>
    );
  }

  if (isPlayer && !loading) {
    if (!isApprovedPlayer) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-white p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#F0B8C2] bg-white p-6 text-center shadow-sm">
            <Lock className="mx-auto h-10 w-10 text-[#A84D5F]" />
            <h1 className="text-lg font-bold text-[#111827]">KYC Approval Required</h1>
            <p className="text-xs text-[#4B5563]">Complete KYC verification and check in at Reception before accessing the menu.</p>
            <Link href="/member-kyc" className="inline-flex h-10 items-center justify-center rounded-xl bg-[#C9687A] px-5 text-sm font-semibold text-white">
              Verify KYC
            </Link>
          </div>
        </div>
      );
    }
    if (isCheckedIn === false) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-white p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#F0B8C2] bg-white p-6 text-center shadow-sm">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]">
              <Lock className="h-7 w-7" />
            </span>
            <h1 className="text-lg font-bold text-[#111827]">Check In at Reception First</h1>
            <p className="text-xs leading-relaxed text-[#4B5563]">
              The Kitchen menu QR scanner and menu list are locked until Reception checks you in.
            </p>
            <Link href="/member-dashboard" className="inline-flex h-10 items-center justify-center rounded-xl bg-[#C9687A] px-5 text-sm font-semibold text-white hover:bg-[#A84D5F]">
              Back to My Dashboard
            </Link>
          </div>
        </div>
      );
    }
    if (!playerQrMatchesLatest) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-white p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#F0B8C2] bg-white p-6 text-center shadow-sm">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]">
              <QrCode className="h-7 w-7" />
            </span>
            <h1 className="text-lg font-bold text-[#111827]">
              {qrVersion ? "Menu Updated — Scan New QR" : "Scan Kitchen Menu QR"}
            </h1>
            <p className="text-xs leading-relaxed text-[#4B5563]">
              {qrVersion
                ? "Kitchen updated the menu and automatically generated a new QR code. Scan the latest QR code to view the updated menu."
                : "Menu items stay hidden until you scan the live QR code displayed by Kitchen."}
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <Button
                variant="primary"
                size="lg"
                className="w-full"
                leftIcon={<ScanLine className="h-4 w-4" />}
                onClick={() => setScannerOpen(true)}
              >
                Scan Latest Kitchen QR
              </Button>
              <Link href="/member-dashboard" className="inline-flex h-9 items-center justify-center text-xs font-semibold text-[#A84D5F] hover:underline">
                Back to My Dashboard
              </Link>
            </div>
          </div>
          <MenuQrScannerModal open={scannerOpen} onClose={() => setScannerOpen(false)} />
        </div>
      );
    }
  }

  return (
    <div className="min-h-screen bg-white text-[#111827] pb-28">
      {/* Minimal Menu-Only Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between gap-2 px-3 sm:h-16 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#F0B8C2] bg-[#C9687A] text-white sm:h-9 sm:w-9">
              <ClubLogo
                iconClassName="h-4 w-4 fill-current sm:h-5 sm:w-5"
                alt={clubName}
              />
            </span>
            <div className="min-w-0">
              <h1 className="truncate font-serif text-sm font-semibold text-[#111827] sm:text-base">
                Food &amp; Drinks Menu
              </h1>
              <p className="truncate text-[11px] font-medium text-[#A84D5F]">
                {resolvedTable}
                {resolvedSeat ? ` · ${resolvedSeat}` : ""} · Free
                {menuVersion ? ` · v.${menuVersion}` : ""}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isApprovedPlayer && <LiveNotificationBell variant="pill" />}
            {isApprovedPlayer && (
              <button
                type="button"
                onClick={() => setOrdersDrawerOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-xs font-semibold text-[#111827] transition hover:border-[#C9687A] hover:text-[#A84D5F] cursor-pointer"
              >
                <ClipboardList className="h-3.5 w-3.5 text-[#C9687A]" />
                <span>Orders</span>
                {orders.length > 0 && (
                  <span className="rounded-full bg-[#C9687A] px-1.5 py-0.2 font-mono text-[10px] text-white">
                    {orders.length}
                  </span>
                )}
              </button>
            )}

            {isPlayer ? (
              <Link
                href="/member-dashboard"
                className="inline-flex h-8 items-center gap-1 rounded-full border border-[#F0B8C2] bg-white px-3 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#FDF2F4]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Dashboard</span>
              </Link>
            ) : !user ? (
              <Link
                href={loginReturnUrl}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#C9687A] px-3 text-xs font-semibold text-white transition hover:bg-[#A84D5F]"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </Link>
            ) : (
              <Link
                href="/kitchen"
                className="inline-flex h-8 items-center gap-1 rounded-full border border-[#F0B8C2] bg-white px-3 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#FDF2F4]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Kitchen</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl space-y-4 px-3 pt-4 sm:px-5">
        {loadError && (
          <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            <span>{loadError}</span>
            <Button variant="outline" size="sm" onClick={() => void loadMenu()}>
              Retry
            </Button>
          </div>
        )}

        {lastOrderSent && (
          <div className="flex items-start justify-between gap-3 rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4] px-4 py-3 text-xs text-[#A84D5F]">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">
                  Order sent to Kitchen &amp; Super Admin!
                </p>
                <p className="mt-0.5 text-[#4B5563]">
                  Delivering to <strong>{lastOrderSent}</strong>. Track live
                  status in Orders.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLastOrderSent(null)}
              aria-label="Dismiss confirmation"
              className="rounded-lg p-1 hover:bg-white/70 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {snapshotInfo?.isOutdated && snapshotInfo.isSnapshot && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <p className="font-semibold">
              Previous Menu QR · v.{menuVersion}
            </p>
            <p className="mt-0.5 text-amber-800">
              Showing only the items saved when this QR code was generated
              {snapshotInfo.menuUpdatedAt
                ? ` (${new Date(snapshotInfo.menuUpdatedAt).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })})`
                : ""}
              . Newer menu changes are not added to this older QR.
            </p>
          </div>
        )}

        {snapshotInfo?.snapshotMissing && (
          <div className="rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] px-4 py-3 text-xs text-[#A84D5F]">
            This QR code (<span className="font-mono font-semibold">v.{snapshotInfo.requestedVersion}</span>) was generated before menu snapshots were enabled — showing the latest available menu (<span className="font-mono font-semibold">v.{snapshotInfo.latestMenuVersion}</span>). All newly generated QR codes preserve their exact menu permanently.
          </div>
        )}

        {isPlayer && !isApprovedPlayer && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <span>Complete KYC approval to place food &amp; drink orders.</span>
            <Link
              href="/member-kyc"
              className="shrink-0 font-semibold underline"
            >
              Verify KYC
            </Link>
          </div>
        )}

        {/* Filter Bar: Search + All / Food / Drinks */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search food or drinks…"
              className="h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] pl-9 pr-3 text-sm text-[#111827] placeholder:text-[#6B7280] outline-none transition focus:border-[#C9687A] focus:bg-white focus:ring-2 focus:ring-[#C9687A]/15"
            />
          </div>

          <div className="inline-flex shrink-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-1">
            {(
              [
                { id: "ALL", label: "All", icon: null },
                { id: "FOOD", label: "Food", icon: Utensils },
                { id: "DRINK", label: "Drinks", icon: Coffee },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    category === tab.id
                      ? "bg-[#C9687A] text-white shadow-2xs"
                      : "text-[#4B5563] hover:text-[#111827]"
                  }`}
                >
                  {Icon && <Icon className="h-3.5 w-3.5" />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Table Picker (only when QR didn't lock a specific table & user is signed in) */}
        {isApprovedPlayer && !qrTable && tableOptions.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-2.5">
            <span className="px-1 text-[11px] font-semibold text-[#4B5563]">
              Deliver to:
            </span>
            {tableOptions.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setCustomTable(opt)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  resolvedTable === opt
                    ? "border-[#C9687A] bg-[#C9687A] text-white"
                    : "border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#C9687A] hover:text-[#111827]"
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        )}

        {/* Menu Items List ONLY */}
        {visibleMenu.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#F6D8DD] bg-[#F8FAFC] px-4 py-14 text-center">
            <ShoppingBag className="mx-auto h-7 w-7 text-[#C9687A]" />
            <p className="mt-3 text-sm font-semibold text-[#111827]">
              No matching menu items
            </p>
            <p className="mt-1 text-xs text-[#4B5563]">
              Try switching categories or clearing your search.
            </p>
          </div>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {visibleMenu.map((item) => {
              const qty = cart[item.id] ?? 0;
              return (
                <article
                  key={item.id}
                  className={`flex min-w-0 items-center justify-between gap-3 rounded-2xl border p-3 transition ${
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
                        {item.category === "DRINK" ? "Drink" : "Food"} · Free
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {item.currently_available === false ? (
                      <span className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1.5 text-[11px] font-semibold text-[#6B7280] whitespace-nowrap">
                        Unavailable now
                      </span>
                    ) : qty === 0 ? (
                      <button
                        type="button"
                        aria-label={`Add ${item.name}`}
                        onClick={() => changeQty(item.id, 1)}
                        className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#C9687A] px-3 text-xs font-semibold text-white transition hover:bg-[#A84D5F] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          aria-label={`Remove one ${item.name}`}
                          onClick={() => changeQty(item.id, -1)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#111827] transition hover:bg-[#FDF2F4] cursor-pointer"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-5 text-center font-mono text-sm font-bold text-[#111827] tabular-nums">
                          {qty}
                        </span>
                        <button
                          type="button"
                          aria-label={`Add one ${item.name}`}
                          disabled={qty >= 20}
                          onClick={() => changeQty(item.id, 1)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#C9687A] text-white transition hover:bg-[#A84D5F] disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Optional Note Box (shown when items selected) */}
        {cartItems.length > 0 && isApprovedPlayer && (
          <form onSubmit={handlePlaceOrder} className="pt-1">
            <label className="block space-y-1 text-xs font-medium text-[#111827]">
              Kitchen note (optional)
              <input
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="No ice, less spicy, extra napkins…"
                className="w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#111827] placeholder:text-[#6B7280] outline-none focus:border-[#C9687A] focus:bg-white focus:ring-2 focus:ring-[#C9687A]/15"
              />
            </label>
          </form>
        )}
      </main>

      {/* Sticky Order Bar */}
      {cartItems.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#F6D8DD] bg-white/95 px-3 py-3 shadow-[0_-10px_28px_-10px_rgba(15,23,42,0.18)] backdrop-blur-md">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#111827]">
                {cartCount} {cartCount === 1 ? "item" : "items"} ·{" "}
                <span className="text-[#A84D5F]">Complimentary</span>
              </p>
              <p className="truncate text-[11px] text-[#4B5563]">
                {isApprovedPlayer
                  ? `Deliver to: ${resolvedTable}${resolvedSeat ? ` · ${resolvedSeat}` : ""}`
                  : "Sign in to send order to kitchen"}
              </p>
            </div>
            <Button
              variant="primary"
              size="md"
              isLoading={isSubmitting}
              leftIcon={
                user ? (
                  <ShoppingBag className="h-4 w-4" />
                ) : (
                  <LogIn className="h-4 w-4" />
                )
              }
              onClick={() => void handlePlaceOrder()}
            >
              {!user
                ? "Sign In & Order"
                : isSubmitting
                  ? "Sending…"
                  : "Place Order"}
            </Button>
          </div>
        </div>
      )}

      {/* Live Orders Drawer */}
      {ordersDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="My food orders"
        >
          <div
            className="fixed inset-0 bg-[#111827]/45 backdrop-blur-[2px]"
            onClick={() => setOrdersDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex max-h-[80vh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-[#E5E7EB] bg-white shadow-xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F8FAFC] px-5 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-[#111827]">
                  My Orders
                </h2>
                <p className="text-[11px] text-[#4B5563]">
                  Live kitchen &amp; bar status
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOrdersDrawerOpen(false)}
                aria-label="Close orders"
                className="rounded-lg p-1.5 text-[#4B5563] hover:bg-[#FDF2F4] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
              {orders.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#4B5563]">
                  No orders yet. Pick items from the menu to order!
                </p>
              ) : (
                orders.map((order) => (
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
                        <p className="text-[11px] text-[#4B5563]">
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
                    <ul className="mt-2 space-y-1 border-t border-[#E5E7EB] pt-2">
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
                  </article>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      <MenuQrScannerModal open={scannerOpen} onClose={() => setScannerOpen(false)} />
    </div>
  );
}

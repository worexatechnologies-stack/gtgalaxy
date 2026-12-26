"use client";

import * as React from "react";
import {
  ArrowLeft,
  ArrowRight,
  Box,
  CheckCircle2,
  Coffee,
  Crown,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  Spade,
  Trash2,
  Users,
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
  StatusBadge,
} from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { readUrlParam, setUrlParams } from "@/hooks/useUrlQueryState";
import { FoodThumbnail } from "@/features/orders/FoodThumbnail";
import { type MenuItem } from "@/features/orders/types";
import { BookedSeatMap, formatChairReadable } from "./BookedSeatMap";
import {
  Poker3DSeatSelector,
  type FloorChair,
  type FloorTable,
} from "./Poker3DSeatSelector";

export type ClubTableSummary = {
  id: string;
  number: string;
  name: string;
  game: string;
  stakes: string;
  seats: number;
  occupiedSeats?: number;
  openSeats?: number;
  image: string;
  active: boolean;
};

export type TableRequestSummary = {
  id: string;
  table_id: string;
  table_label: string;
  status: "PENDING_REVIEW" | "APPROVED" | "REJECTED";
};

type MySeatBooking = {
  id: string;
  zone: "VIP" | "NORMAL";
  tableId: string;
  tableLabel: string;
  chairs: string[];
  totalFoodAmount: number;
  checkedInAt: string | null;
  createdAt: string;
};

interface MemberTableRequestProps {
  onDataChange?: (
    tables: ClubTableSummary[],
    activeRequest: TableRequestSummary | null,
    activeBookingPreview?: {
      id: string;
      zone: "VIP" | "NORMAL";
      tableLabel: string;
      chairs: string[];
      checkedInAt: string | null;
    } | null
  ) => void;
  onOrderFood?: () => void;
}

export function MemberTableRequest({
  onDataChange,
  onOrderFood,
}: MemberTableRequestProps) {
  const [zone, setZone] = React.useState<"VIP" | "NORMAL">("VIP");
  const [bookingStep, setBookingStep] = React.useState<"SEATS" | "FOOD">("SEATS");
  const [selectedChairs, setSelectedChairs] = React.useState<{
    tableId: string;
    tableLabel: string;
    chairs: FloorChair[];
  }>({ tableId: "", tableLabel: "", chairs: [] });

  React.useEffect(() => {
    const syncFromUrl = () => {
      setZone(readUrlParam("zone", ["VIP", "NORMAL"] as const, "VIP"));
      setBookingStep(readUrlParam("step", ["SEATS", "FOOD"] as const, "SEATS"));
    };
    void Promise.resolve().then(syncFromUrl);
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  const changeZone = React.useCallback((next: "VIP" | "NORMAL") => {
    setZone(next);
    setBookingStep("SEATS");
    setSelectedChairs({ tableId: "", tableLabel: "", chairs: [] });
    setUrlParams({ zone: next === "VIP" ? null : next, step: null });
  }, [setSelectedChairs]);

  const changeStep = React.useCallback((next: "SEATS" | "FOOD") => {
    setBookingStep(next);
    setUrlParams({ step: next === "SEATS" ? null : next });
  }, []);
  const [vipTables, setVipTables] = React.useState<FloorTable[]>([]);
  const [normalTables, setNormalTables] = React.useState<FloorTable[]>([]);
  const [menu, setMenu] = React.useState<MenuItem[]>([]);
  const [myBookings, setMyBookings] = React.useState<MySeatBooking[]>([]);
  const [foodCart, setFoodCart] = React.useState<Record<string, number>>({});
  const [foodFilter, setFoodFilter] = React.useState<"ALL" | "FOOD" | "DRINK">(
    "ALL"
  );
  const [note, setNote] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [cancellingId, setCancellingId] = React.useState("");
  const [showBooked3D, setShowBooked3D] = React.useState(false);
  const [loadError, setLoadError] = React.useState(false);

  const onDataChangeRef = React.useRef(onDataChange);
  React.useEffect(() => {
    onDataChangeRef.current = onDataChange;
  }, [onDataChange]);

  const load = React.useCallback(async () => {
    const response = await fetch("/api/bookings/floor-plan", {
      cache: "no-store",
    });
    const result = (await response.json()) as {
      vipTables?: FloorTable[];
      normalTables?: FloorTable[];
      menu?: MenuItem[];
      myBookings?: MySeatBooking[];
      error?: string;
    };
    if (!response.ok) {
      throw new Error(result.error || "Could not load 3D floor plan.");
    }
    const nextVip = result.vipTables ?? [];
    const nextNormal = result.normalTables ?? [];
    const nextBookings = result.myBookings ?? [];
    setVipTables(nextVip);
    setNormalTables(nextNormal);
    setMenu(result.menu ?? []);
    setMyBookings(nextBookings);
    setLoadError(false);
    toast.dismiss("floor-plan-error");

    // Drop any selected chairs if user already has an active booking or chairs were booked
    const allTables = [...nextVip, ...nextNormal];
    setSelectedChairs((prev) => {
      if (nextBookings.length > 0) {
        return { tableId: "", tableLabel: "", chairs: [] };
      }
      if (!prev.chairs.length) return prev;
      const t = allTables.find((item) => item.id === prev.tableId);
      if (!t) return { tableId: "", tableLabel: "", chairs: [] };
      const stillFree = prev.chairs.filter((ch) => {
        const live = t.chairs.find((c) => c.id === ch.id);
        return live && live.status === "AVAILABLE";
      });
      if (stillFree.length !== prev.chairs.length) {
        toast.info("A chair in your selection was just booked by another guest.");
      }
      return stillFree.length
        ? { ...prev, chairs: stillFree }
        : { tableId: "", tableLabel: "", chairs: [] };
    });

    const summaries: ClubTableSummary[] = allTables.map((t) => ({
      id: t.id,
      number: t.number,
      name: t.name,
      game: t.game,
      stakes: t.stakes,
      seats: t.seats,
      openSeats: t.chairs.filter((c) => c.status === "AVAILABLE").length,
      image: "",
      active: t.active,
    }));
    const firstBooking = nextBookings[0] ?? null;
    const latestBooking = firstBooking
      ? {
          id: firstBooking.id,
          table_id: firstBooking.tableId,
          table_label: firstBooking.tableLabel,
          status: "APPROVED" as const,
        }
      : null;
    try {
      onDataChangeRef.current?.(
        summaries,
        latestBooking,
        firstBooking
          ? {
              id: firstBooking.id,
              zone: firstBooking.zone,
              tableLabel: firstBooking.tableLabel,
              chairs: firstBooking.chairs,
              checkedInAt: firstBooking.checkedInAt,
            }
          : null
      );
    } catch (callbackError) {
      console.error("Could not sync floor plan summary with parent view.", callbackError);
    }
  }, [setSelectedChairs]);

  useRealtimeRefresh(
    ["seat.updated", "booking.updated", "club.tables.updated", "menu.updated"],
    load
  );

  React.useEffect(() => {
    let active = true;
    const loadWithRetry = async () => {
      try {
        await load();
      } catch (firstError) {
        if (!active) return;
        await new Promise((resolve) => window.setTimeout(resolve, 600));
        if (!active) return;
        try {
          await load();
        } catch {
          throw firstError;
        }
      }
    };
    void Promise.resolve()
      .then(loadWithRetry)
      .catch((error: unknown) => {
        console.error("Failed to load 3D seat selector.", error);
        if (active) {
          setLoadError(true);
          toast.error("3D floor plan could not be loaded.", {
            id: "floor-plan-error",
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [load]);

  const activeBooking = myBookings[0] ?? null;
  const hasActiveBooking = Boolean(activeBooking);

  const handleToggleChair = (table: FloorTable, chair: FloorChair) => {
    if (hasActiveBooking && activeBooking) {
      toast.info(
        `You already booked ${activeBooking.chairs.join(", ")}. Release your active booking first to book another seat.`
      );
      return;
    }

    if (chair.status === "BOOKED") {
      toast.error(`${chair.label} is already booked.`);
      return;
    }

    setSelectedChairs((prev) => {
      const exists = prev.chairs.some((c) => c.id === chair.id);
      if (!exists && prev.chairs.length > 0) {
        toast.info(`One seat per person. Selection changed to ${chair.label}.`);
      }
      const nextChairs = exists ? [] : [chair];
      return {
        tableId: nextChairs.length ? table.id : "",
        tableLabel: nextChairs.length ? `${table.number} · ${table.name}` : "",
        chairs: nextChairs,
      };
    });
  };

  const changeFoodQty = (itemId: string, delta: number) => {
    setFoodCart((prev) => {
      const nextQty = Math.min(20, Math.max(0, (prev[itemId] ?? 0) + delta));
      const next = { ...prev };
      if (nextQty === 0) delete next[itemId];
      else next[itemId] = nextQty;
      return next;
    });
  };

  const foodEntries = menu
    .filter((m) => (foodCart[m.id] ?? 0) > 0)
    .map((m) => ({ item: m, quantity: foodCart[m.id] }));

  const handleConfirmBooking = async () => {
    if (hasActiveBooking) {
      toast.error(
        "Only one active booking is allowed per player. Release your current booking first."
      );
      return;
    }

    if (selectedChairs.chairs.length === 0) {
      toast.error("Select one available chair for your seat.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/bookings/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chairIds: selectedChairs.chairs.map((c) => c.id),
          foodItems: foodEntries.map((e) => ({
            menuItemId: e.item.id,
            quantity: e.quantity,
          })),
          note: note.trim(),
        }),
      });
      const result = (await response.json()) as {
        error?: string;
        booking?: { chairs: string[]; tableLabel: string };
      };
      if (!response.ok) {
        throw new Error(result.error || "Could not confirm booking.");
      }

      setSelectedChairs({ tableId: "", tableLabel: "", chairs: [] });
      setFoodCart({});
      setNote("");
      changeStep("SEATS");
      await load();
      toast.success(
        `Booked seat ${result.booking?.chairs.join(", ")} at ${result.booking?.tableLabel}!`
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Booking failed. Please try again."
      );
      await load().catch(() => undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    setCancellingId(bookingId);
    try {
      const response = await fetch(`/api/bookings/${bookingId}`, {
        method: "DELETE",
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || "Could not cancel booking.");
      }
      await load();
      toast.success("Booking cancelled and chairs released.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not cancel booking."
      );
    } finally {
      setCancellingId("");
    }
  };

  const vipOpenCount = vipTables.reduce(
    (sum, t) => sum + t.chairs.filter((c) => c.status === "AVAILABLE").length,
    0
  );
  const normalOpenCount = normalTables.reduce(
    (sum, t) => sum + t.chairs.filter((c) => c.status === "AVAILABLE").length,
    0
  );
  const vipSeatCount = vipTables.reduce((sum, table) => sum + table.seats, 0);
  const normalSeatCount = normalTables.reduce((sum, table) => sum + table.seats, 0);

  const activeTables = zone === "VIP" ? vipTables : normalTables;
  const visibleMenu =
    foodFilter === "ALL"
      ? menu
      : menu.filter((item) => item.category === foodFilter);
  const totalFoodCount = foodEntries.reduce((sum, e) => sum + e.quantity, 0);

  // If the member already has an active seat booking, show one simple card with exact seat map + 3D toggle
  if (!loading && hasActiveBooking && activeBooking) {
    const bookedTable =
      [...vipTables, ...normalTables].find(
        (t) => t.id === activeBooking.tableId
      ) ?? null;

    return (
      <section aria-label="Your booked table" className="mx-auto max-w-3xl">
        <Card className="overflow-hidden border-[#E8C6BE] bg-[#FFFCF8] shadow-[0_12px_30px_-10px_rgba(146,80,91,0.16)]">
          <div className="flex items-center justify-between border-b border-[#E8D5CF] bg-gradient-to-r from-[#C87D87] via-[#B76E79] to-[#CA828C] px-5 py-3.5 text-white">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <h2 className="font-serif text-lg font-semibold">
                Your Booked Table
              </h2>
            </div>
            <span className="rounded-full bg-white/20 px-2.5 py-0.5 font-mono text-xs font-semibold">
              {activeBooking.zone} ZONE
            </span>
          </div>

          <CardContent className="space-y-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-[#49363A]">
                  {activeBooking.tableLabel}
                </h3>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#806C6D]">
                  <span>
                    Booked{" "}
                    {new Date(activeBooking.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  <span className="text-[#D9A0A8]">•</span>
                  <span className="inline-flex items-center gap-1 font-medium text-[#92505B]">
                    <MapPin className="h-3 w-3" />
                    Gandhi Bazaar
                  </span>
                </p>
              </div>
              <StatusBadge
                label={activeBooking.checkedInAt ? "Checked In" : "Seat Confirmed"}
                variant="success"
              />
            </div>

            <div className="rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-[#806C6D]">
                    Your Seat(s)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {activeBooking.chairs.map((label) => (
                      <span
                        key={label}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#B76E79] px-3 py-1 text-xs font-bold text-white"
                      >
                        <span>{formatChairReadable(label)}</span>
                        <span className="font-mono text-[10px] text-[#FFF8F0]/85">
                          ({label})
                        </span>
                      </span>
                    ))}
                  </div>
                </div>

                {bookedTable && (
                  <button
                    type="button"
                    onClick={() => setShowBooked3D((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D9A0A8] bg-[#FFFCF8] px-3 py-1.5 text-xs font-semibold text-[#92505B] transition hover:bg-[#F5EBDD] cursor-pointer"
                  >
                    <Box className="h-3.5 w-3.5" />
                    {showBooked3D ? "Show Seat Map" : "View in 3D"}
                  </button>
                )}
              </div>

              {showBooked3D && bookedTable ? (
                <Poker3DSeatSelector
                  key={`booked-${bookedTable.id}`}
                  zone={bookedTable.zone}
                  tables={[bookedTable]}
                  selectedChairIds={[]}
                  bookingLocked
                  readOnlyLabel="Your Seat"
                  onToggleChair={() => {}}
                />
              ) : (
                <BookedSeatMap
                  tableName={activeBooking.tableLabel}
                  zone={activeBooking.zone}
                  highlightedChairLabels={activeBooking.chairs}
                  table={bookedTable}
                  highlightLegendLabel="Your Seat"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {onOrderFood && (
                <Button
                  variant="primary"
                  size="lg"
                  className="flex-1 rounded-full sm:flex-initial"
                  leftIcon={<Coffee className="h-4 w-4" />}
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                  onClick={onOrderFood}
                >
                  Order Food to This Table
                </Button>
              )}
              {!activeBooking.checkedInAt && (
                <Button
                  variant="outline"
                  size="lg"
                  className="rounded-full"
                  isLoading={cancellingId === activeBooking.id}
                  leftIcon={<Trash2 className="h-4 w-4 text-[#A94452]" />}
                  onClick={() => void handleCancelBooking(activeBooking.id)}
                >
                  Release Seats
                </Button>
              )}
            </div>
            {activeBooking.checkedInAt && (
              <p className="text-xs text-[#806C6D]">
                To check out and release your seat, please visit Reception.
              </p>
            )}
          </CardContent>
        </Card>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="zone-booking-heading"
      className={`space-y-4 ${selectedChairs.chairs.length > 0 ? "pb-24 lg:pb-2" : ""}`}
    >
      {/* Area Location Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E8D5CF] bg-[#FFFCF8] px-4 py-2.5 text-xs shadow-2xs">
        <div className="inline-flex items-center gap-2 font-semibold text-[#49363A]">
          <span className="grid h-6 w-6 place-items-center rounded-lg bg-[#F5EBDD] text-[#92505B]">
            <MapPin className="h-3.5 w-3.5" />
          </span>
          <span>GT Galaxy · Gandhi Bazaar</span>
        </div>
        <span className="rounded-full border border-[#E8C6BE] bg-[#F5EBDD] px-2.5 py-0.5 text-[11px] font-medium text-[#92505B]">
          Gandhi Bazaar Area
        </span>
      </div>

      {/* Simple Zone Picker (VIP vs Normal) */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
        <button
          type="button"
          onClick={() => changeZone("VIP")}
          className={`flex min-w-0 flex-col justify-between gap-2 rounded-2xl border p-3 text-left transition cursor-pointer sm:flex-row sm:items-center sm:p-3.5 ${
            zone === "VIP"
              ? "border-[#B76E79] bg-[#B76E79] text-white shadow-[0_10px_24px_-8px_rgba(146,80,91,0.35)]"
              : "border-[#E8D5CF] bg-[#FFFCF8] text-[#49363A] hover:border-[#B76E79]"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <span
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl sm:h-10 sm:w-10 ${
                zone === "VIP"
                  ? "bg-[#FFF8F0] text-[#92505B]"
                  : "bg-[#F5EBDD] text-[#92505B]"
              }`}
            >
              <Crown className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold sm:text-base">
                VIP Zone
              </p>
              <p
                className={`truncate text-[11px] sm:text-xs ${
                  zone === "VIP" ? "text-[#FFF8F0]/90" : "text-[#806C6D]"
                }`}
              >
                {vipTables.length} Table{vipTables.length === 1 ? "" : "s"} · {vipSeatCount} Seat{vipSeatCount === 1 ? "" : "s"}
              </p>
            </div>
          </div>
          <span
            className={`self-start rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold sm:self-center sm:text-xs ${
              zone === "VIP"
                ? "border border-[#FFF8F0]/40 bg-[#92505B]/45 text-[#FFF8F0]"
                : "border border-[#D9A0A8] bg-[#F5EBDD] text-[#92505B]"
            }`}
          >
            {loading ? "…" : `${vipOpenCount}/${vipSeatCount} open`}
          </span>
        </button>

        <button
          type="button"
          onClick={() => changeZone("NORMAL")}
          className={`flex min-w-0 flex-col justify-between gap-2 rounded-2xl border p-3 text-left transition cursor-pointer sm:flex-row sm:items-center sm:p-3.5 ${
            zone === "NORMAL"
              ? "border-[#B76E79] bg-[#B76E79] text-white shadow-[0_10px_24px_-8px_rgba(146,80,91,0.35)]"
              : "border-[#E8D5CF] bg-[#FFFCF8] text-[#49363A] hover:border-[#B76E79]"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <span
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl sm:h-10 sm:w-10 ${
                zone === "NORMAL"
                  ? "bg-[#FFF8F0] text-[#92505B]"
                  : "bg-[#F5EBDD] text-[#92505B]"
              }`}
            >
              <Users className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold sm:text-base">
                Normal Zone
              </p>
              <p
                className={`truncate text-[11px] sm:text-xs ${
                  zone === "NORMAL" ? "text-[#FFF8F0]/90" : "text-[#806C6D]"
                }`}
              >
                {normalTables.length} Table{normalTables.length === 1 ? "" : "s"} · {normalSeatCount} Seat{normalSeatCount === 1 ? "" : "s"}
              </p>
            </div>
          </div>
          <span
            className={`self-start rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold sm:self-center sm:text-xs ${
              zone === "NORMAL"
                ? "border border-[#FFF8F0]/40 bg-[#92505B]/45 text-[#FFF8F0]"
                : "border border-[#D9A0A8] bg-[#F5EBDD] text-[#92505B]"
            }`}
          >
            {loading ? "…" : `${normalOpenCount}/${normalSeatCount} open`}
          </span>
        </button>
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-[#D9A0A8] bg-[#FDF2F3] p-4 text-sm text-[#92505B]"
        >
          <span>Could not load live 3D seat layout.</span>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            Try again
          </Button>
        </div>
      )}

      {/* Main Responsive Split: Step Workspace (8 cols) + Sticky Booking Summary (4 cols) */}
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-8">
          {bookingStep === "SEATS" ? (
            <Card className="border-[#E8D5CF] bg-[#FFFCF8] shadow-[0_6px_22px_-10px_rgba(146,80,91,0.12)]">
              <CardHeader className="border-[#E8D5CF] py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle id="zone-booking-heading" className="text-base text-[#49363A]">
                      {zone === "VIP" ? "VIP Zone" : "Normal Zone"} — {activeTables.length} table{activeTables.length === 1 ? "" : "s"} ({activeTables.reduce((sum, table) => sum + table.seats, 0)} seats)
                    </CardTitle>
                    <CardDescription className="text-xs text-[#806C6D]">
                      Choose one available chair in 3D or use the quick buttons below.
                    </CardDescription>
                  </div>
                  <StatusBadge
                    label={
                      hasActiveBooking
                        ? "Booking Active"
                        : selectedChairs.chairs.length
                          ? "1 seat selected"
                          : "Choose 1 seat"
                    }
                    variant={
                      hasActiveBooking
                        ? "success"
                        : selectedChairs.chairs.length
                          ? "gold"
                          : "neutral"
                    }
                  />
                </div>
              </CardHeader>
              <CardContent className="p-3 sm:p-4">
                {loading ? (
                  <div className="h-[280px] animate-pulse rounded-2xl bg-[#F5EBDD]" />
                ) : (
                  <Poker3DSeatSelector
                    key={zone}
                    zone={zone}
                    tables={activeTables}
                    selectedChairIds={selectedChairs.chairs.map((c) => c.id)}
                    bookingLocked={hasActiveBooking}
                    onToggleChair={handleToggleChair}
                  />
                )}
              </CardContent>
            </Card>
          ) : (
            <Card className="border-[#E8D5CF] bg-[#FFFCF8] shadow-[0_6px_22px_-10px_rgba(146,80,91,0.12)]">
              <CardHeader className="border-[#E8D5CF] py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div>
                    <CardTitle className="text-base text-[#49363A]">
                      Pre-Book Food &amp; Drinks (Free)
                    </CardTitle>
                    <CardDescription className="text-xs text-[#806C6D]">
                      Complimentary — served freshly to your seat when you arrive.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] p-0.5 text-xs font-semibold">
                      {(["ALL", "FOOD", "DRINK"] as const).map((tab) => (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => setFoodFilter(tab)}
                          className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                            foodFilter === tab
                              ? "bg-[#B76E79] text-white"
                              : "text-[#806C6D] hover:text-[#49363A]"
                          }`}
                        >
                          {tab === "ALL"
                            ? "All"
                            : tab === "FOOD"
                              ? "Food"
                              : "Drinks"}
                        </button>
                      ))}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
                      onClick={() => changeStep("SEATS")}
                    >
                      Seats
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-3 sm:p-4">
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {visibleMenu.map((item) => {
                    const qty = foodCart[item.id] ?? 0;
                    return (
                      <div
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
                              <p className="mt-0.5 line-clamp-1 text-[11px] text-[#806C6D]">
                                {item.description}
                              </p>
                            )}
                            <span className="mt-1 inline-flex items-center rounded-full border border-[#D9A0A8] bg-[#F5EBDD] px-2 py-0.5 text-[10px] font-semibold text-[#92505B]">
                              Free
                            </span>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!qty}
                            aria-label={`Remove one ${item.name}`}
                            onClick={() => changeFoodQty(item.id, -1)}
                            className="grid h-8 w-8 place-items-center rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] text-[#49363A] hover:bg-[#F5EBDD] disabled:opacity-35 cursor-pointer"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-5 text-center text-sm font-bold text-[#49363A] tabular-nums">
                            {qty}
                          </span>
                          <button
                            type="button"
                            aria-label={`Add one ${item.name}`}
                            onClick={() => changeFoodQty(item.id, 1)}
                            className="grid h-8 w-8 place-items-center rounded-lg bg-[#B76E79] text-white hover:bg-[#92505B] cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Always-Visible Summary & Checkout Card */}
        <div className="min-w-0 lg:col-span-4 lg:sticky lg:top-20">
          {hasActiveBooking && activeBooking ? (
            <Card className="border-[#D9A0A8] bg-[#FFFCF8] shadow-sm">
              <CardHeader className="border-[#D9A0A8] bg-[#F5EBDD]/70 py-3.5">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base text-[#49363A]">
                    <CheckCircle2 className="h-4 w-4 text-[#92505B]" />
                    Active Booking
                  </CardTitle>
                  <span className="rounded-full bg-[#B76E79] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                    {activeBooking.zone}
                  </span>
                </div>
                <CardDescription className="text-xs text-[#92505B]">
                  One table and one seat per player. Release the booking before choosing another.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3.5 p-4 text-xs">
                <div className="space-y-2 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#806C6D]">Area</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#92505B]">
                      <MapPin className="h-3 w-3" />
                      Gandhi Bazaar
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#806C6D]">Table</span>
                    <span className="truncate font-semibold text-[#49363A]">
                      {activeBooking.tableLabel}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#806C6D]">Booked Seat</span>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {activeBooking.chairs.map((label) => (
                        <span
                          key={label}
                          className="rounded-lg bg-[#B76E79] px-2 py-1 font-mono text-[11px] font-bold text-white"
                        >
                          {label}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-[#E8D5CF] pt-2">
                    <span className="text-[#806C6D]">Door Status</span>
                    <StatusBadge
                      label={
                        activeBooking.checkedInAt
                          ? "Checked In"
                          : "Pending Check-In"
                      }
                      variant="success"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  {onOrderFood && (
                    <Button
                      variant="primary"
                      size="lg"
                      className="w-full"
                      leftIcon={<Coffee className="h-4 w-4" />}
                      onClick={onOrderFood}
                    >
                      Order Food to Your Seat
                    </Button>
                  )}
                  {!activeBooking.checkedInAt && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      isLoading={cancellingId === activeBooking.id}
                      leftIcon={<Trash2 className="h-3.5 w-3.5 text-[#A94452]" />}
                      onClick={() => void handleCancelBooking(activeBooking.id)}
                    >
                      Release Booking to Change Seats
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="border-[#E8C6BE] bg-[#FFFCF8] shadow-[0_8px_24px_-10px_rgba(146,80,91,0.14)]">
              <CardHeader className="border-[#E8D5CF] bg-[#FFF8F0] py-3.5">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base text-[#49363A]">
                    <Spade className="h-4 w-4 text-[#B76E79]" />
                    Booking Summary
                  </CardTitle>
                  <span className="rounded-full bg-[#B76E79] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                    {zone}
                  </span>
                </div>
              </CardHeader>

              <CardContent className="space-y-3.5 p-4 text-xs">
                <div className="space-y-2 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#806C6D]">Area</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#92505B]">
                      <MapPin className="h-3 w-3" />
                      Gandhi Bazaar
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#806C6D]">Table</span>
                    <span className="truncate font-semibold text-[#49363A]">
                      {selectedChairs.tableLabel || "Not selected yet"}
                    </span>
                  </div>

                  <div>
                    <span className="text-[#806C6D]">Selected Seat</span>
                    {selectedChairs.chairs.length > 0 ? (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {selectedChairs.chairs
                          .slice()
                          .sort((a, b) => a.chairNumber - b.chairNumber)
                          .map((chair) => (
                            <button
                              key={chair.id}
                              type="button"
                              onClick={() => {
                                const tbl = activeTables.find(
                                  (t) => t.id === selectedChairs.tableId
                                );
                                if (tbl) handleToggleChair(tbl, chair);
                              }}
                              title={`Remove ${chair.label}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D9A0A8] bg-[#F5EBDD] px-2 py-1 font-mono text-[11px] font-semibold text-[#92505B] hover:bg-[#E8C6BE]/60 cursor-pointer"
                            >
                              {chair.label}
                              <X className="h-3 w-3 text-[#92505B]" />
                            </button>
                          ))}
                      </div>
                    ) : (
                      <p className="mt-1 text-[#806C6D]">
                        Tap one available chair to select your seat.
                      </p>
                    )}
                  </div>
                </div>

                {/* Pre-booked Food Preview */}
                <div className="space-y-2 rounded-xl border border-[#E8D5CF] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#49363A]">
                      Food Pre-Order ({totalFoodCount})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        changeStep(bookingStep === "FOOD" ? "SEATS" : "FOOD")
                      }
                      className="inline-flex items-center gap-1 font-semibold text-[#92505B] hover:underline cursor-pointer"
                    >
                      {bookingStep === "FOOD" ? (
                        <>
                          <ArrowLeft className="h-3 w-3" />
                          Back to Seats
                        </>
                      ) : (
                        <>
                          {foodEntries.length ? "Edit Food" : "+ Add Food"}
                          <ArrowRight className="h-3 w-3" />
                        </>
                      )}
                    </button>
                  </div>

                  {foodEntries.length > 0 ? (
                    <div className="space-y-1.5 border-t border-[#E8D5CF] pt-2">
                      {foodEntries.map(({ item, quantity }) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 text-[#49363A]"
                        >
                          <span className="truncate">
                            {quantity}× {item.name}
                          </span>
                          <span className="shrink-0 text-[11px] font-semibold text-[#92505B]">
                            Free
                          </span>
                        </div>
                      ))}
                      <input
                        maxLength={200}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Kitchen note (optional)"
                        className="mt-1.5 w-full rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] px-2.5 py-1.5 text-xs text-[#49363A] placeholder:text-[#A18B8C] outline-none focus:border-[#B76E79]"
                      />
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#806C6D]">
                      Complimentary — confirm your seat now or add free food/drinks.
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-[#E8D5CF] pt-2 text-xs font-semibold">
                  <span className="text-[#806C6D]">Food &amp; Drinks</span>
                  <span className="text-[#92505B]">Complimentary (Free)</span>
                </div>

                <div className="space-y-2">
                  {bookingStep === "SEATS" && selectedChairs.chairs.length > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                      onClick={() => changeStep("FOOD")}
                    >
                      Next: Add Food &amp; Drinks (Optional)
                    </Button>
                  )}

                  <Button
                    variant="primary"
                    size="lg"
                    className="w-full"
                    isLoading={submitting}
                    disabled={selectedChairs.chairs.length === 0}
                    leftIcon={<ShoppingBag className="h-4 w-4" />}
                    onClick={() => void handleConfirmBooking()}
                  >
                    {submitting
                      ? "Confirming…"
                      : selectedChairs.chairs.length === 0
                        ? "Select a Seat First"
                        : `Confirm Seat${foodEntries.length ? " + Food" : ""}`}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Mobile / Tablet Sticky Quick Checkout Bar (sits cleanly above mobile bottom nav) */}
      {!hasActiveBooking && selectedChairs.chairs.length > 0 && (
        <div className="fixed inset-x-0 bottom-[56px] z-30 border-t border-[#E8C6BE] bg-[#FFFCF8]/95 px-3 py-2.5 shadow-[0_-8px_24px_-8px_rgba(146,80,91,0.16)] backdrop-blur-md md:bottom-0 lg:hidden">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="truncate font-mono text-xs font-bold text-[#92505B]">
                {selectedChairs.chairs
                  .map((c) => c.label)
                  .sort()
                  .join(", ")}
              </p>
              <p className="text-[11px] text-[#806C6D]">
                {selectedChairs.chairs.length} seat
                {selectedChairs.chairs.length === 1 ? "" : "s"}
                {foodEntries.length > 0 && ` · ${totalFoodCount} food (Free)`}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  changeStep(bookingStep === "FOOD" ? "SEATS" : "FOOD")
                }
              >
                {bookingStep === "FOOD" ? "Seats" : "+ Food"}
              </Button>
              <Button
                variant="primary"
                size="sm"
                isLoading={submitting}
                onClick={() => void handleConfirmBooking()}
              >
                Confirm
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

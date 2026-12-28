"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { gsap } from "gsap";
import {
  ArrowLeft,
  ArrowRight,
  Box,
  CheckCircle2,
  Clock,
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
import { formatINR } from "@/utils";
import { BookedSeatMap, formatChairReadable } from "./BookedSeatMap";
import type { FloorChair, FloorTable } from "./Poker3DSeatSelector";

const Poker3DSeatSelector = dynamic(
  () =>
    import("./Poker3DSeatSelector").then((mod) => mod.Poker3DSeatSelector),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[310px] w-full flex-col items-center justify-center gap-2.5 rounded-2xl border border-[#F0B8C2] bg-[#2a231f]/85 text-sm font-medium text-[#fff7e8] sm:h-[420px] lg:h-[500px]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#e6b95a]/30 border-t-[#e6b95a]" />
        <span>Loading 3D seating environment…</span>
      </div>
    ),
  }
);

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

type MyWaitlistEntry = {
  id: string;
  tableId: string;
  tableLabel: string;
  zone: "VIP" | "NORMAL";
  queuePosition: number;
  totalWaiting: number;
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
  const [venueName, setVenueName] = React.useState("GT Galaxy · Gandhi Bazaar");
  const [maxSeatsPerBooking, setMaxSeatsPerBooking] = React.useState(1);
  const [holdExpiresAt, setHoldExpiresAt] = React.useState<string | null>(null);
  const [holdNowMs, setHoldNowMs] = React.useState<number>(0);
  const [holdingSeats, setHoldingSeats] = React.useState(false);
  const [confirmationPulseIds, setConfirmationPulseIds] = React.useState<string[]>([]);
  const [inspectedChair, setInspectedChair] = React.useState<{
    tableName: string;
    chair: FloorChair;
  } | null>(null);
  const summaryPanelRef = React.useRef<HTMLDivElement | null>(null);
  const holdAbortRef = React.useRef<AbortController | null>(null);

  React.useEffect(() => {
    const syncFromUrl = () => {
      setZone(readUrlParam("zone", ["VIP", "NORMAL"] as const, "VIP"));
      setBookingStep(readUrlParam("step", ["SEATS", "FOOD"] as const, "SEATS"));
    };
    void Promise.resolve().then(syncFromUrl);
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  const releaseServerHolds = React.useCallback(async () => {
    try {
      await fetch("/api/bookings/holds", { method: "DELETE" });
    } catch {
      // Non-blocking cleanup
    }
    setHoldExpiresAt(null);
  }, []);

  const changeZone = React.useCallback((next: "VIP" | "NORMAL") => {
    setZone(next);
    setBookingStep("SEATS");
    setInspectedChair(null);
    setSelectedChairs({ tableId: "", tableLabel: "", chairs: [] });
    void releaseServerHolds();
    setUrlParams({ zone: next === "VIP" ? null : next, step: null });
  }, [releaseServerHolds]);

  const changeStep = React.useCallback((next: "SEATS" | "FOOD") => {
    setBookingStep(next);
    setUrlParams({ step: next === "SEATS" ? null : next });
  }, []);
  const [vipTables, setVipTables] = React.useState<FloorTable[]>([]);
  const [normalTables, setNormalTables] = React.useState<FloorTable[]>([]);
  const [menu, setMenu] = React.useState<MenuItem[]>([]);
  const [myBookings, setMyBookings] = React.useState<MySeatBooking[]>([]);
  const [myWaitlist, setMyWaitlist] = React.useState<MyWaitlistEntry | null>(null);
  const [waitlistBusyId, setWaitlistBusyId] = React.useState("");
  const [foodCart, setFoodCart] = React.useState<Record<string, number>>({});
  const [foodFilter, setFoodFilter] = React.useState<"ALL" | "FOOD" | "DRINK">(
    "ALL"
  );
  const [note, setNote] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [cancellingId, setCancellingId] = React.useState("");
  const [showBooked3D, setShowBooked3D] = React.useState(true);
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
      venueName?: string;
      maxSeatsPerBooking?: number;
      vipTables?: FloorTable[];
      normalTables?: FloorTable[];
      menu?: MenuItem[];
      myWaitlist?: MyWaitlistEntry | null;
      myBookings?: MySeatBooking[];
      error?: string;
    };
    if (!response.ok) {
      throw new Error(result.error || "Could not load 3D floor plan.");
    }
    const nextVip = result.vipTables ?? [];
    const nextNormal = result.normalTables ?? [];
    const nextBookings = result.myBookings ?? [];
    if (result.venueName) setVenueName(result.venueName);
    if (
      typeof result.maxSeatsPerBooking === "number" &&
      result.maxSeatsPerBooking >= 1
    ) {
      setMaxSeatsPerBooking(Math.min(result.maxSeatsPerBooking, 1));
    }
    setVipTables(nextVip);
    setNormalTables(nextNormal);
    setMenu(result.menu ?? []);
    setMyBookings(nextBookings);
    setMyWaitlist(result.myWaitlist ?? null);
    setLoadError(false);
    toast.dismiss("floor-plan-error");

    // Reconcile locally selected chairs against live bookings & holds
    const allTables = [...nextVip, ...nextNormal];
    setSelectedChairs((prev) => {
      if (nextBookings.length > 0) {
        return { tableId: "", tableLabel: "", chairs: [] };
      }
      if (!prev.chairs.length) return prev;
      const t = allTables.find((item) => item.id === prev.tableId);
      if (!t) return { tableId: "", tableLabel: "", chairs: [] };
      const stillFree = prev.chairs
        .map((ch) => t.chairs.find((c) => c.id === ch.id))
        .filter((live): live is FloorChair =>
          Boolean(live && live.status === "AVAILABLE")
        );
      if (stillFree.length !== prev.chairs.length) {
        toast.info(
          "A chair in your selection was just held or booked by another guest."
        );
      }
      return stillFree.length
        ? { ...prev, chairs: stillFree }
        : { tableId: "", tableLabel: "", chairs: [] };
    });

    // Hydrate hold timer if server already holds seats for this user
    if (nextBookings.length === 0) {
      const myHeld = allTables
        .flatMap((t) => t.chairs)
        .find((c) => c.heldByMe && c.holdExpiresAt);
      if (myHeld?.holdExpiresAt) {
        setHoldExpiresAt(myHeld.holdExpiresAt);
      }
    } else {
      setHoldExpiresAt(null);
    }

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
    [
      "seat.updated",
      "booking.updated",
      "waitlist.updated",
      "club.tables.updated",
      "menu.updated",
    ],
    load
  );

  const handleJoinWaitlist = async (table: FloorTable) => {
    setWaitlistBusyId(table.id);
    try {
      const response = await fetch("/api/bookings/waitlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tableId: table.id }),
      });
      const result = (await response.json()) as {
        entry?: MyWaitlistEntry;
        error?: string;
      };
      if (!response.ok || !result.entry) {
        throw new Error(result.error || "Could not join waiting list.");
      }
      setMyWaitlist(result.entry);
      toast.success(
        `Joined waiting list for ${result.entry.tableLabel} (Queue #${result.entry.queuePosition}).`
      );
      await load();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not join waiting list."
      );
      await load().catch(() => undefined);
    } finally {
      setWaitlistBusyId("");
    }
  };

  const handleLeaveWaitlist = async (entry: MyWaitlistEntry) => {
    setWaitlistBusyId(entry.id);
    try {
      const response = await fetch(`/api/bookings/waitlist/${entry.id}`, {
        method: "DELETE",
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || "Could not leave waiting list.");
      }
      setMyWaitlist(null);
      toast.info(`Left waiting list for ${entry.tableLabel}.`);
      await load();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not leave waiting list."
      );
    } finally {
      setWaitlistBusyId("");
    }
  };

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

  // GSAP subtle entrance animation for booking summary panel when selection changes
  React.useEffect(() => {
    if (!summaryPanelRef.current) return;
    gsap.fromTo(
      summaryPanelRef.current,
      { y: 6, opacity: 0.92 },
      { y: 0, opacity: 1, duration: 0.32, ease: "power2.out", clearProps: "transform" }
    );
  }, [selectedChairs.chairs.length, bookingStep, hasActiveBooking]);

  // Live temporary hold countdown timer
  const holdRemainingLabel = React.useMemo(() => {
    if (!holdExpiresAt || selectedChairs.chairs.length === 0 || holdNowMs === 0) {
      return null;
    }
    const ms = Date.parse(holdExpiresAt) - holdNowMs;
    if (!Number.isFinite(ms) || ms <= 0) return null;
    const totalSec = Math.ceil(ms / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  }, [holdExpiresAt, selectedChairs.chairs.length, holdNowMs]);

  React.useEffect(() => {
    if (!holdExpiresAt || selectedChairs.chairs.length === 0) {
      return;
    }
    const tick = () => {
      const now = Date.now();
      setHoldNowMs(now);
      const ms = Date.parse(holdExpiresAt) - now;
      if (!Number.isFinite(ms) || ms <= 0) {
        setHoldExpiresAt(null);
        setSelectedChairs({ tableId: "", tableLabel: "", chairs: [] });
        toast.info("Your temporary seat hold expired. Please re-select seats.");
        void load();
      }
    };
    const initTimer = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(timer);
    };
  }, [holdExpiresAt, selectedChairs.chairs.length, load]);

  // Release temporary holds cleanly if user navigates away before confirming
  React.useEffect(() => {
    return () => {
      holdAbortRef.current?.abort();
    };
  }, []);

  const syncSeatHolds = React.useCallback(
    async (chairIds: string[]) => {
      holdAbortRef.current?.abort();
      const controller = new AbortController();
      holdAbortRef.current = controller;
      setHoldingSeats(true);
      try {
        const response = await fetch("/api/bookings/holds", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chairIds }),
          signal: controller.signal,
        });
        const data = (await response.json()) as {
          expiresAt?: string | null;
          error?: string;
        };
        if (!response.ok) {
          throw new Error(data.error || "Could not hold selected seats.");
        }
        setHoldExpiresAt(data.expiresAt ?? null);
      } catch (error) {
        if (controller.signal.aborted) return;
        const message =
          error instanceof Error
            ? error.message
            : "Selected seat is no longer available.";
        // Don't block browsing if user isn't KYC approved yet; only warn on real conflicts
        if (!message.toLowerCase().includes("kyc")) {
          toast.error(message);
        }
        await load().catch(() => undefined);
      } finally {
        if (!controller.signal.aborted) {
          setHoldingSeats(false);
        }
      }
    },
    [load]
  );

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
    if (chair.status === "RESERVED") {
      toast.error(`${chair.label} is temporarily held by another guest.`);
      return;
    }
    if (chair.status === "UNAVAILABLE") {
      toast.error(`${chair.label} is currently unavailable.`);
      return;
    }

    setSelectedChairs((prev) => {
      const sameTable = prev.tableId === table.id;
      const exists = sameTable && prev.chairs.some((c) => c.id === chair.id);

      let nextChairs: FloorChair[];
      if (exists) {
        nextChairs = prev.chairs.filter((c) => c.id !== chair.id);
        setInspectedChair(null);
      } else if (!sameTable && prev.chairs.length > 0) {
        toast.info(`Switched selection to ${table.name}.`);
        nextChairs = [chair];
        setInspectedChair({ tableName: table.name, chair });
      } else if (prev.chairs.length >= maxSeatsPerBooking) {
        toast.info(
          "You can book only one seat per member."
        );
        return prev;
      } else {
        nextChairs = [...prev.chairs, chair];
        setInspectedChair({ tableName: table.name, chair });
      }

      void syncSeatHolds(nextChairs.map((c) => c.id));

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
      toast.error("Select at least one available chair.");
      return;
    }

    const bookedIds = selectedChairs.chairs.map((c) => c.id);
    setSubmitting(true);
    try {
      const response = await fetch("/api/bookings/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chairIds: bookedIds,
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

      setConfirmationPulseIds(bookedIds);
      setHoldExpiresAt(null);
      setInspectedChair(null);
      setSelectedChairs({ tableId: "", tableLabel: "", chairs: [] });
      setFoodCart({});
      setNote("");
      changeStep("SEATS");
      await load();
      toast.success(
        `Booked seat${bookedIds.length === 1 ? "" : "s"} ${result.booking?.chairs.join(", ")} at ${result.booking?.tableLabel}!`
      );
      window.setTimeout(() => setConfirmationPulseIds([]), 2400);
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
  const activeOpenCount = activeTables.reduce(
    (sum, t) => sum + t.chairs.filter((c) => c.status === "AVAILABLE").length,
    0
  );
  const activeBookedCount = activeTables.reduce(
    (sum, t) => sum + t.chairs.filter((c) => c.status === "BOOKED").length,
    0
  );
  const activeReservedCount = activeTables.reduce(
    (sum, t) => sum + t.chairs.filter((c) => c.status === "RESERVED").length,
    0
  );
  const totalSelectedSeatAmount = selectedChairs.chairs.reduce(
    (sum, c) => sum + (c.price ?? 0),
    0
  );
  const visibleMenu =
    foodFilter === "ALL"
      ? menu
      : menu.filter((item) => item.category === foodFilter);
  const totalFoodCount = foodEntries.reduce((sum, e) => sum + e.quantity, 0);

  const fullTablesInZone = activeTables.filter(
    (t) =>
      t.active &&
      t.chairs.length > 0 &&
      t.chairs.every((c) => c.status !== "AVAILABLE")
  );

  // If the member is currently on a table waiting list (Queue #1, #2, ...)
  if (!loading && !hasActiveBooking && myWaitlist) {
    return (
      <section aria-label="Waiting list position" className="mx-auto max-w-2xl">
        <Card className="overflow-hidden border-[#F0B8C2] bg-white shadow-[0_12px_30px_-10px_rgba(15,23,42,0.16)]">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#C9687A] px-5 py-3.5 text-white">
            <div className="flex items-center gap-2.5">
              <Clock className="h-5 w-5 shrink-0" />
              <h2 className="font-serif text-lg font-semibold">
                Waiting List · Queue #{myWaitlist.queuePosition}
              </h2>
            </div>
            <span className="rounded-full bg-white/20 px-2.5 py-0.5 font-mono text-xs font-semibold">
              {myWaitlist.zone} ZONE
            </span>
          </div>

          <CardContent className="space-y-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#F6D8DD] bg-[#F8FAFC] p-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#A84D5F]">
                  {myWaitlist.tableLabel}
                </p>
                <h3 className="mt-1 text-2xl font-bold text-[#111827]">
                  You are Queue #{myWaitlist.queuePosition}
                </h3>
                <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-[#4B5563]">
                  <MapPin className="h-3.5 w-3.5 text-[#C9687A]" />
                  Gandhi Bazaar · {myWaitlist.totalWaiting} player
                  {myWaitlist.totalWaiting === 1 ? "" : "s"} in waiting list
                </p>
              </div>
              <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl border border-[#F0B8C2] bg-[#C9687A] font-mono text-2xl font-bold text-white shadow-xs">
                #{myWaitlist.queuePosition}
              </span>
            </div>

            <p className="rounded-xl border border-[#E5E7EB] bg-[#FDF2F4]/60 px-4 py-3 text-xs leading-relaxed text-[#111827]">
              When any player checks out from <strong>{myWaitlist.tableLabel}</strong>,{" "}
              <strong>Queue #1 automatically receives that seat</strong> and everyone
              behind moves up (Queue #2 becomes Queue #1). This page updates automatically.
            </p>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void load()}
              >
                Refresh Position
              </Button>
              <Button
                variant="outline"
                size="sm"
                isLoading={waitlistBusyId === myWaitlist.id}
                leftIcon={<Trash2 className="h-3.5 w-3.5 text-[#A84D5F]" />}
                onClick={() => void handleLeaveWaitlist(myWaitlist)}
              >
                Leave Waiting List
              </Button>
            </div>
          </CardContent>
        </Card>
      </section>
    );
  }

  // If the member already has an active seat booking, show one simple card with exact seat map + 3D toggle
  if (!loading && hasActiveBooking && activeBooking) {
    const bookedTable =
      [...vipTables, ...normalTables].find(
        (t) => t.id === activeBooking.tableId
      ) ?? null;

    return (
      <section aria-label="Your booked table" className="mx-auto max-w-3xl">
        <Card className="overflow-hidden border-[#F6D8DD] bg-white shadow-[0_12px_30px_-10px_rgba(15,23,42,0.16)]">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-gradient-to-r from-[#15803D] via-[#C9687A] to-[#15803D] px-5 py-3.5 text-white">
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
                <h3 className="text-lg font-semibold text-[#111827]">
                  {activeBooking.tableLabel}
                </h3>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#4B5563]">
                  <span>
                    Booked{" "}
                    {new Date(activeBooking.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  <span className="text-[#F0B8C2]">•</span>
                  <span className="inline-flex items-center gap-1 font-medium text-[#A84D5F]">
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

            <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-[#4B5563]">
                    Your Seat(s)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {activeBooking.chairs.map((label) => (
                      <span
                        key={label}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#C9687A] px-3 py-1 text-xs font-bold text-white"
                      >
                        <span>{formatChairReadable(label)}</span>
                        <span className="font-mono text-[10px] text-[#F8FAFC]/85">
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
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#F0B8C2] bg-white px-3 py-1.5 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#FDF2F4] cursor-pointer"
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
                  immersiveMemberRoom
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
              <p className="text-xs text-[#4B5563]">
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
      {/* Venue Header with Live Seat Counts */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-xs shadow-2xs">
        <div className="inline-flex items-center gap-2 font-semibold text-[#111827]">
          <span className="grid h-6 w-6 place-items-center rounded-lg bg-[#FDF2F4] text-[#A84D5F]">
            <MapPin className="h-3.5 w-3.5" />
          </span>
          <span>{venueName}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
          <span className="rounded-full border border-[#8d5c42]/40 bg-[#FDF2F4] px-2.5 py-0.5 text-[#5e3d2b]">
            {activeOpenCount} Available
          </span>
          {activeReservedCount > 0 && (
            <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-amber-800">
              {activeReservedCount} Held
            </span>
          )}
          <span className="rounded-full border border-red-300 bg-red-50 px-2.5 py-0.5 text-red-700">
            {activeBookedCount} Booked
          </span>
        </div>
      </div>

      {/* Simple Zone Picker (VIP vs Normal) with real GT Galaxy room previews */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
        <button
          type="button"
          onClick={() => changeZone("VIP")}
          className={`group flex min-w-0 overflow-hidden rounded-2xl border text-left transition cursor-pointer ${
            zone === "VIP"
              ? "border-[#C9687A] bg-[#C9687A] text-white shadow-[0_12px_28px_-10px_rgba(15,23,42,0.32)]"
              : "border-[#E5E7EB] bg-white text-[#111827] hover:border-[#C9687A]"
          }`}
        >
          <div className="relative h-24 w-28 shrink-0 overflow-hidden bg-[#1C1A17] sm:h-auto sm:w-36">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/gt-galaxy-vip.jpg"
              alt="GT Galaxy VIP poker room"
              className="h-full w-full object-cover object-center transition duration-500 group-hover:scale-105"
            />
          </div>
          <div className="flex min-w-0 flex-1 flex-col justify-between gap-2 p-3 sm:p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 truncate text-sm font-semibold sm:text-base">
                  <Crown className={`h-4 w-4 shrink-0 ${zone === "VIP" ? "text-amber-300" : "text-amber-600"}`} />
                  VIP Zone
                </p>
                <p
                  className={`mt-0.5 truncate text-[11px] sm:text-xs ${
                    zone === "VIP" ? "text-white/85" : "text-[#4B5563]"
                  }`}
                >
                  {vipTables.length} Table{vipTables.length === 1 ? "" : "s"} · {vipSeatCount} Seat{vipSeatCount === 1 ? "" : "s"}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold sm:text-[11px] ${
                  zone === "VIP"
                    ? "border border-white/30 bg-white/15 text-white"
                    : "border border-emerald-200 bg-emerald-50 text-emerald-800"
                }`}
              >
                {loading ? "…" : `${vipOpenCount}/${vipSeatCount} open`}
              </span>
            </div>
            <p className={`text-[10px] font-medium ${zone === "VIP" ? "text-white/80" : "text-[#6B7280]"}`}>
              Private lounge · {vipSeatCount || 10}-seat illuminated table
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => changeZone("NORMAL")}
          className={`group flex min-w-0 overflow-hidden rounded-2xl border text-left transition cursor-pointer ${
            zone === "NORMAL"
              ? "border-[#C9687A] bg-[#C9687A] text-white shadow-[0_12px_28px_-10px_rgba(15,23,42,0.32)]"
              : "border-[#E5E7EB] bg-white text-[#111827] hover:border-[#C9687A]"
          }`}
        >
          <div className="relative h-24 w-28 shrink-0 overflow-hidden bg-[#1C211D] sm:h-auto sm:w-36">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/gt-galaxy-hall.jpg"
              alt="GT Galaxy Normal poker hall"
              className="h-full w-full object-cover object-[50%_62%] transition duration-500 group-hover:scale-105"
            />
          </div>
          <div className="flex min-w-0 flex-1 flex-col justify-between gap-2 p-3 sm:p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 truncate text-sm font-semibold sm:text-base">
                  <Users className={`h-4 w-4 shrink-0 ${zone === "NORMAL" ? "text-emerald-200" : "text-[#C9687A]"}`} />
                  Normal Zone
                </p>
                <p
                  className={`mt-0.5 truncate text-[11px] sm:text-xs ${
                    zone === "NORMAL" ? "text-white/85" : "text-[#4B5563]"
                  }`}
                >
                  {normalTables.length} Table{normalTables.length === 1 ? "" : "s"} · {normalSeatCount} Seat{normalSeatCount === 1 ? "" : "s"}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold sm:text-[11px] ${
                  zone === "NORMAL"
                    ? "border border-white/30 bg-white/15 text-white"
                    : "border border-emerald-200 bg-emerald-50 text-emerald-800"
                }`}
              >
                {loading ? "…" : `${normalOpenCount}/${normalSeatCount} open`}
              </span>
            </div>
            <p className={`text-[10px] font-medium ${zone === "NORMAL" ? "text-white/80" : "text-[#6B7280]"}`}>
              Main hall · {normalTables.length} poker table{normalTables.length === 1 ? "" : "s"}
            </p>
          </div>
        </button>
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-[#F0B8C2] bg-[#FEF2F2] p-4 text-sm text-[#A84D5F]"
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
            <Card className="border-[#E5E7EB] bg-white shadow-[0_6px_22px_-10px_rgba(15,23,42,0.12)]">
              <CardHeader className="border-[#E5E7EB] py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle id="zone-booking-heading" className="text-base text-[#111827]">
                      {zone === "VIP" ? "VIP Zone" : "Normal Zone"} — {activeTables.length} table{activeTables.length === 1 ? "" : "s"} ({activeTables.reduce((sum, table) => sum + table.seats, 0)} seats)
                    </CardTitle>
                    <CardDescription className="text-xs text-[#4B5563]">
                      Orbit, zoom, and choose one available seat in 3D, or use the quick picker below.
                    </CardDescription>
                  </div>
                  <StatusBadge
                    label={
                      hasActiveBooking
                        ? "Booking Active"
                        : selectedChairs.chairs.length
                          ? `${selectedChairs.chairs.length}/${maxSeatsPerBooking} selected`
                          : "Select one seat"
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
                  <div className="h-[310px] animate-pulse rounded-2xl bg-[#FDF2F4] sm:h-[420px] lg:h-[500px]" />
                ) : (
                  <Poker3DSeatSelector
                    key={zone}
                    zone={zone}
                    tables={activeTables}
                    selectedChairIds={selectedChairs.chairs.map((c) => c.id)}
                    immersiveMemberRoom
                    bookingLocked={hasActiveBooking}
                    maxSelectable={maxSeatsPerBooking}
                    confirmationPulseIds={confirmationPulseIds}
                    onToggleChair={handleToggleChair}
                    onInspectChair={(table, chair) =>
                      setInspectedChair(
                        chair ? { tableName: table.name, chair } : null
                      )
                    }
                  />
                )}
              </CardContent>
            </Card>
          ) : (
            <Card className="border-[#E5E7EB] bg-white shadow-[0_6px_22px_-10px_rgba(15,23,42,0.12)]">
              <CardHeader className="border-[#E5E7EB] py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div>
                    <CardTitle className="text-base text-[#111827]">
                      Pre-Book Food &amp; Drinks (Free)
                    </CardTitle>
                    <CardDescription className="text-xs text-[#4B5563]">
                      Complimentary — served freshly to your seat when you arrive.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-0.5 text-xs font-semibold">
                      {(["ALL", "FOOD", "DRINK"] as const).map((tab) => (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => setFoodFilter(tab)}
                          className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                            foodFilter === tab
                              ? "bg-[#C9687A] text-white"
                              : "text-[#4B5563] hover:text-[#111827]"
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
                              <p className="mt-0.5 line-clamp-1 text-[11px] text-[#4B5563]">
                                {item.description}
                              </p>
                            )}
                            <span className="mt-1 inline-flex items-center rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-2 py-0.5 text-[10px] font-semibold text-[#A84D5F]">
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
                            className="grid h-8 w-8 place-items-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] text-[#111827] hover:bg-[#FDF2F4] disabled:opacity-35 cursor-pointer"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-5 text-center text-sm font-bold text-[#111827] tabular-nums">
                            {qty}
                          </span>
                          <button
                            type="button"
                            aria-label={`Add one ${item.name}`}
                            onClick={() => changeFoodQty(item.id, 1)}
                            className="grid h-8 w-8 place-items-center rounded-lg bg-[#C9687A] text-white hover:bg-[#A84D5F] cursor-pointer"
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

        {/* Always-Visible Modern Booking Panel */}
        <div ref={summaryPanelRef} className="min-w-0 lg:col-span-4 lg:sticky lg:top-20">
          {hasActiveBooking && activeBooking ? (
            <Card className="border-[#F0B8C2] bg-white shadow-sm">
              <CardHeader className="border-[#F0B8C2] bg-[#FDF2F4]/70 py-3.5">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base text-[#111827]">
                    <CheckCircle2 className="h-4 w-4 text-[#A84D5F]" />
                    Active Booking
                  </CardTitle>
                  <span className="rounded-full bg-[#C9687A] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                    {activeBooking.zone}
                  </span>
                </div>
                <CardDescription className="text-xs text-[#A84D5F]">
                  One table and one seat per player. Release the booking before choosing another.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3.5 p-4 text-xs">
                <div className="space-y-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#4B5563]">Area</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#A84D5F]">
                      <MapPin className="h-3 w-3" />
                      Gandhi Bazaar
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#4B5563]">Table</span>
                    <span className="truncate font-semibold text-[#111827]">
                      {activeBooking.tableLabel}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#4B5563]">Booked Seat</span>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {activeBooking.chairs.map((label) => (
                        <span
                          key={label}
                          className="rounded-lg bg-[#C9687A] px-2 py-1 font-mono text-[11px] font-bold text-white"
                        >
                          {label}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-[#E5E7EB] pt-2">
                    <span className="text-[#4B5563]">Door Status</span>
                    <StatusBadge
                      label={
                        activeBooking.checkedInAt
                          ? "Checked In"
                          : "Pending Check-In"
                      }
                      variant={activeBooking.checkedInAt ? "danger" : "warning"}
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
            <Card className="border-[#F6D8DD] bg-white shadow-[0_8px_24px_-10px_rgba(15,23,42,0.14)]">
              <CardHeader className="border-[#E5E7EB] bg-[#F8FAFC] py-3.5">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base text-[#111827]">
                    <Spade className="h-4 w-4 text-[#C9687A]" />
                    Booking Summary
                  </CardTitle>
                  <span className="rounded-full bg-[#C9687A] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                    {zone}
                  </span>
                </div>
              </CardHeader>

              <CardContent className="space-y-3.5 p-4 text-xs">
                <div className="space-y-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#4B5563]">Venue</span>
                    <span className="inline-flex items-center gap-1 truncate font-semibold text-[#A84D5F]">
                      <MapPin className="h-3 w-3 shrink-0" />
                      {venueName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#4B5563]">Available Seats</span>
                    <span className="font-mono font-semibold text-[#A84D5F]">
                      {activeOpenCount} open
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#4B5563]">Table</span>
                    <span className="truncate font-semibold text-[#111827]">
                      {selectedChairs.tableLabel || "Not selected yet"}
                    </span>
                  </div>

                  {!hasActiveBooking && fullTablesInZone.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] p-3">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#A84D5F]">
                        Full Tables · Join Waiting List
                      </p>
                      <div className="space-y-2">
                        {fullTablesInZone.map((tbl) => {
                          const waitCount = tbl.waitlistCount ?? 0;
                          return (
                            <div
                              key={tbl.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F6D8DD] bg-white px-2.5 py-2"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-[#111827]">
                                  {tbl.name}
                                </p>
                                <p className="text-[10px] text-[#4B5563]">
                                  Full · {waitCount} waiting
                                </p>
                              </div>
                              <Button
                                size="sm"
                                variant="primary"
                                isLoading={waitlistBusyId === tbl.id}
                                onClick={() => void handleJoinWaitlist(tbl)}
                              >
                                Join Queue #{waitCount + 1}
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {holdRemainingLabel && selectedChairs.chairs.length > 0 && (
                    <div className="flex items-center justify-between rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" />
                        Seats held for you
                      </span>
                      <span className="font-mono tabular-nums">
                        {holdRemainingLabel}
                      </span>
                    </div>
                  )}

                  {inspectedChair && (
                    <div className="rounded-lg border border-[#F0B8C2]/60 bg-white/80 px-2.5 py-1.5 text-[11px] text-[#111827]">
                      <span className="font-semibold">Focused:</span>{" "}
                      Seat {inspectedChair.chair.chairNumber} ({inspectedChair.tableName})
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#4B5563]">
                        Selected Seats ({selectedChairs.chairs.length})
                      </span>
                      {selectedChairs.chairs.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedChairs({
                              tableId: "",
                              tableLabel: "",
                              chairs: [],
                            });
                            setInspectedChair(null);
                            void releaseServerHolds();
                          }}
                          className="text-[10px] font-semibold text-[#A84D5F] hover:underline cursor-pointer"
                        >
                          Clear all
                        </button>
                      )}
                    </div>
                    {selectedChairs.chairs.length > 0 ? (
                      <div className="mt-1.5 space-y-1.5">
                        {selectedChairs.chairs
                          .slice()
                          .sort((a, b) => a.chairNumber - b.chairNumber)
                          .map((chair) => (
                            <div
                              key={chair.id}
                              className="flex items-center justify-between rounded-lg border border-[#F0B8C2] bg-[#FDF2F4] px-2.5 py-1.5"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-mono text-[11px] font-bold text-[#A84D5F]">
                                  {chair.label}
                                </p>
                                <p className="text-[10px] text-[#4B5563]">
                                  Seat {chair.chairNumber}
                                  {holdingSeats ? " · holding…" : ""}
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[11px] font-semibold text-[#111827]">
                                  {chair.price ? formatINR(chair.price) : "Free"}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const tbl = activeTables.find(
                                      (t) => t.id === selectedChairs.tableId
                                    );
                                    if (tbl) handleToggleChair(tbl, chair);
                                  }}
                                  title={`Remove ${chair.label}`}
                                  aria-label={`Remove ${chair.label}`}
                                  className="rounded p-0.5 text-[#A84D5F] hover:bg-[#F6D8DD]/70 cursor-pointer"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    ) : (
                      <p className="mt-1 text-[#4B5563]">
                        Click one or more available chairs in 3D to select seats.
                      </p>
                    )}
                  </div>
                </div>

                {/* Pre-booked Food Preview */}
                <div className="space-y-2 rounded-xl border border-[#E5E7EB] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#111827]">
                      Food Pre-Order ({totalFoodCount})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        changeStep(bookingStep === "FOOD" ? "SEATS" : "FOOD")
                      }
                      className="inline-flex items-center gap-1 font-semibold text-[#A84D5F] hover:underline cursor-pointer"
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
                    <div className="space-y-1.5 border-t border-[#E5E7EB] pt-2">
                      {foodEntries.map(({ item, quantity }) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 text-[#111827]"
                        >
                          <span className="truncate">
                            {quantity}× {item.name}
                          </span>
                          <span className="shrink-0 text-[11px] font-semibold text-[#A84D5F]">
                            Free
                          </span>
                        </div>
                      ))}
                      <input
                        maxLength={200}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Kitchen note (optional)"
                        className="mt-1.5 w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1.5 text-xs text-[#111827] placeholder:text-[#6B7280] outline-none focus:border-[#C9687A]"
                      />
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#4B5563]">
                      Complimentary — confirm your seat now or add free food/drinks.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5 border-t border-[#E5E7EB] pt-2 text-xs">
                  <div className="flex items-center justify-between font-medium">
                    <span className="text-[#4B5563]">Food &amp; Drinks</span>
                    <span className="text-[#A84D5F]">Complimentary (Free)</span>
                  </div>
                  <div className="flex items-center justify-between text-sm font-bold">
                    <span className="text-[#111827]">Total Booking Amount</span>
                    <span className="font-mono text-[#A84D5F] tabular-nums">
                      {totalSelectedSeatAmount > 0
                        ? formatINR(totalSelectedSeatAmount)
                        : "Free"}
                    </span>
                  </div>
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
                        : `Continue to Booking (${selectedChairs.chairs.length})`}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Mobile / Tablet Sticky Quick Checkout Bar (sits cleanly above mobile bottom nav) */}
      {!hasActiveBooking && selectedChairs.chairs.length > 0 && (
        <div className="fixed inset-x-0 bottom-[56px] z-30 border-t border-[#F6D8DD] bg-white/95 px-3 py-2.5 shadow-[0_-8px_24px_-8px_rgba(15,23,42,0.16)] backdrop-blur-md md:bottom-0 lg:hidden">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="truncate font-mono text-xs font-bold text-[#A84D5F]">
                {selectedChairs.chairs
                  .map((c) => c.label)
                  .sort()
                  .join(", ")}
              </p>
              <p className="text-[11px] text-[#4B5563]">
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

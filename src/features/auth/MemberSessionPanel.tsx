"use client";

import * as React from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Coffee,
  History,
  QrCode,
  Receipt,
  Utensils,
} from "lucide-react";
import { Button, StatusBadge } from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";

type SessionStatus = "BOOKED" | "WAITING_CHIPS" | "PLAYING" | "ON_BREAK" | "CHECKED_OUT";

type SessionInfo = {
  bookingId: string;
  bookingCode: string;
  status: SessionStatus;
  zone: "VIP" | "NORMAL";
  tableNumber: string;
  tableName: string;
  tableLabel: string;
  chairs: string[];
  bookedAt: string;
  checkedInAt: string | null;
  seatInAt?: string | null;
  checkedOutAt: string | null;
  onBreak: boolean;
  activeSeconds: number;
  breakSeconds: number;
  tokenAllocation: {
    amountInr: number;
    tokensAllocated: number;
    givenAt?: string;
    createdAt: string;
  } | null;
  ordersCount?: number;
  itemsCount?: number;
};

type MemberOrderItem = {
  id: string;
  ticketNumber: number;
  status:
    | "NEW"
    | "ACCEPTED"
    | "PREPARING"
    | "READY"
    | "SERVED"
    | "COMPLETED"
    | "CANCELLED";
  tableLabel: string;
  seatLabel: string | null;
  note: string | null;
  cancelReason?: string | null;
  prepDurationSeconds?: number | null;
  items: { name: string; quantity: number }[];
  createdAt: string;
  isCurrentSession: boolean;
};

function formatHms(totalSeconds: number) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, "0")).join(":");
}

function formatIstTime(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const ORDER_STATUS_BADGE: Record<
  MemberOrderItem["status"],
  { label: string; variant: "info" | "warning" | "gold" | "success" | "danger" }
> = {
  NEW: { label: "New", variant: "info" },
  ACCEPTED: { label: "Accepted", variant: "info" },
  PREPARING: { label: "Preparing", variant: "warning" },
  READY: { label: "Ready", variant: "gold" },
  SERVED: { label: "Served", variant: "success" },
  COMPLETED: { label: "Completed", variant: "success" },
  CANCELLED: { label: "Cancelled", variant: "danger" },
};

export function MemberSessionPanel({
  onManageSeat,
  onOpenMenuQr,
}: {
  onManageSeat: () => void;
  onOpenMenuQr: () => void;
}) {
  const [activeSession, setActiveSession] = React.useState<SessionInfo | null>(null);
  const [lastSession, setLastSession] = React.useState<SessionInfo | null>(null);
  const [orders, setOrders] = React.useState<MemberOrderItem[]>([]);
  const [loadedAtServerMs, setLoadedAtServerMs] = React.useState<number>(() => Date.now());
  const clockOffsetRef = React.useRef<number>(0);
  const [tick, setTick] = React.useState(0);
  const [showOrderHistory, setShowOrderHistory] = React.useState(false);

  const loadSummary = React.useCallback(async () => {
    try {
      const res = await fetch("/api/member/session-summary", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        serverNow?: string;
        activeSession?: SessionInfo | null;
        lastCompletedSession?: SessionInfo | null;
        orders?: MemberOrderItem[];
      };
      const localNow = Date.now();
      const serverNowMs = data.serverNow ? new Date(data.serverNow).getTime() : localNow;
      clockOffsetRef.current = Number.isFinite(serverNowMs) ? serverNowMs - localNow : 0;
      setActiveSession(data.activeSession ?? null);
      setLastSession(data.lastCompletedSession ?? null);
      setOrders(data.orders ?? []);
      setLoadedAtServerMs(Number.isFinite(serverNowMs) ? serverNowMs : localNow);
    } catch {
      // Non-blocking
    }
  }, []);

  React.useEffect(() => {
    void loadSummary();
    const resync = window.setInterval(() => void loadSummary(), 30_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void loadSummary();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(resync);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [loadSummary]);

  useRealtimeRefresh(
    [
      "booking.updated",
      "checkin.updated",
      "attendance.updated",
      "orders.updated",
      "tokens.updated",
      "chip-requests.updated",
      "chip-custody.updated",
      "cashier.updated",
    ],
    loadSummary
  );

  React.useEffect(() => {
    if (activeSession?.status !== "PLAYING") return;
    const timer = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(timer);
  }, [activeSession?.status]);

  const elapsedSinceSync =
    activeSession?.status === "PLAYING"
      ? Math.max(
          0,
          Math.floor((Date.now() + clockOffsetRef.current - loadedAtServerMs) / 1000)
        )
      : 0;
  void tick;
  const liveActiveSeconds = activeSession
    ? activeSession.activeSeconds + elapsedSinceSync
    : 0;

  const currentOrders = React.useMemo(
    () => orders.filter((o) => o.isCurrentSession),
    [orders]
  );

  if (!activeSession && !lastSession && orders.length === 0) return null;

  return (
    <div className="space-y-4">
      {/* ACTIVE BOOKING / LIVE CHECKED-IN SESSION CARD */}
      {activeSession && (
        <section
          aria-label="Active seat and session details"
          className="overflow-hidden rounded-2xl border border-[#F0B8C2] bg-white shadow-[0_8px_24px_-12px_rgba(15,23,42,0.12)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#FDF2F4]/70 px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              {activeSession.status === "PLAYING" ? (
                <StatusBadge label="Playing Live" variant="success" />
              ) : activeSession.status === "ON_BREAK" ? (
                <StatusBadge label="On Break" variant="warning" />
              ) : activeSession.status === "WAITING_CHIPS" ? (
                <StatusBadge label="Checked In · Waiting for GR Chips" variant="info" />
              ) : (
                <StatusBadge label="Booked · Awaiting Check-In" variant="gold" />
              )}
              <span className="rounded-full border border-[#F0B8C2] bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#A84D5F]">
                ID #{activeSession.bookingCode}
              </span>
              <span className="rounded-full bg-[#C9687A] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                {activeSession.zone}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={onManageSeat}
              >
                Manage Seat
              </Button>
              {activeSession.checkedInAt && (
                <Button
                  variant="primary"
                  size="sm"
                  className="rounded-full"
                  leftIcon={<QrCode className="h-3.5 w-3.5" />}
                  onClick={onOpenMenuQr}
                >
                  Scan Menu QR
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4 sm:p-5">
            <div className="flex min-h-[104px] flex-col justify-between rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
                Table
              </p>
              <div>
                <p className="truncate text-sm font-bold text-[#111827]">
                  {activeSession.tableName}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-[#4B5563]">
                  {activeSession.tableNumber}
                </p>
              </div>
            </div>

            <div className="flex min-h-[104px] flex-col justify-between rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
                Seat Number
              </p>
              <div>
                <div className="flex flex-wrap gap-1">
                  {activeSession.chairs.map((seat) => (
                    <span
                      key={seat}
                      className="rounded-md bg-[#C9687A] px-2 py-0.5 font-mono text-xs font-semibold text-white"
                    >
                      {seat}
                    </span>
                  ))}
                </div>
                <p className="mt-1 text-[10px] text-[#4B5563]">
                  1 active seat per player
                </p>
              </div>
            </div>

            <div className="flex min-h-[104px] flex-col justify-between rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
                {activeSession.checkedInAt ? "Check-In Time" : "Booked At"}
              </p>
              <div className="space-y-0.5">
                <p className="font-mono text-xs font-semibold text-[#111827]">
                  {formatIstTime(activeSession.checkedInAt ?? activeSession.bookedAt)}
                </p>
                <p className="text-[10px] font-semibold text-blue-700">
                  Seat-In: {activeSession.seatInAt ? formatIstTime(activeSession.seatInAt) : "Waiting for GR"}
                </p>
                {activeSession.breakSeconds > 0 && (
                  <p className="inline-flex items-center gap-1 text-[10px] text-amber-800">
                    <Coffee className="h-3 w-3 shrink-0" />
                    Break: {formatHms(activeSession.breakSeconds)}
                  </p>
                )}
              </div>
            </div>

            <div
              className={`flex min-h-[104px] flex-col justify-between rounded-xl border p-3.5 ${
                activeSession.status === "PLAYING"
                  ? "border-emerald-200 bg-emerald-50/70"
                  : activeSession.status === "ON_BREAK"
                    ? "border-amber-200 bg-amber-50/70"
                    : "border-[#E5E7EB] bg-[#F8FAFC]"
              }`}
            >
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#4B5563]">
                Play Timer
              </p>
              <div>
                <p className="flex items-center gap-1.5 font-mono text-lg font-extrabold leading-tight text-[#111827] tabular-nums">
                  <Clock3 className="h-4 w-4 shrink-0 text-[#C9687A]" />
                  {activeSession.seatInAt ? formatHms(liveActiveSeconds) : "00:00:00"}
                </p>
                <p className="mt-0.5 text-[10px] font-medium text-[#6B7280]">
                  {activeSession.seatInAt
                    ? activeSession.status === "ON_BREAK"
                      ? "Paused on break"
                      : "Live playing time"
                    : "Starts on GR coins"}
                </p>
                {activeSession.tokenAllocation && (
                  <p className="mt-0.5 truncate text-[10px] font-medium text-[#A84D5F]">
                    {activeSession.tokenAllocation.tokensAllocated} chips ({activeSession.tokenAllocation.amountInr.toLocaleString("en-IN")})
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Current Session Food Orders */}
          {activeSession.checkedInAt && (
            <div className="border-t border-[#E5E7EB] bg-white px-4 py-3 sm:px-5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#111827]">
                  <Utensils className="h-3.5 w-3.5 text-[#C9687A]" />
                  Current Session Food Orders ({currentOrders.length})
                </p>
              </div>
              {currentOrders.length === 0 ? (
                <p className="text-xs text-[#6B7280]">
                  No food or drink orders yet this session. Scan the Menu QR to order free.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {currentOrders.map((ord) => {
                    const badge = ORDER_STATUS_BADGE[ord.status];
                    return (
                      <div
                        key={ord.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-[#A84D5F]">
                            #{ord.ticketNumber}
                          </span>
                          <span className="ml-2 text-[#111827]">
                            {ord.items
                              .map((it) => `${it.quantity}× ${it.name}`)
                              .join(", ")}
                          </span>
                          {ord.status === "CANCELLED" && ord.cancelReason && (
                            <p className="mt-0.5 text-[11px] font-medium text-red-700">
                              Reason: {ord.cancelReason}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <StatusBadge label={badge.label} variant={badge.variant} />
                          <span className="font-mono text-[10px] text-[#6B7280]">
                            {formatIstTime(ord.createdAt)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* FINAL SESSION SUMMARY (shown cleanly after checkout when no active booking) */}
      {!activeSession && lastSession && (
        <section
          aria-label="Final session summary"
          className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-[0_6px_20px_-10px_rgba(15,23,42,0.12)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-[#C9687A]" />
              <h2 className="text-sm font-semibold text-[#111827]">
                Final Session Summary
              </h2>
              <span className="rounded-full border border-[#E5E7EB] bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-[#4B5563]">
                #{lastSession.bookingCode}
              </span>
            </div>
            <StatusBadge label="Checked Out" variant="neutral" />
          </div>

          <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6 sm:p-5 text-xs">
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-2.5">
              <p className="text-[10px] text-[#6B7280]">Table &amp; Seat</p>
              <p className="mt-0.5 font-semibold text-[#111827]">
                {lastSession.tableName}
              </p>
              <p className="font-mono text-[10px] text-[#A84D5F]">
                {lastSession.chairs.join(", ") || "—"}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-2.5">
              <p className="text-[10px] text-[#6B7280]">Check-In</p>
              <p className="mt-0.5 font-mono font-semibold text-[#111827]">
                {formatIstTime(lastSession.checkedInAt)}
              </p>
              {lastSession.seatInAt && (
                <p className="mt-0.5 text-[10px] font-medium text-blue-700">
                  Seat-In: {formatIstTime(lastSession.seatInAt)}
                </p>
              )}
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-2.5">
              <p className="text-[10px] text-[#6B7280]">Check-Out</p>
              <p className="mt-0.5 font-mono font-semibold text-[#111827]">
                {formatIstTime(lastSession.checkedOutAt)}
              </p>
            </div>
            <div className="rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] p-2.5">
              <p className="text-[10px] text-[#A84D5F]">Net Playing Time</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-[#A84D5F] tabular-nums">
                {formatHms(lastSession.activeSeconds)}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-2.5">
              <p className="text-[10px] text-[#6B7280]">Break Duration</p>
              <p className="mt-0.5 font-mono font-semibold text-[#111827] tabular-nums">
                {formatHms(lastSession.breakSeconds)}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-2.5">
              <p className="text-[10px] text-[#6B7280]">Chips / Orders</p>
              <p className="mt-0.5 font-semibold text-[#111827]">
                {lastSession.tokenAllocation
                  ? `${lastSession.tokenAllocation.tokensAllocated} chips`
                  : "0 chips"}
              </p>
              <p className="text-[10px] text-[#4B5563]">
                {lastSession.ordersCount ?? 0} order(s) ·{" "}
                {lastSession.itemsCount ?? 0} item(s)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 border-t border-[#E5E7EB] bg-[#F8FAFC] px-4 py-2.5 text-[11px] text-[#4B5563] sm:px-5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            <span>
              Your session is closed and your playing time has been saved to the weekly leaderboard. Book any available seat whenever you play again.
            </span>
          </div>
        </section>
      )}

      {/* Expandable Order History (all past & current orders) */}
      {orders.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-[0_4px_14px_-10px_rgba(15,23,42,0.10)]">
          <button
            type="button"
            onClick={() => setShowOrderHistory((prev) => !prev)}
            className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-[#111827] hover:bg-[#F8FAFC] cursor-pointer sm:px-5"
          >
            <span className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#C9687A]" />
              My Food &amp; Drink Order History ({orders.length})
            </span>
            {showOrderHistory ? (
              <ChevronUp className="h-4 w-4 text-[#6B7280]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#6B7280]" />
            )}
          </button>

          {showOrderHistory && (
            <div className="divide-y divide-[#E5E7EB] border-t border-[#E5E7EB]">
              {orders.map((ord) => {
                const badge = ORDER_STATUS_BADGE[ord.status];
                return (
                  <div
                    key={ord.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs sm:px-5"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-[#A84D5F]">
                        #{ord.ticketNumber}
                      </span>
                      <span className="ml-2 text-[#111827]">
                        {ord.items
                          .map((it) => `${it.quantity}× ${it.name}`)
                          .join(", ")}
                      </span>
                      <span className="ml-2 text-[10px] text-[#6B7280]">
                        · {ord.tableLabel}
                        {ord.seatLabel ? ` (${ord.seatLabel})` : ""}
                      </span>
                      {ord.status === "CANCELLED" && ord.cancelReason && (
                        <p className="mt-0.5 text-[10px] font-medium text-red-700">
                          Reason: {ord.cancelReason}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusBadge label={badge.label} variant={badge.variant} />
                      <span className="font-mono text-[10px] text-[#6B7280]">
                        {formatIstTime(ord.createdAt)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

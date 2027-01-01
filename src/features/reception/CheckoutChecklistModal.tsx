"use client";

import * as React from "react";
import {
  AlertTriangle,
  Armchair,
  CheckCircle2,
  Clock3,
  Coffee,
  Coins,
  LogOut,
  X,
} from "lucide-react";
import { Button, StatusBadge } from "@/components/ui";
import { ORDER_STATUS_LABELS, type OrderItem } from "@/features/orders/types";

export interface CheckoutChecklistBooking {
  id: string;
  bookingCode?: string;
  playerCode?: string;
  userId: string;
  fullName: string;
  zone: "VIP" | "NORMAL";
  tableName: string;
  tableNumber: string;
  chairs: string[];
  checkedInAt: string | null;
  seatInAt?: string | null;
  checkInStatus: "PENDING" | "CHECKED_IN" | "ON_BREAK" | "CHECKED_OUT";
  priorWeekPlayingSeconds?: number;
  breaks?: Array<{ id: string; startedAt: string; endedAt: string | null }>;
  tokenSummary?: {
    amountInr: number;
    tokensAllocated: number;
    givenAt: string;
    givenByName: string;
    reconciledAt: string | null;
    paymentReference: string | null;
  } | null;
  physicalChipSummary?: {
    pendingReqCount: number;
    unissuedVerifiedCount: number;
    unconfirmedIssueCount: number;
    openReturnCount: number;
    discrepancyHoldCount: number;
    issuedInr: number;
    returnedInr: number;
    expectedInPlayInr: number;
  } | null;
  foodOrders: Array<{
    id: string;
    status: "NEW" | "PREPARING" | "SERVED" | "COMPLETED";
    createdAt: string;
    items: OrderItem[];
  }>;
}

function formatHms(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

function computeSessionSeconds(booking: CheckoutChecklistBooking, nowMs: number) {
  // Play timer strictly starts at seatInAt (when GR hands coins to member)
  if (!booking.seatInAt) return { play: 0, breakSec: 0 };
  const startMs = new Date(booking.seatInAt).getTime();
  let breakMs = 0;
  for (const b of booking.breaks ?? []) {
    const bs = Math.max(startMs, new Date(b.startedAt).getTime());
    const be = Math.min(nowMs, b.endedAt ? new Date(b.endedAt).getTime() : nowMs);
    if (be > bs) breakMs += be - bs;
  }
  const total = Math.max(0, nowMs - startMs);
  return {
    play: Math.max(0, Math.floor((total - breakMs) / 1000)),
    breakSec: Math.max(0, Math.floor(breakMs / 1000)),
  };
}

export function CheckoutChecklistModal({
  booking,
  nextWaiterName,
  busy,
  onClose,
  onConfirm,
}: {
  booking: CheckoutChecklistBooking | null;
  nextWaiterName?: string | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: (bookingId: string, overrideReason?: string) => void | Promise<void>;
}) {
  const [authorized, setAuthorized] = React.useState(false);
  const [overrideReason, setOverrideReason] = React.useState("");
  const [nowMs, setNowMs] = React.useState(() => Date.now());

  React.useEffect(() => {
    if (!booking) return;
    setAuthorized(false);
    setOverrideReason("");
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [booking]);

  if (!booking) return null;

  const bookingCode = booking.bookingCode || booking.id.slice(0, 8).toUpperCase();
  const playerCode = booking.playerCode || `PK-${booking.userId.slice(0, 6).toUpperCase()}`;
  const { play, breakSec } = computeSessionSeconds(booking, nowMs);
  const openOrders = booking.foodOrders.filter((o) => o.status !== "COMPLETED");
  const phys = booking.physicalChipSummary;
  const openPhysCount = phys
    ? phys.pendingReqCount +
      phys.unissuedVerifiedCount +
      phys.unconfirmedIssueCount +
      phys.openReturnCount +
      phys.discrepancyHoldCount
    : 0;
  const hasToken = Boolean(booking.tokenSummary) || Boolean(phys);
  const pendingReconcile = Boolean(
    booking.tokenSummary && !booking.tokenSummary.reconciledAt
  );
  const needsOverride =
    openOrders.length > 0 || pendingReconcile || openPhysCount > 0;
  const canSubmit =
    authorized &&
    !busy &&
    (!needsOverride || overrideReason.trim().length >= 5);

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Checkout authorization checklist"
    >
      <div
        className="fixed inset-0 bg-[#111827]/50 backdrop-blur-[2px]"
        onClick={busy ? undefined : onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#E5E7EB] bg-white shadow-[0_24px_60px_-16px_rgba(15,23,42,0.34)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#111827] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/15">
              <LogOut className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-base font-semibold leading-tight">
                Checkout Summary &amp; Authorization
              </h2>
              <p className="text-[11px] text-white/75">
                {booking.fullName} · {playerCode} · Booking #{bookingCode}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close checkout modal"
            className="rounded-lg p-1.5 text-white/75 hover:bg-white/15 hover:text-white cursor-pointer disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* 2x2 Pre-Flight Checklist */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* 1. Session Duration */}
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
                <Clock3 className="h-3.5 w-3.5 text-[#C9687A]" />
                Session Duration
              </p>
              <p className="mt-1 font-mono text-xl font-extrabold text-[#111827] tabular-nums">
                {formatHms(play)}
              </p>
              <p className="mt-0.5 text-[11px] text-[#4B5563]">
                In{" "}
                {booking.checkedInAt
                  ? new Date(booking.checkedInAt).toLocaleTimeString("en-IN", {
                      timeZone: "Asia/Kolkata",
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "—"}{" "}
                · {booking.seatInAt ? `Break ${formatHms(breakSec)}` : "Awaiting GR chips"}
              </p>
            </div>

            {/* 2. Seat Release */}
            <div className="rounded-xl border border-[#F0B8C2] bg-[#FDF2F4]/50 p-3.5">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#A84D5F]">
                <Armchair className="h-3.5 w-3.5" />
                Seat Release
              </p>
              <p className="mt-1 text-sm font-bold text-[#111827]">
                {booking.zone} · {booking.tableName}
              </p>
              <p className="mt-0.5 font-mono text-xs font-semibold text-[#A84D5F]">
                {booking.chairs.join(", ") || "No chair"} → EMPTY
              </p>
              {nextWaiterName && (
                <p className="mt-1 text-[10px] font-semibold text-emerald-700">
                  Queue #1 ({nextWaiterName}) will auto-promote
                </p>
              )}
            </div>

            {/* 3. Chips & Reconciliation */}
            <div
              className={`rounded-xl border p-3.5 ${
                pendingReconcile || openPhysCount > 0
                  ? "border-amber-200 bg-amber-50/70"
                  : "border-emerald-200 bg-emerald-50/55"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#4B5563]">
                  <Coins className="h-3.5 w-3.5 text-[#C9687A]" />
                  Chips / Custody
                </p>
                <StatusBadge
                  label={
                    !hasToken
                      ? "None"
                      : pendingReconcile || openPhysCount > 0
                        ? "Open Items"
                        : "Cleared"
                  }
                  variant={
                    !hasToken
                      ? "neutral"
                      : pendingReconcile || openPhysCount > 0
                        ? "warning"
                        : "success"
                  }
                />
              </div>
              {phys && (
                <div className="mt-1.5 space-y-0.5 text-[11px] text-[#111827]">
                  <p className="font-semibold">
                    Issued {phys.issuedInr.toLocaleString("en-IN")} · Returned {phys.returnedInr.toLocaleString("en-IN")}
                  </p>
                  {openPhysCount > 0 && (
                    <p className="text-[10px] font-semibold text-amber-900">
                      {[
                        phys.pendingReqCount > 0 ? `${phys.pendingReqCount} pending req` : null,
                        phys.unissuedVerifiedCount > 0 ? `${phys.unissuedVerifiedCount} unissued` : null,
                        phys.unconfirmedIssueCount > 0 ? `${phys.unconfirmedIssueCount} unconfirmed` : null,
                        phys.openReturnCount > 0 ? `${phys.openReturnCount} open return` : null,
                        phys.discrepancyHoldCount > 0 ? `${phys.discrepancyHoldCount} hold` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                </div>
              )}
              {booking.tokenSummary ? (
                <div className="mt-1.5 text-xs text-[#111827]">
                  <p className="font-semibold">
                    Legacy: {booking.tokenSummary.tokensAllocated} tokens · {booking.tokenSummary.amountInr.toLocaleString("en-IN")}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[#4B5563]">
                    {pendingReconcile ? "Pending reconciliation" : "Reconciled"}
                  </p>
                </div>
              ) : !phys ? (
                <p className="mt-1.5 text-xs text-[#4B5563]">
                  No chip requests or allocations for this visit.
                </p>
              ) : null}
            </div>

            {/* 4. Food & Drink Orders */}
            <div
              className={`rounded-xl border p-3.5 ${
                openOrders.length > 0
                  ? "border-amber-200 bg-amber-50/70"
                  : "border-emerald-200 bg-emerald-50/55"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#4B5563]">
                  <Coffee className="h-3.5 w-3.5 text-[#C9687A]" />
                  Food Orders
                </p>
                <StatusBadge
                  label={
                    openOrders.length > 0
                      ? `${openOrders.length} Open`
                      : "Cleared"
                  }
                  variant={openOrders.length > 0 ? "warning" : "success"}
                />
              </div>
              {openOrders.length > 0 ? (
                <ul className="mt-1.5 space-y-1 text-[11px] text-amber-950">
                  {openOrders.slice(0, 3).map((ord) => (
                    <li key={ord.id} className="truncate">
                      <span className="font-semibold">
                        {ORDER_STATUS_LABELS[ord.status]}:
                      </span>{" "}
                      {ord.items.map((i) => `${i.quantity}× ${i.item_name}`).join(", ")}
                    </li>
                  ))}
                  {openOrders.length > 3 && (
                    <li className="text-[10px] font-medium">
                      +{openOrders.length - 3} more open order(s)
                    </li>
                  )}
                </ul>
              ) : (
                <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  All food orders completed
                </p>
              )}
            </div>
          </div>

          {/* Override Reason if open food orders or pending chip reconciliation */}
          {needsOverride && (
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
              <p className="flex items-start gap-2 text-xs font-semibold text-amber-950">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span>
                  Open items detected (
                  {[
                    openOrders.length > 0
                      ? `${openOrders.length} open food order(s)`
                      : null,
                    pendingReconcile
                      ? "pending legacy token reconciliation"
                      : null,
                    openPhysCount > 0
                      ? `${openPhysCount} open physical chip item(s)`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  ). Enter an authorization note to proceed — it is logged permanently.
                </span>
              </p>
              <input
                maxLength={280}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Reason for authorizing checkout (min 5 characters)..."
                className="h-9.5 w-full rounded-lg border border-amber-300 bg-white px-3 text-xs text-[#111827] outline-none focus:border-[#C9687A]"
              />
            </div>
          )}

          {/* Mandatory Authorization Checkbox */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 text-xs text-[#111827]">
            <input
              type="checkbox"
              checked={authorized}
              onChange={(e) => setAuthorized(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#A84D5F]"
            />
            <span>
              I confirm departure checks are complete and authorize closing{" "}
              <strong>{booking.fullName}</strong>&apos;s session, stopping the timer, and marking the seat{" "}
              <strong>EMPTY</strong>.
            </span>
          </label>

          <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] pt-3.5">
            <Button variant="outline" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={busy}
              disabled={!canSubmit}
              leftIcon={<LogOut className="h-4 w-4" />}
              onClick={() =>
                void onConfirm(
                  booking.id,
                  needsOverride ? overrideReason.trim() : undefined
                )
              }
            >
              Confirm Check-Out &amp; Free Seat
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

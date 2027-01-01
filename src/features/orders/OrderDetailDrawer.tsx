"use client";

import * as React from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock3,
  MapPin,
  Phone,
  StickyNote,
  X,
} from "lucide-react";
import { Button, StatusBadge, ViewProfilePhotoButton } from "@/components/ui";
import {
  formatPrepDuration,
  formatTicketNumber,
  isCancellableOrderStatus,
  MemberOrder,
  nextOrderFullActionLabel,
  nextOrderStatus,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_VARIANTS,
  parseTableParts,
} from "./types";

interface OrderDetailDrawerProps {
  order: MemberOrder | null;
  updating: boolean;
  readOnly?: boolean;
  onClose: () => void;
  onAdvance: (order: MemberOrder) => void;
  onCancel?: (order: MemberOrder, reason: string) => void;
}

function formatDateTime(iso?: string | null) {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function OrderDetailDrawer({
  order,
  updating,
  readOnly = false,
  onClose,
  onAdvance,
  onCancel,
}: OrderDetailDrawerProps) {
  const [showCancelForm, setShowCancelForm] = React.useState(false);
  const [cancelReason, setCancelReason] = React.useState("");

  React.useEffect(() => {
    setShowCancelForm(false);
    setCancelReason("");
  }, [order?.id]);

  React.useEffect(() => {
    if (!order) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, order]);

  if (!order) return null;

  const ticket = formatTicketNumber(order);
  const tableParts = parseTableParts(order.table_label);
  const nextStatus = nextOrderStatus(order.status);
  const nextLabel = nextOrderFullActionLabel(order.status);
  const totalQty = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const canCancel = !readOnly && Boolean(onCancel) && isCancellableOrderStatus(order.status);

  const stageRank: Record<MemberOrder["status"], number> = {
    NEW: 0,
    ACCEPTED: 1,
    PREPARING: 2,
    READY: 3,
    SERVED: 4,
    COMPLETED: 5,
    CANCELLED: -1,
  };
  const rank = stageRank[order.status];

  const steps = [
    {
      key: "NEW",
      label: "Order Placed",
      timestamp: formatDateTime(order.created_at),
      done: true,
    },
    {
      key: "ACCEPTED",
      label: "Accepted",
      timestamp: formatDateTime(order.accepted_at),
      done: rank >= 1 || Boolean(order.accepted_at),
    },
    {
      key: "PREPARING",
      label: "Preparing",
      timestamp: formatDateTime(order.preparing_at),
      done: rank >= 2 || Boolean(order.preparing_at),
    },
    {
      key: "READY",
      label: "Ready",
      timestamp: formatDateTime(order.ready_at),
      done: rank >= 3 || Boolean(order.ready_at),
    },
    {
      key: "SERVED",
      label: "Served to Table",
      timestamp: formatDateTime(order.served_at),
      done: rank >= 4 || Boolean(order.served_at),
    },
    ...(order.status === "CANCELLED"
      ? [
          {
            key: "CANCELLED",
            label: "Cancelled",
            timestamp: formatDateTime(order.cancelled_at),
            done: true,
          },
        ]
      : [
          {
            key: "COMPLETED",
            label: "Completed",
            timestamp: formatDateTime(order.completed_at),
            done: rank >= 5,
          },
        ]),
  ];

  const actionTone =
    order.status === "NEW"
      ? "bg-[#A84D5F] hover:bg-[#8F3D4E] border-[#A84D5F] text-white"
      : order.status === "PREPARING"
        ? "bg-[#C9687A] hover:bg-[#A84D5F] border-[#C9687A] text-white"
        : "bg-[#A84D5F] hover:bg-[#A84D5F] border-[#A84D5F] text-white";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-stretch sm:justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Order ${ticket} details`}
    >
      <div
        className="fixed inset-0 bg-[#111827]/35 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="relative z-10 flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl border border-[#E5E7EB] bg-white shadow-[-12px_0_36px_-12px_rgba(15,23,42,0.22)] sm:h-full sm:max-h-none sm:max-w-md sm:rounded-none sm:border-y-0 sm:border-r-0 sm:border-l">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E5E7EB] bg-[#F8FAFC] px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="font-mono text-base font-bold text-[#A84D5F]">
              {ticket}
            </span>
            <StatusBadge
              label={ORDER_STATUS_LABELS[order.status]}
              variant={ORDER_STATUS_VARIANTS[order.status]}
            />
            {order.zone && (
              <span className="rounded-full border border-[#E5E7EB] bg-[#FDF2F4] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#A84D5F]">
                {order.zone}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order details"
            className="rounded-lg p-1.5 text-[#4B5563] transition hover:bg-[#FDF2F4] hover:text-[#111827] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Guest & Table Card */}
          <div className="flex items-start gap-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5">
            <ViewProfilePhotoButton
              src={order.customer_photo_url}
              name={order.customer_name}
              size="lg"
              rounded="xl"
            />

            <div className="min-w-0 flex-1 space-y-1">
              <p className="truncate text-sm font-semibold text-[#111827]">
                {order.customer_name}
              </p>
              <p className="inline-flex items-center gap-1.5 font-mono text-xs text-[#4B5563]">
                <Phone className="h-3 w-3 text-[#C9687A]" />
                {order.customer_phone || "No phone"}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="inline-flex items-center gap-1 rounded-md bg-[#FDF2F4] px-2 py-0.5 text-xs font-semibold text-[#A84D5F]">
                  <MapPin className="h-3 w-3" />
                  {tableParts.code}
                </span>
                {tableParts.name && (
                  <span className="text-xs text-[#111827]">
                    {tableParts.name}
                  </span>
                )}
                {order.seat_label && (
                  <span className="rounded-md border border-[#E5E7EB] bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-[#111827]">
                    {order.seat_label}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Kitchen Note */}
          {order.note && (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#F6D8DD] bg-[#FDF2F4] px-3.5 py-3 text-xs text-[#A84D5F]">
              <StickyNote className="mt-0.5 h-4 w-4 shrink-0 text-[#A84D5F]" />
              <div>
                <p className="font-semibold uppercase tracking-wider text-[10px]">
                  Kitchen Note
                </p>
                <p className="mt-0.5 text-sm font-medium text-[#111827]">
                  {order.note}
                </p>
              </div>
            </div>
          )}

          {/* Itemized Breakdown */}
          <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#FDF2F4]/60 px-4 py-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#A84D5F]">
                Order Items
              </p>
              <span className="text-xs font-medium text-[#4B5563] tabular-nums">
                {totalQty} {totalQty === 1 ? "unit" : "units"}
              </span>
            </div>

            <ul className="divide-y divide-[#E5E7EB]/60">
              {order.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-2.5 px-4 py-2.5 text-sm"
                >
                  <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded bg-[#FDF2F4] px-1.5 font-mono text-xs font-bold text-[#A84D5F] tabular-nums">
                    {item.quantity}×
                  </span>
                  <p className="truncate font-medium text-[#111827]">
                    {item.item_name}
                  </p>
                </li>
              ))}
            </ul>
          </div>

          {/* Preparation Time & Cancel Reason */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-xs">
            <span className="font-semibold text-[#4B5563]">Preparation Time</span>
            <span className="font-mono font-bold text-[#A84D5F]">
              {formatPrepDuration(order.prep_duration_seconds)}
            </span>
          </div>

          {order.status === "CANCELLED" && order.cancel_reason && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
              <p className="text-[10px] font-bold uppercase tracking-wider text-red-700">
                Cancel Reason
              </p>
              <p className="mt-0.5 font-medium">{order.cancel_reason}</p>
            </div>
          )}

          {/* Cancel Order Form (Kitchen Staff only) */}
          {canCancel && showCancelForm && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onCancel?.(order, cancelReason.trim());
              }}
              className="space-y-2 rounded-xl border border-red-200 bg-red-50/70 p-3.5"
            >
              <label className="text-[11px] font-bold text-red-900">
                Cancel Reason (optional — sent to player)
              </label>
              <input
                value={cancelReason}
                maxLength={280}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Item out of stock / guest cancelled"
                className="h-9 w-full rounded-lg border border-red-200 bg-white px-3 text-xs outline-none focus:border-red-500"
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowCancelForm(false)}
                >
                  Keep Order
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  variant="outline"
                  isLoading={updating}
                  className="border-red-400 bg-red-600 text-white hover:bg-red-700"
                >
                  Confirm Cancel
                </Button>
              </div>
            </form>
          )}

          {/* Lifecycle Timeline */}
          <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-4">
            <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#A84D5F]">
              <Clock3 className="h-3.5 w-3.5" />
              Order Timeline
            </p>
            <ol className="space-y-3">
              {steps.map((step, index) => (
                <li key={step.key} className="flex items-start gap-3">
                  <div className="flex flex-col items-center">
                    <span
                      className={`grid h-5 w-5 place-items-center rounded-full border ${
                        step.done
                          ? "border-[#C9687A] bg-[#C9687A] text-white"
                          : "border-[#F0B8C2] bg-white text-[#6B7280]"
                      }`}
                    >
                      {step.done ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#F0B8C2]" />
                      )}
                    </span>
                    {index < steps.length - 1 && (
                      <span
                        className={`mt-1 h-4 w-px ${
                          steps[index + 1].done
                            ? "bg-[#C9687A]"
                            : "bg-[#E5E7EB]"
                        }`}
                      />
                    )}
                  </div>
                  <div className="flex min-w-0 flex-1 items-center justify-between gap-2 pt-0.5">
                    <span
                      className={`text-xs font-semibold ${
                        step.done ? "text-[#111827]" : "text-[#6B7280]"
                      }`}
                    >
                      {step.label}
                    </span>
                    <span className="font-mono text-[11px] text-[#4B5563] tabular-nums">
                      {step.timestamp ?? (step.done ? "Recorded" : "Pending")}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* Sticky Footer CTA */}
        <div className="flex items-center justify-between gap-2.5 border-t border-[#E5E7EB] bg-[#F8FAFC] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="md" onClick={onClose}>
              Close
            </Button>
            {canCancel && !showCancelForm && (
              <Button
                variant="outline"
                size="md"
                className="border-red-300 text-red-700 hover:bg-red-50"
                onClick={() => setShowCancelForm(true)}
              >
                Cancel
              </Button>
            )}
          </div>
          {readOnly ? null : nextStatus && nextLabel ? (
            <Button
              size="md"
              className={`flex-1 sm:flex-initial ${actionTone}`}
              isLoading={updating}
              rightIcon={
                order.status === "SERVED" ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )
              }
              onClick={() => onAdvance(order)}
            >
              {nextLabel}
            </Button>
          ) : (
            <StatusBadge
              label={ORDER_STATUS_LABELS[order.status]}
              variant={ORDER_STATUS_VARIANTS[order.status]}
              size="md"
            />
          )}
        </div>
      </aside>
    </div>
  );
}

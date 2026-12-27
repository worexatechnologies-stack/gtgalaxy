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
  formatTicketNumber,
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
  onClose: () => void;
  onAdvance: (order: MemberOrder) => void;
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
  onClose,
  onAdvance,
}: OrderDetailDrawerProps) {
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

  const steps = [
    {
      key: "NEW",
      label: "Order Placed",
      timestamp: formatDateTime(order.created_at),
      done: true,
    },
    {
      key: "PREPARING",
      label: "Preparing",
      timestamp: formatDateTime(order.preparing_at),
      done:
        order.status === "PREPARING" ||
        order.status === "SERVED" ||
        order.status === "COMPLETED",
    },
    {
      key: "SERVED",
      label: "Served to Table",
      timestamp: formatDateTime(order.served_at),
      done: order.status === "SERVED" || order.status === "COMPLETED",
    },
    {
      key: "COMPLETED",
      label: "Completed",
      timestamp: formatDateTime(order.completed_at),
      done: order.status === "COMPLETED",
    },
  ];

  const actionTone =
    order.status === "NEW"
      ? "bg-[#92505B] hover:bg-[#7A3F49] border-[#92505B] text-white"
      : order.status === "PREPARING"
        ? "bg-[#B76E79] hover:bg-[#92505B] border-[#B76E79] text-white"
        : "bg-[#92505B] hover:bg-[#92505B] border-[#92505B] text-white";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-stretch sm:justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Order ${ticket} details`}
    >
      <div
        className="fixed inset-0 bg-[#49363A]/35 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="relative z-10 flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl border border-[#E8D5CF] bg-[#FFFCF8] shadow-[-12px_0_36px_-12px_rgba(146,80,91,0.22)] sm:h-full sm:max-h-none sm:max-w-md sm:rounded-none sm:border-y-0 sm:border-r-0 sm:border-l">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E8D5CF] bg-[#FFF8F0] px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="font-mono text-base font-bold text-[#92505B]">
              {ticket}
            </span>
            <StatusBadge
              label={ORDER_STATUS_LABELS[order.status]}
              variant={ORDER_STATUS_VARIANTS[order.status]}
            />
            {order.zone && (
              <span className="rounded-full border border-[#E8D5CF] bg-[#F5EBDD] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#92505B]">
                {order.zone}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order details"
            className="rounded-lg p-1.5 text-[#806C6D] transition hover:bg-[#F5EBDD] hover:text-[#49363A] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Guest & Table Card */}
          <div className="flex items-start gap-3 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-3.5">
            <ViewProfilePhotoButton
              src={order.customer_photo_url}
              name={order.customer_name}
              size="lg"
              rounded="xl"
            />

            <div className="min-w-0 flex-1 space-y-1">
              <p className="truncate text-sm font-semibold text-[#49363A]">
                {order.customer_name}
              </p>
              <p className="inline-flex items-center gap-1.5 font-mono text-xs text-[#806C6D]">
                <Phone className="h-3 w-3 text-[#B76E79]" />
                {order.customer_phone || "No phone"}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="inline-flex items-center gap-1 rounded-md bg-[#F5EBDD] px-2 py-0.5 text-xs font-semibold text-[#92505B]">
                  <MapPin className="h-3 w-3" />
                  {tableParts.code}
                </span>
                {tableParts.name && (
                  <span className="text-xs text-[#49363A]">
                    {tableParts.name}
                  </span>
                )}
                {order.seat_label && (
                  <span className="rounded-md border border-[#E8D5CF] bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-[#49363A]">
                    {order.seat_label}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Kitchen Note */}
          {order.note && (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#E8C6BE] bg-[#FDF2F4] px-3.5 py-3 text-xs text-[#92505B]">
              <StickyNote className="mt-0.5 h-4 w-4 shrink-0 text-[#92505B]" />
              <div>
                <p className="font-semibold uppercase tracking-wider text-[10px]">
                  Kitchen Note
                </p>
                <p className="mt-0.5 text-sm font-medium text-[#49363A]">
                  {order.note}
                </p>
              </div>
            </div>
          )}

          {/* Itemized Breakdown */}
          <div className="overflow-hidden rounded-xl border border-[#E8D5CF] bg-white">
            <div className="flex items-center justify-between border-b border-[#E8D5CF] bg-[#F5EBDD]/60 px-4 py-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#92505B]">
                Order Items
              </p>
              <span className="text-xs font-medium text-[#806C6D] tabular-nums">
                {totalQty} {totalQty === 1 ? "unit" : "units"}
              </span>
            </div>

            <ul className="divide-y divide-[#E8D5CF]/60">
              {order.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-2.5 px-4 py-2.5 text-sm"
                >
                  <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded bg-[#F5EBDD] px-1.5 font-mono text-xs font-bold text-[#92505B] tabular-nums">
                    {item.quantity}×
                  </span>
                  <p className="truncate font-medium text-[#49363A]">
                    {item.item_name}
                  </p>
                </li>
              ))}
            </ul>
          </div>

          {/* Lifecycle Timeline */}
          <div className="rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-4">
            <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#92505B]">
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
                          ? "border-[#B76E79] bg-[#B76E79] text-white"
                          : "border-[#D9A0A8] bg-white text-[#A18B8C]"
                      }`}
                    >
                      {step.done ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#D9A0A8]" />
                      )}
                    </span>
                    {index < steps.length - 1 && (
                      <span
                        className={`mt-1 h-4 w-px ${
                          steps[index + 1].done
                            ? "bg-[#B76E79]"
                            : "bg-[#E8D5CF]"
                        }`}
                      />
                    )}
                  </div>
                  <div className="flex min-w-0 flex-1 items-center justify-between gap-2 pt-0.5">
                    <span
                      className={`text-xs font-semibold ${
                        step.done ? "text-[#49363A]" : "text-[#A18B8C]"
                      }`}
                    >
                      {step.label}
                    </span>
                    <span className="font-mono text-[11px] text-[#806C6D] tabular-nums">
                      {step.timestamp ?? (step.done ? "Recorded" : "Pending")}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* Sticky Footer CTA */}
        <div className="flex items-center justify-between gap-2.5 border-t border-[#E8D5CF] bg-[#FFF8F0] px-5 py-3.5">
          <Button variant="outline" size="md" onClick={onClose}>
            Close
          </Button>
          {nextStatus && nextLabel ? (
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
            <StatusBadge label="Completed" variant="success" size="md" />
          )}
        </div>
      </aside>
    </div>
  );
}

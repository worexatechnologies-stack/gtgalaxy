"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Eye,
  StickyNote,
} from "lucide-react";
import {
  Button,
  DataTable,
  type DataTableColumn,
  StatusBadge,
  ViewProfilePhotoButton,
} from "@/components/ui";
import { PaginationBar } from "@/features/players/PaginationBar";
import {
  formatPrepDuration,
  formatTicketNumber,
  isCancellableOrderStatus,
  MemberOrder,
  nextOrderActionLabel,
  nextOrderFullActionLabel,
  nextOrderStatus,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_VARIANTS,
  parseTableParts,
} from "./types";

type BulkTargetStatus = "ACCEPTED" | "PREPARING" | "READY" | "SERVED" | "COMPLETED";

interface KitchenOrdersTableProps {
  orders: MemberOrder[];
  total: number;
  page: number;
  pageSize: number;
  sortKey: string;
  sortDirection: "asc" | "desc";
  isLoading: boolean;
  isCompletedTab: boolean;
  readOnly?: boolean;
  nowMs: number;
  updatingOrderId: string | null;
  bulkUpdating: boolean;
  selectedIds: string[];
  toolbar: React.ReactNode;
  emptyTitle: string;
  emptyDescription: string;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onSortChange: (key: string, direction: "asc" | "desc" | null) => void;
  onToggleSelect: (id: string) => void;
  onToggleSelectAllVisible: (checked: boolean) => void;
  onClearSelection: () => void;
  onBulkAdvance: (targetStatus: BulkTargetStatus) => void;
  onAdvanceOrder: (order: MemberOrder) => void;
  onSelectOrder: (order: MemberOrder) => void;
}

function getAgeMinutes(iso: string, nowMs: number) {
  return Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 60_000));
}

function formatAgeLabel(iso: string, nowMs: number) {
  const mins = getAgeMinutes(iso, nowMs);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${hrs}h ${rem}m` : `${hrs}h`;
}

function formatCompletedStamp(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return {
    time: date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    day: date.toISOString().slice(0, 10),
  };
}

function actionButtonClass(status: MemberOrder["status"]) {
  if (status === "NEW") {
    return "bg-[#A84D5F] hover:bg-[#8F3D4E] border-[#A84D5F] text-white";
  }
  if (status === "PREPARING") {
    return "bg-[#C9687A] hover:bg-[#A84D5F] border-[#C9687A] text-white";
  }
  return "bg-[#A84D5F] hover:bg-[#A84D5F] border-[#A84D5F] text-white";
}

function summarizeItems(order: MemberOrder) {
  const first = order.items[0];
  if (!first) return { primary: "No items", extraCount: 0, totalQty: 0 };
  const totalQty = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const extraCount = Math.max(0, order.items.length - 1);
  return {
    primary: `${first.quantity}× ${first.item_name}`,
    extraCount,
    totalQty,
  };
}

export function KitchenOrdersTable({
  orders,
  total,
  page,
  pageSize,
  sortKey,
  sortDirection,
  isLoading,
  isCompletedTab,
  readOnly = false,
  nowMs,
  updatingOrderId,
  bulkUpdating,
  selectedIds,
  toolbar,
  emptyTitle,
  emptyDescription,
  onPageChange,
  onPageSizeChange,
  onSortChange,
  onToggleSelect,
  onToggleSelectAllVisible,
  onClearSelection,
  onBulkAdvance,
  onAdvanceOrder,
  onSelectOrder,
}: KitchenOrdersTableProps) {
  const selectableVisible = orders.filter((o) => isCancellableOrderStatus(o.status));
  const allVisibleSelected =
    selectableVisible.length > 0 &&
    selectableVisible.every((o) => selectedIds.includes(o.id));

  const selectedOrders = orders.filter((o) => selectedIds.includes(o.id));
  const selectedNewCount = selectedOrders.filter((o) => o.status === "NEW").length;
  const selectedAcceptedCount = selectedOrders.filter(
    (o) => o.status === "ACCEPTED"
  ).length;
  const selectedPrepCount = selectedOrders.filter(
    (o) => o.status === "PREPARING"
  ).length;
  const selectedReadyCount = selectedOrders.filter(
    (o) => o.status === "READY"
  ).length;
  const selectedServedCount = selectedOrders.filter(
    (o) => o.status === "SERVED"
  ).length;

  const columns: DataTableColumn<MemberOrder>[] = [];

  if (!isCompletedTab && !readOnly) {
    columns.push({
      key: "select",
      width: "40px",
      align: "center",
      header: (
        <input
          type="checkbox"
          aria-label="Select all visible active orders"
          checked={allVisibleSelected}
          disabled={selectableVisible.length === 0}
          onChange={(e) => onToggleSelectAllVisible(e.target.checked)}
          className="h-4 w-4 rounded border-[#F0B8C2] accent-[#C9687A] cursor-pointer"
        />
      ),
      render: (row) => (
        <input
          type="checkbox"
          aria-label={`Select order ${formatTicketNumber(row)}`}
          checked={selectedIds.includes(row.id)}
          disabled={row.status === "COMPLETED"}
          onClick={(e) => e.stopPropagation()}
          onChange={() => onToggleSelect(row.id)}
          className="h-4 w-4 rounded border-[#F0B8C2] accent-[#C9687A] cursor-pointer disabled:opacity-40"
        />
      ),
    });
  }

  columns.push(
    {
      key: "ticket",
      header: "Order",
      width: "72px",
      sortable: true,
      render: (row) => (
        <span className="font-mono text-xs font-bold text-[#A84D5F] whitespace-nowrap">
          {formatTicketNumber(row)}
        </span>
      ),
    },
    {
      key: "guest",
      header: "Guest",
      width: "180px",
      sortable: true,
      render: (row) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <ViewProfilePhotoButton
            src={row.customer_photo_url}
            name={row.customer_name}
            size="sm"
            rounded="lg"
          />
          <div className="min-w-0">
            <p className="truncate font-semibold text-[#111827]">
              {row.customer_name}
            </p>
            <p className="truncate font-mono text-[11px] text-[#4B5563]">
              {row.customer_phone || "Member"}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "table",
      header: "Table / Seat",
      width: "152px",
      sortable: true,
      render: (row) => {
        const parts = parseTableParts(row.table_label);
        return (
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-md bg-[#FDF2F4] px-2 py-0.5 font-mono text-[11px] font-bold text-[#A84D5F] whitespace-nowrap">
                {parts.code}
              </span>
              {row.zone === "VIP" && (
                <span className="rounded bg-[#A84D5F] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                  VIP
                </span>
              )}
            </div>
            <p className="truncate font-mono text-[11px] text-[#4B5563]">
              Seat: <span className="font-semibold text-[#111827]">{row.seat_label || parts.name || "Standard"}</span>
            </p>
          </div>
        );
      },
    },
    {
      key: "items",
      header: "Items & Notes",
      render: (row) => {
        const summary = summarizeItems(row);
        return (
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-sm font-medium leading-snug text-[#111827]">
                {summary.primary}
              </p>
              {summary.extraCount > 0 && (
                <span className="shrink-0 rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-1.5 py-0.5 text-[10px] font-semibold text-[#4B5563]">
                  +{summary.extraCount} more
                </span>
              )}
              <span className="text-[11px] text-[#6B7280] tabular-nums">
                ({summary.totalQty} {summary.totalQty === 1 ? "unit" : "units"})
              </span>
            </div>
            {row.note && (
              <div className="inline-flex max-w-full items-start gap-1 rounded-md border border-[#F6D8DD] bg-[#FDF2F4]/80 px-2 py-0.5 text-[11px] font-medium text-[#A84D5F]">
                <StickyNote className="mt-0.5 h-3 w-3 shrink-0" />
                <span className="break-words">{row.note}</span>
              </div>
            )}
            {row.status === "CANCELLED" && row.cancel_reason && (
              <div className="inline-flex max-w-full items-start gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">
                <span className="break-words">Reason: {row.cancel_reason}</span>
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      width: "104px",
      sortable: true,
      render: (row) => (
        <StatusBadge
          label={ORDER_STATUS_LABELS[row.status]}
          variant={ORDER_STATUS_VARIANTS[row.status]}
        />
      ),
    },
    {
      key: "createdAt",
      header: isCompletedTab ? "Prep / Time" : "Wait / Prep",
      width: "102px",
      sortable: true,
      render: (row) => {
        if (
          row.status === "SERVED" ||
          row.status === "COMPLETED" ||
          row.status === "CANCELLED"
        ) {
          const stamp = formatCompletedStamp(
            row.cancelled_at ?? row.served_at ?? row.completed_at ?? row.created_at
          );
          if (typeof stamp === "string") return stamp;
          return (
            <div className="whitespace-nowrap">
              <p className="font-mono text-xs font-semibold text-[#A84D5F] tabular-nums">
                {row.status === "CANCELLED"
                  ? "Cancelled"
                  : formatPrepDuration(row.prep_duration_seconds)}
              </p>
              <p className="font-mono text-[10px] text-[#6B7280] tabular-nums">
                {stamp.time}
              </p>
            </div>
          );
        }

        const mins = getAgeMinutes(row.created_at, nowMs);
        const urgent = mins >= 20;
        const warn = mins >= 10 && mins < 20;
        const prepElapsed = row.preparing_at
          ? Math.max(0, Math.floor((nowMs - new Date(row.preparing_at).getTime()) / 1000))
          : null;
        return (
          <div className="whitespace-nowrap">
            <span
              className={`inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums ${
                urgent
                  ? "text-[#A94452]"
                  : warn
                    ? "text-[#A84D5F]"
                    : "text-[#4B5563]"
              }`}
            >
              {urgent && <AlertTriangle className="h-3 w-3 shrink-0" />}
              {formatAgeLabel(row.created_at, nowMs)}
            </span>
            {prepElapsed !== null && row.status === "PREPARING" && (
              <p className="font-mono text-[10px] text-amber-800">
                Prep {formatPrepDuration(prepElapsed)}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: "actions",
      header: "Action",
      width: "168px",
      align: "right",
      render: (row) => {
        const nextStatus = nextOrderStatus(row.status);
        const label = nextOrderActionLabel(row.status);
        if (readOnly || !nextStatus || !label) {
          return (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Eye className="h-3.5 w-3.5" />}
              onClick={(e) => {
                e.stopPropagation();
                onSelectOrder(row);
              }}
            >
              View
            </Button>
          );
        }
        return (
          <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
            {isCancellableOrderStatus(row.status) && (
              <Button
                variant="outline"
                size="sm"
                title="Cancel order"
                className="border-red-200 px-2.5 text-red-700 hover:border-red-300 hover:bg-red-50"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectOrder(row);
                }}
              >
                Cancel
              </Button>
            )}
            <Button
              size="sm"
              isLoading={updatingOrderId === row.id}
              disabled={bulkUpdating}
              title={nextOrderFullActionLabel(row.status) ?? label}
              className={`min-w-[82px] ${actionButtonClass(row.status)}`}
              rightIcon={
                row.status === "SERVED" ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <ArrowRight className="h-3.5 w-3.5" />
                )
              }
              onClick={(e) => {
                e.stopPropagation();
                onAdvanceOrder(row);
              }}
            >
              {label}
            </Button>
          </div>
        );
      },
    }
  );

  const combinedToolbar = (
    <div className="flex w-full flex-col gap-3">
      {toolbar}
      {!isCompletedTab && !readOnly && selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F0B8C2] bg-[#FDF2F4] px-3 py-2 text-xs">
          <span className="font-semibold text-[#111827]">
            {selectedIds.length} selected
            <span className="ml-2 font-normal text-[#4B5563]">
              ({[
                selectedNewCount > 0 ? `${selectedNewCount} New` : null,
                selectedAcceptedCount > 0 ? `${selectedAcceptedCount} Accepted` : null,
                selectedPrepCount > 0 ? `${selectedPrepCount} Preparing` : null,
                selectedReadyCount > 0 ? `${selectedReadyCount} Ready` : null,
                selectedServedCount > 0 ? `${selectedServedCount} Served` : null,
              ]
                .filter(Boolean)
                .join(" · ")})
            </span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedNewCount > 0 && (
              <Button
                size="sm"
                isLoading={bulkUpdating}
                className={actionButtonClass("NEW")}
                onClick={() => onBulkAdvance("ACCEPTED")}
              >
                Accept ({selectedNewCount})
              </Button>
            )}
            {selectedAcceptedCount > 0 && (
              <Button
                size="sm"
                isLoading={bulkUpdating}
                className={actionButtonClass("ACCEPTED")}
                onClick={() => onBulkAdvance("PREPARING")}
              >
                Prepare ({selectedAcceptedCount})
              </Button>
            )}
            {selectedPrepCount > 0 && (
              <Button
                size="sm"
                isLoading={bulkUpdating}
                className={actionButtonClass("PREPARING")}
                onClick={() => onBulkAdvance("READY")}
              >
                Ready ({selectedPrepCount})
              </Button>
            )}
            {selectedReadyCount > 0 && (
              <Button
                size="sm"
                isLoading={bulkUpdating}
                className={actionButtonClass("READY")}
                onClick={() => onBulkAdvance("SERVED")}
              >
                Serve ({selectedReadyCount})
              </Button>
            )}
            {selectedServedCount > 0 && (
              <Button
                size="sm"
                isLoading={bulkUpdating}
                className={actionButtonClass("SERVED")}
                onClick={() => onBulkAdvance("COMPLETED")}
              >
                Complete ({selectedServedCount})
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={onClearSelection}>
              Clear
            </Button>
          </div>
        </div>
      )}
    </div>
  );

  const mobileRows = (
    <div className="divide-y divide-[#E5E7EB]/80">
      {orders.map((row) => {
        const parts = parseTableParts(row.table_label);
        const summary = summarizeItems(row);
        const mins = getAgeMinutes(row.created_at, nowMs);
        const urgent = row.status !== "COMPLETED" && mins >= 20;
        const nextStatus = nextOrderStatus(row.status);
        const label = nextOrderActionLabel(row.status);

        return (
          <div
            key={row.id}
            onClick={() => onSelectOrder(row)}
            className={`flex items-center gap-3 px-4 py-3 transition hover:bg-[#FDF2F4]/50 cursor-pointer ${
              urgent ? "border-l-2 border-l-[#A94452] bg-[#FDF2F4]/40" : ""
            }`}
          >
            <ViewProfilePhotoButton
              src={row.customer_photo_url}
              name={row.customer_name}
              size="md"
              rounded="lg"
            />

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-xs font-bold text-[#A84D5F]">
                  {formatTicketNumber(row)}
                </span>
                <span className="rounded bg-[#FDF2F4] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#A84D5F]">
                  {parts.code}
                </span>
                <StatusBadge
                  label={ORDER_STATUS_LABELS[row.status]}
                  variant={ORDER_STATUS_VARIANTS[row.status]}
                />
              </div>
              <p className="truncate text-xs font-semibold text-[#111827]">
                {row.customer_name} ·{" "}
                <span className="font-normal text-[#4B5563]">
                  {summary.primary}
                  {summary.extraCount > 0 ? ` +${summary.extraCount}` : ""}
                </span>
              </p>
              <div className="flex items-center gap-2 font-mono text-[11px] text-[#4B5563]">
                <span>
                  {summary.totalQty} {summary.totalQty === 1 ? "unit" : "units"}
                </span>
                <span>·</span>
                <span className={urgent ? "font-semibold text-[#A94452]" : ""}>
                  {row.status === "COMPLETED"
                    ? new Date(
                        row.completed_at ?? row.created_at
                      ).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : formatAgeLabel(row.created_at, nowMs)}
                </span>
                {row.note && (
                  <span className="rounded bg-[#FDF2F4] px-1 py-0.5 text-[10px] font-semibold text-[#A84D5F]">
                    Note
                  </span>
                )}
              </div>
            </div>

            {!readOnly && nextStatus && label && (
              <Button
                size="sm"
                isLoading={updatingOrderId === row.id}
                className={`h-10 shrink-0 px-3 ${actionButtonClass(row.status)}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onAdvanceOrder(row);
                }}
              >
                {label}
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <DataTable
      data={orders}
      columns={columns}
      keyExtractor={(row) => row.id}
      isLoading={isLoading}
      emptyTitle={emptyTitle}
      emptyDescription={emptyDescription}
      sortKey={sortKey}
      sortDirection={sortDirection}
      onSortChange={onSortChange}
      onRowClick={onSelectOrder}
      rowClassName={(row) => {
        if (row.status === "COMPLETED") return undefined;
        return getAgeMinutes(row.created_at, nowMs) >= 20
          ? "border-l-2 border-l-[#A94452] bg-[#FDF2F4]/35"
          : undefined;
      }}
      toolbar={combinedToolbar}
      mobileView={mobileRows}
      footer={
        <PaginationBar
          embedded
          totalItems={total}
          page={page}
          pageSize={pageSize}
          pageSizeOptions={[15, 30, 50]}
          itemLabel="orders"
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
        />
      }
    />
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Coins,
  Eye,
  HandCoins,
  Plus,
  RotateCcw,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  DataTable,
  type DataTableColumn,
  Input,
  LoadingState,
  PageHeader,
  Select,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import { canAccessRoute } from "@/lib/roles";
import { useAuthStore, useChipsCashierStore } from "@/store";
import type { ChipInventoryItem, ChipWorkflowTransaction } from "@/types";
import { cn, formatINR, formatNumber } from "@/utils";
import { PokerChipIcon, CoinChipLegend } from "@/features/tokens/ChipTokenVisual";
import { ChipRequestFormModal } from "./ChipRequestFormModal";
import {
  CHIP_DENOMINATION_META,
  CHIP_TX_STATUS_META,
} from "./constants";
import {
  ChipHandoverConfirmModal,
  ChipReceiptConfirmModal,
  ChipTransactionDetailsModal,
} from "./HandoverConfirmModals";
import { ReturnChipsModal } from "./ReturnChipsModal";

export function ChipManagementView() {
  const user = useAuthStore((s) => s.user);
  const inventory = useChipsCashierStore((s) => s.inventory);
  const transactions = useChipsCashierStore((s) => s.transactions);
  const hasHydrated = useChipsCashierStore((s) => s.hasHydrated);
  const resetDemoChipsAndCashier = useChipsCashierStore(
    (s) => s.resetDemoChipsAndCashier
  );

  const [requestModalOpen, setRequestModalOpen] = React.useState(false);
  const [returnModalOpen, setReturnModalOpen] = React.useState(false);
  const [receiptTarget, setReceiptTarget] =
    React.useState<ChipWorkflowTransaction | null>(null);
  const [handoverTarget, setHandoverTarget] =
    React.useState<ChipWorkflowTransaction | null>(null);
  const [detailsTarget, setDetailsTarget] =
    React.useState<ChipWorkflowTransaction | null>(null);

  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("ALL");

  const canOpenCashier = user ? canAccessRoute(user.role, "/cashier") : false;

  const totals = React.useMemo(() => {
    let availableQty = 0;
    let totalChipValue = 0;
    let issuedQty = 0;
    let issuedValue = 0;
    let returnedQty = 0;
    let returnedValue = 0;

    for (const item of inventory) {
      availableQty += item.availableQty;
      totalChipValue += item.availableQty * item.denomination;
      issuedQty += item.issuedQty;
      issuedValue += item.issuedQty * item.denomination;
      returnedQty += item.returnedQty;
      returnedValue += item.returnedQty * item.denomination;
    }

    const pendingTxs = transactions.filter(
      (t) =>
        t.status === "PENDING_CASHIER" ||
        t.status === "APPROVED" ||
        t.status === "RECEIPT_CONFIRMED"
    );
    const pendingValue = pendingTxs.reduce((sum, t) => sum + t.totalValue, 0);

    return {
      availableQty,
      totalChipValue,
      issuedQty,
      issuedValue,
      returnedQty,
      returnedValue,
      pendingCount: pendingTxs.length,
      pendingValue,
    };
  }, [inventory, transactions]);

  const pendingByDenom = React.useMemo(() => {
    const map: Record<number, { qty: number; value: number }> = {
      50: { qty: 0, value: 0 },
      100: { qty: 0, value: 0 },
      500: { qty: 0, value: 0 },
      1000: { qty: 0, value: 0 },
      5000: { qty: 0, value: 0 },
      25000: { qty: 0, value: 0 },
    };
    for (const tx of transactions) {
      if (
        tx.status === "PENDING_CASHIER" ||
        tx.status === "APPROVED" ||
        tx.status === "RECEIPT_CONFIRMED"
      ) {
        map[tx.denomination].qty += tx.quantity;
        map[tx.denomination].value += tx.totalValue;
      }
    }
    return map;
  }, [transactions]);

  const filteredTransactions = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      const matchesStatus =
        statusFilter === "ALL" || tx.status === statusFilter;
      const matchesSearch =
        !q ||
        tx.id.toLowerCase().includes(q) ||
        tx.playerName.toLowerCase().includes(q) ||
        tx.playerId.toLowerCase().includes(q) ||
        tx.tableName.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [transactions, search, statusFilter]);

  const inventoryColumns: DataTableColumn<ChipInventoryItem>[] = [
    {
      key: "denomination",
      header: "Denomination",
      render: (r) => {
        const meta = CHIP_DENOMINATION_META[r.denomination];
        return (
          <div className="flex items-center gap-2.5">
            <div className="flex w-12 shrink-0 items-center justify-center">
              <PokerChipIcon
                tone={meta.tone}
                label={meta.shortFace}
                size={meta.isBigCoin ? "md" : "sm"}
                big={meta.isBigCoin}
                className={meta.isBigCoin ? "h-11 w-11" : "h-8 w-8"}
              />
            </div>
            <div>
              <span
                className={cn(
                  "inline-flex items-center justify-center rounded-md border px-2 py-0.5 font-mono text-xs font-bold",
                  meta.badgeClass
                )}
              >
                {meta.label}
              </span>
              <span className="ml-2 text-xs text-[#4B5563]">
                {r.chipColor}
                {meta.isBigCoin ? " · Big Coin" : ""}
              </span>
            </div>
          </div>
        );
      },
    },
    {
      key: "availableQty",
      header: "Available Quantity",
      align: "right",
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-[#111827] tabular-nums">
          {formatNumber(r.availableQty)}
        </span>
      ),
    },
    {
      key: "totalValue",
      header: "Total Chip Value",
      align: "right",
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-[#A84D5F] tabular-nums">
          {formatINR(r.availableQty * r.denomination)}
        </span>
      ),
    },
    {
      key: "issuedQty",
      header: "Issued Chips",
      align: "right",
      render: (r) => (
        <div className="text-right">
          <p className="font-mono text-xs font-medium text-[#111827] tabular-nums">
            {formatNumber(r.issuedQty)}
          </p>
          <p className="font-mono text-[11px] text-[#4B5563] tabular-nums">
            {formatINR(r.issuedQty * r.denomination)}
          </p>
        </div>
      ),
    },
    {
      key: "returnedQty",
      header: "Returned Chips",
      align: "right",
      render: (r) => (
        <div className="text-right">
          <p className="font-mono text-xs font-medium text-[#111827] tabular-nums">
            {formatNumber(r.returnedQty)}
          </p>
          <p className="font-mono text-[11px] text-[#4B5563] tabular-nums">
            {formatINR(r.returnedQty * r.denomination)}
          </p>
        </div>
      ),
    },
    {
      key: "pending",
      header: "Pending Requests",
      align: "right",
      render: (r) => {
        const p = pendingByDenom[r.denomination];
        return (
          <div className="text-right">
            <p className="font-mono text-xs font-medium text-[#A84D5F] tabular-nums">
              {formatNumber(p.qty)} chips
            </p>
            <p className="font-mono text-[11px] text-[#4B5563] tabular-nums">
              {formatINR(p.value)}
            </p>
          </div>
        );
      },
    },
  ];

  const txColumns: DataTableColumn<ChipWorkflowTransaction>[] = [
    {
      key: "id",
      header: "Request ID",
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold text-[#A84D5F]">
            {r.id}
          </p>
          <p className="font-mono text-[11px] text-[#6B7280]">
            {r.requestedAt}
          </p>
        </div>
      ),
    },
    {
      key: "playerName",
      header: "Player & Seat",
      render: (r) => (
        <div>
          <p className="text-xs font-semibold text-[#111827]">
            {r.playerName}{" "}
            <span className="font-mono text-[#4B5563]">({r.playerId})</span>
          </p>
          <p className="text-[11px] text-[#4B5563]">
            Table #{r.tableNumber} · {r.tableName} · Seat {r.seatNumber}
          </p>
        </div>
      ),
    },
    {
      key: "denomination",
      header: "Chips & Value",
      align: "right",
      render: (r) => (
        <div className="text-right">
          <p className="font-mono text-xs font-bold text-[#111827] tabular-nums">
            {formatINR(r.totalValue)}
          </p>
          <p className="font-mono text-[11px] text-[#4B5563] tabular-nums">
            {r.quantity} × {formatINR(r.denomination)}
          </p>
        </div>
      ),
    },
    {
      key: "payment",
      header: "Payment Ref",
      render: (r) =>
        r.paymentMethod ? (
          <div>
            <p className="text-xs font-medium text-[#111827]">
              {r.paymentMethod}
            </p>
            <p className="font-mono text-[11px] text-[#4B5563]">
              {r.paymentReference}
            </p>
          </div>
        ) : (
          <span className="text-xs text-[#6B7280]">Awaiting Cashier</span>
        ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => {
        const meta = CHIP_TX_STATUS_META[r.status];
        return <StatusBadge label={meta.label} variant={meta.variant} />;
      },
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) => (
        <div className="flex items-center justify-end gap-1.5">
          {r.status === "APPROVED" && (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<CheckCircle2 className="h-3.5 w-3.5 text-[#C9687A]" />}
              onClick={() => setReceiptTarget(r)}
            >
              Confirm Receipt
            </Button>
          )}
          {r.status === "RECEIPT_CONFIRMED" && (
            <Button
              variant="gold"
              size="sm"
              leftIcon={<HandCoins className="h-3.5 w-3.5" />}
              onClick={() => setHandoverTarget(r)}
            >
              Confirm Handover
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Eye className="h-3.5 w-3.5" />}
            onClick={() => setDetailsTarget(r)}
          >
            Timeline
          </Button>
        </div>
      ),
    },
  ];

  if (!hasHydrated) {
    return (
      <LoadingState
        title="Loading Chip Management"
        description="Restoring denomination inventory and active chip requests..."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Chip Management & Vault Inventory"
        description="Track denomination-wise vault inventory, create Receptionist chip requests, and confirm chip receipts & player handovers."
        breadcrumbs={[
          { label: "Table Operations" },
          { label: "Chip Management" },
        ]}
        badge={
          <StatusBadge
            label={`${totals.pendingCount} Active Requests`}
            variant="gold"
          />
        }
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={() => {
                resetDemoChipsAndCashier();
                toast.info("Chip inventory & cashier transactions reset.");
              }}
            >
              Reset Demo
            </Button>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<ArrowDownLeft className="h-3.5 w-3.5" />}
              onClick={() => setReturnModalOpen(true)}
            >
              Return Chips
            </Button>
            {canOpenCashier && (
              <Link href="/cashier">
                <Button variant="outline" size="sm">
                  Cashier Dashboard
                </Button>
              </Link>
            )}
            <Button
              variant="gold"
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => setRequestModalOpen(true)}
            >
              New Chip Request
            </Button>
          </>
        }
      />

      {/* Top 5 KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <SummaryCard
          title="Total Vault Value"
          value={formatINR(totals.totalChipValue)}
          subtitle="Available chip denominations"
          icon={<Coins className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Available Quantity"
          value={formatNumber(totals.availableQty)}
          subtitle="Chips ready in vault"
          icon={<CheckCircle2 className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Issued Chips"
          value={formatINR(totals.issuedValue)}
          subtitle={`${formatNumber(totals.issuedQty)} chips on floor`}
          icon={<ArrowUpRight className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Returned Chips"
          value={formatINR(totals.returnedValue)}
          subtitle={`${formatNumber(totals.returnedQty)} chips returned`}
          icon={<ArrowDownLeft className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Pending Requests"
          value={totals.pendingCount}
          subtitle={`${formatINR(totals.pendingValue)} in workflow`}
          icon={<Clock className="h-4.5 w-4.5" />}
          accent="gold"
        />
      </div>

      {/* Official 6-Coin Color & Price Strip (Purple ₹25,000 Big Coin) */}
      <CoinChipLegend />

      {/* 6 Denomination Quick Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {inventory.map((item) => {
          const meta = CHIP_DENOMINATION_META[item.denomination];
          const pending = pendingByDenom[item.denomination] ?? { qty: 0, value: 0 };
          return (
            <Card
              key={item.denomination}
              className={cn(
                "border-t-2 bg-white",
                meta.ringClass,
                meta.isBigCoin && "ring-1 ring-amber-300/80"
              )}
            >
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <PokerChipIcon
                    tone={meta.tone}
                    label={meta.shortFace}
                    size={meta.isBigCoin ? "lg" : "sm"}
                    big={meta.isBigCoin}
                    className={meta.isBigCoin ? "h-12 w-12" : "h-9 w-9"}
                  />
                  <div className="text-right">
                    <span
                      className={cn(
                        "inline-block rounded-lg border px-2 py-0.5 font-mono text-xs font-bold",
                        meta.badgeClass
                      )}
                    >
                      {meta.label}
                    </span>
                    <p className="mt-0.5 text-[10px] font-medium text-[#4B5563]">
                      {item.chipColor}
                      {meta.isBigCoin ? " · Big Coin" : ""}
                    </p>
                  </div>
                </div>

                <div>
                  <p className="text-[11px] uppercase tracking-wider text-[#4B5563]">
                    Total Chip Value
                  </p>
                  <p className="font-mono text-xl font-bold text-[#111827] tabular-nums">
                    {formatINR(item.availableQty * item.denomination)}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 border-t border-[#FDF2F4] pt-2.5 text-xs tabular-nums">
                  <div>
                    <p className="text-[11px] text-[#4B5563]">Available</p>
                    <p className="font-mono font-semibold text-[#111827]">
                      {formatNumber(item.availableQty)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#4B5563]">Issued</p>
                    <p className="font-mono font-semibold text-[#111827]">
                      {formatNumber(item.issuedQty)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#4B5563]">Returned</p>
                    <p className="font-mono font-semibold text-[#A84D5F]">
                      {formatNumber(item.returnedQty)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#4B5563]">Pending</p>
                    <p className="font-mono font-semibold text-[#A84D5F]">
                      {formatNumber(pending.qty)}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Denomination-wise Breakdown Table */}
      <DataTable
        data={inventory}
        columns={inventoryColumns}
        keyExtractor={(r) => String(r.denomination)}
        toolbar={
          <div>
            <h2 className="text-sm font-semibold text-[#111827]">
              Denomination-Wise Vault Ledger
            </h2>
            <p className="text-xs text-[#4B5563]">
              Live vault counts automatically updated when player chip handovers complete
            </p>
          </div>
        }
      />

      {/* Floor Chip Requests & Manager Receipt/Handover Queue */}
      <DataTable
        data={filteredTransactions}
        columns={txColumns}
        keyExtractor={(r) => r.id}
        emptyTitle="No chip requests match your filter"
        emptyDescription="Create a new chip request or adjust the status filter."
        toolbar={
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Chip Requests & Floor Handover Queue
              </h2>
              <p className="text-xs text-[#4B5563]">
                Confirm receipt from Cashier, then confirm player handover at table
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                leftIcon={<Search className="h-4 w-4" />}
                placeholder="Search ID, player, table..."
                containerClassName="w-56"
              />
              <Select
                aria-label="Filter chip request status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                containerClassName="w-48"
                options={[
                  { value: "ALL", label: "All Statuses" },
                  { value: "PENDING_CASHIER", label: "Pending Cashier" },
                  { value: "APPROVED", label: "Approved (Receipt Due)" },
                  {
                    value: "RECEIPT_CONFIRMED",
                    label: "Receipt Confirmed (Handover)",
                  },
                  { value: "COMPLETED", label: "Completed" },
                  { value: "REJECTED", label: "Rejected" },
                ]}
              />
            </div>
          </div>
        }
      />

      {/* Modals */}
      <ChipRequestFormModal
        open={requestModalOpen}
        onClose={() => setRequestModalOpen(false)}
      />

      <ReturnChipsModal
        open={returnModalOpen}
        onClose={() => setReturnModalOpen(false)}
      />

      <ChipReceiptConfirmModal
        open={Boolean(receiptTarget)}
        onClose={() => setReceiptTarget(null)}
        transaction={receiptTarget}
      />

      <ChipHandoverConfirmModal
        open={Boolean(handoverTarget)}
        onClose={() => setHandoverTarget(null)}
        transaction={handoverTarget}
      />

      <ChipTransactionDetailsModal
        transaction={detailsTarget}
        onClose={() => setDetailsTarget(null)}
      />
    </div>
  );
}

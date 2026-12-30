"use client";

import * as React from "react";
import Link from "next/link";
import {
  Bell,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  HandCoins,
  History,
  Landmark,
  RotateCcw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  type DataTableColumn,
  EmptyState,
  Input,
  LoadingState,
  PageHeader,
  Select,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import {
  CHIP_TX_STATUS_META,
  ChipHandoverConfirmModal,
  ChipReceiptConfirmModal,
  ChipTransactionDetailsModal,
} from "@/features/chips";
import { canAccessRoute } from "@/lib/roles";
import { useAuthStore, useChipsCashierStore } from "@/store";
import type { ChipWorkflowTransaction } from "@/types";
import { cn, formatINR } from "@/utils";
import { CashierVerificationModal } from "./CashierVerificationModal";
import { CashierTokensSection } from "@/features/tokens/CashierTokensSection";
import { CashierFloorTokensSection } from "@/features/tokens/DealerTokensSection";
import { PokerChipIcon } from "@/features/tokens/ChipTokenVisual";

type CashierTabId =
  | "pending"
  | "verification"
  | "approved"
  | "handover"
  | "history";

export function CashierDashboardView() {
  const user = useAuthStore((s) => s.user);
  const transactions = useChipsCashierStore((s) => s.transactions);
  const hasHydrated = useChipsCashierStore((s) => s.hasHydrated);
  const resetDemoChipsAndCashier = useChipsCashierStore(
    (s) => s.resetDemoChipsAndCashier
  );

  const [activeTab, setActiveTab] = React.useState<CashierTabId>("pending");
  const [search, setSearch] = React.useState("");
  const [methodFilter, setMethodFilter] = React.useState("ALL");

  const [verifyTarget, setVerifyTarget] =
    React.useState<ChipWorkflowTransaction | null>(null);
  const [receiptTarget, setReceiptTarget] =
    React.useState<ChipWorkflowTransaction | null>(null);
  const [handoverTarget, setHandoverTarget] =
    React.useState<ChipWorkflowTransaction | null>(null);
  const [detailsTarget, setDetailsTarget] =
    React.useState<ChipWorkflowTransaction | null>(null);

  const canOpenChips = user ? canAccessRoute(user.role, "/chips") : false;
  const isCashier = user?.role === "CASHIER";
  const isSuperAdmin = user?.role === "SUPER_ADMIN";

  const buckets = React.useMemo(() => {
    const pending = transactions.filter((t) => t.status === "PENDING_CASHIER");
    const approved = transactions.filter((t) => t.status === "APPROVED");
    const receiptConfirmed = transactions.filter(
      (t) => t.status === "RECEIPT_CONFIRMED"
    );
    const handoverQueue = [...approved, ...receiptConfirmed];
    const completed = transactions.filter((t) => t.status === "COMPLETED");
    const settledVolume = completed.reduce((sum, t) => sum + t.totalValue, 0);

    return {
      pending,
      approved,
      receiptConfirmed,
      handoverQueue,
      completed,
      settledVolume,
    };
  }, [transactions]);

  const historyList = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      const matchesMethod =
        methodFilter === "ALL" || t.paymentMethod === methodFilter;
      const matchesSearch =
        !q ||
        t.id.toLowerCase().includes(q) ||
        t.playerName.toLowerCase().includes(q) ||
        t.playerId.toLowerCase().includes(q) ||
        (t.paymentReference ?? "").toLowerCase().includes(q);
      return matchesMethod && matchesSearch;
    });
  }, [transactions, search, methodFilter]);

  const tabs: {
    id: CashierTabId;
    label: string;
    count?: number;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: "pending",
      label: "1. Pending Chip Requests",
      count: buckets.pending.length,
      icon: Clock,
    },
    {
      id: "verification",
      label: "2. Payment Verification",
      count: buckets.pending.length,
      icon: CreditCard,
    },
    {
      id: "approved",
      label: "3. Approved Requests",
      count: buckets.approved.length,
      icon: ShieldCheck,
    },
    {
      id: "handover",
      label: "4. Chip Handover",
      count: buckets.handoverQueue.length,
      icon: HandCoins,
    },
    {
      id: "history",
      label: "5. Transaction History",
      count: transactions.length,
      icon: History,
    },
  ];

  const baseColumns: DataTableColumn<ChipWorkflowTransaction>[] = [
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
      key: "player",
      header: "Player & Table",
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
      key: "chips",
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
      header: "Payment Method & Ref",
      render: (r) =>
        r.paymentMethod ? (
          <div>
            <StatusBadge
              label={r.paymentMethod}
              variant={r.paymentMethod === "UPI" ? "info" : "success"}
              dot={false}
            />
            <p className="mt-1 font-mono text-[11px] text-[#4B5563]">
              {r.paymentReference}
            </p>
          </div>
        ) : (
          <span className="text-xs text-[#6B7280]">Not recorded</span>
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
          {!isSuperAdmin && r.status === "PENDING_CASHIER" && (
            <Button
              variant="gold"
              size="sm"
              leftIcon={<CreditCard className="h-3.5 w-3.5" />}
              onClick={() => setVerifyTarget(r)}
            >
              Verify & Approve
            </Button>
          )}
          {!isSuperAdmin && r.status === "APPROVED" && (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<CheckCircle2 className="h-3.5 w-3.5 text-[#C9687A]" />}
              onClick={() => setReceiptTarget(r)}
            >
              Confirm Receipt
            </Button>
          )}
          {!isSuperAdmin && r.status === "RECEIPT_CONFIRMED" && (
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
            Audit
          </Button>
        </div>
      ),
    },
  ];

  if (!hasHydrated) {
    return (
      <LoadingState
        title="Loading Cashier Cage"
        description="Synchronizing pending chip requests and payment logs..."
      />
    );
  }

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title="Cashier Dashboard"
        description="Manage player chip tokens at every table, track movements, and reconcile Reception allocations — synced live with Reception, Game Runner (GR), and Players."
        breadcrumbs={[
          { label: "Cage & Settlements" },
          { label: "Cashier" },
        ]}
        badge={
          isCashier ? (
            <StatusBadge label="Live Cashier Controls" variant="success" />
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-3 py-1.5 text-xs font-semibold text-[#A84D5F]">
              <PokerChipIcon tone="gold" label="100" size="sm" className="h-6 w-6" />
              <span>1 Chip = ₹100</span>
            </div>
            <Link
              href="/notifications"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F0B8C2] bg-white px-3 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#FDF2F4]"
            >
              <Bell className="h-3.5 w-3.5 text-[#C9687A]" />
              <span>Notifications</span>
            </Link>
            {!isSuperAdmin && (
              <Button
                variant="outline"
                size="sm"
                leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                onClick={() => {
                  resetDemoChipsAndCashier();
                  toast.info("Cashier demo queue restored.");
                }}
              >
                Reset Demo
              </Button>
            )}
            {canOpenChips && !isSuperAdmin && (
              <Link href="/chips">
                <Button variant="primary" size="sm">
                  Vault Chip Inventory
                </Button>
              </Link>
            )}
          </div>
        }
      />

      {/* Live Table Chip Controls (formerly Dealer Dashboard, routed end-to-end to Cashier) */}
      <CashierFloorTokensSection mode="cashier" />

      {/* Live Physical Chip Token Monitoring & Reconciliation */}
      <CashierTokensSection />

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          title="Pending Chip Requests"
          value={buckets.pending.length}
          subtitle={formatINR(
            buckets.pending.reduce((s, t) => s + t.totalValue, 0)
          )}
          icon={<Clock className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Approved Requests"
          value={buckets.approved.length}
          subtitle="Awaiting manager chip receipt"
          icon={<ShieldCheck className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="In Handover Queue"
          value={buckets.handoverQueue.length}
          subtitle={`${buckets.receiptConfirmed.length} ready for player handover`}
          icon={<HandCoins className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Completed Volume"
          value={formatINR(buckets.settledVolume)}
          subtitle={`${buckets.completed.length} completed handovers`}
          icon={<Landmark className="h-4.5 w-4.5" />}
        />
      </div>

      {/* 5-Section Navigation Bar */}
      <div className="border-b border-[#E5E7EB] overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer",
                  isActive
                    ? "border-[#C9687A] text-[#A84D5F] font-semibold"
                    : "border-transparent text-[#4B5563] hover:border-[#F6D8DD] hover:text-[#111827]"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4",
                    isActive ? "text-[#A84D5F]" : "text-[#6B7280]"
                  )}
                />
                <span>{tab.label}</span>
                {typeof tab.count === "number" && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                      isActive
                        ? "bg-[#A84D5F] text-white"
                        : "bg-[#FDF2F4] text-[#4B5563]"
                    )}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: PENDING CHIP REQUESTS */}
      {activeTab === "pending" && (
        <DataTable
          data={buckets.pending}
          columns={baseColumns}
          keyExtractor={(r) => r.id}
          emptyTitle="No pending chip requests"
          emptyDescription="New Receptionist chip requests will appear here for Cash or UPI verification."
        />
      )}

      {/* TAB 2: PAYMENT VERIFICATION */}
      {activeTab === "verification" && (
        <div className="space-y-4">
          {buckets.pending.length === 0 ? (
            <EmptyState
              icon={<CreditCard className="h-5 w-5 text-[#A84D5F]" />}
              title="All payments verified"
              description="There are no unverified chip requests awaiting Cash or UPI payment confirmation."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {buckets.pending.map((tx) => (
                <Card key={tx.id}>
                  <CardHeader className="sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle>
                        {tx.id} · {tx.playerName}
                      </CardTitle>
                      <CardDescription>
                        {tx.playerId} · Table #{tx.tableNumber} ({tx.tableName})
                        · Seat {tx.seatNumber}
                      </CardDescription>
                    </div>
                    <StatusBadge label="Awaiting Payment" variant="warning" />
                  </CardHeader>
                  <CardContent className="space-y-4 text-xs">
                    <div className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 px-4 py-3">
                      <div>
                        <p className="text-[#4B5563]">Requested Chips</p>
                        <p className="font-mono font-semibold text-[#111827]">
                          {tx.quantity} × {formatINR(tx.denomination)}
                        </p>
                      </div>
                      <p className="font-mono text-lg font-bold text-[#A84D5F] tabular-nums">
                        {formatINR(tx.totalValue)}
                      </p>
                    </div>

                    <div className="flex items-center justify-between text-[#4B5563]">
                      <span>Requested by {tx.requestedBy}</span>
                      <span className="font-mono">{tx.requestedAt}</span>
                    </div>

                    <div className="flex items-center justify-end gap-2 border-t border-[#FDF2F4] pt-3">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setDetailsTarget(tx)}
                      >
                        View Timeline
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={<CreditCard className="h-3.5 w-3.5" />}
                        onClick={() => setVerifyTarget(tx)}
                      >
                        Verify Payment (Cash / UPI)
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: APPROVED REQUESTS */}
      {activeTab === "approved" && (
        <DataTable
          data={buckets.approved}
          columns={baseColumns}
          keyExtractor={(r) => r.id}
          emptyTitle="No approved requests awaiting pickup"
          emptyDescription="Once Cashier approves a request, it moves here until Manager confirms chip receipt."
        />
      )}

      {/* TAB 4: CHIP HANDOVER */}
      {activeTab === "handover" && (
        <DataTable
          data={buckets.handoverQueue}
          columns={baseColumns}
          keyExtractor={(r) => r.id}
          emptyTitle="No active chip handovers"
          emptyDescription="Approved requests move through Manager Receipt Confirmation and Player Handover here."
          toolbar={
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Active Chip Handover Pipeline
              </h2>
              <p className="text-xs text-[#4B5563]">
                Step 7: Confirm Manager Receipt → Step 8: Confirm Player Handover → Step 9: Completed
              </p>
            </div>
          }
        />
      )}

      {/* TAB 5: TRANSACTION HISTORY */}
      {activeTab === "history" && (
        <DataTable
          data={historyList}
          columns={baseColumns}
          keyExtractor={(r) => r.id}
          emptyTitle="No transactions found"
          emptyDescription="Adjust your search or payment method filter."
          toolbar={
            <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#111827]">
                  Complete Transaction Audit History ({historyList.length})
                </h2>
                <p className="text-xs text-[#4B5563]">
                  Immutable demo ledger of all chip requests, approvals, rejections, and handovers
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  leftIcon={<Search className="h-4 w-4" />}
                  placeholder="Search ID, player, ref..."
                  containerClassName="w-56"
                />
                <Select
                  aria-label="Filter by payment method"
                  value={methodFilter}
                  onChange={(e) => setMethodFilter(e.target.value)}
                  containerClassName="w-40"
                  options={[
                    { value: "ALL", label: "All Methods" },
                    { value: "Cash", label: "Cash" },
                    { value: "UPI", label: "UPI" },
                  ]}
                />
              </div>
            </div>
          }
        />
      )}

      {/* Modals */}
      <CashierVerificationModal
        open={Boolean(verifyTarget)}
        onClose={() => setVerifyTarget(null)}
        transaction={verifyTarget}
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

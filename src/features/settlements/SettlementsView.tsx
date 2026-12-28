"use client";

import * as React from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CreditCard,
  Eye,
  Plus,
  RotateCcw,
  Scale,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  DataTable,
  type DataTableColumn,
  Input,
  LoadingState,
  PageHeader,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import { useAuthStore, useSettlementsStore } from "@/store";
import type { PlayerSettlementRecord, SettlementStatus } from "@/types";
import { cn, formatINR } from "@/utils";
import {
  SETTLEMENT_STATUS_META,
  SETTLEMENT_STATUS_ORDER,
} from "./constants";
import { CreateSettlementModal } from "./CreateSettlementModal";
import { SettlementWorkflowModal } from "./SettlementWorkflowModal";

export function SettlementsView() {
  const user = useAuthStore((s) => s.user);
  const settlements = useSettlementsStore((s) => s.settlements);
  const hasHydrated = useSettlementsStore((s) => s.hasHydrated);
  const resetDemoSettlements = useSettlementsStore(
    (s) => s.resetDemoSettlements
  );

  const [statusFilter, setStatusFilter] = React.useState<
    "ALL" | SettlementStatus
  >("ALL");
  const [search, setSearch] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [activeSettlementId, setActiveSettlementId] = React.useState<
    string | null
  >(null);

  const canCreate =
    user?.role === "RECEPTIONIST" || user?.role === "SUPER_ADMIN";

  const metrics = React.useMemo(() => {
    const awaitingVerification = settlements.filter(
      (s) => s.status === "AWAITING_VERIFICATION" || s.status === "SUBMITTED"
    ).length;
    const awaitingCashier = settlements.filter(
      (s) => s.status === "AWAITING_CASHIER_APPROVAL"
    ).length;
    const payoutStage = settlements.filter(
      (s) =>
        s.status === "APPROVED" ||
        s.status === "PAYMENT_READY" ||
        s.status === "PAID"
    ).length;
    const completedList = settlements.filter((s) => s.status === "COMPLETED");
    const completedValue = completedList.reduce(
      (sum, s) => sum + s.finalChipValue,
      0
    );

    return {
      total: settlements.length,
      awaitingVerification,
      awaitingCashier,
      payoutStage,
      completedCount: completedList.length,
      completedValue,
    };
  }, [settlements]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return settlements.filter((s) => {
      const matchesStatus =
        statusFilter === "ALL" || s.status === statusFilter;
      const matchesSearch =
        !q ||
        s.id.toLowerCase().includes(q) ||
        s.playerId.toLowerCase().includes(q) ||
        s.playerName.toLowerCase().includes(q) ||
        s.tableNumber.toLowerCase().includes(q) ||
        s.tableName.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [settlements, statusFilter, search]);

  const columns: DataTableColumn<PlayerSettlementRecord>[] = [
    {
      key: "player",
      header: "Player",
      render: (r) => (
        <div>
          <p className="text-xs font-semibold text-[#111827]">
            {r.playerName}
          </p>
          <p className="font-mono text-[11px] text-[#4B5563]">
            {r.playerId} · {r.id}
          </p>
        </div>
      ),
    },
    {
      key: "tableSeat",
      header: "Table & Seat",
      render: (r) => (
        <div>
          <p className="text-xs font-medium text-[#111827]">
            Table #{r.tableNumber} · Seat {r.seatNumber}
          </p>
          <p className="text-[11px] text-[#4B5563]">{r.tableName}</p>
        </div>
      ),
    },
    {
      key: "issuance",
      header: "Original / Add'l Chips",
      align: "right",
      render: (r) => (
        <div className="text-right tabular-nums">
          <p className="font-mono text-xs font-medium text-[#111827]">
            {formatINR(r.originalChipIssuance)}
          </p>
          <p className="font-mono text-[11px] text-[#4B5563]">
            +{formatINR(r.additionalChipTransactionsTotal)} ({r.additionalChipTransactionsCount})
          </p>
        </div>
      ),
    },
    {
      key: "returned",
      header: "Returned Count",
      align: "center",
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-[#111827] tabular-nums">
          {r.returnedChipCountTotal} chips
        </span>
      ),
    },
    {
      key: "verifications",
      header: "Manager / Runner",
      render: (r) => (
        <div className="flex flex-col gap-1">
          <StatusBadge
            label={
              r.managerVerification.verified
                ? "Mgr Verified"
                : "Mgr Pending"
            }
            variant={r.managerVerification.verified ? "success" : "neutral"}
          />
          <StatusBadge
            label={
              r.chipRunnerVerification.verified
                ? "Runner Verified"
                : r.status === "DISPUTED"
                  ? "Runner Disputed"
                  : "Runner Pending"
            }
            variant={
              r.chipRunnerVerification.verified
                ? "success"
                : r.status === "DISPUTED"
                  ? "danger"
                  : "neutral"
            }
          />
        </div>
      ),
    },
    {
      key: "finalValue",
      header: "Final Value",
      align: "right",
      render: (r) => (
        <span className="font-mono text-xs font-bold text-[#A84D5F] tabular-nums">
          {formatINR(r.finalChipValue)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Settlement Status",
      render: (r) => {
        const meta = SETTLEMENT_STATUS_META[r.status];
        return <StatusBadge label={meta.label} variant={meta.variant} />;
      },
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) => (
        <Button
          variant={r.status === "COMPLETED" ? "outline" : "primary"}
          size="sm"
          leftIcon={<Eye className="h-3.5 w-3.5" />}
          onClick={() => setActiveSettlementId(r.id)}
        >
          {r.status === "COMPLETED" ? "View Audit" : "Process"}
        </Button>
      ),
    },
  ];

  if (!hasHydrated) {
    return (
      <LoadingState
        title="Loading Player Settlements"
        description="Synchronizing verification queues, payouts, and seat locks..."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Player Settlement Workflow"
        description="Manage 10-stage chip reconciliation, independent Receptionist & Chip Runner verification, Cashier approval, demo payout handover, and automatic unseating."
        breadcrumbs={[
          { label: "Cage & Settlements" },
          { label: "Settlements" },
        ]}
        badge={
          <StatusBadge
            label={`${settlements.filter((s) => s.status !== "COMPLETED").length} Active`}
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
                resetDemoSettlements();
                toast.info("Settlement demo records restored.");
              }}
            >
              Reset Demo
            </Button>
            {canCreate && (
              <Button
                variant="gold"
                size="sm"
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={() => setCreateOpen(true)}
              >
                Create Settlement
              </Button>
            )}
          </>
        }
      />

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          title="Awaiting Verification"
          value={metrics.awaitingVerification}
          subtitle="Manager count / Runner verification"
          icon={<ClipboardCheck className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Awaiting Cashier"
          value={metrics.awaitingCashier}
          subtitle="Ready for Cashier record review"
          icon={<Clock className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Payout & Handover"
          value={metrics.payoutStage}
          subtitle="Approved / Payment Ready / Paid"
          icon={<CreditCard className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Completed Settlements"
          value={formatINR(metrics.completedValue)}
          subtitle={`${metrics.completedCount} seats automatically released`}
          icon={<CheckCircle2 className="h-4.5 w-4.5" />}
        />
      </div>

      {/* 10-Status Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setStatusFilter("ALL")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
            statusFilter === "ALL"
              ? "border-[#A84D5F] bg-[#A84D5F] text-white"
              : "border-[#F6D8DD] bg-[#FEF2F2] text-[#4B5563] hover:bg-[#FDF2F4]"
          )}
        >
          <span>All</span>
          <span className="font-mono text-[10px] opacity-80">
            ({settlements.length})
          </span>
        </button>

        {SETTLEMENT_STATUS_ORDER.map((status) => {
          const count = settlements.filter((s) => s.status === status).length;
          const meta = SETTLEMENT_STATUS_META[status];
          const isActive = statusFilter === status;

          return (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                isActive
                  ? "border-[#A84D5F] bg-[#A84D5F] text-white"
                  : "border-[#F6D8DD] bg-[#FEF2F2] text-[#4B5563] hover:bg-[#FDF2F4]"
              )}
            >
              <span>{meta.label}</span>
              <span className="font-mono text-[10px] opacity-80">
                ({count})
              </span>
            </button>
          );
        })}
      </div>

      {/* Settlements DataTable */}
      <DataTable
        data={filtered}
        columns={columns}
        keyExtractor={(r) => r.id}
        emptyTitle="No settlements match your filter"
        emptyDescription="Select another settlement status or create a new settlement for a seated player."
        emptyAction={
          canCreate ? (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Scale className="h-3.5 w-3.5" />}
              onClick={() => setCreateOpen(true)}
            >
              Create Settlement
            </Button>
          ) : undefined
        }
        toolbar={
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Settlement Queue & Ledger ({filtered.length})
              </h2>
              <p className="text-xs text-[#4B5563]">
                Click Process on any settlement to advance verification, approval,
                handover, and automatic unseating
              </p>
            </div>

            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
              placeholder="Search SET-ID, player, table..."
              containerClassName="w-full sm:w-64"
            />
          </div>
        }
      />

      <CreateSettlementModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(created) => setActiveSettlementId(created.id)}
      />

      <SettlementWorkflowModal
        open={Boolean(activeSettlementId)}
        onClose={() => setActiveSettlementId(null)}
        settlementId={activeSettlementId}
      />
    </div>
  );
}

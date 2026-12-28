"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  Footprints,
  HandCoins,
  History,
  Lock,
  RotateCcw,
  Search,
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
  Input,
  LoadingState,
  PageHeader,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import {
  CHIP_TX_STATUS_META,
  ChipTransactionDetailsModal,
} from "@/features/chips";
import {
  useChipsCashierStore,
  useDealerRunnerStore,
} from "@/store";
import type {
  ChipRunnerVerificationEntry,
  ChipWorkflowTransaction,
} from "@/types";
import { cn, formatINR } from "@/utils";
import { RunnerVerificationModal } from "./RunnerVerificationModal";

type RunnerTab =
  | "assigned"
  | "pending_verification"
  | "pending_handovers"
  | "completed"
  | "history";

export function ChipRunnerDashboardView() {
  const transactions = useChipsCashierStore((s) => s.transactions);
  const ccHydrated = useChipsCashierStore((s) => s.hasHydrated);

  const runnerVerifications = useDealerRunnerStore(
    (s) => s.runnerVerifications
  );
  const drHydrated = useDealerRunnerStore((s) => s.hasHydrated);
  const resetDemoDealerRunner = useDealerRunnerStore(
    (s) => s.resetDemoDealerRunner
  );

  const [activeTab, setActiveTab] = React.useState<RunnerTab>("assigned");
  const [search, setSearch] = React.useState("");
  const [verifyTarget, setVerifyTarget] =
    React.useState<ChipWorkflowTransaction | null>(null);
  const [detailsTarget, setDetailsTarget] =
    React.useState<ChipWorkflowTransaction | null>(null);

  const verificationMap = React.useMemo(() => {
    const map = new Map<string, ChipRunnerVerificationEntry>();
    for (const v of runnerVerifications) {
      map.set(v.transactionId, v);
    }
    return map;
  }, [runnerVerifications]);

  const buckets = React.useMemo(() => {
    // Only Cashier-approved, receipt-confirmed, or completed transactions enter runner tasks
    const assignedTasks = transactions.filter(
      (t) =>
        t.status === "APPROVED" ||
        t.status === "RECEIPT_CONFIRMED" ||
        t.status === "COMPLETED"
    );

    const pendingVerification = assignedTasks.filter(
      (t) => t.status !== "COMPLETED" && !verificationMap.has(t.id)
    );

    const pendingHandovers = assignedTasks.filter(
      (t) => t.status === "APPROVED" || t.status === "RECEIPT_CONFIRMED"
    );

    const completedTasks = assignedTasks.filter(
      (t) => t.status === "COMPLETED"
    );

    const awaitingCashierCount = transactions.filter(
      (t) => t.status === "PENDING_CASHIER"
    ).length;

    return {
      assignedTasks,
      pendingVerification,
      pendingHandovers,
      completedTasks,
      awaitingCashierCount,
    };
  }, [transactions, verificationMap]);

  const visibleTasks = React.useMemo(() => {
    const source =
      activeTab === "pending_verification"
        ? buckets.pendingVerification
        : activeTab === "pending_handovers"
          ? buckets.pendingHandovers
          : activeTab === "completed"
            ? buckets.completedTasks
            : buckets.assignedTasks;

    const q = search.trim().toLowerCase();
    if (!q) return source;
    return source.filter(
      (t) =>
        t.id.toLowerCase().includes(q) ||
        t.playerName.toLowerCase().includes(q) ||
        t.playerId.toLowerCase().includes(q) ||
        t.tableName.toLowerCase().includes(q)
    );
  }, [activeTab, buckets, search]);

  const filteredHistory = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return runnerVerifications;
    return runnerVerifications.filter(
      (v) =>
        v.transactionId.toLowerCase().includes(q) ||
        v.playerName.toLowerCase().includes(q) ||
        v.playerId.toLowerCase().includes(q) ||
        v.tableName.toLowerCase().includes(q)
    );
  }, [runnerVerifications, search]);

  const taskColumns: DataTableColumn<ChipWorkflowTransaction>[] = [
    {
      key: "id",
      header: "Task / Tx ID",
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
      header: "Player Details",
      render: (r) => (
        <div>
          <p className="text-xs font-semibold text-[#111827]">
            {r.playerName}
          </p>
          <p className="font-mono text-[11px] text-[#4B5563]">
            {r.playerId}
            {r.playerMobile ? ` · ${r.playerMobile}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "table",
      header: "Table & Seat",
      render: (r) => (
        <div>
          <p className="text-xs font-medium text-[#111827]">
            Table #{r.tableNumber} · {r.tableName}
          </p>
          <p className="text-[11px] text-[#4B5563]">Seat {r.seatNumber}</p>
        </div>
      ),
    },
    {
      key: "managerCount",
      header: "Manager Recorded Count",
      align: "right",
      render: (r) => (
        <div className="text-right tabular-nums">
          <p className="font-mono text-xs font-bold text-[#111827]">
            {formatINR(r.totalValue)}
          </p>
          <p className="font-mono text-[11px] text-[#4B5563]">
            {r.quantity} × {formatINR(r.denomination)}
          </p>
        </div>
      ),
    },
    {
      key: "runnerVerification",
      header: "Verification Status",
      render: (r) => {
        const v = verificationMap.get(r.id);
        const txMeta = CHIP_TX_STATUS_META[r.status];
        return (
          <div className="space-y-1">
            {v ? (
              <StatusBadge
                label={
                  v.status === "VERIFIED_MATCH"
                    ? "Runner Verified"
                    : "Discrepancy Reported"
                }
                variant={v.status === "VERIFIED_MATCH" ? "success" : "danger"}
              />
            ) : (
              <StatusBadge label="Pending Verification" variant="warning" />
            )}
            <p className="text-[10px] text-[#4B5563]">{txMeta.label}</p>
          </div>
        );
      },
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) => {
        const v = verificationMap.get(r.id);
        const canVerify = r.status !== "COMPLETED";

        return (
          <div className="flex items-center justify-end gap-1.5">
            {canVerify && (
              <Button
                variant={v ? "outline" : "gold"}
                size="sm"
                leftIcon={<ClipboardCheck className="h-3.5 w-3.5" />}
                onClick={() => setVerifyTarget(r)}
              >
                {v ? "Re-verify" : "Verify Chips"}
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Eye className="h-3.5 w-3.5" />}
              onClick={() => setDetailsTarget(r)}
            >
              Details
            </Button>
          </div>
        );
      },
    },
  ];

  const historyColumns: DataTableColumn<ChipRunnerVerificationEntry>[] = [
    {
      key: "verifiedAt",
      header: "Verified At",
      render: (r) => (
        <div>
          <p className="font-mono text-xs text-[#111827]">{r.verifiedAt}</p>
          <p className="font-mono text-[11px] text-[#6B7280]">
            {r.id} · {r.transactionId}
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
            {r.playerName} ({r.playerId})
          </p>
          <p className="text-[11px] text-[#4B5563]">
            Table #{r.tableNumber} · {r.tableName} · Seat {r.seatNumber}
          </p>
        </div>
      ),
    },
    {
      key: "expected",
      header: "Manager Count",
      align: "right",
      render: (r) => (
        <span className="font-mono text-xs font-medium text-[#111827] tabular-nums">
          {formatINR(r.expectedTotalValue)}
        </span>
      ),
    },
    {
      key: "counted",
      header: "Runner Count",
      align: "right",
      render: (r) => (
        <div className="text-right tabular-nums">
          <p className="font-mono text-xs font-semibold text-[#111827]">
            {formatINR(r.runnerTotalValue)}
          </p>
          {r.varianceAmount !== 0 && (
            <p className="font-mono text-[11px] text-[#C9687A]">
              Var: {r.varianceAmount > 0 ? "+" : ""}
              {formatINR(r.varianceAmount)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "status",
      header: "Result",
      render: (r) => (
        <StatusBadge
          label={
            r.status === "VERIFIED_MATCH" ? "Verified Match" : "Discrepancy"
          }
          variant={r.status === "VERIFIED_MATCH" ? "success" : "danger"}
        />
      ),
    },
    {
      key: "notes",
      header: "Notes",
      render: (r) => (
        <span className="text-xs text-[#4B5563]">{r.notes ?? "—"}</span>
      ),
    },
  ];

  if (!ccHydrated || !drHydrated) {
    return (
      <LoadingState
        title="Loading Chip Runner Queue"
        description="Synchronizing approved chip runs and verification history..."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Chip Runner Verification & Dispatch"
        description="Perform independent denomination-wise chip counts against Manager records, report discrepancies, and track table handovers."
        breadcrumbs={[
          { label: "Table Operations" },
          { label: "Chip Runner" },
        ]}
        badge={
          <StatusBadge
            label={`${buckets.pendingVerification.length} Pending Verification`}
            variant="gold"
          />
        }
        actions={
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
            onClick={() => {
              resetDemoDealerRunner();
              toast.info("Chip Runner verification logs restored.");
            }}
          >
            Reset Demo
          </Button>
        }
      />

      {/* Compliance Guard Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F6D8DD] bg-[#FEF2F2] px-4 py-3 text-xs text-[#111827] shadow-2xs">
        <div className="flex items-center gap-2.5">
          <Lock className="h-4 w-4 shrink-0 text-[#A84D5F]" />
          <span>
            <strong>Separation of Duties Active:</strong> Chip Runner can
            independently verify physical chip counts and report discrepancies,
            but <strong>cannot approve Cashier payments</strong>.
          </span>
        </div>
        {buckets.awaitingCashierCount > 0 && (
          <StatusBadge
            label={`${buckets.awaitingCashierCount} awaiting Cashier approval`}
            variant="neutral"
            dot={false}
          />
        )}
      </div>

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          title="Assigned Tasks"
          value={buckets.assignedTasks.length}
          subtitle="Approved & delivered runs"
          icon={<Footprints className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Pending Chip Verification"
          value={buckets.pendingVerification.length}
          subtitle="Awaiting independent count"
          icon={<ClipboardCheck className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Pending Handovers"
          value={buckets.pendingHandovers.length}
          subtitle="In transit / awaiting completion"
          icon={<HandCoins className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Completed Tasks"
          value={buckets.completedTasks.length}
          subtitle="Handed over at tables"
          icon={<CheckCircle2 className="h-4.5 w-4.5" />}
        />
      </div>

      {/* Tabs */}
      <div className="border-b border-[#E5E7EB] overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max">
          {[
            {
              id: "assigned" as const,
              label: "Assigned Tasks",
              count: buckets.assignedTasks.length,
              icon: Footprints,
            },
            {
              id: "pending_verification" as const,
              label: "Pending Chip Verification",
              count: buckets.pendingVerification.length,
              icon: ClipboardCheck,
            },
            {
              id: "pending_handovers" as const,
              label: "Pending Handovers",
              count: buckets.pendingHandovers.length,
              icon: Clock,
            },
            {
              id: "completed" as const,
              label: "Completed Tasks",
              count: buckets.completedTasks.length,
              icon: CheckCircle2,
            },
            {
              id: "history" as const,
              label: "Verification History",
              count: runnerVerifications.length,
              icon: History,
            },
          ].map((tab) => {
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
              </button>
            );
          })}
        </div>
      </div>

      {/* Search Toolbar + Active View */}
      {activeTab === "history" ? (
        <DataTable
          data={filteredHistory}
          columns={historyColumns}
          keyExtractor={(r) => r.id}
          emptyTitle="No verification records yet"
          emptyDescription="Completed physical counts and discrepancy reports appear here."
          toolbar={
            <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#111827]">
                  Chip Verification History ({filteredHistory.length})
                </h2>
                <p className="text-xs text-[#4B5563]">
                  Independent runner counts compared against Manager records
                </p>
              </div>
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                leftIcon={<Search className="h-4 w-4" />}
                placeholder="Search ID, player, table..."
                containerClassName="w-60"
              />
            </div>
          }
        />
      ) : (
        <DataTable
          data={visibleTasks}
          columns={taskColumns}
          keyExtractor={(r) => r.id}
          emptyTitle="No tasks in this queue"
          emptyDescription="Cashier-approved chip runs will appear here for independent verification and handover."
          toolbar={
            <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#111827]">
                  Runner Chip Tasks ({visibleTasks.length})
                </h2>
                <p className="text-xs text-[#4B5563]">
                  Inspect player & seat, verify denomination counts, or report discrepancies
                </p>
              </div>
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                leftIcon={<Search className="h-4 w-4" />}
                placeholder="Search task, player, table..."
                containerClassName="w-60"
              />
            </div>
          }
        />
      )}

      {/* Quick Verification Highlight Card if any pending */}
      {buckets.pendingVerification.length > 0 && activeTab !== "history" && (
        <Card className="border-[#E5E7EB] bg-[#F8FAFC]/40">
          <CardHeader className="sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-[#A84D5F]" />
                Action Required: {buckets.pendingVerification.length} Chip Run(s)
                Awaiting Verification
              </CardTitle>
              <CardDescription>
                Count each denomination independently before confirming table
                handover.
              </CardDescription>
            </div>
            <Button
              variant="gold"
              size="sm"
              className="mt-2 sm:mt-0"
              onClick={() => setVerifyTarget(buckets.pendingVerification[0])}
            >
              Verify Next Task ({buckets.pendingVerification[0].id})
            </Button>
          </CardHeader>
          <CardContent className="pt-0 text-xs text-[#4B5563]">
            Next up:{" "}
            <strong className="text-[#111827]">
              {buckets.pendingVerification[0].playerName}
            </strong>{" "}
            at Table #{buckets.pendingVerification[0].tableNumber}, Seat{" "}
            {buckets.pendingVerification[0].seatNumber} —{" "}
            <span className="font-mono font-semibold">
              {formatINR(buckets.pendingVerification[0].totalValue)}
            </span>
          </CardContent>
        </Card>
      )}

      {/* Modals */}
      <RunnerVerificationModal
        open={Boolean(verifyTarget)}
        onClose={() => setVerifyTarget(null)}
        transaction={verifyTarget}
      />

      <ChipTransactionDetailsModal
        transaction={detailsTarget}
        onClose={() => setDetailsTarget(null)}
      />
    </div>
  );
}

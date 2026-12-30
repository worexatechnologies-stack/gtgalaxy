"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Grid2x2,
  ShieldAlert,
  User,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  ConfirmDialog,
  Input,
  Modal,
  StatusBadge,
} from "@/components/ui";
import { CHIP_DENOMINATIONS } from "@/features/chips/constants";
import { computeCountsTotal } from "@/store/useDealerRunnerStore";
import { useAuthStore, useDealerRunnerStore } from "@/store";
import type {
  ChipDenomination,
  ChipWorkflowTransaction,
  DenominationCounts,
} from "@/types";
import { cn, formatINR } from "@/utils";

export interface RunnerVerificationModalProps {
  open: boolean;
  onClose: () => void;
  transaction: ChipWorkflowTransaction | null;
}

function RunnerVerificationBody({
  transaction,
  onClose,
}: {
  transaction: ChipWorkflowTransaction;
  onClose: () => void;
}) {
  const user = useAuthStore((s) => s.user);
  const submitRunnerVerification = useDealerRunnerStore(
    (s) => s.submitRunnerVerification
  );

  const [counts, setCounts] = React.useState<DenominationCounts>({
    50: 0,
    100: 0,
    500: 0,
    1000: 0,
    5000: 0,
    25000: 0,
  });
  const [notes, setNotes] = React.useState("");
  const [confirmMode, setConfirmMode] = React.useState<
    "VERIFY" | "DISCREPANCY" | null
  >(null);

  const runnerTotal = computeCountsTotal(counts);
  const variance = runnerTotal - transaction.totalValue;
  const countsMatchExactDenom =
    counts[transaction.denomination] === transaction.quantity &&
    runnerTotal === transaction.totalValue;

  const updateCount = (denom: ChipDenomination, raw: string) => {
    const parsed = Math.max(0, Math.floor(Number(raw) || 0));
    setCounts((prev) => ({ ...prev, [denom]: parsed }));
  };

  const handleSubmitConfirm = () => {
    if (!confirmMode) return;
    const isDiscrepancy = confirmMode === "DISCREPANCY";

    const res = submitRunnerVerification({
      transaction,
      runnerCounts: counts,
      isDiscrepancy,
      verifiedBy: user?.name ?? "Chip Runner",
      notes,
    });

    setConfirmMode(null);

    if (!res.success) {
      toast.error(res.error ?? "Unable to submit verification.");
      return;
    }

    if (isDiscrepancy) {
      toast.warning(
        `Discrepancy reported for ${transaction.id} (Variance: ${formatINR(variance)}).`
      );
    } else {
      toast.success(
        `Independent count verified for ${transaction.id} (${formatINR(runnerTotal)}).`
      );
    }
    onClose();
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Player & Table Details */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 p-3.5 space-y-1">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
            <User className="h-3.5 w-3.5 text-[#A84D5F]" /> Player Details
          </p>
          <p className="text-sm font-semibold text-[#111827]">
            {transaction.playerName}
          </p>
          <p className="font-mono text-[#4B5563]">
            {transaction.playerId}
            {transaction.playerMobile ? ` · ${transaction.playerMobile}` : ""}
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 p-3.5 space-y-1">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
            <Grid2x2 className="h-3.5 w-3.5 text-[#A84D5F]" /> Destination Table &
            Seat
          </p>
          <p className="text-sm font-semibold text-[#111827]">
            Table #{transaction.tableNumber} · {transaction.tableName}
          </p>
          <p className="text-[#4B5563]">
            Seat {transaction.seatNumber} · Payment Verified:{" "}
            <span className="font-mono font-medium">
              {transaction.paymentMethod} ({transaction.paymentReference})
            </span>
          </p>
        </div>
      </div>

      {/* Manager Recorded Chip Count */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Coins className="h-5 w-5 text-[#A84D5F]" />
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
              Manager&apos;s Recorded Chip Count
            </p>
            <p className="font-mono text-sm font-semibold text-[#111827]">
              {transaction.quantity} × {formatINR(transaction.denomination)}
            </p>
          </div>
        </div>

        <div className="text-right">
          <p className="text-[11px] text-[#4B5563]">Expected Total</p>
          <p className="font-mono text-lg font-bold text-[#A84D5F] tabular-nums">
            {formatINR(transaction.totalValue)}
          </p>
        </div>
      </div>

      {/* Independent Denomination-Wise Count Form */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#4B5563]">
            Enter Independent Denomination-Wise Count
          </p>
          <button
            type="button"
            onClick={() =>
              setCounts({
                50: transaction.denomination === 50 ? transaction.quantity : 0,
                100: transaction.denomination === 100 ? transaction.quantity : 0,
                500: transaction.denomination === 500 ? transaction.quantity : 0,
                1000:
                  transaction.denomination === 1000 ? transaction.quantity : 0,
                5000:
                  transaction.denomination === 5000 ? transaction.quantity : 0,
                25000:
                  transaction.denomination === 25000 ? transaction.quantity : 0,
              })
            }
            className="text-[11px] font-medium text-[#A84D5F] hover:underline cursor-pointer"
          >
            Match Expected Count
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {CHIP_DENOMINATIONS.map((denom) => (
            <div
              key={denom}
              className="rounded-xl border border-[#F6D8DD] bg-[#FEF2F2] p-3 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-[#A84D5F]">
                  {formatINR(denom)}
                </span>
                {transaction.denomination === denom && (
                  <StatusBadge label="Expected" variant="gold" dot={false} />
                )}
              </div>
              <Input
                aria-label={`Count for ${denom} rupee chips`}
                type="number"
                min={0}
                value={String(counts[denom])}
                onChange={(e) => updateCount(denom, e.target.value)}
                className="font-mono"
              />
              <p className="font-mono text-[11px] text-[#4B5563] text-right tabular-nums">
                {formatINR(counts[denom] * denom)}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Live Comparison Summary */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3",
          variance === 0 && runnerTotal > 0
            ? "border-[#F0B8C2] bg-[#FDF2F4]"
            : "border-[#F0B8C2] bg-[#FDF2F4]"
        )}
      >
        <div>
          <p className="font-semibold text-[#111827]">
            Runner Counted Total:{" "}
            <span className="font-mono">{formatINR(runnerTotal)}</span>
          </p>
          <p className="text-[11px] text-[#4B5563]">
            {variance === 0
              ? countsMatchExactDenom
                ? "Matches Manager's recorded denomination and total value."
                : "Total matches, verify denomination breakdown."
              : `Variance vs Manager Count: ${variance > 0 ? "+" : ""}${formatINR(variance)}`}
          </p>
        </div>

        <StatusBadge
          label={variance === 0 ? "Exact Match" : "Variance Detected"}
          variant={variance === 0 ? "success" : "danger"}
        />
      </div>

      <Input
        label={
          variance !== 0
            ? "Discrepancy Report Note (Required)"
            : "Verification Note (Optional)"
        }
        required={variance !== 0}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder={
          variance !== 0
            ? "Explain missing/extra chips or damaged plaques..."
            : "e.g. Counted at Cage Window 1 prior to table walk"
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] pt-4">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="danger"
            leftIcon={<AlertTriangle className="h-4 w-4" />}
            onClick={() => {
              if (!notes.trim()) {
                toast.error(
                  "Enter a discrepancy note describing the issue before reporting."
                );
                return;
              }
              setConfirmMode("DISCREPANCY");
            }}
          >
            Report Discrepancy
          </Button>

          <Button
            variant="primary"
            disabled={variance !== 0 || runnerTotal <= 0}
            leftIcon={<CheckCircle2 className="h-4 w-4 text-[#C9687A]" />}
            onClick={() => setConfirmMode("VERIFY")}
          >
            Confirm Verification
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmMode === "VERIFY"}
        onClose={() => setConfirmMode(null)}
        onConfirm={handleSubmitConfirm}
        tone="navy"
        title="Confirm Chip Count Verification?"
        description={`Confirm independent count of ${formatINR(runnerTotal)} matches Manager's recorded ${formatINR(transaction.totalValue)} for ${transaction.playerName}.`}
        confirmLabel="Confirm Verification"
      />

      <ConfirmDialog
        open={confirmMode === "DISCREPANCY"}
        onClose={() => setConfirmMode(null)}
        onConfirm={handleSubmitConfirm}
        tone="danger"
        title="Report Chip Count Discrepancy?"
        description={`Log discrepancy for ${transaction.id} (Variance: ${formatINR(variance)}). Note: ${notes}`}
        confirmLabel="Report Discrepancy"
      />

      <div className="flex items-center gap-2 text-[11px] text-[#4B5563]">
        <ShieldAlert className="h-3.5 w-3.5 text-[#A84D5F] shrink-0" />
        <span>
          Chip Runner verification logs physical chip counts only and cannot
          approve or modify Cashier payment approvals.
        </span>
      </div>
    </div>
  );
}

export function RunnerVerificationModal({
  open,
  onClose,
  transaction,
}: RunnerVerificationModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        transaction
          ? `Independent Chip Verification · ${transaction.id}`
          : "Chip Verification"
      }
      description="Count chips denomination-wise against the Manager's recorded count."
      size="lg"
    >
      {open && transaction && (
        <RunnerVerificationBody
          key={transaction.id}
          transaction={transaction}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  CheckCircle2,
  Coins,
  CreditCard,
  Grid2x2,
  ShieldX,
  User,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  ConfirmDialog,
  Input,
  Modal,
  Select,
  StatusBadge,
} from "@/components/ui";
import { CHIP_TX_STATUS_META } from "@/features/chips/constants";
import { useAuthStore, useChipsCashierStore } from "@/store";
import type { ChipWorkflowTransaction, DemoPaymentMethod } from "@/types";
import { formatINR } from "@/utils";

const approveSchema = z.object({
  paymentMethod: z.enum(["Cash", "UPI"]),
  paymentReference: z
    .string()
    .trim()
    .min(4, "Enter a demo payment reference (at least 4 characters)"),
});

const rejectSchema = z.object({
  rejectionReason: z
    .string()
    .trim()
    .min(5, "Provide a clear rejection reason (at least 5 characters)"),
});

type ApproveValues = z.infer<typeof approveSchema>;
type RejectValues = z.infer<typeof rejectSchema>;

export interface CashierVerificationModalProps {
  open: boolean;
  onClose: () => void;
  transaction: ChipWorkflowTransaction | null;
}

function CashierVerificationBody({
  transaction,
  onClose,
}: {
  transaction: ChipWorkflowTransaction;
  onClose: () => void;
}) {
  const user = useAuthStore((s) => s.user);
  const approveChipRequest = useChipsCashierStore(
    (s) => s.approveChipRequest
  );
  const rejectChipRequest = useChipsCashierStore((s) => s.rejectChipRequest);

  const [mode, setMode] = React.useState<"APPROVE" | "REJECT">("APPROVE");
  const [pendingApproveValues, setPendingApproveValues] =
    React.useState<ApproveValues | null>(null);
  const [pendingRejectReason, setPendingRejectReason] = React.useState<
    string | null
  >(null);

  const approveForm = useForm<ApproveValues>({
    resolver: zodResolver(approveSchema),
    defaultValues: {
      paymentMethod: "Cash",
      paymentReference: "",
    },
  });

  const rejectForm = useForm<RejectValues>({
    resolver: zodResolver(rejectSchema),
    defaultValues: {
      rejectionReason: "",
    },
  });

  const isAlreadyProcessed = transaction.status !== "PENDING_CASHIER";
  const statusMeta = CHIP_TX_STATUS_META[transaction.status];

  const handleConfirmApprove = () => {
    if (!pendingApproveValues) return;

    const res = approveChipRequest({
      transactionId: transaction.id,
      paymentMethod: pendingApproveValues.paymentMethod as DemoPaymentMethod,
      paymentReference: pendingApproveValues.paymentReference,
      actor: {
        name: user?.name ?? "Cashier",
        role: user?.roleLabel ?? "Cashier",
      },
    });

    setPendingApproveValues(null);

    if (!res.success) {
      toast.error(res.error ?? "Approval blocked.");
      return;
    }

    toast.success(
      `Approved ${transaction.id} (${formatINR(transaction.totalValue)}) via ${pendingApproveValues.paymentMethod}.`
    );
    onClose();
  };

  const handleConfirmReject = () => {
    if (!pendingRejectReason) return;

    const res = rejectChipRequest({
      transactionId: transaction.id,
      reason: pendingRejectReason,
      actor: {
        name: user?.name ?? "Cashier",
        role: user?.roleLabel ?? "Cashier",
      },
    });

    setPendingRejectReason(null);

    if (!res.success) {
      toast.error(res.error ?? "Rejection blocked.");
      return;
    }

    toast.error(`Rejected chip request ${transaction.id}.`);
    onClose();
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Step 3: Player & Table Details */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 p-3.5 space-y-1.5">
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

        <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 p-3.5 space-y-1.5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
            <Grid2x2 className="h-3.5 w-3.5 text-[#A84D5F]" /> Table & Request
          </p>
          <p className="text-sm font-semibold text-[#111827]">
            Table #{transaction.tableNumber} · {transaction.tableName}
          </p>
          <p className="text-[#4B5563]">
            Seat {transaction.seatNumber} · Requested by {transaction.requestedBy}
          </p>
        </div>
      </div>

      {/* Requested Chips Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Coins className="h-5 w-5 text-[#A84D5F]" />
          <div>
            <p className="font-semibold text-[#111827]">
              {transaction.quantity} × {formatINR(transaction.denomination)} chips
            </p>
            <p className="text-[11px] text-[#4B5563]">
              Requested at {transaction.requestedAt}
            </p>
          </div>
        </div>

        <div className="text-right">
          <p className="font-mono text-lg font-bold text-[#A84D5F] tabular-nums">
            {formatINR(transaction.totalValue)}
          </p>
          <StatusBadge label={statusMeta.label} variant={statusMeta.variant} />
        </div>
      </div>

      {isAlreadyProcessed ? (
        <div className="rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] p-4 text-[#A84D5F]">
          <p className="font-semibold">Already Processed (Duplicate Guard)</p>
          <p className="mt-1">
            This request has already been marked as{" "}
            <strong>{statusMeta.label}</strong> and cannot be approved or
            rejected again.
          </p>
        </div>
      ) : (
        <>
          {/* Mode Toggle: Approve vs Reject */}
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-1">
            <button
              type="button"
              onClick={() => setMode("APPROVE")}
              className={
                mode === "APPROVE"
                  ? "flex items-center justify-center gap-1.5 rounded-lg bg-[#A84D5F] py-2 font-semibold text-white cursor-pointer"
                  : "flex items-center justify-center gap-1.5 rounded-lg py-2 font-medium text-[#4B5563] hover:text-[#111827] cursor-pointer"
              }
            >
              <CreditCard className="h-3.5 w-3.5" />
              Verify Payment & Approve
            </button>

            <button
              type="button"
              onClick={() => setMode("REJECT")}
              className={
                mode === "REJECT"
                  ? "flex items-center justify-center gap-1.5 rounded-lg bg-[#C9687A] py-2 font-semibold text-white cursor-pointer"
                  : "flex items-center justify-center gap-1.5 rounded-lg py-2 font-medium text-[#4B5563] hover:text-[#111827] cursor-pointer"
              }
            >
              <ShieldX className="h-3.5 w-3.5" />
              Reject Request
            </button>
          </div>

          {mode === "APPROVE" ? (
            <form
              onSubmit={approveForm.handleSubmit((vals) =>
                setPendingApproveValues(vals)
              )}
              className="space-y-4"
              noValidate
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Select
                  label="Demo Payment Method"
                  required
                  error={approveForm.formState.errors.paymentMethod?.message}
                  options={[
                    { value: "Cash", label: "Cash (Cage Drawer)" },
                    { value: "UPI", label: "UPI (Demo Reference)" },
                  ]}
                  {...approveForm.register("paymentMethod")}
                />

                <Input
                  label="Demo Payment Reference"
                  required
                  placeholder="e.g. UPI-9940218 or CSH-4091"
                  error={approveForm.formState.errors.paymentReference?.message}
                  {...approveForm.register("paymentReference")}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E7EB] pt-4">
                <Button variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  leftIcon={<CheckCircle2 className="h-4 w-4 text-[#C9687A]" />}
                >
                  Approve Chip Request
                </Button>
              </div>
            </form>
          ) : (
            <form
              onSubmit={rejectForm.handleSubmit((vals) =>
                setPendingRejectReason(vals.rejectionReason)
              )}
              className="space-y-4"
              noValidate
            >
              <Input
                label="Rejection Reason"
                required
                placeholder="e.g. UPI payment reference could not be verified at cage."
                error={rejectForm.formState.errors.rejectionReason?.message}
                {...rejectForm.register("rejectionReason")}
              />

              <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E7EB] pt-4">
                <Button variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  leftIcon={<ShieldX className="h-4 w-4" />}
                >
                  Reject Chip Request
                </Button>
              </div>
            </form>
          )}
        </>
      )}

      {/* Confirmation Modals */}
      <ConfirmDialog
        open={Boolean(pendingApproveValues)}
        onClose={() => setPendingApproveValues(null)}
        onConfirm={handleConfirmApprove}
        tone="navy"
        title="Confirm Cashier Approval?"
        description={
          pendingApproveValues
            ? `Confirm ${pendingApproveValues.paymentMethod} receipt (${pendingApproveValues.paymentReference}) for ${formatINR(transaction.totalValue)} and release chips for Manager pickup.`
            : ""
        }
        confirmLabel="Confirm Approval"
      />

      <ConfirmDialog
        open={Boolean(pendingRejectReason)}
        onClose={() => setPendingRejectReason(null)}
        onConfirm={handleConfirmReject}
        tone="danger"
        title="Confirm Request Rejection?"
        description={`Reject chip request ${transaction.id} for ${transaction.playerName}? Reason: ${pendingRejectReason ?? ""}`}
        confirmLabel="Confirm Rejection"
      />
    </div>
  );
}

export function CashierVerificationModal({
  open,
  onClose,
  transaction,
}: CashierVerificationModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        transaction
          ? `Cashier Payment Verification · ${transaction.id}`
          : "Payment Verification"
      }
      description="Inspect player & table details, verify Cash or UPI reference, and approve or reject."
      size="lg"
    >
      {open && transaction && (
        <CashierVerificationBody
          key={`${transaction.id}-${transaction.status}`}
          transaction={transaction}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

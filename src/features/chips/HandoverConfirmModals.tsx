"use client";

import * as React from "react";
import { CheckCircle2, Clock, HandCoins, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Input,
  Modal,
  StatusBadge,
} from "@/components/ui";
import {
  useAuthStore,
  useChipsCashierStore,
  useClubOperationsStore,
  usePlayersStore,
} from "@/store";
import type { ChipWorkflowTransaction } from "@/types";
import { formatINR } from "@/utils";
import { CHIP_TX_STATUS_META } from "./constants";

export function ChipReceiptConfirmModal({
  open,
  onClose,
  transaction,
}: {
  open: boolean;
  onClose: () => void;
  transaction: ChipWorkflowTransaction | null;
}) {
  const user = useAuthStore((s) => s.user);
  const confirmManagerReceipt = useChipsCashierStore(
    (s) => s.confirmManagerReceipt
  );
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  if (!transaction) return null;

  const handleConfirm = async () => {
    setSubmitting(true);
    await new Promise((resolve) => setTimeout(resolve, 250));

    const res = confirmManagerReceipt({
      transactionId: transaction.id,
      actor: {
        name: user?.name ?? "Receptionist",
        role: user?.roleLabel ?? "Receptionist",
      },
      notes,
    });

    setSubmitting(false);

    if (!res.success) {
      toast.error(res.error ?? "Could not confirm chip receipt.");
      return;
    }

    toast.success(`Chip receipt confirmed for ${transaction.id}.`);
    setNotes("");
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Confirm Chip Receipt · ${transaction.id}`}
      description="Step 7: Manager confirms physical chips received from the Cashier cage."
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            isLoading={submitting}
            leftIcon={<CheckCircle2 className="h-4 w-4 text-[#C9687A]" />}
            onClick={handleConfirm}
          >
            Confirm Chip Receipt
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/80 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[#4B5563]">Player & Table</span>
            <span className="font-semibold text-[#111827]">
              {transaction.playerName} · Table #{transaction.tableNumber}, Seat{" "}
              {transaction.seatNumber}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#4B5563]">Chips Approved</span>
            <span className="font-mono font-semibold text-[#111827]">
              {transaction.quantity} × {formatINR(transaction.denomination)} ={" "}
              {formatINR(transaction.totalValue)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#4B5563]">Payment Verified</span>
            <span className="font-mono text-[#A84D5F] font-semibold">
              {transaction.paymentMethod} · {transaction.paymentReference}
            </span>
          </div>
        </div>

        <Input
          label="Receipt Note (Optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. Verified count at Cage Window 1"
        />
      </div>
    </Modal>
  );
}

export function ChipHandoverConfirmModal({
  open,
  onClose,
  transaction,
}: {
  open: boolean;
  onClose: () => void;
  transaction: ChipWorkflowTransaction | null;
}) {
  const user = useAuthStore((s) => s.user);
  const confirmPlayerHandover = useChipsCashierStore(
    (s) => s.confirmPlayerHandover
  );
  const addBuyInToSeat = useClubOperationsStore((s) => s.addBuyInToSeat);
  const recordPlayerChipAndPayment = usePlayersStore(
    (s) => s.recordPlayerChipAndPayment
  );
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  if (!transaction) return null;

  const handleConfirm = async () => {
    setSubmitting(true);
    await new Promise((resolve) => setTimeout(resolve, 250));

    const res = confirmPlayerHandover({
      transactionId: transaction.id,
      actor: {
        name: user?.name ?? "Receptionist",
        role: user?.roleLabel ?? "Receptionist",
      },
      notes,
    });

    setSubmitting(false);

    if (!res.success || !res.transaction) {
      toast.error(res.error ?? "Could not complete player handover.");
      return;
    }

    addBuyInToSeat({
      tableId: transaction.tableId,
      seatNumber: transaction.seatNumber,
      playerId: transaction.playerId,
      amount: transaction.totalValue,
    });

    if (transaction.playerId.startsWith("PK-")) {
      recordPlayerChipAndPayment({
        playerId: transaction.playerId,
        amount: transaction.totalValue,
        tableLabel: `Table #${transaction.tableNumber} · ${transaction.tableName} (Seat ${transaction.seatNumber})`,
        paymentMethod: transaction.paymentMethod ?? "Cash",
        paymentReference: transaction.paymentReference ?? transaction.id,
        cashierName: transaction.cashierActionBy ?? "Cashier",
        handledBy: user?.name ?? "Receptionist",
      });
    }

    toast.success(
      `Handover completed: ${formatINR(transaction.totalValue)} delivered to ${transaction.playerName}.`
    );
    setNotes("");
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Confirm Player Handover · ${transaction.id}`}
      description="Steps 8 & 9: Confirm chips delivered to player to complete transaction and deduct vault stock."
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="gold"
            isLoading={submitting}
            leftIcon={<HandCoins className="h-4 w-4" />}
            onClick={handleConfirm}
          >
            Confirm Player Handover
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[#4B5563]">Recipient Player</span>
            <span className="font-semibold text-[#111827]">
              {transaction.playerName} ({transaction.playerId})
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#4B5563]">Table & Seat</span>
            <span className="font-semibold text-[#111827]">
              Table #{transaction.tableNumber} · {transaction.tableName} · Seat{" "}
              {transaction.seatNumber}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#4B5563]">Chips to Issue</span>
            <span className="font-mono font-bold text-[#A84D5F]">
              {transaction.quantity} × {formatINR(transaction.denomination)} ={" "}
              {formatINR(transaction.totalValue)}
            </span>
          </div>
        </div>

        <Input
          label="Handover Note (Optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. Placed directly into player stack at Seat 3"
        />
      </div>
    </Modal>
  );
}

export function ChipTransactionDetailsModal({
  transaction,
  onClose,
}: {
  transaction: ChipWorkflowTransaction | null;
  onClose: () => void;
}) {
  if (!transaction) return null;

  const statusMeta = CHIP_TX_STATUS_META[transaction.status];

  return (
    <Modal
      open={Boolean(transaction)}
      onClose={onClose}
      title={`Transaction Audit · ${transaction.id}`}
      description={`${transaction.playerName} (${transaction.playerId}) · Table #${transaction.tableNumber}, Seat ${transaction.seatNumber}`}
      size="lg"
      footer={
        <Button variant="primary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="space-y-5 text-xs">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-[#E5E7EB] p-3">
            <p className="text-[#4B5563]">Status</p>
            <div className="mt-1">
              <StatusBadge
                label={statusMeta.label}
                variant={statusMeta.variant}
              />
            </div>
          </div>
          <div className="rounded-lg border border-[#E5E7EB] p-3">
            <p className="text-[#4B5563]">Denomination × Qty</p>
            <p className="mt-1 font-mono font-semibold text-[#111827]">
              {formatINR(transaction.denomination)} × {transaction.quantity}
            </p>
          </div>
          <div className="rounded-lg border border-[#E5E7EB] p-3">
            <p className="text-[#4B5563]">Total Value</p>
            <p className="mt-1 font-mono font-bold text-[#A84D5F]">
              {formatINR(transaction.totalValue)}
            </p>
          </div>
          <div className="rounded-lg border border-[#E5E7EB] p-3">
            <p className="text-[#4B5563]">Payment</p>
            <p className="mt-1 font-mono font-medium text-[#111827]">
              {transaction.paymentMethod
                ? `${transaction.paymentMethod} (${transaction.paymentReference})`
                : "Awaiting Cashier"}
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#4B5563]">
            <ShieldCheck className="h-4 w-4 text-[#A84D5F]" />
            Workflow Timeline ({transaction.timeline.length})
          </p>
          <div className="space-y-2">
            {transaction.timeline.map((step) => {
              const meta = CHIP_TX_STATUS_META[step.status];
              return (
                <div
                  key={step.id}
                  className="flex items-start gap-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/60 p-3"
                >
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#A84D5F]" />
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#111827]">
                          {step.actionLabel}
                        </span>
                        <StatusBadge label={meta.label} variant={meta.variant} />
                      </div>
                      <span className="font-mono text-[11px] text-[#6B7280]">
                        {step.timestamp}
                      </span>
                    </div>
                    {step.notes && (
                      <p className="mt-1 text-[#4B5563]">{step.notes}</p>
                    )}
                    <p className="mt-1 text-[11px] text-[#6B7280]">
                      Actor: {step.actorName} ({step.actorRole})
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}

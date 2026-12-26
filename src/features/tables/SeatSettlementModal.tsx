"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Lock, Scale } from "lucide-react";
import { toast } from "sonner";
import { Button, Input, Modal, StatusBadge } from "@/components/ui";
import { SETTLEMENT_STATUS_META } from "@/features/settlements/constants";
import {
  useAuthStore,
  useChipsCashierStore,
  useClubOperationsStore,
  useSettlementsStore,
} from "@/store";
import type { TableSeat } from "@/types";
import { formatINR } from "@/utils";

export interface SeatSettlementModalProps {
  open: boolean;
  onClose: () => void;
  tableId: string;
  tableNumber: string;
  tableName: string;
  seat: TableSeat | null;
}

function SeatSettlementBody({
  onClose,
  tableId,
  tableNumber,
  tableName,
  seat,
}: {
  onClose: () => void;
  tableId: string;
  tableNumber: string;
  tableName: string;
  seat: TableSeat;
}) {
  const user = useAuthStore((s) => s.user);
  const initiateSeatSettlement = useClubOperationsStore(
    (s) => s.initiateSeatSettlement
  );
  const transactions = useChipsCashierStore((s) => s.transactions);
  const activeSettlement = useSettlementsStore((s) =>
    s.getActiveSettlementForSeat(tableId, seat.seatNumber)
  );
  const createSettlement = useSettlementsStore((s) => s.createSettlement);

  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const handleInitiate = async () => {
    if (!seat.playerId || !seat.playerName) return;

    setSubmitting(true);
    await new Promise((resolve) => setTimeout(resolve, 250));

    const completedChipTxs = transactions.filter(
      (tx) =>
        tx.playerId === seat.playerId &&
        tx.tableId === tableId &&
        tx.status === "COMPLETED"
    );
    const additionalTotal = completedChipTxs.reduce(
      (sum, tx) => sum + tx.totalValue,
      0
    );

    const actor = {
      name: user?.name ?? "Receptionist",
      role: user?.roleLabel ?? "Receptionist",
    };

    const res = createSettlement({
      playerId: seat.playerId,
      playerName: seat.playerName,
      playerMobile: seat.playerMobile,
      tableId,
      tableNumber,
      tableName,
      seatNumber: seat.seatNumber,
      originalChipIssuance: seat.buyInAmount ?? 0,
      additionalChipTransactionsTotal: additionalTotal,
      additionalChipTransactionsCount: completedChipTxs.length,
      actor,
      submitImmediately: true,
      notes,
    });

    if (!res.success || !res.settlement) {
      setSubmitting(false);
      toast.error(res.error ?? "Unable to create settlement.");
      return;
    }

    initiateSeatSettlement({
      tableId,
      seatNumber: seat.seatNumber,
      performedBy: actor.name,
      notes: `Settlement ${res.settlement.id} initiated.`,
    });

    setSubmitting(false);
    toast.success(
      `Settlement ${res.settlement.id} initiated. Seat ${seat.seatNumber} locked until verification & payout complete.`
    );
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0]/70 p-4">
        <div>
          <p className="text-sm font-semibold text-[#49363A]">
            {seat.playerName}{" "}
            <span className="font-mono text-[#806C6D]">({seat.playerId})</span>
          </p>
          <p className="mt-0.5 text-[#806C6D]">
            Table #{tableNumber} · {tableName} · Seat {seat.seatNumber}
          </p>
        </div>

        {activeSettlement ? (
          <StatusBadge
            label={SETTLEMENT_STATUS_META[activeSettlement.status].label}
            variant={SETTLEMENT_STATUS_META[activeSettlement.status].variant}
          />
        ) : (
          <StatusBadge label="Occupied · Lock Active" variant="gold" />
        )}
      </div>

      {activeSettlement ? (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-[#D9A0A8] bg-[#F5EBDD] p-3.5 text-[#92505B]">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#B76E79]" />
            <div className="space-y-1">
              <p className="font-semibold">
                Active Settlement {activeSettlement.id} in Progress
              </p>
              <p>
                Seat {seat.seatNumber} remains locked until Manager count, Chip
                Runner verification, Cashier approval, and demo payout handover
                are completed in the Settlement Workflow.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-[#E8D5CF] p-3">
            <span className="text-[#806C6D]">Final Chip Value</span>
            <span className="font-mono text-sm font-bold text-[#92505B]">
              {formatINR(activeSettlement.finalChipValue)}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#E8D5CF] pt-3">
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            <Link href="/settlements" onClick={onClose}>
              <Button
                variant="gold"
                rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
              >
                Continue in Settlements
              </Button>
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-[#D9A0A8] bg-[#F5EBDD] p-3.5 text-[#92505B]">
            <AlertTriangle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#B76E79]" />
            <div className="space-y-1">
              <p className="font-semibold">
                Settlement Required Before Unseating
              </p>
              <p>
                Creating a settlement locks Seat {seat.seatNumber} as{" "}
                <strong>Settlement Pending</strong> and opens the 10-step
                verification & payout workflow. The seat automatically releases
                only when the settlement reaches <strong>Completed</strong>.
              </p>
            </div>
          </div>

          <Input
            label="Receptionist Note (Optional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Player requested to cash out and leave table"
          />

          <div className="flex items-center justify-end gap-2 border-t border-[#E8D5CF] pt-3">
            <Button variant="outline" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button
              variant="gold"
              isLoading={submitting}
              leftIcon={<Scale className="h-4 w-4" />}
              onClick={handleInitiate}
            >
              Create Settlement & Lock Seat
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function SeatSettlementModal({
  open,
  onClose,
  tableId,
  tableNumber,
  tableName,
  seat,
}: SeatSettlementModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Table Seat Settlement Workflow"
      description="Seats are only released automatically after required verification and payout completion."
      size="md"
    >
      {open && seat && (
        <SeatSettlementBody
          key={`${tableId}-${seat.seatNumber}-${seat.status}`}
          onClose={onClose}
          tableId={tableId}
          tableNumber={tableNumber}
          tableName={tableName}
          seat={seat}
        />
      )}
    </Modal>
  );
}

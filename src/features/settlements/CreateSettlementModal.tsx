"use client";

import * as React from "react";
import { Scale } from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  EmptyState,
  Input,
  Modal,
  Select,
  StatusBadge,
} from "@/components/ui";
import {
  useAuthStore,
  useChipsCashierStore,
  useClubOperationsStore,
  useSettlementsStore,
} from "@/store";
import type { PlayerSettlementRecord } from "@/types";
import { formatINR } from "@/utils";

export interface CreateSettlementModalProps {
  open: boolean;
  onClose: () => void;
  onCreated?: (settlement: PlayerSettlementRecord) => void;
}

function CreateSettlementBody({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated?: (settlement: PlayerSettlementRecord) => void;
}) {
  const user = useAuthStore((s) => s.user);
  const tables = useClubOperationsStore((s) => s.tables);
  const initiateSeatSettlement = useClubOperationsStore(
    (s) => s.initiateSeatSettlement
  );
  const transactions = useChipsCashierStore((s) => s.transactions);
  const settlements = useSettlementsStore((s) => s.settlements);
  const createSettlement = useSettlementsStore((s) => s.createSettlement);

  const candidates = React.useMemo(() => {
    const activeSettlementKeys = new Set(
      settlements
        .filter((s) => s.status !== "COMPLETED")
        .map((s) => `${s.tableId}-${s.seatNumber}`)
    );

    const list: {
      key: string;
      tableId: string;
      tableNumber: string;
      tableName: string;
      seatNumber: number;
      playerId: string;
      playerName: string;
      playerMobile?: string;
      originalIssuance: number;
      additionalCount: number;
      additionalTotal: number;
      label: string;
    }[] = [];

    for (const t of tables) {
      for (const seat of Object.values(t?.seats ?? {})) {
        const key = `${t.id}-${seat.seatNumber}`;
        if (
          (seat.status === "OCCUPIED" || seat.status === "SETTLEMENT_PENDING") &&
          seat.playerId &&
          seat.playerName &&
          !activeSettlementKeys.has(key)
        ) {
          const completedChipTxs = transactions.filter(
            (tx) =>
              tx.playerId === seat.playerId &&
              tx.tableId === t.id &&
              tx.status === "COMPLETED"
          );
          const additionalTotal = completedChipTxs.reduce(
            (sum, tx) => sum + tx.totalValue,
            0
          );

          list.push({
            key,
            tableId: t.id,
            tableNumber: t.tableNumber,
            tableName: t.tableName,
            seatNumber: seat.seatNumber,
            playerId: seat.playerId,
            playerName: seat.playerName,
            playerMobile: seat.playerMobile,
            originalIssuance: seat.buyInAmount ?? 0,
            additionalCount: completedChipTxs.length,
            additionalTotal,
            label: `${seat.playerName} (${seat.playerId}) — Table #${t.tableNumber}, Seat ${seat.seatNumber}`,
          });
        }
      }
    }
    return list;
  }, [tables, settlements, transactions]);

  const [selectedKey, setSelectedKey] = React.useState(
    () => candidates[0]?.key ?? ""
  );
  const [notes, setNotes] = React.useState("");

  const activeKey = candidates.some((c) => c.key === selectedKey)
    ? selectedKey
    : candidates[0]?.key ?? "";
  const chosen = candidates.find((c) => c.key === activeKey);

  const handleCreate = (submitImmediately: boolean) => {
    if (!chosen) return;

    const actor = {
      name: user?.name ?? "Receptionist",
      role: user?.roleLabel ?? "Receptionist",
    };

    const res = createSettlement({
      playerId: chosen.playerId,
      playerName: chosen.playerName,
      playerMobile: chosen.playerMobile,
      tableId: chosen.tableId,
      tableNumber: chosen.tableNumber,
      tableName: chosen.tableName,
      seatNumber: chosen.seatNumber,
      originalChipIssuance: chosen.originalIssuance,
      additionalChipTransactionsTotal: chosen.additionalTotal,
      additionalChipTransactionsCount: chosen.additionalCount,
      actor,
      submitImmediately,
      notes,
    });

    if (!res.success || !res.settlement) {
      toast.error(res.error ?? "Unable to create settlement.");
      return;
    }

    // Lock seat as Settlement Pending (seat cannot be released until completion)
    initiateSeatSettlement({
      tableId: chosen.tableId,
      seatNumber: chosen.seatNumber,
      performedBy: actor.name,
      notes: `Settlement ${res.settlement.id} initiated.`,
    });

    toast.success(
      `Settlement ${res.settlement.id} created for ${chosen.playerName}. Seat ${chosen.seatNumber} locked until verification & payout complete.`
    );
    onCreated?.(res.settlement);
    onClose();
  };

  return (
    <div className="space-y-4">
      {candidates.length === 0 ? (
        <EmptyState
          title="No eligible occupied seats"
          description="All currently seated players already have an active settlement in progress."
          className="py-8"
        />
      ) : (
        <>
          <Select
            label="Seated Player Requesting to Leave Table"
            required
            value={activeKey}
            onChange={(e) => setSelectedKey(e.target.value)}
            options={candidates.map((c) => ({
              value: c.key,
              label: c.label,
            }))}
          />

          {chosen && (
            <div className="rounded-xl border border-[#E8D5CF] bg-[#FFF8F0]/80 p-4 text-xs space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#49363A]">
                  {chosen.playerName} ({chosen.playerId})
                </span>
                <StatusBadge
                  label={`Table #${chosen.tableNumber} · Seat ${chosen.seatNumber}`}
                  variant="gold"
                  dot={false}
                />
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1 border-t border-[#E8D5CF]">
                <div>
                  <p className="text-[#806C6D]">Original Chip Issuance</p>
                  <p className="mt-0.5 font-mono font-semibold text-[#49363A]">
                    {formatINR(chosen.originalIssuance)}
                  </p>
                </div>
                <div>
                  <p className="text-[#806C6D]">Additional Chip Txns</p>
                  <p className="mt-0.5 font-mono font-semibold text-[#49363A]">
                    {chosen.additionalCount} ({formatINR(chosen.additionalTotal)})
                  </p>
                </div>
              </div>
            </div>
          )}

          <Input
            label="Receptionist Note (Optional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Player racked up after final button orbit"
          />

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E8D5CF] pt-4">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="secondary" onClick={() => handleCreate(false)}>
              Save as Draft
            </Button>
            <Button
              variant="gold"
              leftIcon={<Scale className="h-4 w-4" />}
              onClick={() => handleCreate(true)}
            >
              Create & Submit Settlement
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

export function CreateSettlementModal({
  open,
  onClose,
  onCreated,
}: CreateSettlementModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Player Settlement"
      description="Steps 1 & 2: Initiate settlement when a seated player requests to leave the table."
      size="md"
    >
      {open && <CreateSettlementBody onClose={onClose} onCreated={onCreated} />}
    </Modal>
  );
}

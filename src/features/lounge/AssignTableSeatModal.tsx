"use client";

import * as React from "react";
import { Check, Grid2x2, User } from "lucide-react";
import { toast } from "sonner";
import { Button, Modal, StatusBadge } from "@/components/ui";
import { getTableOccupancyStats } from "@/store/useClubOperationsStore";
import { useAuthStore, useClubOperationsStore, usePlayersStore } from "@/store";
import type { ClubEntryRecord } from "@/types";
import { cn } from "@/utils";

export interface AssignTableSeatModalProps {
  open: boolean;
  onClose: () => void;
  entry: ClubEntryRecord | null;
  mode: "table" | "seat";
  onAssigned?: (message: string) => void;
}

function AssignModalBody({
  entry,
  mode,
  onClose,
  onAssigned,
}: {
  entry: ClubEntryRecord;
  mode: "table" | "seat";
  onClose: () => void;
  onAssigned?: (message: string) => void;
}) {
  const user = useAuthStore((s) => s.user);
  const tables = useClubOperationsStore((s) => s.tables);
  const assignPlayerToTableSeat = useClubOperationsStore(
    (s) => s.assignPlayerToTableSeat
  );
  const updatePlayerStatus = usePlayersStore((s) => s.updatePlayerStatus);

  const [selectedTableId, setSelectedTableId] = React.useState<string>(() => {
    if (entry.assignedTableId) return entry.assignedTableId;
    const preferredMatch = tables.find(
      (t) =>
        entry.preferredGame.toLowerCase().includes(t.stakes.toLowerCase()) &&
        getTableOccupancyStats(t).availableCount > 0
    );
    return preferredMatch?.id ?? tables[0]?.id ?? "";
  });

  const selectedTable = React.useMemo(
    () => tables.find((t) => t.id === selectedTableId) ?? tables[0],
    [tables, selectedTableId]
  );

  const findFirstOpenSeat = React.useCallback(
    (tableId: string): number | null => {
      const tbl = tables.find((t) => t.id === tableId);
      if (!tbl) return null;
      for (let seat = 1; seat <= tbl.maxSeats; seat += 1) {
        const s = tbl.seats[seat];
        if (s && s.status === "AVAILABLE") return seat;
      }
      return null;
    },
    [tables]
  );

  const [selectedSeat, setSelectedSeat] = React.useState<number | null>(() =>
    findFirstOpenSeat(selectedTableId)
  );
  const [submitting, setSubmitting] = React.useState(false);

  const handleSelectTable = (tableId: string) => {
    setSelectedTableId(tableId);
    setSelectedSeat(findFirstOpenSeat(tableId));
  };

  const handleConfirm = async () => {
    if (!selectedTable || !selectedSeat) {
      toast.error("Please select an available table and seat.");
      return;
    }

    setSubmitting(true);
    await new Promise((resolve) => setTimeout(resolve, 250));

    const result = assignPlayerToTableSeat({
      entryId: entry.id,
      tableId: selectedTable.id,
      seatNumber: selectedSeat,
      performedBy: user?.name ?? "Receptionist",
    });

    setSubmitting(false);

    if (!result.success) {
      toast.error(result.error ?? "Failed to assign seat.");
      return;
    }

    updatePlayerStatus(entry.playerId, "SEATED");

    const message = `${entry.playerName} (${entry.playerId}) seated at Table #${selectedTable.tableNumber} · ${selectedTable.tableName}, Seat ${selectedSeat}.`;
    toast.success(message);
    onAssigned?.(message);
    onClose();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0]/70 px-4 py-3 text-xs">
        <div>
          <p className="font-semibold text-[#49363A]">
            {entry.playerName}{" "}
            <span className="font-mono text-[#806C6D]">({entry.playerId})</span>
          </p>
          <p className="text-[#806C6D]">
            Requested:{" "}
            <strong className="text-[#49363A]">{entry.preferredGame}</strong>
          </p>
        </div>
        <StatusBadge
          label={mode === "seat" ? "Seat Selection" : "Table & Seat Selection"}
          variant="gold"
          dot={false}
        />
      </div>

      {/* Step 1: Select Table */}
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#806C6D]">
          1. Select Poker Table
        </p>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {tables.map((table) => {
            const { occupiedCount, availableCount } =
              getTableOccupancyStats(table);
            const isSelected = table.id === selectedTable?.id;

            return (
              <button
                key={table.id}
                type="button"
                onClick={() => handleSelectTable(table.id)}
                className={cn(
                  "flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all cursor-pointer",
                  isSelected
                    ? "border-[#92505B] bg-[#F5EBDD]/80 ring-1 ring-[#92505B]/20"
                    : "border-[#E8C6BE] bg-[#FDF2F3] hover:border-[#D9A0A8]"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#49363A]">
                      Table #{table.tableNumber} · {table.tableName}
                    </p>
                    <p className="text-[11px] text-[#806C6D]">
                      {table.gameType} ·{" "}
                      <span className="font-mono">{table.stakes}</span>
                    </p>
                  </div>
                  <StatusBadge
                    label={`${availableCount} open`}
                    variant={availableCount > 0 ? "success" : "danger"}
                    dot={false}
                  />
                </div>
                <p className="mt-2 font-mono text-[11px] text-[#806C6D]">
                  {occupiedCount} / {table.maxSeats} seats occupied
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Select Available Seat */}
      {selectedTable && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#806C6D]">
              2. Select Available Seat at Table #{selectedTable.tableNumber}
            </p>
            <span className="text-[11px] text-[#806C6D]">
              {selectedSeat
                ? `Selected Seat ${selectedSeat}`
                : "Pick an available seat"}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {Array.from(
              { length: selectedTable.maxSeats },
              (_, idx) => idx + 1
            ).map((seatNum) => {
              const seat = selectedTable.seats[seatNum];
              const isAvailable = seat?.status === "AVAILABLE";
              const isSelected = selectedSeat === seatNum && isAvailable;

              return (
                <button
                  key={seatNum}
                  type="button"
                  disabled={!isAvailable}
                  onClick={() => setSelectedSeat(seatNum)}
                  className={cn(
                    "flex flex-col items-center justify-center rounded-xl border px-2 py-2.5 text-center transition-all",
                    !isAvailable
                      ? "border-[#E8D5CF] bg-[#F5EBDD] text-[#A18B8C] cursor-not-allowed"
                      : isSelected
                        ? "border-[#B76E79] bg-[#FFF8F0] text-[#49363A] ring-1 ring-[#B76E79] cursor-pointer"
                        : "border-[#E8C6BE] bg-[#FDF2F3] text-[#49363A] hover:border-[#B76E79] hover:bg-[#F5EBDD]/60 cursor-pointer"
                  )}
                >
                  <div className="flex items-center gap-1 text-xs font-semibold">
                    {isSelected ? (
                      <Check className="h-3.5 w-3.5 text-[#92505B]" />
                    ) : !isAvailable ? (
                      <User className="h-3.5 w-3.5" />
                    ) : (
                      <Grid2x2 className="h-3.5 w-3.5 text-[#A18B8C]" />
                    )}
                    <span>Seat {seatNum}</span>
                  </div>
                  <span className="mt-1 w-full truncate text-[10px]">
                    {isAvailable
                      ? "Available"
                      : seat?.playerName ?? seat?.status}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-center justify-end gap-2.5 border-t border-[#E8D5CF] pt-4">
        <Button variant="outline" onClick={onClose} disabled={submitting}>
          Cancel
        </Button>
        <Button
          variant="primary"
          disabled={!selectedTable || !selectedSeat}
          isLoading={submitting}
          onClick={handleConfirm}
        >
          Confirm Table & Seat
        </Button>
      </div>
    </div>
  );
}

export function AssignTableSeatModal({
  open,
  onClose,
  entry,
  mode,
  onAssigned,
}: AssignTableSeatModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === "seat" ? "Assign Seat" : "Assign Table & Seat"}
      description="Place waiting lounge player onto an open poker table seat."
      size="lg"
    >
      {open && entry && (
        <AssignModalBody
          key={`${entry.id}-${mode}`}
          entry={entry}
          mode={mode}
          onClose={onClose}
          onAssigned={onAssigned}
        />
      )}
    </Modal>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Coins,
  Grid2x2,
  User,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  EmptyState,
  Input,
  Modal,
  Select,
  StatusBadge,
} from "@/components/ui";
import { CHIP_DENOMINATIONS } from "@/features/chips/constants";
import { getTableOccupancyStats } from "@/store/useClubOperationsStore";
import {
  useAuthStore,
  useChipsCashierStore,
  useClubOperationsStore,
  usePlayersStore,
} from "@/store";
import type { ChipDenomination } from "@/types";
import { cn, formatINR } from "@/utils";

const wizardChipSchema = z.object({
  denomination: z.coerce
    .number()
    .refine((v) => [50, 100, 500, 1000, 5000, 25000].includes(v), "Choose denomination"),
  quantity: z.coerce
    .number()
    .int("Whole number required")
    .min(1, "Min 1 chip")
    .max(5000, "Max 5,000 chips"),
  notes: z.string().optional(),
});

type WizardChipValues = z.infer<typeof wizardChipSchema>;

export interface FloorSeatingWizardModalProps {
  open: boolean;
  onClose: () => void;
  defaultTableId?: string;
  defaultSeatNumber?: number;
}

function FloorSeatingWizardBody({
  onClose,
  defaultTableId,
  defaultSeatNumber,
}: {
  onClose: () => void;
  defaultTableId?: string;
  defaultSeatNumber?: number;
}) {
  const user = useAuthStore((s) => s.user);
  const entries = useClubOperationsStore((s) => s.entries);
  const tables = useClubOperationsStore((s) => s.tables);
  const assignPlayerToTableSeat = useClubOperationsStore(
    (s) => s.assignPlayerToTableSeat
  );
  const isPlayerSeatedAnywhere = useClubOperationsStore(
    (s) => s.isPlayerSeatedAnywhere
  );
  const inventory = useChipsCashierStore((s) => s.inventory);
  const createChipRequest = useChipsCashierStore(
    (s) => s.createChipRequest
  );
  const updatePlayerStatus = usePlayersStore((s) => s.updatePlayerStatus);

  const [chipDenom, setChipDenom] = React.useState<ChipDenomination>(1000);
  const [chipQty, setChipQty] = React.useState<number>(10);

  const waitingEntries = React.useMemo(
    () => entries.filter((e) => e.loungeStatus === "WAITING"),
    [entries]
  );

  const [step, setStep] = React.useState<1 | 2 | 3 | 4 | 5>(1);
  const [selectedEntryId, setSelectedEntryId] = React.useState<string>(
    () => waitingEntries[0]?.id ?? ""
  );
  const [selectedTableId, setSelectedTableId] = React.useState<string>(
    () =>
      defaultTableId ??
      tables.find((t) => getTableOccupancyStats(t).availableCount > 0)?.id ??
      tables[0]?.id ??
      ""
  );

  const selectedTable = React.useMemo(
    () => tables.find((t) => t.id === selectedTableId) ?? tables[0],
    [tables, selectedTableId]
  );

  const findFirstOpenSeat = React.useCallback(
    (tblId: string): number | null => {
      const tbl = tables.find((t) => t.id === tblId);
      if (!tbl) return null;
      for (let i = 1; i <= tbl.maxSeats; i += 1) {
        if (tbl.seats[i]?.status === "AVAILABLE") return i;
      }
      return null;
    },
    [tables]
  );

  const [selectedSeatNumber, setSelectedSeatNumber] = React.useState<
    number | null
  >(() => defaultSeatNumber ?? findFirstOpenSeat(selectedTableId));

  const [seatingNote, setSeatingNote] = React.useState("");
  const [confirmingSeat, setConfirmingSeat] = React.useState(false);

  // Store snapshot of newly seated info for Step 5 chip request
  const [seatedInfo, setSeatedInfo] = React.useState<{
    playerId: string;
    playerName: string;
    tableId: string;
    tableNumber: string;
    tableName: string;
    seatNumber: number;
  } | null>(null);

  const selectedEntry = waitingEntries.find((e) => e.id === selectedEntryId);
  const doubleSeatCheck = selectedEntry
    ? isPlayerSeatedAnywhere(selectedEntry.playerId)
    : { seated: false };

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(wizardChipSchema),
    defaultValues: {
      denomination: 1000,
      quantity: 10,
      notes: "",
    },
  });

  const handleConfirmSeating = async () => {
    if (!selectedEntry || !selectedTable || !selectedSeatNumber) return;

    setConfirmingSeat(true);
    await new Promise((resolve) => setTimeout(resolve, 250));

    const res = assignPlayerToTableSeat({
      entryId: selectedEntry.id,
      tableId: selectedTable.id,
      seatNumber: selectedSeatNumber,
      performedBy: user?.name ?? "Receptionist",
      notes: seatingNote,
    });

    setConfirmingSeat(false);

    if (!res.success) {
      toast.error(res.error ?? "Could not complete seating.");
      return;
    }

    updatePlayerStatus(selectedEntry.playerId, "SEATED");
    setSeatedInfo({
      playerId: selectedEntry.playerId,
      playerName: selectedEntry.playerName,
      tableId: selectedTable.id,
      tableNumber: selectedTable.tableNumber,
      tableName: selectedTable.tableName,
      seatNumber: selectedSeatNumber,
    });

    toast.success(
      `${selectedEntry.playerName} seated at Table #${selectedTable.tableNumber}, Seat ${selectedSeatNumber}.`
    );
    setStep(5);
  };

  const handleCreateChipRequest = async (values: WizardChipValues) => {
    if (!seatedInfo) return;

    await new Promise((resolve) => setTimeout(resolve, 250));

    const res = createChipRequest({
      tableId: seatedInfo.tableId,
      tableNumber: seatedInfo.tableNumber,
      tableName: seatedInfo.tableName,
      seatNumber: seatedInfo.seatNumber,
      playerId: seatedInfo.playerId,
      playerName: seatedInfo.playerName,
      denomination: values.denomination as ChipDenomination,
      quantity: values.quantity,
      requestedBy: user?.name ?? "Receptionist",
      requestedByRole: user?.roleLabel ?? "Receptionist",
      notes: values.notes,
    });

    if (!res.success || !res.transaction) {
      toast.error(res.error ?? "Chip request failed.");
      return;
    }

    toast.success(
      `Chip request ${res.transaction.id} (${formatINR(res.transaction.totalValue)}) sent to Cashier!`
    );
    onClose();
  };

  const stepLabels = [
    { num: 1, label: "Lounge Player" },
    { num: 2, label: "Table" },
    { num: 3, label: "Seat" },
    { num: 4, label: "Confirm" },
    { num: 5, label: "Chip Request" },
  ];

  return (
    <div className="space-y-5">
      {/* 5-Step Progress Indicator */}
      <div className="grid grid-cols-5 gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 p-2">
        {stepLabels.map((s) => {
          const isCurrent = step === s.num;
          const isCompleted = step > s.num;
          return (
            <div
              key={s.num}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors",
                isCurrent
                  ? "bg-[#A84D5F] text-white"
                  : isCompleted
                    ? "bg-[#FDF2F4] text-[#A84D5F]"
                    : "text-[#4B5563]"
              )}
            >
              <span className="font-mono font-bold">{s.num}.</span>
              <span className="hidden sm:inline truncate">{s.label}</span>
            </div>
          );
        })}
      </div>

      {/* STEP 1: Select Lounge Player */}
      {step === 1 && (
        <div className="space-y-4">
          {waitingEntries.length === 0 ? (
            <EmptyState
              title="No waiting players in Lounge"
              description="Check in an eligible player at Club Entry first so they appear in the Lounge waitlist."
              action={
                <Link href="/lounge" onClick={onClose}>
                  <Button variant="primary" size="sm">
                    Open Lounge
                  </Button>
                </Link>
              }
              className="py-8"
            />
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#4B5563]">
                Select Waiting Player from Lounge ({waitingEntries.length})
              </p>
              <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {waitingEntries.map((entry) => {
                  const isSelected = entry.id === selectedEntryId;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setSelectedEntryId(entry.id)}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer",
                        isSelected
                          ? "border-[#A84D5F] bg-[#FDF2F4]/80 ring-1 ring-[#A84D5F]/20"
                          : "border-[#F6D8DD] bg-[#FEF2F2] hover:border-[#F0B8C2]"
                      )}
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#111827]">
                          {entry.playerName}{" "}
                          <span className="font-mono text-xs text-[#4B5563]">
                            ({entry.playerId})
                          </span>
                        </p>
                        <p className="text-xs text-[#4B5563]">
                          {entry.preferredGame} · Entered {entry.entryDateDisplay}
                        </p>
                      </div>
                      <StatusBadge label="Waiting" variant="gold" />
                    </button>
                  );
                })}
              </div>

              {doubleSeatCheck.seated && (
                <div className="flex items-center gap-2 rounded-lg border border-[#F6D8DD] bg-[#FEF2F2] p-3 text-xs text-[#A84D5F]">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>
                    Player already seated at {doubleSeatCheck.tableName} (Seat{" "}
                    {doubleSeatCheck.seatNumber}).
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] pt-4">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!selectedEntry || doubleSeatCheck.seated}
              onClick={() => setStep(2)}
            >
              Next: Select Table
            </Button>
          </div>
        </div>
      )}

      {/* STEP 2: Select Available Table */}
      {step === 2 && (
        <div className="space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#4B5563]">
            Select Table with Available Seats
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {tables.map((t) => {
              const { occupiedCount, availableCount } =
                getTableOccupancyStats(t);
              const isSelected = t.id === selectedTableId;
              const disabled = availableCount === 0;

              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setSelectedTableId(t.id);
                    setSelectedSeatNumber(findFirstOpenSeat(t.id));
                  }}
                  className={cn(
                    "flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all",
                    disabled
                      ? "border-[#E5E7EB] bg-[#FDF2F4] opacity-60 cursor-not-allowed"
                      : isSelected
                        ? "border-[#A84D5F] bg-[#FDF2F4]/80 ring-1 ring-[#A84D5F]/20 cursor-pointer"
                        : "border-[#F6D8DD] bg-[#FEF2F2] hover:border-[#F0B8C2] cursor-pointer"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#111827]">
                        Table #{t.tableNumber} · {t.tableName}
                      </p>
                      <p className="text-[11px] text-[#4B5563]">
                        {t.gameType} ·{" "}
                        <span className="font-mono">{t.stakes}</span>
                      </p>
                    </div>
                    <StatusBadge
                      label={`${availableCount} open`}
                      variant={availableCount > 0 ? "success" : "danger"}
                      dot={false}
                    />
                  </div>
                  <p className="mt-2 font-mono text-[11px] text-[#4B5563]">
                    {occupiedCount} / {t.maxSeats} occupied
                  </p>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between border-t border-[#E5E7EB] pt-4">
            <Button variant="outline" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button
              variant="primary"
              disabled={!selectedTable}
              onClick={() => setStep(3)}
            >
              Next: Select Seat
            </Button>
          </div>
        </div>
      )}

      {/* STEP 3: Select Available Seat */}
      {step === 3 && selectedTable && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#4B5563]">
              Pick an Available Seat · Table #{selectedTable.tableNumber}
            </p>
            <span className="text-xs font-medium text-[#111827]">
              {selectedSeatNumber
                ? `Seat ${selectedSeatNumber} selected`
                : "Select a seat"}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {Array.from(
              { length: selectedTable.maxSeats },
              (_, idx) => idx + 1
            ).map((seatNum) => {
              const seat = selectedTable.seats[seatNum];
              const isAvailable = seat?.status === "AVAILABLE";
              const isSelected = selectedSeatNumber === seatNum && isAvailable;

              return (
                <button
                  key={seatNum}
                  type="button"
                  disabled={!isAvailable}
                  onClick={() => setSelectedSeatNumber(seatNum)}
                  className={cn(
                    "flex flex-col items-center justify-center rounded-xl border px-2 py-3 text-center transition-all",
                    !isAvailable
                      ? "border-[#E5E7EB] bg-[#FDF2F4] text-[#6B7280] cursor-not-allowed"
                      : isSelected
                        ? "border-[#C9687A] bg-[#F8FAFC] text-[#111827] ring-1 ring-[#C9687A] cursor-pointer"
                        : "border-[#F6D8DD] bg-[#FEF2F2] text-[#111827] hover:border-[#C9687A] hover:bg-[#FDF2F4]/60 cursor-pointer"
                  )}
                >
                  <div className="flex items-center gap-1 text-xs font-semibold">
                    {isSelected ? (
                      <Check className="h-3.5 w-3.5 text-[#A84D5F]" />
                    ) : !isAvailable ? (
                      <User className="h-3.5 w-3.5" />
                    ) : (
                      <Grid2x2 className="h-3.5 w-3.5 text-[#6B7280]" />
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

          <div className="flex items-center justify-between border-t border-[#E5E7EB] pt-4">
            <Button variant="outline" onClick={() => setStep(2)}>
              Back
            </Button>
            <Button
              variant="primary"
              disabled={!selectedSeatNumber}
              onClick={() => setStep(4)}
            >
              Next: Confirm Seating
            </Button>
          </div>
        </div>
      )}

      {/* STEP 4: Confirm Seating */}
      {step === 4 && selectedEntry && selectedTable && selectedSeatNumber && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 p-4 text-xs space-y-2.5">
            <p className="text-sm font-semibold text-[#111827]">
              Confirm Seating Assignment
            </p>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <p className="text-[#4B5563]">Player</p>
                <p className="font-semibold text-[#111827]">
                  {selectedEntry.playerName} ({selectedEntry.playerId})
                </p>
              </div>
              <div>
                <p className="text-[#4B5563]">Destination</p>
                <p className="font-semibold text-[#111827]">
                  Table #{selectedTable.tableNumber} · {selectedTable.tableName}
                </p>
              </div>
              <div>
                <p className="text-[#4B5563]">Seat Number</p>
                <p className="font-mono font-semibold text-[#A84D5F]">
                  Seat {selectedSeatNumber}
                </p>
              </div>
              <div>
                <p className="text-[#4B5563]">New Player Status</p>
                <StatusBadge label="Seated" variant="gold" />
              </div>
            </div>
          </div>

          <Input
            label="Seating Note (Optional)"
            value={seatingNote}
            onChange={(e) => setSeatingNote(e.target.value)}
            placeholder="e.g. Seated with $1,000 chip buy-in pending"
          />

          <div className="flex items-center justify-between border-t border-[#E5E7EB] pt-4">
            <Button
              variant="outline"
              onClick={() => setStep(3)}
              disabled={confirmingSeat}
            >
              Back
            </Button>
            <Button
              variant="gold"
              isLoading={confirmingSeat}
              leftIcon={<CheckCircle2 className="h-4 w-4" />}
              onClick={handleConfirmSeating}
            >
              Confirm Seating & Proceed to Chips
            </Button>
          </div>
        </div>
      )}

      {/* STEP 5: Create Chip Request */}
      {step === 5 && seatedInfo && (
        <form
          onSubmit={handleSubmit(handleCreateChipRequest)}
          className="space-y-4"
          noValidate
        >
          <div className="flex items-center gap-3 rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] p-3.5 text-xs text-[#A84D5F]">
            <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-[#C9687A]" />
            <div>
              <p className="font-semibold">
                {seatedInfo.playerName} is now Seated at Table #
                {seatedInfo.tableNumber}, Seat {seatedInfo.seatNumber}
              </p>
              <p>
                Create an initial chip request for the runner & cage, or skip if
                chips are already in hand.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Denomination"
              required
              error={errors.denomination?.message}
              options={CHIP_DENOMINATIONS.map((d) => {
                const s = inventory.find((i) => i.denomination === d);
                return {
                  value: String(d),
                  label: `${formatINR(d)} (${s?.availableQty ?? 0} avail.)`,
                };
              })}
              {...register("denomination", {
                onChange: (e) =>
                  setChipDenom(Number(e.target.value) as ChipDenomination),
              })}
            />

            <Input
              label="Quantity"
              type="number"
              min={1}
              required
              error={errors.quantity?.message}
              {...register("quantity", {
                onChange: (e) => setChipQty(Number(e.target.value) || 0),
              })}
            />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 px-4 py-2.5 text-xs">
            <span className="text-[#4B5563]">Total Request Value</span>
            <span className="font-mono text-base font-bold text-[#A84D5F] tabular-nums">
              {formatINR(chipDenom * (Number.isFinite(chipQty) ? chipQty : 0))}
            </span>
          </div>

          <Input
            label="Runner / Cashier Note (Optional)"
            placeholder="e.g. Player paying via UPI at cage"
            {...register("notes")}
          />

          <div className="flex items-center justify-between border-t border-[#E5E7EB] pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Skip Chip Request
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isSubmitting}
              leftIcon={<Coins className="h-4 w-4 text-[#F0B8C2]" />}
            >
              Create Chip Request & Finish
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

export function FloorSeatingWizardModal({
  open,
  onClose,
  defaultTableId,
  defaultSeatNumber,
}: FloorSeatingWizardModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Receptionist Seating Workflow"
      description="Seat a waiting lounge player onto an open table seat and issue a chip request."
      size="lg"
    >
      {open && (
        <FloorSeatingWizardBody
          key={`${defaultTableId ?? "any"}-${defaultSeatNumber ?? "any"}`}
          onClose={onClose}
          defaultTableId={defaultTableId}
          defaultSeatNumber={defaultSeatNumber}
        />
      )}
    </Modal>
  );
}

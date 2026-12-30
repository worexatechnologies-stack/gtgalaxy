"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Coins } from "lucide-react";
import { toast } from "sonner";
import { Button, Input, Modal, Select } from "@/components/ui";
import {
  useAuthStore,
  useChipsCashierStore,
  useClubOperationsStore,
  usePlayersStore,
} from "@/store";
import type { ChipDenomination } from "@/types";
import { formatINR } from "@/utils";
import { CHIP_DENOMINATIONS } from "./constants";

const requestSchema = z.object({
  playerId: z.string().min(1, "Select a player"),
  tableId: z.string().min(1, "Select a table"),
  seatNumber: z.coerce.number().min(1, "Select a seat"),
  denomination: z.coerce.number().refine(
    (v) => [50, 100, 500, 1000, 5000, 25000].includes(v),
    "Choose a valid chip denomination"
  ),
  quantity: z.coerce
    .number()
    .int("Quantity must be a whole number")
    .min(1, "Minimum quantity is 1")
    .max(5000, "Maximum single request quantity is 5,000"),
  notes: z.string().optional(),
});

type RequestFormValues = z.infer<typeof requestSchema>;

export interface ChipRequestFormModalProps {
  open: boolean;
  onClose: () => void;
  defaultTableId?: string;
  defaultSeatNumber?: number;
  defaultPlayerId?: string;
}

function ChipRequestFormBody({
  onClose,
  defaultTableId,
  defaultSeatNumber,
  defaultPlayerId,
}: Omit<ChipRequestFormModalProps, "open">) {
  const user = useAuthStore((s) => s.user);
  const tables = useClubOperationsStore((s) => s.tables);
  const players = usePlayersStore((s) => s.players);
  const inventory = useChipsCashierStore((s) => s.inventory);
  const createChipRequest = useChipsCashierStore((s) => s.createChipRequest);

  // Collect seated players from tables + eligible club players
  const playerOptions = React.useMemo(() => {
    const map = new Map<
      string,
      {
        playerId: string;
        playerName: string;
        playerMobile?: string;
        tableId?: string;
        seatNumber?: number;
        label: string;
      }
    >();

    for (const t of tables) {
      for (const s of Object.values(t?.seats ?? {})) {
        if (
          s.playerId &&
          s.playerName &&
          (s.status === "OCCUPIED" || s.status === "SETTLEMENT_PENDING")
        ) {
          map.set(s.playerId, {
            playerId: s.playerId,
            playerName: s.playerName,
            playerMobile: s.playerMobile,
            tableId: t.id,
            seatNumber: s.seatNumber,
            label: `${s.playerName} (${s.playerId}) — Table #${t.tableNumber}, Seat ${s.seatNumber}`,
          });
        }
      }
    }

    for (const p of players) {
      if (!map.has(p.playerId) && p.kycStatus === "VERIFIED") {
        map.set(p.playerId, {
          playerId: p.playerId,
          playerName: p.fullName,
          playerMobile: p.mobileNumber,
          label: `${p.fullName} (${p.playerId}) — Verified`,
        });
      }
    }

    return Array.from(map.values());
  }, [tables, players]);

  const initialPlayer =
    playerOptions.find((p) => p.playerId === defaultPlayerId) ??
    playerOptions[0];

  const [selectedTableId, setSelectedTableId] = React.useState<string>(
    defaultTableId ?? initialPlayer?.tableId ?? tables[0]?.id ?? ""
  );
  const [selectedDenom, setSelectedDenom] = React.useState<ChipDenomination>(1000);
  const [quantityValue, setQuantityValue] = React.useState<number>(10);

  const selectedTable =
    tables.find((t) => t.id === selectedTableId) ?? tables[0];

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(requestSchema),
    defaultValues: {
      playerId: initialPlayer?.playerId ?? "",
      tableId: defaultTableId ?? initialPlayer?.tableId ?? tables[0]?.id ?? "",
      seatNumber: defaultSeatNumber ?? initialPlayer?.seatNumber ?? 1,
      denomination: 1000,
      quantity: 10,
      notes: "",
    },
  });

  const stockForDenom = inventory.find((i) => i.denomination === selectedDenom);
  const totalValue = selectedDenom * (Number.isFinite(quantityValue) ? quantityValue : 0);

  const onSubmit = async (values: RequestFormValues) => {
    const table = tables.find((t) => t.id === values.tableId);
    const playerOpt = playerOptions.find((p) => p.playerId === values.playerId);

    if (!table || !playerOpt) {
      toast.error("Please select a valid player and table.");
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 250));

    const res = createChipRequest({
      playerId: playerOpt.playerId,
      playerName: playerOpt.playerName,
      playerMobile: playerOpt.playerMobile,
      tableId: table.id,
      tableNumber: table.tableNumber,
      tableName: table.tableName,
      seatNumber: values.seatNumber,
      denomination: values.denomination as ChipDenomination,
      quantity: values.quantity,
      requestedBy: user?.name ?? "Receptionist",
      requestedByRole: user?.roleLabel ?? "Receptionist",
      notes: values.notes,
    });

    if (!res.success || !res.transaction) {
      toast.error(res.error ?? "Failed to submit chip request.");
      return;
    }

    toast.success(
      `Chip request ${res.transaction.id} (${formatINR(res.transaction.totalValue)}) sent to Cashier.`
    );
    onClose();
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <Select
        label="Player"
        required
        error={errors.playerId?.message}
        options={playerOptions.map((p) => ({
          value: p.playerId,
          label: p.label,
        }))}
        {...register("playerId", {
          onChange: (e) => {
            const found = playerOptions.find(
              (p) => p.playerId === e.target.value
            );
            if (found?.tableId) {
              setSelectedTableId(found.tableId);
              setValue("tableId", found.tableId);
            }
            if (found?.seatNumber) {
              setValue("seatNumber", found.seatNumber);
            }
          },
        })}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select
          label="Table"
          required
          error={errors.tableId?.message}
          options={tables.map((t) => ({
            value: t.id,
            label: `Table #${t.tableNumber} · ${t.tableName}`,
          }))}
          {...register("tableId", {
            onChange: (e) => {
              setSelectedTableId(e.target.value);
              setValue("seatNumber", 1);
            },
          })}
        />

        <Select
          label="Seat"
          required
          error={errors.seatNumber?.message}
          options={Array.from(
            { length: selectedTable?.maxSeats ?? 9 },
            (_, idx) => {
              const sNum = idx + 1;
              const occ = selectedTable?.seats[sNum];
              return {
                value: String(sNum),
                label: occ?.playerName
                  ? `Seat ${sNum} (${occ.playerName})`
                  : `Seat ${sNum}`,
              };
            }
          )}
          {...register("seatNumber")}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select
          label="Denomination"
          required
          error={errors.denomination?.message}
          options={CHIP_DENOMINATIONS.map((d) => {
            const stock = inventory.find((i) => i.denomination === d);
            return {
              value: String(d),
              label: `${formatINR(d)} (${stock?.availableQty ?? 0} available)`,
            };
          })}
          {...register("denomination", {
            onChange: (e) =>
              setSelectedDenom(Number(e.target.value) as ChipDenomination),
          })}
        />

        <Input
          label="Quantity"
          type="number"
          min={1}
          required
          helperText={`Max available: ${stockForDenom?.availableQty ?? 0} chips`}
          error={errors.quantity?.message}
          {...register("quantity", {
            onChange: (e) => setQuantityValue(Number(e.target.value) || 0),
          })}
        />
      </div>

      {/* Live Total Value Summary Box */}
      <div className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 px-4 py-3">
        <div className="flex items-center gap-2.5 text-xs text-[#111827]">
          <Coins className="h-4.5 w-4.5 text-[#A84D5F]" />
          <span>Calculated Total Chip Value</span>
        </div>
        <span className="font-mono text-lg font-bold text-[#A84D5F] tabular-nums">
          {formatINR(totalValue)}
        </span>
      </div>

      <Input
        label="Receptionist Notes (Optional)"
        placeholder="e.g. Player requesting plaques at Seat 3"
        {...register("notes")}
      />

      <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E7EB] pt-4">
        <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" variant="gold" isLoading={isSubmitting}>
          Submit Chip Request to Cashier
        </Button>
      </div>
    </form>
  );
}

export function ChipRequestFormModal({
  open,
  onClose,
  ...rest
}: ChipRequestFormModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Receptionist Chip Request"
      description="Request chips by denomination and dispatch to Cashier for payment verification."
      size="md"
    >
      {open && (
        <ChipRequestFormBody
          key={`${rest.defaultTableId ?? "any"}-${rest.defaultPlayerId ?? "any"}`}
          onClose={onClose}
          {...rest}
        />
      )}
    </Modal>
  );
}

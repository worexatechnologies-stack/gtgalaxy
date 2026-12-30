"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Coins } from "lucide-react";
import { toast } from "sonner";
import { Button, Input, Modal, Select } from "@/components/ui";
import { CHIP_DENOMINATIONS } from "@/features/chips/constants";
import { useAuthStore, useChipsCashierStore } from "@/store";
import type { ChipDenomination } from "@/types";
import { formatINR } from "@/utils";

const chipRequestSchema = z.object({
  denomination: z.coerce.number().refine(
    (v) => [50, 100, 500, 1000, 5000, 25000].includes(v),
    "Choose a valid denomination"
  ),
  quantity: z.coerce
    .number()
    .int("Whole number required")
    .min(1, "Minimum quantity is 1")
    .max(5000, "Maximum quantity is 5,000"),
  notes: z.string().optional(),
});

type ChipRequestFormValues = z.infer<typeof chipRequestSchema>;

export interface ChipRequestModalProps {
  open: boolean;
  onClose: () => void;
  tableId: string;
  tableNumber: string;
  tableName: string;
  seatNumber: number;
  playerId: string;
  playerName: string;
  playerMobile?: string;
}

function ChipRequestBody({
  onClose,
  tableId,
  tableNumber,
  tableName,
  seatNumber,
  playerId,
  playerName,
  playerMobile,
}: Omit<ChipRequestModalProps, "open">) {
  const user = useAuthStore((s) => s.user);
  const inventory = useChipsCashierStore((s) => s.inventory);
  const createChipRequest = useChipsCashierStore((s) => s.createChipRequest);

  const [denom, setDenom] = React.useState<ChipDenomination>(1000);
  const [qty, setQty] = React.useState<number>(10);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(chipRequestSchema),
    defaultValues: {
      denomination: 1000,
      quantity: 10,
      notes: "",
    },
  });

  const stock = inventory.find((i) => i.denomination === denom);
  const totalValue = denom * (Number.isFinite(qty) ? qty : 0);

  const onSubmit = async (values: ChipRequestFormValues) => {
    await new Promise((resolve) => setTimeout(resolve, 250));

    const res = createChipRequest({
      playerId,
      playerName,
      playerMobile,
      tableId,
      tableNumber,
      tableName,
      seatNumber,
      denomination: values.denomination as ChipDenomination,
      quantity: values.quantity,
      requestedBy: user?.name ?? "Receptionist",
      requestedByRole: user?.roleLabel ?? "Receptionist",
      notes: values.notes,
    });

    if (!res.success || !res.transaction) {
      toast.error(res.error ?? "Could not submit chip request.");
      return;
    }

    toast.success(
      `Chip request ${res.transaction.id} (${formatINR(res.transaction.totalValue)}) sent to Cashier.`
    );
    onClose();
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div className="flex items-center gap-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 p-3.5 text-xs">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#A84D5F] text-[#F0B8C2]">
          <Coins className="h-4.5 w-4.5" />
        </div>
        <div>
          <p className="font-semibold text-[#111827]">
            {playerName} ({playerId})
          </p>
          <p className="text-[#4B5563]">
            Table #{tableNumber} · {tableName} · Seat {seatNumber}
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
              label: `${formatINR(d)} (${s?.availableQty ?? 0} available)`,
            };
          })}
          {...register("denomination", {
            onChange: (e) =>
              setDenom(Number(e.target.value) as ChipDenomination),
          })}
        />

        <Input
          label="Quantity"
          type="number"
          min={1}
          required
          helperText={`Available: ${stock?.availableQty ?? 0} chips`}
          error={errors.quantity?.message}
          {...register("quantity", {
            onChange: (e) => setQty(Number(e.target.value) || 0),
          })}
        />
      </div>

      <div className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 text-xs">
        <span className="text-[#4B5563]">Total Request Value</span>
        <span className="font-mono text-base font-bold text-[#A84D5F] tabular-nums">
          {formatINR(totalValue)}
        </span>
      </div>

      <Input
        label="Notes (Optional)"
        placeholder="e.g. Player requesting plaques at Seat 3"
        {...register("notes")}
      />

      <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E7EB] pt-4">
        <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" variant="gold" isLoading={isSubmitting}>
          Send Request to Cashier
        </Button>
      </div>
    </form>
  );
}

export function ChipRequestModal({
  open,
  onClose,
  ...rest
}: ChipRequestModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Table Chip Request"
      description="Submit denomination-wise chip request to Cashier for payment verification."
      size="md"
    >
      {open && (
        <ChipRequestBody
          key={`${rest.tableId}-${rest.seatNumber}-${rest.playerId}`}
          onClose={onClose}
          {...rest}
        />
      )}
    </Modal>
  );
}

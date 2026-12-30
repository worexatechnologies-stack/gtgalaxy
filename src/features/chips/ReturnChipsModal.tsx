"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button, Input, Modal, Select } from "@/components/ui";
import { useChipsCashierStore } from "@/store";
import type { ChipDenomination } from "@/types";
import { formatINR } from "@/utils";
import { CHIP_DENOMINATIONS } from "./constants";

const returnSchema = z.object({
  denomination: z.coerce.number().refine(
    (v) => [50, 100, 500, 1000, 5000, 25000].includes(v),
    "Invalid denomination"
  ),
  quantity: z.coerce.number().int().min(1, "Enter at least 1 chip"),
});

type ReturnValues = z.infer<typeof returnSchema>;

export function ReturnChipsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const recordReturnedChips = useChipsCashierStore(
    (s) => s.recordReturnedChips
  );

  const [denom, setDenom] = React.useState<ChipDenomination>(1000);
  const [qty, setQty] = React.useState<number>(5);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(returnSchema),
    defaultValues: {
      denomination: 1000,
      quantity: 5,
    },
  });

  const onSubmit = async (values: ReturnValues) => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    const res = recordReturnedChips({
      denomination: values.denomination as ChipDenomination,
      quantity: values.quantity,
    });

    if (!res.success) {
      toast.error(res.error ?? "Failed to log chip return.");
      return;
    }

    toast.success(
      `Returned ${values.quantity} × ${formatINR(values.denomination)} (${formatINR(values.denomination * values.quantity)}) to vault.`
    );
    reset({ denomination: 1000, quantity: 5 });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Return Chips to Vault"
      description="Record chips returned from tables or cash-outs back into vault inventory."
      size="sm"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Select
          label="Denomination"
          required
          error={errors.denomination?.message}
          options={CHIP_DENOMINATIONS.map((d) => ({
            value: String(d),
            label: formatINR(d),
          }))}
          {...register("denomination", {
            onChange: (e) => setDenom(Number(e.target.value) as ChipDenomination),
          })}
        />

        <Input
          label="Returned Quantity"
          type="number"
          min={1}
          required
          error={errors.quantity?.message}
          {...register("quantity", {
            onChange: (e) => setQty(Number(e.target.value) || 0),
          })}
        />

        <div className="flex items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5 text-xs">
          <span className="text-[#4B5563]">Returned Value</span>
          <span className="font-mono font-semibold text-[#111827]">
            {formatINR(denom * qty)}
          </span>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] pt-3">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            isLoading={isSubmitting}
            leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
          >
            Record Return
          </Button>
        </div>
      </form>
    </Modal>
  );
}

"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ShieldAlert } from "lucide-react";
import { Button, Input, Modal, Select } from "@/components/ui";
import { kycRejectionSchema, type KycRejectionValues } from "./schemas";

export interface KycRejectModalProps {
  open: boolean;
  onClose: () => void;
  playerName: string;
  playerId: string;
  onConfirmReject: (reason: string) => void | Promise<void>;
}

const PRESET_REASONS = [
  {
    value: "Blurry or unreadable document image",
    label: "Blurry or unreadable document image",
  },
  {
    value: "Cropped or obscured document number",
    label: "Cropped or obscured document number",
  },
  {
    value: "Expired identity document",
    label: "Expired identity document",
  },
  {
    value: "Player name or DOB mismatch",
    label: "Player name or DOB mismatch",
  },
  {
    value: "Unsupported document type",
    label: "Unsupported document type",
  },
];

export function KycRejectModal({
  open,
  onClose,
  playerName,
  playerId,
  onConfirmReject,
}: KycRejectModalProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<KycRejectionValues>({
    resolver: zodResolver(kycRejectionSchema),
    defaultValues: {
      presetReason: PRESET_REASONS[0].value,
      details: "",
    },
  });

  React.useEffect(() => {
    if (open) {
      reset({
        presetReason: PRESET_REASONS[0].value,
        details: "",
      });
    }
  }, [open, reset]);

  const onSubmit = async (values: KycRejectionValues) => {
    const combined = `${values.presetReason}: ${values.details.trim()}`;
    await onConfirmReject(combined);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Reject KYC Verification"
      description={`Provide a compliance rejection reason for ${playerName} (${playerId}).`}
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="kyc-reject-form"
            variant="danger"
            isLoading={isSubmitting}
          >
            Confirm Rejection
          </Button>
        </>
      }
    >
      <form
        id="kyc-reject-form"
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-4"
        noValidate
      >
        <div className="flex items-start gap-3 rounded-lg border border-[#E8C6BE] bg-[#FDF2F3]/80 p-3 text-xs text-[#92505B]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Rejecting this verification will record the reason in the player&apos;s
            audit timeline and require a new document upload before table seating.
          </p>
        </div>

        <Select
          label="Primary Rejection Category"
          required
          error={errors.presetReason?.message}
          options={PRESET_REASONS}
          {...register("presetReason")}
        />

        <Input
          label="Detailed Reviewer Note"
          required
          placeholder="e.g. Left corner of driver's license number is cut off; please re-scan."
          error={errors.details?.message}
          {...register("details")}
        />
      </form>
    </Modal>
  );
}

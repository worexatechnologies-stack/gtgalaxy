"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button, Input, Modal, Select, StatusBadge } from "@/components/ui";
import { useAuthStore, usePlayersStore } from "@/store";
import type { Player } from "@/types";
import { DOCUMENT_TYPE_OPTIONS } from "./constants";
import {
  DocumentUploadField,
  type UploadedDocumentValue,
} from "./DocumentUploadField";
import { playerFormSchema, type PlayerFormValues } from "./schemas";

export interface PlayerFormModalProps {
  open: boolean;
  onClose: () => void;
  editingPlayer?: Player | null;
  onSuccess?: (player: Player) => void;
}

function PlayerFormBody({
  editingPlayer,
  onClose,
  onSuccess,
}: {
  editingPlayer: Player | null;
  onClose: () => void;
  onSuccess?: (player: Player) => void;
}) {
  const user = useAuthStore((s) => s.user);
  const addPlayer = usePlayersStore((s) => s.addPlayer);
  const updatePlayer = usePlayersStore((s) => s.updatePlayer);

  const isEditing = Boolean(editingPlayer);

  const [docFile, setDocFile] = React.useState<UploadedDocumentValue | null>(
    () =>
      editingPlayer
        ? {
            fileName: editingPlayer.document.fileName,
            fileSize: editingPlayer.document.fileSize,
            fileType: editingPlayer.document.fileType,
            previewDataUrl: editingPlayer.document.previewDataUrl,
          }
        : null
  );
  const [docError, setDocError] = React.useState<string | undefined>(undefined);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<PlayerFormValues>({
    resolver: zodResolver(playerFormSchema),
    defaultValues: editingPlayer
      ? {
          fullName: editingPlayer.fullName,
          mobileNumber: editingPlayer.mobileNumber,
          email: editingPlayer.email,
          dateOfBirth: editingPlayer.dateOfBirth,
          address: editingPlayer.address,
          documentType: editingPlayer.document.documentType,
          documentNumber: editingPlayer.document.documentNumber,
          playerStatus: editingPlayer.playerStatus,
          notes: editingPlayer.notes ?? "",
        }
      : {
          fullName: "",
          mobileNumber: "",
          email: "",
          dateOfBirth: "",
          address: "",
          documentType: "PASSPORT",
          documentNumber: "",
          playerStatus: "ACTIVE",
          notes: "",
        },
  });

  const onSubmit = async (values: PlayerFormValues) => {
    if (!docFile) {
      setDocError("Please attach an identity document scan or demo file.");
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 300));

    const reviewer = {
      name: user?.name ?? "Club Staff",
      role: user?.roleLabel ?? "Staff",
    };

    if (editingPlayer) {
      const updated = updatePlayer(
        editingPlayer.playerId,
        {
          fullName: values.fullName,
          mobileNumber: values.mobileNumber,
          email: values.email,
          dateOfBirth: values.dateOfBirth,
          address: values.address,
          documentType: values.documentType,
          documentNumber: values.documentNumber,
          fileName: docFile.fileName,
          fileSize: docFile.fileSize,
          fileType: docFile.fileType,
          previewDataUrl: docFile.previewDataUrl,
          playerStatus: values.playerStatus ?? editingPlayer.playerStatus,
          notes: values.notes,
        },
        reviewer
      );
      if (updated) {
        toast.success(`Updated player ${updated.fullName} (${updated.playerId})`);
        onSuccess?.(updated);
      }
      onClose();
      return;
    }

    const created = addPlayer(
      {
        fullName: values.fullName,
        mobileNumber: values.mobileNumber,
        email: values.email,
        dateOfBirth: values.dateOfBirth,
        address: values.address,
        documentType: values.documentType,
        documentNumber: values.documentNumber,
        fileName: docFile.fileName,
        fileSize: docFile.fileSize,
        fileType: docFile.fileType,
        previewDataUrl: docFile.previewDataUrl,
        notes: values.notes,
      },
      reviewer
    );

    toast.success(`Registered ${created.fullName} with ID ${created.playerId}`);
    onSuccess?.(created);
    onClose();
  };

  return (
    <form
      id="player-registration-form"
      onSubmit={handleSubmit(onSubmit)}
      className="space-y-4"
      noValidate
    >
      {isEditing && editingPlayer && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC]/70 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[#4B5563]">Player ID:</span>
            <span className="font-mono font-semibold text-[#111827]">
              {editingPlayer.playerId}
            </span>
          </div>
          <StatusBadge
            label={`Registered ${editingPlayer.registrationDate}`}
            variant="neutral"
            dot={false}
          />
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Full Name"
          required
          placeholder="e.g. Jordan Blake"
          error={errors.fullName?.message}
          {...register("fullName")}
        />

        <Input
          label="Mobile Number"
          required
          placeholder="e.g. +1 (702) 555-0188"
          error={errors.mobileNumber?.message}
          {...register("mobileNumber")}
        />

        <Input
          label="Email"
          type="email"
          required
          placeholder="e.g. jordan.blake@domain.com"
          error={errors.email?.message}
          {...register("email")}
        />

        <Input
          label="Date of Birth"
          type="date"
          required
          error={errors.dateOfBirth?.message}
          {...register("dateOfBirth")}
        />
      </div>

      <Input
        label="Address"
        required
        placeholder="Street address, suite/apt, city, state, postal code"
        error={errors.address?.message}
        {...register("address")}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select
          label="Identity Document Type"
          required
          error={errors.documentType?.message}
          options={DOCUMENT_TYPE_OPTIONS}
          {...register("documentType")}
        />

        <Input
          label="Document Number"
          required
          placeholder="e.g. US-88120934"
          error={errors.documentNumber?.message}
          {...register("documentNumber")}
        />
      </div>

      {isEditing && (
        <Select
          label="Player Status"
          error={errors.playerStatus?.message}
          options={[
            { value: "ACTIVE", label: "Active" },
            { value: "INSIDE_CLUB", label: "Inside Club" },
            { value: "SEATED", label: "Seated" },
            { value: "VIP", label: "VIP" },
            { value: "INACTIVE", label: "Inactive" },
            { value: "SUSPENDED", label: "Suspended" },
          ]}
          {...register("playerStatus")}
        />
      )}

      <DocumentUploadField
        value={docFile}
        onChange={(val) => {
          setDocFile(val);
          if (val) setDocError(undefined);
        }}
        error={docError}
      />

      <Input
        label="Floor Notes (Optional)"
        placeholder="Preferences, seating notes, or desk observations..."
        {...register("notes")}
      />

      <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E7EB] pt-4">
        <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isLoading={isSubmitting}>
          {isEditing ? "Save Changes" : "Register Player"}
        </Button>
      </div>
    </form>
  );
}

export function PlayerFormModal({
  open,
  onClose,
  editingPlayer = null,
  onSuccess,
}: PlayerFormModalProps) {
  const isEditing = Boolean(editingPlayer);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? "Edit Player Record" : "Register New Player"}
      description={
        isEditing
          ? `Updating profile and identity details for ${editingPlayer?.playerId}`
          : "A unique Player ID (PK-XXXX) will be generated automatically and queued for KYC."
      }
      size="lg"
    >
      {open && (
        <PlayerFormBody
          key={editingPlayer?.playerId ?? "new"}
          editingPlayer={editingPlayer}
          onClose={onClose}
          onSuccess={onSuccess}
        />
      )}
    </Modal>
  );
}

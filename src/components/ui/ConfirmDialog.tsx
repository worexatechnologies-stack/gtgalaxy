"use client";

import * as React from "react";
import { AlertTriangle, Info, ShieldAlert } from "lucide-react";
import { Modal } from "./Modal";
import { Button, type ButtonVariant } from "./Button";
import { cn } from "@/utils";

export type ConfirmDialogTone = "danger" | "warning" | "navy" | "gold";

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmDialogTone;
  isLoading?: boolean;
}

const toneConfig: Record<
  ConfirmDialogTone,
  {
    iconBg: string;
    iconColor: string;
    buttonVariant: ButtonVariant;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  danger: {
    iconBg: "bg-[#FEF2F2] border-[#F6D8DD]",
    iconColor: "text-[#A94452]",
    buttonVariant: "danger",
    Icon: ShieldAlert,
  },
  warning: {
    iconBg: "bg-[#FDF2F4] border-[#F0B8C2]",
    iconColor: "text-[#A84D5F]",
    buttonVariant: "primary",
    Icon: AlertTriangle,
  },
  navy: {
    iconBg: "bg-[#FDF2F4] border-[#E5E7EB]",
    iconColor: "text-[#A84D5F]",
    buttonVariant: "primary",
    Icon: Info,
  },
  gold: {
    iconBg: "bg-[#F8FAFC] border-[#F0B8C2]",
    iconColor: "text-[#C9687A]",
    buttonVariant: "gold",
    Icon: Info,
  },
};

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  isLoading = false,
}: ConfirmDialogProps) {
  const { iconBg, iconColor, buttonVariant, Icon } = toneConfig[tone];

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      closeOnBackdropClick={!isLoading}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={isLoading}>
            {cancelLabel}
          </Button>
          <Button
            variant={buttonVariant}
            onClick={onConfirm}
            isLoading={isLoading}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-4">
        <div
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border",
            iconBg
          )}
        >
          <Icon className={cn("h-5 w-5", iconColor)} />
        </div>
        <div className="space-y-1.5 pt-0.5">
          <h3 className="text-base font-semibold text-[#111827]">{title}</h3>
          <p className="text-sm leading-relaxed text-[#4B5563]">
            {description}
          </p>
        </div>
      </div>
    </Modal>
  );
}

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
    iconBg: "bg-[#FDF2F3] border-[#E8C6BE]",
    iconColor: "text-[#A94452]",
    buttonVariant: "danger",
    Icon: ShieldAlert,
  },
  warning: {
    iconBg: "bg-[#F5EBDD] border-[#D9A0A8]",
    iconColor: "text-[#92505B]",
    buttonVariant: "primary",
    Icon: AlertTriangle,
  },
  navy: {
    iconBg: "bg-[#F5EBDD] border-[#E8D5CF]",
    iconColor: "text-[#92505B]",
    buttonVariant: "primary",
    Icon: Info,
  },
  gold: {
    iconBg: "bg-[#FFF8F0] border-[#D9A0A8]",
    iconColor: "text-[#B76E79]",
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
          <h3 className="text-base font-semibold text-[#49363A]">{title}</h3>
          <p className="text-sm leading-relaxed text-[#806C6D]">
            {description}
          </p>
        </div>
      </div>
    </Modal>
  );
}

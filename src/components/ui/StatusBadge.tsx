import * as React from "react";
import type { StatusVariant } from "@/types";
import { cn } from "@/utils";

export interface StatusBadgeProps {
  label: string;
  variant?: StatusVariant;
  size?: "sm" | "md";
  dot?: boolean;
  className?: string;
}

const variantClasses: Record<StatusVariant, string> = {
  success: "bg-[#F5EBDD] text-[#92505B] border-[#D9A0A8]",
  warning: "bg-[#E8C6BE]/45 text-[#49363A] border-[#D9A0A8]",
  danger: "bg-[#FDF2F3] text-[#92505B] border-[#D9A0A8]",
  info: "bg-[#FFF8F0] text-[#806C6D] border-[#E8C6BE]",
  neutral: "bg-[#F5EBDD] text-[#806C6D] border-[#E8D5CF]",
  gold: "bg-[#E8C6BE]/45 text-[#92505B] border-[#D9A0A8]",
};

const dotClasses: Record<StatusVariant, string> = {
  success: "bg-[#B76E79]",
  warning: "bg-[#92505B]",
  danger: "bg-[#A94452]",
  info: "bg-[#B76E79]",
  neutral: "bg-[#A18B8C]",
  gold: "bg-[#B76E79]",
};

export function StatusBadge({
  label,
  variant = "neutral",
  size = "sm",
  dot = true,
  className,
}: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap",
        size === "sm" ? "px-2.5 py-0.5 text-xs" : "px-3 py-1 text-xs",
        variantClasses[variant],
        className
      )}
    >
      {dot && (
        <span
          className={cn("h-1.5 w-1.5 rounded-full shrink-0", dotClasses[variant])}
          aria-hidden="true"
        />
      )}
      <span>{label}</span>
    </span>
  );
}

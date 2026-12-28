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
  success: "bg-emerald-50 text-emerald-800 border-emerald-200",
  warning: "bg-amber-50 text-amber-800 border-amber-200",
  danger: "bg-red-50 text-red-700 border-red-200",
  info: "bg-slate-50 text-slate-700 border-slate-200",
  neutral: "bg-gray-50 text-gray-600 border-gray-200",
  gold: "bg-amber-50 text-amber-900 border-amber-300",
};

const dotClasses: Record<StatusVariant, string> = {
  success: "bg-emerald-600",
  warning: "bg-amber-500",
  danger: "bg-red-600",
  info: "bg-slate-500",
  neutral: "bg-gray-400",
  gold: "bg-amber-600",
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

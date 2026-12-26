import * as React from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/utils";
import { Skeleton } from "./LoadingState";

export type SummaryTrendDirection = "up" | "down" | "neutral";

export interface SummaryCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: React.ReactNode;
  accent?: "navy" | "gold";
  trend?: {
    value: string;
    direction: SummaryTrendDirection;
  };
  loading?: boolean;
  className?: string;
}

export function SummaryCard({
  title,
  value,
  subtitle,
  icon,
  accent = "navy",
  trend,
  loading = false,
  className,
}: SummaryCardProps) {
  if (loading) {
    return (
      <div
        className={cn(
          "rounded-xl border border-[#E8D5CF] bg-[#FFFCF8] p-5 shadow-[0_6px_24px_-6px_rgba(146,80,91,0.10)] space-y-3",
          className
        )}
      >
        <div className="flex items-center justify-between">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-9 w-9 rounded-lg" />
        </div>
        <Skeleton className="h-7 w-28" />
        <Skeleton className="h-3.5 w-36" />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "rounded-xl border border-[#E8D5CF] bg-[#FFFCF8] p-5 shadow-[0_6px_24px_-6px_rgba(146,80,91,0.10)] transition-shadow duration-150 hover:shadow-[0_10px_28px_-8px_rgba(146,80,91,0.16)]",
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wider text-[#806C6D]">
          {title}
        </p>
        {icon && (
          <div
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border",
              accent === "gold"
                ? "border-[#E8C6BE] bg-[#F5EBDD] text-[#92505B]"
                : "border-[#E8D5CF] bg-[#FFF8F0] text-[#B76E79]"
            )}
          >
            {icon}
          </div>
        )}
      </div>

      <div className="mt-2.5 flex items-baseline justify-between gap-2">
        <p className="text-2xl font-semibold tracking-tight text-[#49363A] tabular-nums">
          {value}
        </p>

        {trend && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
              trend.direction === "up" && "bg-[#F5EBDD] text-[#92505B]",
              trend.direction === "down" && "bg-[#FDF2F3] text-[#92505B]",
              trend.direction === "neutral" && "bg-[#F5EBDD] text-[#806C6D]"
            )}
          >
            {trend.direction === "up" && (
              <ArrowUpRight className="h-3.5 w-3.5" />
            )}
            {trend.direction === "down" && (
              <ArrowDownRight className="h-3.5 w-3.5" />
            )}
            {trend.direction === "neutral" && <Minus className="h-3.5 w-3.5" />}
            {trend.value}
          </span>
        )}
      </div>

      {subtitle && (
        <p className="mt-1.5 text-xs text-[#806C6D] truncate">{subtitle}</p>
      )}
    </div>
  );
}

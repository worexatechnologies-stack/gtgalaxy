import * as React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/utils";

export function Spinner({
  className,
  size = "md",
}: {
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const sizes = {
    sm: "h-4 w-4",
    md: "h-5 w-5",
    lg: "h-7 w-7",
  };

  return (
    <Loader2
      className={cn("animate-spin text-[#B76E79]", sizes[size], className)}
      aria-label="Loading"
    />
  );
}

export function Skeleton({
  className,
}: {
  className?: string;
}) {
  return (
    <div
      className={cn("animate-pulse rounded-md bg-[#E8D5CF]/65", className)}
      aria-hidden="true"
    />
  );
}

export function TableSkeleton({
  rows = 5,
  columns = 5,
}: {
  rows?: number;
  columns?: number;
}) {
  return (
    <div className="w-full overflow-hidden rounded-xl border border-[#E8D5CF] bg-[#FFFCF8]">
      <div className="border-b border-[#E8D5CF] bg-[#F5EBDD]/60 px-4 py-3 flex gap-4">
        {Array.from({ length: columns }).map((_, idx) => (
          <Skeleton key={idx} className="h-3.5 flex-1 max-w-[140px]" />
        ))}
      </div>
      <div className="divide-y divide-[#E8D5CF]/60">
        {Array.from({ length: rows }).map((_, rowIdx) => (
          <div key={rowIdx} className="flex items-center gap-4 px-4 py-3.5">
            {Array.from({ length: columns }).map((_, colIdx) => (
              <Skeleton
                key={colIdx}
                className={cn(
                  "h-4 flex-1",
                  colIdx === 0 ? "max-w-[160px]" : "max-w-[110px]"
                )}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CardSkeletonGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-xl border border-[#E8D5CF] bg-white p-5 shadow-xs space-y-3"
        >
          <div className="flex items-center justify-between">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-8 w-8 rounded-lg" />
          </div>
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-3 w-36" />
        </div>
      ))}
    </div>
  );
}

export interface LoadingStateProps {
  title?: string;
  description?: string;
  className?: string;
}

export function LoadingState({
  title = "Loading club data",
  description = "Fetching the latest floor and table state...",
  className,
}: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      className={cn(
        "rounded-2xl border border-[#E8D5CF] bg-[#FFFCF8] p-4 shadow-[0_6px_24px_-6px_rgba(146,80,91,0.10)] sm:p-5",
        className
      )}
    >
      <span className="sr-only">{title}. {description}</span>
      <div className="animate-pulse space-y-4" aria-hidden="true">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2"><Skeleton className="h-5 w-44 max-w-[55vw] rounded-lg" /><Skeleton className="h-3.5 w-64 max-w-[70vw]" /></div>
          <Skeleton className="h-9 w-24 rounded-xl" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="hidden h-24 rounded-xl xl:block" />
        </div>
        <div className="space-y-3 rounded-xl border border-[#E8D5CF] p-4">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-11 w-full rounded-xl" />
          <Skeleton className="h-11 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

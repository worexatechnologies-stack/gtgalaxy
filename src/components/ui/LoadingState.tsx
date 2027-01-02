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
      className={cn("animate-spin text-[#C9687A]", sizes[size], className)}
      aria-label="Loading"
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn("gt-skeleton rounded-md", className)}
      aria-hidden="true"
    />
  );
}

export function TableSkeleton({
  rows = 5,
  columns = 5,
  className,
}: {
  rows?: number;
  columns?: number;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      className={cn(
        "w-full overflow-hidden rounded-xl border border-[#E5E7EB] bg-white",
        className
      )}
    >
      <span className="sr-only">Loading table rows...</span>
      <div
        className="flex gap-4 border-b border-[#E5E7EB] bg-[#FDF2F4]/60 px-4 py-3"
        aria-hidden="true"
      >
        {Array.from({ length: columns }).map((_, idx) => (
          <Skeleton key={idx} className="h-3.5 max-w-[140px] flex-1" />
        ))}
      </div>
      <div className="divide-y divide-[#E5E7EB]/60" aria-hidden="true">
        {Array.from({ length: rows }).map((_, rowIdx) => (
          <div key={rowIdx} className="flex items-center gap-4 px-4 py-3.5">
            {Array.from({ length: columns }).map((_, colIdx) => (
              <Skeleton
                key={colIdx}
                className={cn(
                  "h-4 flex-1",
                  colIdx === 0 ? "max-w-[165px]" : "max-w-[115px]"
                )}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CardSkeletonGrid({
  count = 4,
  className,
}: {
  count?: number;
  className?: string;
}) {
  const cols =
    count >= 6
      ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6"
      : count === 5
        ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
        : count === 3
          ? "grid-cols-1 sm:grid-cols-3"
          : count === 2
            ? "grid-cols-1 lg:grid-cols-2"
            : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4";

  return (
    <div
      role="status"
      aria-busy="true"
      className={cn("grid gap-3", cols, className)}
    >
      <span className="sr-only">Loading summary cards...</span>
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          aria-hidden="true"
          className="space-y-2.5 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-6 w-6 rounded-lg" />
          </div>
          <Skeleton className="h-7 w-24" />
          <Skeleton className="h-3 w-28" />
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({
  rows = 5,
  className,
}: {
  rows?: number;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      className={cn("divide-y divide-[#E5E7EB]/70", className)}
    >
      <span className="sr-only">Loading list...</span>
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="flex items-start gap-3 p-3.5" aria-hidden="true">
          <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-3/5 max-w-[200px]" />
            <Skeleton className="h-3 w-4/5 max-w-[260px]" />
            <Skeleton className="h-3 w-1/2 max-w-[140px]" />
          </div>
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
        "rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_6px_24px_-6px_rgba(15,23,42,0.10)] sm:p-5",
        className
      )}
    >
      <span className="sr-only">
        {title}. {description}
      </span>
      <div className="space-y-4" aria-hidden="true">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <Skeleton className="h-5 w-44 max-w-[55vw] rounded-lg" />
            <Skeleton className="h-3.5 w-64 max-w-[70vw]" />
          </div>
          <Skeleton className="h-9 w-24 rounded-xl" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="hidden h-24 rounded-xl xl:block" />
        </div>
        <div className="space-y-3 rounded-xl border border-[#E5E7EB] p-4">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-11 w-full rounded-xl" />
          <Skeleton className="h-11 w-full rounded-xl" />
          <Skeleton className="h-11 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

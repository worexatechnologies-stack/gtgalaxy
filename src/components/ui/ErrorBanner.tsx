"use client";

import * as React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { cn } from "@/utils";
import { Button } from "./Button";

export function formatErrorMessage(
  error: unknown,
  fallback = "Unable to load data right now. Please try again."
): string {
  if (typeof error === "string" && error.trim()) return error.trim();
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  return fallback;
}

export interface ErrorBannerProps {
  title?: string;
  message?: string;
  error?: unknown;
  onRetry?: () => void;
  isRetrying?: boolean;
  compact?: boolean;
  className?: string;
}

export function ErrorBanner({
  title = "Couldn’t load the latest data",
  message,
  error,
  onRetry,
  isRetrying = false,
  compact = false,
  className,
}: ErrorBannerProps) {
  const detail = message ?? formatErrorMessage(error);
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/85 text-red-950",
        compact ? "px-3 py-2.5 text-xs" : "px-4 py-3.5 text-xs sm:text-sm",
        className
      )}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-red-100 text-red-700">
          <AlertTriangle className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="font-bold text-red-950">{title}</p>
          <p className="mt-0.5 break-words text-xs text-red-800">{detail}</p>
        </div>
      </div>

      {onRetry && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          isLoading={isRetrying}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          onClick={onRetry}
          className="border-red-300 bg-white text-red-800 hover:bg-red-100"
        >
          Retry
        </Button>
      )}
    </div>
  );
}

export interface ErrorStateProps {
  title?: string;
  message?: string;
  error?: unknown;
  onRetry?: () => void;
  isRetrying?: boolean;
  action?: React.ReactNode;
  className?: string;
}

export function ErrorState({
  title = "Something went wrong",
  message,
  error,
  onRetry,
  isRetrying = false,
  action,
  className,
}: ErrorStateProps) {
  const detail = message ?? formatErrorMessage(error);
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-red-200 bg-white px-6 py-12 text-center shadow-[0_6px_24px_-12px_rgba(15,23,42,0.12)]",
        className
      )}
    >
      <div className="grid h-12 w-12 place-items-center rounded-2xl border border-red-200 bg-red-50 text-red-700">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h3 className="mt-4 text-base font-bold text-[#111827]">{title}</h3>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#4B5563]">
        {detail}
      </p>
      {(onRetry || action) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {onRetry && (
            <Button
              type="button"
              size="sm"
              variant="primary"
              isLoading={isRetrying}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={onRetry}
            >
              Try again
            </Button>
          )}
          {action}
        </div>
      )}
    </div>
  );
}

"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/utils";

export interface PaginationProps {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: readonly number[];
  itemLabel?: string;
  compact?: boolean;
  className?: string;
  /** Optional element to scroll back to smoothly when page changes. */
  scrollTargetRef?: React.RefObject<HTMLElement | null>;
}

function buildPageTokens(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const tokens: Array<number | "ellipsis"> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);
  if (left > 2) tokens.push("ellipsis");
  for (let p = left; p <= right; p += 1) tokens.push(p);
  if (right < total - 1) tokens.push("ellipsis");
  tokens.push(total);
  return tokens;
}

export function Pagination({
  page,
  pageSize,
  totalItems,
  totalPages,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50],
  itemLabel = "items",
  compact = false,
  className,
  scrollTargetRef,
}: PaginationProps) {
  if (totalItems <= 0) return null;

  const minOption = pageSizeOptions[0] ?? 10;
  if (totalPages <= 1 && (!onPageSizeChange || totalItems <= minOption)) {
    return null;
  }

  const safePage = Math.max(1, Math.min(page, Math.max(1, totalPages)));
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, totalItems);
  const tokens = buildPageTokens(safePage, totalPages);

  const go = (next: number) => {
    const clamped = Math.max(1, Math.min(next, totalPages));
    if (clamped === safePage) return;
    onPageChange(clamped);
    const el = scrollTargetRef?.current;
    if (el) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "nearest" });
    }
  };

  return (
    <nav
      aria-label={`Pagination for ${itemLabel}`}
      className={cn(
        "flex flex-wrap items-center justify-between gap-2.5 border-t border-[#E5E7EB] bg-[#F8FAFC]/85 px-4 py-2.5 text-xs text-[#4B5563]",
        compact && "px-3 py-2 text-[11px]",
        className
      )}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="tabular-nums">
          Showing{" "}
          <strong className="font-semibold text-[#111827]">
            {start}–{end}
          </strong>{" "}
          of{" "}
          <strong className="font-semibold text-[#111827]">
            {totalItems.toLocaleString("en-IN")}
          </strong>{" "}
          {itemLabel}
        </span>

        {onPageSizeChange && (
          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#6B7280]">
            <span>Rows</span>
            <select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="h-7 cursor-pointer rounded-lg border border-[#E5E7EB] bg-white px-2 text-[11px] font-semibold text-[#111827] outline-none transition hover:border-[#F0B8C2] focus:border-[#C9687A]"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => go(safePage - 1)}
            aria-label="Previous page"
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 font-semibold text-[#374151] transition hover:border-[#F0B8C2] hover:bg-[#FDF2F4] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            {!compact && <span className="hidden sm:inline">Prev</span>}
          </button>

          {!compact ? (
            <div className="hidden items-center gap-1 sm:flex">
              {tokens.map((tok, idx) =>
                tok === "ellipsis" ? (
                  <span key={`e-${idx}`} className="px-1.5 text-[#9CA3AF]">
                    …
                  </span>
                ) : (
                  <button
                    key={tok}
                    type="button"
                    aria-label={`Page ${tok}`}
                    aria-current={tok === safePage ? "page" : undefined}
                    onClick={() => go(tok)}
                    className={cn(
                      "grid h-8 min-w-8 cursor-pointer place-items-center rounded-lg border px-2 font-mono text-xs font-bold tabular-nums transition",
                      tok === safePage
                        ? "border-[#C9687A] bg-[#C9687A] text-white shadow-xs"
                        : "border-[#E5E7EB] bg-white text-[#374151] hover:border-[#F0B8C2] hover:bg-[#FDF2F4]"
                    )}
                  >
                    {tok}
                  </button>
                )
              )}
            </div>
          ) : null}

          <span
            className={cn(
              "px-2 font-mono text-[11px] font-semibold text-[#374151] tabular-nums",
              !compact && "sm:hidden"
            )}
          >
            {safePage} / {totalPages}
          </span>

          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => go(safePage + 1)}
            aria-label="Next page"
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 font-semibold text-[#374151] transition hover:border-[#F0B8C2] hover:bg-[#FDF2F4] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {!compact && <span className="hidden sm:inline">Next</span>}
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </nav>
  );
}

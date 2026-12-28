"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button, Select } from "@/components/ui";
import { cn } from "@/utils";

export interface PaginationBarProps {
  totalItems: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  pageSizeOptions?: number[];
  itemLabel?: string;
  embedded?: boolean;
}

function getPageWindow(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);

  if (left > 2) pages.push("ellipsis");
  for (let p = left; p <= right; p += 1) pages.push(p);
  if (right < total - 1) pages.push("ellipsis");
  pages.push(total);
  return pages;
}

export function PaginationBar({
  totalItems,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [5, 8, 10, 20, 25, 50],
  itemLabel = "records",
  embedded = false,
}: PaginationBarProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);
  const pages = getPageWindow(safePage, totalPages);

  return (
    <div
      className={cn(
        "flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
        !embedded &&
          "rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 shadow-[0_6px_20px_-10px_rgba(15,23,42,0.12)]"
      )}
    >
      <div className="flex flex-wrap items-center gap-3 text-xs text-[#4B5563]">
        <span>
          Showing{" "}
          <strong className="font-semibold text-[#111827] tabular-nums">
            {start}–{end}
          </strong>{" "}
          of{" "}
          <strong className="font-semibold text-[#111827] tabular-nums">
            {totalItems}
          </strong>{" "}
          {itemLabel}
        </span>

        <div className="flex items-center gap-2">
          <span>Rows:</span>
          <Select
            aria-label="Rows per page"
            value={String(pageSize)}
            onChange={(e) => {
              onPageSizeChange(Number(e.target.value));
              onPageChange(1);
            }}
            containerClassName="w-20"
            className="h-8 text-xs"
            options={pageSizeOptions.map((size) => ({
              value: String(size),
              label: String(size),
            }))}
          />
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          leftIcon={<ChevronLeft className="h-3.5 w-3.5" />}
        >
          Prev
        </Button>

        <div className="hidden items-center gap-1 sm:flex">
          {pages.map((entry, idx) =>
            entry === "ellipsis" ? (
              <span
                key={`ellipsis-${idx}`}
                className="px-1.5 text-xs text-[#6B7280]"
              >
                …
              </span>
            ) : (
              <button
                key={entry}
                type="button"
                onClick={() => onPageChange(entry)}
                className={cn(
                  "h-8 min-w-8 rounded-lg px-2 text-xs font-semibold transition-colors tabular-nums cursor-pointer",
                  entry === safePage
                    ? "bg-[#C9687A] text-white shadow-2xs"
                    : "text-[#4B5563] hover:bg-[#FDF2F4] hover:text-[#111827]"
                )}
              >
                {entry}
              </button>
            )
          )}
        </div>

        <span className="px-2 text-xs text-[#4B5563] sm:hidden tabular-nums">
          {safePage} / {totalPages}
        </span>

        <Button
          variant="outline"
          size="sm"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          rightIcon={<ChevronRight className="h-3.5 w-3.5" />}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

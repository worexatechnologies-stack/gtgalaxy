"use client";

import * as React from "react";
import { ChevronDown, ChevronUp, Coffee, Flame, Utensils, X } from "lucide-react";
import type { KitchenPrepSummaryItem } from "./types";

interface KitchenPrepSummaryProps {
  items: KitchenPrepSummaryItem[];
  activeSearch: string;
  onFilterDish: (dishName: string) => void;
}

export function KitchenPrepSummary({
  items,
  activeSearch,
  onFilterDish,
}: KitchenPrepSummaryProps) {
  const [expanded, setExpanded] = React.useState(true);

  if (items.length === 0) return null;

  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <section
      aria-label="Batch preparation summary"
      className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-[0_4px_16px_-8px_rgba(15,23,42,0.10)]"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 bg-[#F8FAFC]/80 px-4 py-2.5 text-left transition hover:bg-[#FDF2F4]/60 cursor-pointer"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-[#FDF2F4] text-[#A84D5F]">
            <Flame className="h-3.5 w-3.5" />
          </span>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#A84D5F]">
            Batch to Cook
          </span>
          <span className="rounded-full border border-[#E5E7EB] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#4B5563] tabular-nums">
            {totalUnits} units · {items.length} dishes
          </span>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#4B5563]">
          <span>{expanded ? "Hide" : "Show"}</span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="flex flex-wrap gap-2 border-t border-[#E5E7EB]/70 px-4 py-3">
          {items.map((item) => {
            const isSelected =
              activeSearch.trim().toLowerCase() ===
              item.itemName.trim().toLowerCase();
            return (
              <button
                key={`${item.category}:${item.itemName}`}
                type="button"
                onClick={() =>
                  onFilterDish(isSelected ? "" : item.itemName)
                }
                title={
                  isSelected
                    ? "Clear dish filter"
                    : `Filter orders containing ${item.itemName}`
                }
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                  isSelected
                    ? "border-[#A84D5F] bg-[#C9687A] text-white shadow-2xs"
                    : item.category === "DRINK"
                      ? "border-[#F6D8DD] bg-[#F8FAFC] text-[#A84D5F] hover:border-[#F0B8C2]"
                      : "border-[#E5E7EB] bg-[#F8FAFC] text-[#111827] hover:border-[#C9687A]"
                }`}
              >
                {item.category === "DRINK" ? (
                  <Coffee
                    className={`h-3 w-3 shrink-0 ${
                      isSelected ? "text-white" : "text-[#C9687A]"
                    }`}
                  />
                ) : (
                  <Utensils
                    className={`h-3 w-3 shrink-0 ${
                      isSelected ? "text-white" : "text-[#A84D5F]"
                    }`}
                  />
                )}
                <span className="font-mono font-bold tabular-nums">
                  {item.quantity}×
                </span>
                <span className="max-w-[160px] truncate">{item.itemName}</span>
                {isSelected && <X className="h-3 w-3 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

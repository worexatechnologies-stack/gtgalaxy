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
      className="overflow-hidden rounded-xl border border-[#E8D5CF] bg-[#FFFCF8] shadow-[0_4px_16px_-8px_rgba(146,80,91,0.10)]"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 bg-[#FFF8F0]/80 px-4 py-2.5 text-left transition hover:bg-[#F5EBDD]/60 cursor-pointer"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-[#F5EBDD] text-[#92505B]">
            <Flame className="h-3.5 w-3.5" />
          </span>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#92505B]">
            Batch to Cook
          </span>
          <span className="rounded-full border border-[#E8D5CF] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#806C6D] tabular-nums">
            {totalUnits} units · {items.length} dishes
          </span>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#806C6D]">
          <span>{expanded ? "Hide" : "Show"}</span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="flex flex-wrap gap-2 border-t border-[#E8D5CF]/70 px-4 py-3">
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
                    ? "border-[#92505B] bg-[#B76E79] text-white shadow-2xs"
                    : item.category === "DRINK"
                      ? "border-[#E8C6BE] bg-[#FFF8F0] text-[#92505B] hover:border-[#D9A0A8]"
                      : "border-[#E8D5CF] bg-[#FFF8F0] text-[#49363A] hover:border-[#B76E79]"
                }`}
              >
                {item.category === "DRINK" ? (
                  <Coffee
                    className={`h-3 w-3 shrink-0 ${
                      isSelected ? "text-white" : "text-[#B76E79]"
                    }`}
                  />
                ) : (
                  <Utensils
                    className={`h-3 w-3 shrink-0 ${
                      isSelected ? "text-white" : "text-[#92505B]"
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

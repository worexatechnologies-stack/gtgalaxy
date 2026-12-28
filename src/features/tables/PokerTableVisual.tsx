"use client";

import * as React from "react";
import { Spade, User } from "lucide-react";
import { StatusBadge } from "@/components/ui";
import { getTableOccupancyStats } from "@/store/useClubOperationsStore";
import type { PokerTableSeatMap, SeatStatus } from "@/types";
import { cn } from "@/utils";
import { SEAT_STATUS_META, getSeatBadgeVariant } from "./constants";

export interface PokerTableVisualProps {
  table: PokerTableSeatMap;
  selectedSeatNumber: number | null;
  onSelectSeat: (seatNumber: number) => void;
}

// Oval coordinates (left%, top%) clockwise around dealer at top-center (50%, 6%)
const NINE_MAX_POSITIONS: Record<number, { left: string; top: string }> = {
  1: { left: "73%", top: "14%" },
  2: { left: "90%", top: "36%" },
  3: { left: "88%", top: "68%" },
  4: { left: "69%", top: "87%" },
  5: { left: "50%", top: "90%" },
  6: { left: "31%", top: "87%" },
  7: { left: "12%", top: "68%" },
  8: { left: "10%", top: "36%" },
  9: { left: "27%", top: "14%" },
};

const EIGHT_MAX_POSITIONS: Record<number, { left: string; top: string }> = {
  1: { left: "74%", top: "15%" },
  2: { left: "90%", top: "42%" },
  3: { left: "83%", top: "75%" },
  4: { left: "61%", top: "89%" },
  5: { left: "39%", top: "89%" },
  6: { left: "17%", top: "75%" },
  7: { left: "10%", top: "42%" },
  8: { left: "26%", top: "15%" },
};

export function PokerTableVisual({
  table,
  selectedSeatNumber,
  onSelectSeat,
}: PokerTableVisualProps) {
  const seatNumbers = Array.from(
    { length: table.maxSeats },
    (_, idx) => idx + 1
  );
  const positions =
    table.maxSeats === 8 ? EIGHT_MAX_POSITIONS : NINE_MAX_POSITIONS;

  const { occupiedCount, reservedCount, availableCount } =
    getTableOccupancyStats(table);

  const pendingSettlementCount = Object.values(table?.seats ?? {}).filter(
    (s) => s.status === "SETTLEMENT_PENDING"
  ).length;

  const renderSeatChip = (seatNum: number, compact = false) => {
    const seat = table?.seats?.[seatNum];
    const status: SeatStatus = seat?.status ?? "AVAILABLE";
    const meta = SEAT_STATUS_META[status];
    const isSelected = selectedSeatNumber === seatNum;

    return (
      <button
        key={seatNum}
        type="button"
        onClick={() => onSelectSeat(seatNum)}
        className={cn(
          "flex flex-col items-center justify-center rounded-xl border px-2.5 py-2 text-center shadow-sm transition-all cursor-pointer",
          compact ? "w-full" : "w-32",
          meta.nodeClasses,
          isSelected && "ring-2 ring-[#C9687A] ring-offset-2"
        )}
      >
        <div className="flex w-full items-center justify-between gap-1 text-[10px] font-semibold">
          <span
            className={cn(
              "rounded px-1.5 py-0.5 font-mono",
              status === "OCCUPIED"
                ? "bg-[#A84D5F] text-[#F0B8C2]"
                : "bg-[#FDF2F4] text-[#111827]"
            )}
          >
            S{seatNum}
          </span>
          <span
            className={cn(
              "h-2 w-2 rounded-full shrink-0",
              status === "AVAILABLE" && "bg-[#C9687A]",
              status === "RESERVED" && "bg-[#C9687A]",
              status === "OCCUPIED" && "bg-[#F0B8C2]",
              status === "SETTLEMENT_PENDING" && "bg-[#C9687A]"
            )}
          />
        </div>

        <p
          className={cn(
            "mt-1 w-full truncate text-xs font-semibold",
            status === "OCCUPIED" ? "text-white" : "text-[#111827]"
          )}
        >
          {seat?.playerName ?? "Open Seat"}
        </p>

        <p
          className={cn(
            "w-full truncate text-[10px]",
            status === "OCCUPIED" ? "text-[#F6D8DD]" : "text-[#4B5563]"
          )}
        >
          {seat?.playerId ? `${seat.playerId}` : meta.label}
        </p>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {/* Desktop / Tablet Oval Poker Table Layout */}
      <div className="hidden md:block relative mx-auto h-[460px] w-full max-w-[780px] select-none">
        {/* Outer Table Rail */}
        <div className="absolute inset-x-12 inset-y-12 rounded-[999px] border-8 border-[#A84D5F] bg-[#A84D5F] shadow-lg ring-2 ring-[#C9687A]/40">
          {/* Inner Betting Line */}
          <div className="absolute inset-5 rounded-[999px] border border-[#F0B8C2]/35" />

          {/* Center Felt Summary */}
          <div className="absolute inset-0 flex flex-col items-center justify-center px-10 text-center">
            <span className="rounded-full border border-[#F0B8C2]/40 bg-[#111827]/50 px-3 py-0.5 font-mono text-[11px] font-semibold text-[#F0B8C2]">
              Table #{table.tableNumber} · {table.pitArea}
            </span>
            <h3 className="mt-2 text-lg font-semibold tracking-tight text-white">
              {table.tableName}
            </h3>
            <p className="text-xs text-[#F6D8DD]/85">
              {table.gameType} ·{" "}
              <span className="font-mono font-semibold text-white">
                {table.stakes}
              </span>
            </p>
            <div className="mt-3 flex items-center gap-3 rounded-lg border border-white/15 bg-[#111827]/45 px-3.5 py-1.5 text-[11px] text-[#E5E7EB] tabular-nums">
              <span>
                Occupied: <strong className="text-white">{occupiedCount}</strong>
              </span>
              <span className="text-white/30">|</span>
              <span>
                Available:{" "}
                <strong className="text-[#F0B8C2]">{availableCount}</strong>
              </span>
              <span className="text-white/30">|</span>
              <span>
                Total: <strong className="text-white">{table.maxSeats}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Dealer Position (Top Center) */}
        <div
          style={{ left: "50%", top: "6%" }}
          className="absolute -translate-x-1/2 -translate-y-1/2 z-10 flex items-center gap-2 rounded-xl border border-[#F0B8C2] bg-[#111827] px-3.5 py-2 text-white shadow-md"
        >
          <Spade className="h-4 w-4 text-[#F0B8C2] shrink-0" />
          <div className="leading-tight">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#F0B8C2]">
              Dealer
            </p>
            <p className="text-xs font-medium whitespace-nowrap">
              {table.dealerName}
            </p>
          </div>
        </div>

        {/* Seats Positioned Around Oval */}
        {seatNumbers.map((seatNum) => {
          const coords = positions[seatNum];
          return (
            <div
              key={seatNum}
              style={{ left: coords.left, top: coords.top }}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-10"
            >
              {renderSeatChip(seatNum, false)}
            </div>
          );
        })}
      </div>

      {/* Mobile Compact Felt Header + Seat Grid */}
      <div className="md:hidden space-y-3">
        <div className="rounded-xl border border-[#A84D5F] bg-[#A84D5F] p-4 text-white">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[11px] font-semibold text-[#F0B8C2]">
                Table #{table.tableNumber} · {table.pitArea}
              </p>
              <p className="text-sm font-semibold">{table.tableName}</p>
            </div>
            <span className="rounded-lg bg-[#111827]/60 px-2.5 py-1 text-xs font-mono">
              {table.stakes}
            </span>
          </div>
          <p className="mt-2 text-xs text-[#F6D8DD]/80">
            Dealer: {table.dealerName} · {occupiedCount}/{table.maxSeats} occupied
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {seatNumbers.map((seatNum) => renderSeatChip(seatNum, true))}
        </div>
      </div>

      {/* Seat Status Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <StatusBadge
              label={`Available (${availableCount})`}
              variant={getSeatBadgeVariant("AVAILABLE")}
            />
          </div>
          <div className="flex items-center gap-1.5">
            <StatusBadge
              label={`Reserved (${reservedCount})`}
              variant={getSeatBadgeVariant("RESERVED")}
            />
          </div>
          <div className="flex items-center gap-1.5">
            <StatusBadge
              label={`Occupied (${occupiedCount - pendingSettlementCount})`}
              variant={getSeatBadgeVariant("OCCUPIED")}
            />
          </div>
          <div className="flex items-center gap-1.5">
            <StatusBadge
              label={`Settlement Pending (${pendingSettlementCount})`}
              variant={getSeatBadgeVariant("SETTLEMENT_PENDING")}
            />
          </div>
        </div>

        <span className="flex items-center gap-1 text-[11px] text-[#4B5563]">
          <User className="h-3.5 w-3.5" />
          Click any seat to inspect or manage
        </span>
      </div>
    </div>
  );
}

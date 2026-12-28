"use client";

import * as React from "react";
import type { FloorChair, FloorTable } from "./Poker3DSeatSelector";

export function extractChairNumber(label: string): number | null {
  const match = /-C(\d+)$/i.exec(label.trim());
  if (!match) return null;
  const num = Number.parseInt(match[1], 10);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function formatChairReadable(label: string): string {
  const num = extractChairNumber(label);
  return num ? `Chair ${num}` : label;
}

interface BookedSeatMapProps {
  tableName: string;
  zone: "VIP" | "NORMAL";
  highlightedChairLabels: string[];
  table?: FloorTable | null;
  highlightLegendLabel?: string;
}

export function BookedSeatMap({
  tableName,
  zone,
  highlightedChairLabels,
  table,
  highlightLegendLabel = "Your Seat",
}: BookedSeatMapProps) {
  const highlightedNumbers = React.useMemo(() => {
    const nums = new Set<number>();
    for (const label of highlightedChairLabels) {
      const n = extractChairNumber(label);
      if (n !== null) nums.add(n);
    }
    return nums;
  }, [highlightedChairLabels]);

  const chairs: Array<{
    key: string;
    chairNumber: number;
    label: string;
    checkedIn: boolean;
    status: "HIGHLIGHTED" | "OTHER_CHECKED_IN" | "OTHER_PENDING" | "RESERVED" | "AVAILABLE";
  }> = React.useMemo(() => {
    const source: FloorChair[] =
      table && table.chairs.length > 0
        ? table.chairs
        : Array.from({ length: zone === "VIP" ? 10 : 9 }, (_, i) => ({
            id: `fallback-${i + 1}`,
            chairNumber: i + 1,
            label: `${zone === "VIP" ? "VIP-T1" : "T"}-C${i + 1}`,
            status: "AVAILABLE" as const,
          }));

    return source.map((chair) => {
      const isHighlighted =
        highlightedChairLabels.includes(chair.label) ||
        highlightedNumbers.has(chair.chairNumber);
      if (isHighlighted) {
        return {
          key: chair.id,
          chairNumber: chair.chairNumber,
          label: chair.label,
          checkedIn: Boolean(chair.bookedCheckedIn),
          status: "HIGHLIGHTED" as const,
        };
      }
      return {
        key: chair.id,
        chairNumber: chair.chairNumber,
        label: chair.label,
        checkedIn: Boolean(chair.bookedCheckedIn),
        status:
          chair.status === "BOOKED"
            ? chair.bookedCheckedIn
              ? ("OTHER_CHECKED_IN" as const)
              : ("OTHER_PENDING" as const)
            : chair.status === "RESERVED"
              ? ("RESERVED" as const)
              : ("AVAILABLE" as const),
      };
    });
  }, [table, zone, highlightedChairLabels, highlightedNumbers]);

  // Same polar layout as Poker3DSeatSelector: angle starts at top (-90deg), clockwise
  const width = 380;
  const height = 250;
  const cx = width / 2;
  const cy = height / 2;
  const isDense = chairs.length >= 9;
  const chairRx = isDense ? 148 : 140;
  const chairRy = isDense ? 96 : 94;

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl border border-[#E5E7EB] bg-gradient-to-b from-[#F8FAFC] to-[#F1F5F3] px-2 py-3 shadow-inner">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="mx-auto h-auto w-full max-w-[380px] select-none"
          role="img"
          aria-label={`${tableName} seating map highlighting ${highlightedChairLabels.join(", ")}`}
        >
          {/* Subtle floor ring */}
          <ellipse
            cx={cx}
            cy={cy}
            rx={165}
            ry={110}
            fill="none"
            stroke="#166534"
            strokeOpacity="0.28"
            strokeDasharray="4 6"
          />

          {/* Outer Rose Gold rail */}
          <ellipse
            cx={cx}
            cy={cy}
            rx={106}
            ry={62}
            fill={zone === "VIP" ? "#166534" : "#14532D"}
            stroke="#D4DFD8"
            strokeWidth="2.5"
          />

          {/* Inner felt */}
          <ellipse
            cx={cx}
            cy={cy}
            rx={93}
            ry={50}
            fill={zone === "VIP" ? "#14532D" : "#14532D"}
            stroke="#F8FAFC"
            strokeOpacity="0.28"
            strokeWidth="1.5"
          />

          {/* Table label inside felt */}
          <text
            x={cx}
            y={cy - 5}
            textAnchor="middle"
            fill="#F8FAFC"
            fontSize="13"
            fontWeight="700"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
          >
            {tableName}
          </text>
          <text
            x={cx}
            y={cy + 13}
            textAnchor="middle"
            fill="#D4DFD8"
            fontSize="9.5"
            fontWeight="600"
            letterSpacing="1.6"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
          >
            {zone === "VIP" ? "VIP ZONE" : "NORMAL ZONE"}
          </text>

          {/* Chairs around table */}
          {chairs.map((chair, idx) => {
            const angle = (idx / chairs.length) * Math.PI * 2 - Math.PI / 2;
            const x = cx + Math.cos(angle) * chairRx;
            const y = cy + Math.sin(angle) * chairRy;
            const isHighlighted = chair.status === "HIGHLIGHTED";
            const isCheckedIn =
              (isHighlighted && chair.checkedIn) ||
              chair.status === "OTHER_CHECKED_IN";
            const isPending =
              (isHighlighted && !chair.checkedIn) ||
              chair.status === "OTHER_PENDING" ||
              chair.status === "RESERVED";

            return (
              <g key={chair.key}>
                {isHighlighted && (
                  <circle
                    cx={x}
                    cy={y}
                    r={isDense ? 23 : 25}
                    fill={isCheckedIn ? "#DC2626" : "#EAB308"}
                    fillOpacity="0.24"
                    stroke={isCheckedIn ? "#991B1B" : "#CA8A04"}
                    strokeWidth="2"
                  />
                )}
                <circle
                  cx={x}
                  cy={y}
                  r={isHighlighted ? (isDense ? 17.5 : 19) : isDense ? 14.5 : 16}
                  fill={
                    isCheckedIn
                      ? "#DC2626"
                      : isPending
                        ? "#EAB308"
                        : "#16A34A"
                  }
                  stroke={
                    isCheckedIn
                      ? "#991B1B"
                      : isPending
                        ? "#CA8A04"
                        : "#15803D"
                  }
                  strokeWidth={isHighlighted ? 2.5 : 1.75}
                />
                <text
                  x={x}
                  y={y + 4}
                  textAnchor="middle"
                  fill={isPending ? "#3A2800" : "#FFFFFF"}
                  fontSize={isHighlighted ? 11.5 : 10.5}
                  fontWeight="700"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {isHighlighted ? `★${chair.chairNumber}` : `C${chair.chairNumber}`}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] font-medium text-[#4B5563]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border border-[#15803D] bg-[#16A34A]" />
          Empty
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border border-[#CA8A04] bg-[#EAB308]" />
          Booked (Not Checked-In)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border border-[#991B1B] bg-[#DC2626]" />
          Checked-In
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="font-semibold text-[#111827]">
            ★ = {highlightLegendLabel}
          </span>
        </span>
      </div>
    </div>
  );
}

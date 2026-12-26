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
    status: "HIGHLIGHTED" | "OTHER_BOOKED" | "RESERVED" | "AVAILABLE";
  }> = React.useMemo(() => {
    const source: FloorChair[] =
      table && table.chairs.length > 0
        ? table.chairs
        : Array.from({ length: 7 }, (_, i) => ({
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
          status: "HIGHLIGHTED" as const,
        };
      }
      return {
        key: chair.id,
        chairNumber: chair.chairNumber,
        label: chair.label,
        status:
          chair.status === "BOOKED"
            ? ("OTHER_BOOKED" as const)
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
  const chairRx = 140;
  const chairRy = 94;

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl border border-[#E8D5CF] bg-gradient-to-b from-[#FFF8F0] to-[#F5EBDD] px-2 py-3 shadow-inner">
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
            stroke="#B76E79"
            strokeOpacity="0.28"
            strokeDasharray="4 6"
          />

          {/* Outer Rose Gold rail */}
          <ellipse
            cx={cx}
            cy={cy}
            rx={106}
            ry={62}
            fill={zone === "VIP" ? "#B76E79" : "#92505B"}
            stroke="#E8C6BE"
            strokeWidth="2.5"
          />

          {/* Inner felt */}
          <ellipse
            cx={cx}
            cy={cy}
            rx={93}
            ry={50}
            fill={zone === "VIP" ? "#92505B" : "#92505B"}
            stroke="#FFF8F0"
            strokeOpacity="0.28"
            strokeWidth="1.5"
          />

          {/* Table label inside felt */}
          <text
            x={cx}
            y={cy - 5}
            textAnchor="middle"
            fill="#FFF8F0"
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
            fill="#E8C6BE"
            fontSize="9.5"
            fontWeight="600"
            letterSpacing="1.6"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
          >
            {zone === "VIP" ? "VIP ZONE" : "NORMAL ZONE"}
          </text>

          {/* 7 Chairs around table */}
          {chairs.map((chair, idx) => {
            const angle = (idx / chairs.length) * Math.PI * 2 - Math.PI / 2;
            const x = cx + Math.cos(angle) * chairRx;
            const y = cy + Math.sin(angle) * chairRy;
            const isHighlighted = chair.status === "HIGHLIGHTED";
            const isOtherBooked = chair.status === "OTHER_BOOKED";
            const isReserved = chair.status === "RESERVED";

            return (
              <g key={chair.key}>
                {isHighlighted && (
                  <circle
                    cx={x}
                    cy={y}
                    r={25}
                    fill="#B76E79"
                    fillOpacity="0.22"
                    stroke="#92505B"
                    strokeWidth="2"
                  />
                )}
                <circle
                  cx={x}
                  cy={y}
                  r={isHighlighted ? 19 : 16}
                  fill={
                    isHighlighted
                      ? "#C73543"
                      : isOtherBooked
                        ? "#6B7280"
                        : isReserved
                          ? "#D97706"
                          : "#FFFFFF"
                  }
                  stroke={
                    isHighlighted
                      ? "#8D2631"
                      : isOtherBooked
                        ? "#4B5563"
                        : isReserved
                          ? "#B45309"
                          : "#B76E79"
                  }
                  strokeWidth={isHighlighted ? 2.5 : 1.75}
                />
                <text
                  x={x}
                  y={y + 4}
                  textAnchor="middle"
                  fill={
                    isHighlighted || isOtherBooked || isReserved
                      ? "#FFFFFF"
                      : "#49363A"
                  }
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
      <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] font-medium text-[#806C6D]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full border border-[#8D2631] bg-[#C73543] ring-2 ring-[#F2C5C8]" />
          <span className="font-semibold text-[#49363A]">
            {highlightLegendLabel}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border border-[#B76E79] bg-white" />
          Open
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border border-[#C73543] bg-[#E56870]" />
          Other Booked
        </span>
      </div>
    </div>
  );
}

"use client";

import * as React from "react";
import { cn } from "@/utils";

export type ChipTone =
  | "black"
  | "white"
  | "blue"
  | "green"
  | "pink"
  | "purple"
  | "emerald"
  | "gold"
  | "slate"
  | "red";

const CHIP_PALETTES: Record<
  ChipTone,
  { outer: string; rim: string; inner: string; text: string; notch: string; trim?: string }
> = {
  black: {
    outer: "#18181B",
    rim: "#09090B",
    inner: "#27272A",
    text: "#FFFFFF",
    notch: "#E4E4E7",
  },
  white: {
    outer: "#FFFFFF",
    rim: "#94A3B8",
    inner: "#F1F5F9",
    text: "#0F172A",
    notch: "#334155",
  },
  blue: {
    outer: "#1D4ED8",
    rim: "#1E3A8A",
    inner: "#2563EB",
    text: "#FFFFFF",
    notch: "#DBEAFE",
  },
  green: {
    outer: "#15803D",
    rim: "#14532D",
    inner: "#16A34A",
    text: "#FFFFFF",
    notch: "#DCFCE7",
  },
  pink: {
    outer: "#DB2777",
    rim: "#9D174D",
    inner: "#EC4899",
    text: "#FFFFFF",
    notch: "#FCE7F3",
  },
  purple: {
    outer: "#6D28D9",
    rim: "#F59E0B",
    inner: "#7C3AED",
    text: "#FFFFFF",
    notch: "#FDE68A",
    trim: "#FBBF24",
  },
  emerald: {
    outer: "#C9687A",
    rim: "#A84D5F",
    inner: "#DC7F90",
    text: "#FFFFFF",
    notch: "#DCFCE7",
  },
  gold: {
    outer: "#B45309",
    rim: "#92400E",
    inner: "#D97706",
    text: "#FFFFFF",
    notch: "#FEF3C7",
  },
  slate: {
    outer: "#475569",
    rim: "#334155",
    inner: "#64748B",
    text: "#FFFFFF",
    notch: "#E2E8F0",
  },
  red: {
    outer: "#B91C1C",
    rim: "#991B1B",
    inner: "#DC2626",
    text: "#FFFFFF",
    notch: "#FEE2E2",
  },
};

export interface ClubCoinSpec {
  denomination: 50 | 100 | 500 | 1000 | 5000 | 25000;
  colorName: string;
  priceLabel: string;
  faceLabel: string;
  tone: ChipTone;
  isBigCoin?: boolean;
}

export const CLUB_COINS: ClubCoinSpec[] = [
  { denomination: 50, colorName: "Black", priceLabel: "₹50", faceLabel: "50", tone: "black" },
  { denomination: 100, colorName: "White", priceLabel: "₹100", faceLabel: "100", tone: "white" },
  { denomination: 500, colorName: "Blue", priceLabel: "₹500", faceLabel: "500", tone: "blue" },
  { denomination: 1000, colorName: "Green", priceLabel: "₹1,000", faceLabel: "1K", tone: "green" },
  { denomination: 5000, colorName: "Pink", priceLabel: "₹5,000", faceLabel: "5K", tone: "pink" },
  {
    denomination: 25000,
    colorName: "Purple",
    priceLabel: "₹25,000",
    faceLabel: "25K",
    tone: "purple",
    isBigCoin: true,
  },
];

interface PokerChipIconProps {
  tone?: ChipTone;
  label?: string | number;
  size?: "sm" | "md" | "lg" | "xl";
  big?: boolean;
  className?: string;
}

const SIZE_PX = {
  sm: 32,
  md: 44,
  lg: 54,
  xl: 62,
} as const;

/** Tactile physical poker chip token disc with notched edges and optional value label. */
export function PokerChipIcon({
  tone = "emerald",
  label,
  size = "md",
  big = false,
  className,
}: PokerChipIconProps) {
  const p = CHIP_PALETTES[tone];
  const isOversized = big || tone === "purple";
  const px =
    big && size === "md"
      ? SIZE_PX.xl
      : big && size === "sm"
        ? SIZE_PX.md
        : SIZE_PX[size];
  const text = label !== undefined ? String(label) : "₹";
  const fontSize =
    text.length >= 5
      ? 9.5
      : text.length === 4
        ? 11
        : text.length === 3
          ? 13
          : text.length === 2
            ? 15
            : 17;
  const notchAngles = isOversized
    ? [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330]
    : [0, 45, 90, 135, 180, 225, 270, 315];

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 64 64"
      className={cn(
        "shrink-0 select-none",
        isOversized ? "drop-shadow-md" : "drop-shadow-xs",
        className
      )}
      aria-hidden="true"
    >
      {/* Outer body */}
      <circle
        cx="32"
        cy="32"
        r="30"
        fill={p.outer}
        stroke={p.rim}
        strokeWidth={isOversized ? "2.8" : "2"}
      />
      {/* Edge notches like a real clay poker chip (12 gold notches on big purple coin) */}
      {notchAngles.map((deg) => (
        <rect
          key={deg}
          x={isOversized ? "29.5" : "29"}
          y="2"
          width={isOversized ? "5" : "6"}
          height="7.5"
          rx="1.5"
          fill={p.notch}
          transform={`rotate(${deg} 32 32)`}
        />
      ))}
      {/* Inner dashed trim ring */}
      <circle
        cx="32"
        cy="32"
        r="21"
        fill={p.inner}
        stroke={p.trim ?? p.notch}
        strokeWidth={isOversized ? "2" : "1.6"}
        strokeDasharray={isOversized ? "3.5 2.5" : "4 3"}
      />
      {/* Subtle inner disc */}
      <circle
        cx="32"
        cy="32"
        r="16.5"
        fill={p.outer}
        fillOpacity="0.92"
        stroke={isOversized ? p.trim : undefined}
        strokeWidth={isOversized ? "0.8" : undefined}
      />
      <text
        x="32"
        y="32"
        textAnchor="middle"
        dominantBaseline="central"
        fill={p.text}
        fontSize={fontSize}
        fontWeight="800"
        fontFamily="ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif"
      >
        {text}
      </text>
    </svg>
  );
}

/** Stacked chip visual pill used inline in tables and cards. */
export function ChipTokenPill({
  count,
  label,
  tone = "emerald",
  className,
}: {
  count: number;
  label?: string;
  tone?: ChipTone;
  className?: string;
}) {
  const toneClasses: Record<ChipTone, string> = {
    black: "border-zinc-300 bg-zinc-100 text-zinc-900",
    white: "border-slate-300 bg-white text-slate-900",
    blue: "border-blue-200 bg-blue-50 text-blue-900",
    green: "border-emerald-200 bg-emerald-50 text-emerald-900",
    pink: "border-pink-200 bg-pink-50 text-pink-900",
    purple: "border-purple-300 bg-purple-50 text-purple-900",
    emerald: "border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]",
    gold: "border-amber-200 bg-amber-50 text-amber-900",
    slate: "border-slate-200 bg-slate-100 text-slate-800",
    red: "border-red-200 bg-red-50 text-red-900",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums",
        toneClasses[tone],
        className
      )}
    >
      <PokerChipIcon
        tone={tone}
        label={count > 999 ? "★" : count}
        size="sm"
        className="h-5 w-5"
      />
      <span className="font-sans font-bold">{count}</span>
      {label && <span className="font-medium opacity-85">{label}</span>}
    </span>
  );
}

/** Pure-white reference strip displaying all 6 official club coin colors and prices, with Purple ₹25,000 oversized. */
export function CoinChipLegend({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <section
      aria-label="Official Club Coin Values"
      className={cn(
        "rounded-2xl border border-[#F6D8DD] bg-white shadow-[0_6px_18px_-12px_rgba(15,23,42,0.10)]",
        compact ? "p-3" : "p-4",
        className
      )}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold text-[#111827]">
          Club Coin Colors &amp; Prices
        </p>
        <span className="rounded-full border border-purple-200 bg-purple-50 px-2.5 py-0.5 text-[10px] font-semibold text-purple-800">
          Purple ₹25,000 = Big Coin
        </span>
      </div>

      <div className="grid grid-cols-3 items-end gap-2 sm:grid-cols-6">
        {CLUB_COINS.map((coin) => (
          <div
            key={coin.denomination}
            className={cn(
              "flex flex-col items-center justify-end rounded-xl border px-2 py-2.5 text-center transition",
              coin.isBigCoin
                ? "border-purple-300 bg-purple-50/60 ring-1 ring-amber-300/70"
                : "border-[#E5E7EB] bg-white"
            )}
          >
            <div
              className={cn(
                "flex items-center justify-center",
                compact ? "h-12" : "h-16"
              )}
            >
              <PokerChipIcon
                tone={coin.tone}
                label={coin.faceLabel}
                size={compact ? (coin.isBigCoin ? "lg" : "sm") : coin.isBigCoin ? "xl" : "md"}
                big={coin.isBigCoin}
                className={
                  coin.isBigCoin
                    ? compact
                      ? "h-12 w-12"
                      : "h-[60px] w-[60px]"
                    : compact
                      ? "h-9 w-9"
                      : "h-11 w-11"
                }
              />
            </div>
            <p
              className={cn(
                "mt-1.5 font-mono font-bold tabular-nums",
                coin.isBigCoin
                  ? "text-xs text-purple-900"
                  : "text-[11px] text-[#111827]"
              )}
            >
              {coin.priceLabel}
            </p>
            <p
              className={cn(
                "text-[10px] font-medium",
                coin.isBigCoin ? "text-purple-700" : "text-[#4B5563]"
              )}
            >
              {coin.colorName}
              {coin.isBigCoin ? " · Big" : ""}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

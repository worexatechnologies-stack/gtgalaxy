"use client";

import * as React from "react";
import { cn } from "@/utils";

export type ChipTone = "emerald" | "green" | "gold" | "slate" | "red";

const CHIP_PALETTES: Record<
  ChipTone,
  { outer: string; rim: string; inner: string; text: string; notch: string }
> = {
  emerald: {
    outer: "#C9687A",
    rim: "#A84D5F",
    inner: "#DC7F90",
    text: "#FFFFFF",
    notch: "#DCFCE7",
  },
  green: {
    outer: "#15803D",
    rim: "#C9687A",
    inner: "#22A152",
    text: "#FFFFFF",
    notch: "#FFFFFF",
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

interface PokerChipIconProps {
  tone?: ChipTone;
  label?: string | number;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_PX = {
  sm: 32,
  md: 44,
  lg: 54,
} as const;

/** Tactile physical poker chip token disc with notched edges and optional value label. */
export function PokerChipIcon({
  tone = "emerald",
  label,
  size = "md",
  className,
}: PokerChipIconProps) {
  const p = CHIP_PALETTES[tone];
  const px = SIZE_PX[size];
  const text = label !== undefined ? String(label) : "₹";
  const fontSize =
    text.length >= 4 ? 11 : text.length === 3 ? 13 : text.length === 2 ? 15 : 17;

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 64 64"
      className={cn("shrink-0 drop-shadow-xs select-none", className)}
      aria-hidden="true"
    >
      {/* Outer body */}
      <circle cx="32" cy="32" r="30" fill={p.outer} stroke={p.rim} strokeWidth="2" />
      {/* 8 white/cream edge notches like a real clay poker chip */}
      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
        <rect
          key={deg}
          x="29"
          y="2"
          width="6"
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
        stroke={p.notch}
        strokeWidth="1.6"
        strokeDasharray="4 3"
      />
      {/* Subtle inner disc */}
      <circle cx="32" cy="32" r="16.5" fill={p.outer} fillOpacity="0.9" />
      <text
        x="32"
        y="37"
        textAnchor="middle"
        fill={p.text}
        fontSize={fontSize}
        fontWeight="800"
        fontFamily="ui-monospace, SFMono-Regular, monospace"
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
    emerald: "border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]",
    green: "border-emerald-200 bg-emerald-50 text-emerald-900",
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
      <PokerChipIcon tone={tone} label={count > 999 ? "★" : count} size="sm" className="h-5 w-5" />
      <span className="font-mono font-bold">{count}</span>
      {label && <span className="font-medium opacity-85">{label}</span>}
    </span>
  );
}

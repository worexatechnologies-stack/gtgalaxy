"use client";

import * as React from "react";
import { Timer } from "lucide-react";
import { cn } from "@/utils";

export const CALL_TIME_PRESETS: Array<{ label: string; minutes: number }> = [
  { label: "10m", minutes: 10 },
  { label: "30m", minutes: 30 },
  { label: "45m", minutes: 45 },
  { label: "1h", minutes: 60 },
  { label: "2h", minutes: 120 },
  { label: "3h", minutes: 180 },
  { label: "4h", minutes: 240 },
  { label: "5h", minutes: 300 },
  { label: "6h", minutes: 360 },
  { label: "7h", minutes: 420 },
  { label: "8h", minutes: 480 },
  { label: "9h", minutes: 540 },
  { label: "10h", minutes: 600 },
];

export function formatCallTime(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return "Not set";
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

export function CallTimePicker({
  valueMinutes,
  onChangeMinutes,
  required = true,
  compact = false,
  label = "Call Time (Required before game starts)",
  className,
}: {
  valueMinutes: number | null;
  onChangeMinutes: (minutes: number | null) => void;
  required?: boolean;
  compact?: boolean;
  label?: string;
  className?: string;
}) {
  const hours = valueMinutes ? Math.floor(valueMinutes / 60) : 0;
  const mins = valueMinutes ? valueMinutes % 60 : 0;

  const setFromParts = (nextH: number, nextM: number) => {
    const safeH = Math.max(0, Math.min(24, Math.floor(nextH || 0)));
    const safeM = Math.max(0, Math.min(59, Math.floor(nextM || 0)));
    const total = Math.min(1440, safeH * 60 + safeM);
    onChangeMinutes(total > 0 ? total : null);
  };

  return (
    <div
      className={cn(
        "space-y-2 rounded-xl border p-3",
        required && !valueMinutes
          ? "border-amber-300 bg-amber-50/70"
          : "border-[#F0B8C2] bg-[#FDF2F4]/55",
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#A84D5F]">
          <Timer className="h-3.5 w-3.5" />
          {label}
          {required && <span className="text-red-600">*</span>}
        </span>
        <span
          className={cn(
            "rounded-md px-2 py-0.5 font-mono text-[10px] font-extrabold",
            valueMinutes && valueMinutes > 0
              ? "bg-emerald-100 text-emerald-900"
              : "bg-amber-200/80 text-amber-950"
          )}
        >
          {valueMinutes && valueMinutes > 0
            ? `${formatCallTime(valueMinutes)} (${valueMinutes} min)`
            : "Pick Call Time"}
        </span>
      </div>

      {/* Quick Presets: 10m, 30m, 45m, 1h–10h */}
      <div className="flex flex-wrap gap-1.5">
        {CALL_TIME_PRESETS.map((preset) => {
          const active = valueMinutes === preset.minutes;
          return (
            <button
              key={preset.minutes}
              type="button"
              onClick={() => onChangeMinutes(preset.minutes)}
              className={cn(
                "cursor-pointer rounded-lg border px-2 py-1 font-mono text-[11px] font-bold transition",
                active
                  ? "border-[#C9687A] bg-[#C9687A] text-white shadow-2xs"
                  : "border-[#E5E7EB] bg-white text-[#374151] hover:border-[#C9687A] hover:text-[#A84D5F]"
              )}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Custom Hours + Any Minutes */}
      <div className={cn("flex flex-wrap items-center gap-2", compact && "pt-0.5")}>
        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151]">
          <span>Hours</span>
          <input
            type="number"
            min={0}
            max={24}
            value={valueMinutes === null ? "" : hours}
            placeholder="0"
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === "") {
                setFromParts(0, mins);
                return;
              }
              setFromParts(Number.parseInt(raw, 10) || 0, mins);
            }}
            className="h-8 w-16 rounded-lg border border-[#E5E7EB] bg-white px-2 text-center font-mono text-xs font-bold text-[#111827] outline-none focus:border-[#C9687A]"
          />
        </label>
        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151]">
          <span>Minutes</span>
          <input
            type="number"
            min={0}
            max={59}
            value={valueMinutes === null ? "" : mins}
            placeholder="10"
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === "") {
                setFromParts(hours, 0);
                return;
              }
              const parsed = Number.parseInt(raw, 10) || 0;
              if (parsed > 59) {
                const extraH = Math.floor(parsed / 60);
                const remM = parsed % 60;
                setFromParts(hours + extraH, remM);
              } else {
                setFromParts(hours, parsed);
              }
            }}
            className="h-8 w-16 rounded-lg border border-[#E5E7EB] bg-white px-2 text-center font-mono text-xs font-bold text-[#111827] outline-none focus:border-[#C9687A]"
          />
        </label>
        <span className="text-[10px] text-[#6B7280]">
          Any duration from 1m up to 24h (auto-pauses &amp; announces on Leaderboard).
        </span>
      </div>
    </div>
  );
}

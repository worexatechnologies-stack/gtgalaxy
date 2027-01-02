"use client";

import * as React from "react";
import { PlusCircle, Timer, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { useExtendPlannedHoursMutation } from "@/hooks/useAccountingQueries";
import { formatCallTime } from "./CallTimePicker";

export interface ExtendCallTimeTarget {
  seatBookingId: string;
  playerCode: string;
  playerName: string;
  plannedMinutes: number | null;
  playSeconds?: number;
  callTimeDone?: boolean;
}

const EXTEND_PRESETS: Array<{ label: string; minutes: number }> = [
  { label: "+10m", minutes: 10 },
  { label: "+15m", minutes: 15 },
  { label: "+30m", minutes: 30 },
  { label: "+1h", minutes: 60 },
  { label: "+2h", minutes: 120 },
  { label: "+3h", minutes: 180 },
  { label: "+4h", minutes: 240 },
  { label: "+5h", minutes: 300 },
  { label: "+6h", minutes: 360 },
  { label: "+8h", minutes: 480 },
  { label: "+10h", minutes: 600 },
];

export function ExtendCallTimeModal({
  target,
  onClose,
  onExtended,
}: {
  target: ExtendCallTimeTarget | null;
  onClose: () => void;
  onExtended?: () => void | Promise<void>;
}) {
  const extendMutation = useExtendPlannedHoursMutation();
  const [addMinutes, setAddMinutes] = React.useState<number>(60);
  const [customHours, setCustomHours] = React.useState<string>("1");
  const [customMins, setCustomMins] = React.useState<string>("0");

  React.useEffect(() => {
    setAddMinutes(60);
    setCustomHours("1");
    setCustomMins("0");
  }, [target?.seatBookingId]);

  if (!target) return null;

  const elapsedMin = Math.ceil((target.playSeconds ?? 0) / 60);
  const baseMin = Math.max(target.plannedMinutes ?? 0, elapsedMin);
  const previewTotal = Math.min(1440, baseMin + addMinutes);

  const applyPreset = (mins: number) => {
    setAddMinutes(mins);
    setCustomHours(String(Math.floor(mins / 60)));
    setCustomMins(String(mins % 60));
  };

  const syncCustom = (hStr: string, mStr: string) => {
    setCustomHours(hStr);
    setCustomMins(mStr);
    const h = Number.parseInt(hStr || "0", 10) || 0;
    const m = Number.parseInt(mStr || "0", 10) || 0;
    setAddMinutes(Math.max(0, Math.min(720, h * 60 + m)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addMinutes < 1 || addMinutes > 720) {
      toast.error("Enter between 1 minute and 12 hours to extend.");
      return;
    }
    try {
      const res = await extendMutation.mutateAsync({
        seatBookingId: target.seatBookingId,
        addMinutes,
      });
      toast.success(
        `Extended ${target.playerCode} (${target.playerName}) by +${formatCallTime(addMinutes)} → ${res.callTimeLabel || formatCallTime(previewTotal)}.${res.resumedFromCallTime ? " Timer resumed!" : ""}`
      );
      await onExtended?.();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not extend Call Time.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Extend Call Time for ${target.playerName}`}
    >
      <div
        className="fixed inset-0 bg-[#111827]/50 backdrop-blur-[2px]"
        onClick={extendMutation.isPending ? undefined : onClose}
        aria-hidden="true"
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-md space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#FDF2F4] text-[#A84D5F]">
              <Timer className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-[#111827]">
                {target.callTimeDone ? "Call Time Done · Extend Timer" : "Extend Call Time"}
              </h3>
              <p className="text-xs text-[#4B5563]">
                {target.playerCode} · {target.playerName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={extendMutation.isPending}
            className="cursor-pointer rounded-lg p-1.5 text-[#6B7280] hover:bg-[#FDF2F4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 text-center text-xs">
          <div>
            <p className="text-[10px] font-semibold uppercase text-[#6B7280]">Current</p>
            <p className="font-mono font-bold text-[#111827]">
              {formatCallTime(target.plannedMinutes)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase text-[#6B7280]">Played</p>
            <p className="font-mono font-bold text-[#A84D5F]">
              {formatCallTime(elapsedMin)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase text-[#6B7280]">New Total</p>
            <p className="font-mono font-extrabold text-emerald-700">
              {formatCallTime(previewTotal)}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[#A84D5F]">
            Quick Add Time
          </p>
          <div className="flex flex-wrap gap-1.5">
            {EXTEND_PRESETS.map((p) => (
              <button
                key={p.minutes}
                type="button"
                onClick={() => applyPreset(p.minutes)}
                className={`cursor-pointer rounded-lg border px-2.5 py-1.5 font-mono text-xs font-bold transition ${
                  addMinutes === p.minutes
                    ? "border-[#C9687A] bg-[#C9687A] text-white"
                    : "border-[#E5E7EB] bg-white text-[#374151] hover:border-[#C9687A]"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 text-xs font-semibold text-[#374151]">
            Add Hours
            <input
              type="number"
              min={0}
              max={12}
              value={customHours}
              onChange={(e) => syncCustom(e.target.value, customMins)}
              className="h-9 w-full rounded-xl border border-[#E5E7EB] px-3 font-mono font-bold outline-none focus:border-[#C9687A]"
            />
          </label>
          <label className="space-y-1 text-xs font-semibold text-[#374151]">
            Add Minutes
            <input
              type="number"
              min={0}
              max={59}
              value={customMins}
              onChange={(e) => syncCustom(customHours, e.target.value)}
              className="h-9 w-full rounded-xl border border-[#E5E7EB] px-3 font-mono font-bold outline-none focus:border-[#C9687A]"
            />
          </label>
        </div>

        {target.callTimeDone && (
          <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-900">
            Extending automatically resumes this player’s timer on the Leaderboard and GR dashboards.
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={extendMutation.isPending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            isLoading={extendMutation.isPending}
            disabled={addMinutes < 1}
            leftIcon={<PlusCircle className="h-4 w-4" />}
          >
            Extend +{formatCallTime(addMinutes)}
          </Button>
        </div>
      </form>
    </div>
  );
}

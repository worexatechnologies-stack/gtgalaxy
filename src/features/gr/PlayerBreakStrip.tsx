"use client";

import * as React from "react";
import { ArrowLeftRight, LogOut, Pause, Play, PlusCircle, Timer } from "lucide-react";
import { toast } from "sonner";
import { Button, StatusBadge } from "@/components/ui";
import { formatCallTime } from "@/features/gr/CallTimePicker";
import {
  ChangeSeatModal,
  type ChangeSeatTarget,
} from "@/features/gr/ChangeSeatModal";
import {
  ExtendCallTimeModal,
  type ExtendCallTimeTarget,
} from "@/features/gr/ExtendCallTimeModal";
import {
  ReleaseSeatModal,
  type ReleaseSeatTarget,
} from "@/features/gr/ReleaseSeatModal";
import {
  useActiveBreaksQuery,
  useToggleBreakMutation,
  type ActiveBreakPlayer,
} from "@/hooks/useAccountingQueries";
import { useAuthStore } from "@/store";

function fmtDur(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function PlayerBreakStrip({
  tableId,
  compact = false,
  onChanged,
}: {
  tableId?: string;
  compact?: boolean;
  onChanged?: () => void | Promise<void>;
}) {
  const user = useAuthStore((s) => s.user);
  const canBreak =
    user?.role === "DEALER" ||
    user?.role === "GAME_RUNNER" ||
    user?.role === "RECEPTIONIST" ||
    user?.role === "SUPER_ADMIN";
  const canChangeSeat =
    user?.role === "DEALER" ||
    user?.role === "GAME_RUNNER" ||
    user?.role === "SUPER_ADMIN";
  const canQuit =
    user?.role === "GAME_RUNNER" || user?.role === "SUPER_ADMIN";

  const { data: players = [] } = useActiveBreaksQuery(canBreak);
  const toggleBreakMutation = useToggleBreakMutation();
  const [busyId, setBusyId] = React.useState("");
  const [seatTarget, setSeatTarget] = React.useState<ChangeSeatTarget | null>(null);
  const [extendTarget, setExtendTarget] = React.useState<ExtendCallTimeTarget | null>(null);
  const [quitTarget, setQuitTarget] = React.useState<ReleaseSeatTarget | null>(null);

  const visible = React.useMemo(() => {
    if (!tableId) return players;
    return players.filter((p) => p.tableId === tableId);
  }, [players, tableId]);

  const toggleBreak = async (p: ActiveBreakPlayer) => {
    if (!canBreak || busyId) return;
    setBusyId(p.seatBookingId);
    try {
      await toggleBreakMutation.mutateAsync({
        seatBookingId: p.seatBookingId,
        onBreak: p.onBreak,
      });
      toast.success(
        p.onBreak
          ? `${p.playerCode} · ${p.playerName} resumed play (timer running).`
          : `${p.playerCode} · ${p.playerName} on break (timer paused).`
      );
      await onChanged?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Break action failed.");
    } finally {
      setBusyId("");
    }
  };

  if (!canBreak) return null;

  return (
    <div className="rounded-2xl border border-[#E5E7EB] bg-white">
      <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#111827]">
          <Timer className="h-3.5 w-3.5 text-[#A84D5F]" />
          <span>Call Time &amp; Break Controls ({visible.length})</span>
        </div>
        <span className="text-[10px] text-[#6B7280]">
          {visible.filter((p) => p.callTimeDone).length} time up ·{" "}
          {visible.filter((p) => p.onBreak).length} paused
        </span>
      </div>

      {visible.length === 0 ? (
        <p className="px-4 py-4 text-center text-[11px] text-[#6B7280]">
          No checked-in players{tableId ? " at this table" : ""} right now.
        </p>
      ) : (
        <div
          className={`gt-scroll divide-y divide-[#E5E7EB] ${compact ? "max-h-56" : ""}`}
        >
          {visible.map((p) => {
            const isTimeUp = Boolean(
              p.callTimeDone ||
                (p.plannedMinutes &&
                  p.plannedMinutes > 0 &&
                  p.playSeconds >= p.plannedMinutes * 60)
            );
            const leftSec =
              p.plannedMinutes && p.plannedMinutes > 0
                ? Math.max(0, p.plannedMinutes * 60 - p.playSeconds)
                : null;
            return (
              <div
                key={p.seatBookingId}
                className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs ${
                  isTimeUp ? "bg-red-50/75" : ""
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded border border-[#F0B8C2] bg-[#FDF2F4] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#A84D5F]">
                      {p.playerCode}
                    </span>
                    <span className="truncate font-bold text-[#111827]">{p.playerName}</span>
                    <StatusBadge
                      label={
                        isTimeUp
                          ? "Call Time Done"
                          : p.onBreak
                            ? "Paused"
                            : "Playing"
                      }
                      variant={isTimeUp ? "danger" : p.onBreak ? "warning" : "success"}
                      dot={false}
                    />
                  </div>
                  <p className="mt-0.5 text-[10px] text-[#6B7280]">
                    {p.tableLabel}
                    {p.chairs.length ? ` · ${p.chairs.join(", ")}` : ""} · Played{" "}
                    {fmtDur(p.playSeconds)}
                    {p.plannedMinutes && p.plannedMinutes > 0
                      ? isTimeUp
                        ? ` · Call Time ${formatCallTime(p.plannedMinutes)} DONE`
                        : ` · Call Time ${formatCallTime(p.plannedMinutes)} (${fmtDur(leftSec ?? 0)} left)`
                      : ""}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={isTimeUp ? "primary" : "outline"}
                    disabled={Boolean(busyId)}
                    leftIcon={<PlusCircle className="h-3 w-3" />}
                    onClick={() =>
                      setExtendTarget({
                        seatBookingId: p.seatBookingId,
                        playerCode: p.playerCode,
                        playerName: p.playerName,
                        plannedMinutes: p.plannedMinutes,
                        playSeconds: p.playSeconds,
                        callTimeDone: isTimeUp,
                      })
                    }
                  >
                    Extend
                  </Button>
                  {canChangeSeat && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={Boolean(busyId)}
                      leftIcon={<ArrowLeftRight className="h-3 w-3 text-[#A84D5F]" />}
                      onClick={() =>
                        setSeatTarget({
                          seatBookingId: p.seatBookingId,
                          playerCode: p.playerCode,
                          playerName: p.playerName,
                          tableId: p.tableId,
                          tableLabel: p.tableName || p.tableLabel,
                          chairs: p.chairs,
                        })
                      }
                    >
                      Seat
                    </Button>
                  )}
                  {isTimeUp && canQuit ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={Boolean(busyId)}
                      leftIcon={<LogOut className="h-3 w-3 text-red-600" />}
                      onClick={() =>
                        setQuitTarget({
                          seatBookingId: p.seatBookingId,
                          playerCode: p.playerCode,
                          playerName: p.playerName,
                          tableName: p.tableName || p.tableLabel,
                          chairs: p.chairs,
                        })
                      }
                    >
                      Quit
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant={p.onBreak ? "primary" : "outline"}
                      isLoading={busyId === p.seatBookingId}
                      disabled={Boolean(busyId) || isTimeUp}
                      leftIcon={
                        p.onBreak ? (
                          <Play className="h-3 w-3" />
                        ) : (
                          <Pause className="h-3 w-3" />
                        )
                      }
                      onClick={() => void toggleBreak(p)}
                    >
                      {p.onBreak ? "Unbreak" : "Break"}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ChangeSeatModal
        target={seatTarget}
        onClose={() => setSeatTarget(null)}
        onChanged={onChanged}
      />

      <ExtendCallTimeModal
        target={extendTarget}
        onClose={() => setExtendTarget(null)}
        onExtended={onChanged}
      />

      <ReleaseSeatModal
        target={quitTarget}
        onClose={() => setQuitTarget(null)}
        onReleased={async () => {
          await onChanged?.();
        }}
      />
    </div>
  );
}

"use client";

import * as React from "react";
import {
  Armchair,
  ArrowLeftRight,
  ArrowRight,
  Check,
  MessageSquareText,
  RefreshCw,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import {
  useChangeSeatMutation,
  useSeatMapQuery,
} from "@/hooks/useAccountingQueries";

export interface ChangeSeatTarget {
  seatBookingId: string;
  playerCode: string;
  playerName: string;
  tableId: string;
  tableLabel: string;
  chairs: string[];
}

const QUICK_REASONS = [
  "Player request",
  "Table balancing",
  "Better seat preference",
  "Moving with friends",
  "Table / equipment issue",
] as const;

export function ChangeSeatModal({
  target,
  onClose,
  onChanged,
}: {
  target: ChangeSeatTarget | null;
  onClose: () => void;
  onChanged?: () => void | Promise<void>;
}) {
  const isOpen = Boolean(target);
  const {
    data: tables = [],
    isLoading,
    isFetching,
    refetch,
  } = useSeatMapQuery(isOpen);
  const changeSeatMutation = useChangeSeatMutation();

  const [selectedTableId, setSelectedTableId] = React.useState("");
  const [selectedChairId, setSelectedChairId] = React.useState("");
  const [reason, setReason] = React.useState("");

  React.useEffect(() => {
    if (!target) return;
    setSelectedTableId(target.tableId);
    setSelectedChairId("");
    setReason("");
  }, [target?.seatBookingId, target?.tableId]);

  React.useEffect(() => {
    if (!isOpen || tables.length === 0) return;
    if (!tables.some((t) => t.id === selectedTableId)) {
      const preferred =
        tables.find((t) => t.id === target?.tableId) ??
        tables.find((t) => t.openCount > 0) ??
        tables[0];
      setSelectedTableId(preferred.id);
    }
  }, [isOpen, tables, selectedTableId, target?.tableId]);

  if (!target) return null;

  const activeTable = tables.find((t) => t.id === selectedTableId) ?? null;
  const activeChair =
    activeTable?.chairs.find((c) => c.id === selectedChairId) ?? null;
  const cleanReason = reason.trim();
  const reasonValid = cleanReason.length >= 5 && cleanReason.length <= 300;
  const canSubmit =
    Boolean(activeTable && activeChair) &&
    reasonValid &&
    !changeSeatMutation.isPending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTable || !activeChair || !reasonValid) return;

    try {
      await changeSeatMutation.mutateAsync({
        seatBookingId: target.seatBookingId,
        tableId: activeTable.id,
        chairId: activeChair.id,
        reason: cleanReason,
      });
      toast.success(
        `${target.playerCode} · ${target.playerName} moved to ${activeTable.name} (${activeChair.label}).`
      );
      await onChanged?.();
      onClose();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not change player seat."
      );
    }
  };

  const currentSeatText = `${target.tableLabel}${
    target.chairs.length ? ` · ${target.chairs.join(", ")}` : ""
  }`;

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Change seat for ${target.playerName}`}
    >
      <div
        className="fixed inset-0 bg-[#111827]/55 backdrop-blur-[2px]"
        onClick={changeSeatMutation.isPending ? undefined : onClose}
        aria-hidden="true"
      />

      <form
        onSubmit={handleSubmit}
        className="relative z-10 flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#E5E7EB] bg-[#FDF2F4]/70 px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#C9687A] text-white shadow-sm">
              <ArrowLeftRight className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[#111827]">
                Change Player Seat
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="rounded border border-[#F0B8C2] bg-white px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#A84D5F]">
                  {target.playerCode}
                </span>
                <span className="font-semibold text-[#111827]">
                  {target.playerName}
                </span>
                <span className="text-[#9CA3AF]">•</span>
                <span className="text-[#4B5563]">
                  Current: <strong className="text-[#111827]">{currentSeatText}</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching || changeSeatMutation.isPending}
              title="Refresh live seats"
              className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg border border-[#E5E7EB] bg-white text-[#4B5563] transition hover:border-[#F0B8C2] hover:text-[#A84D5F] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={changeSeatMutation.isPending}
              aria-label="Close modal"
              className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg border border-[#E5E7EB] bg-white text-[#4B5563] transition hover:bg-[#F3F4F6] disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Step 1: Table Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#A84D5F]">
                1. Choose Target Table
              </p>
              <span className="text-[11px] text-[#6B7280]">
                {tables.reduce((s, t) => s + t.openCount, 0)} open seats club-wide
              </span>
            </div>

            {isLoading ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-14 animate-pulse rounded-xl bg-[#FDF2F4]"
                  />
                ))}
              </div>
            ) : tables.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] px-4 py-6 text-center text-xs text-[#6B7280]">
                No active tables found.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {tables.map((t) => {
                  const active = t.id === selectedTableId;
                  const isCurrentTable = t.id === target.tableId;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setSelectedTableId(t.id);
                        setSelectedChairId("");
                      }}
                      className={`cursor-pointer rounded-xl border px-3 py-2.5 text-left transition ${
                        active
                          ? "border-[#C9687A] bg-[#FDF2F4] ring-2 ring-[#C9687A]/20"
                          : "border-[#E5E7EB] bg-white hover:border-[#F0B8C2]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate text-xs font-bold text-[#111827]">
                          {t.name}
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                            t.openCount > 0
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-gray-100 text-gray-500"
                          }`}
                        >
                          {t.openCount > 0 ? `${t.openCount} open` : "Full"}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[10px] text-[#6B7280]">
                        {t.zone} · {t.stakes}
                        {isCurrentTable ? " · Current" : ""}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Step 2: Seat Grid */}
          {activeTable && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#A84D5F]">
                  2. Pick Open Seat on {activeTable.name}
                </p>
                <div className="flex items-center gap-3 text-[10px] text-[#6B7280]">
                  <span className="flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm border border-[#E5E7EB] bg-white" />
                    Open
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm border border-amber-300 bg-amber-50" />
                    Current
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm border border-gray-200 bg-gray-100" />
                    Occupied
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {activeTable.chairs.map((chair) => {
                  const isMine =
                    chair.occupiedBy?.bookingId === target.seatBookingId;
                  const isOccupiedOther = chair.occupied && !isMine;
                  const isSelected = chair.id === selectedChairId;

                  return (
                    <button
                      key={chair.id}
                      type="button"
                      disabled={chair.occupied}
                      onClick={() => setSelectedChairId(chair.id)}
                      className={`relative flex min-h-[68px] flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition ${
                        isSelected
                          ? "cursor-pointer border-[#C9687A] bg-[#FDF2F4] ring-2 ring-[#C9687A]/25"
                          : isMine
                            ? "cursor-not-allowed border-amber-300 bg-amber-50/75"
                            : isOccupiedOther
                              ? "cursor-not-allowed border-[#E5E7EB] bg-[#F3F4F6] opacity-75"
                              : "cursor-pointer border-[#E5E7EB] bg-white hover:border-[#C9687A] hover:bg-[#FDF2F4]/40"
                      }`}
                    >
                      {isSelected && (
                        <span className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-[#C9687A] text-white">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      )}
                      <Armchair
                        className={`h-4 w-4 ${
                          isSelected
                            ? "text-[#A84D5F]"
                            : isMine
                              ? "text-amber-700"
                              : isOccupiedOther
                                ? "text-gray-400"
                                : "text-emerald-600"
                        }`}
                      />
                      <span className="mt-1 text-[11px] font-bold text-[#111827]">
                        {chair.label}
                      </span>
                      <span
                        className={`mt-0.5 max-w-full truncate text-[9px] font-semibold ${
                          isMine
                            ? "text-amber-800"
                            : isOccupiedOther
                              ? "text-gray-500"
                              : "text-emerald-700"
                        }`}
                      >
                        {isMine
                          ? "Current"
                          : isOccupiedOther
                            ? chair.occupiedBy?.playerCode ?? "Busy"
                            : "Available"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Live Move Summary */}
          {activeTable && activeChair && (
            <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[#F0B8C2] bg-[#FDF2F4]/70 px-3.5 py-2.5 text-xs">
              <span className="rounded-lg bg-white px-2.5 py-1 font-semibold text-[#374151] shadow-sm">
                {currentSeatText}
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-[#A84D5F]" />
              <span className="rounded-lg bg-[#C9687A] px-2.5 py-1 font-bold text-white shadow-sm">
                {activeTable.name} · {activeChair.label}
              </span>
            </div>
          )}

          {/* Step 3: Mandatory Reason Message */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="seat-change-reason"
                className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#A84D5F]"
              >
                <MessageSquareText className="h-3.5 w-3.5" />
                3. Reason for Seat Change *
              </label>
              <span
                className={`font-mono text-[10px] ${
                  cleanReason.length >= 5
                    ? "text-emerald-700"
                    : "text-[#6B7280]"
                }`}
              >
                {cleanReason.length} / 300 (min 5)
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {QUICK_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    reason === preset
                      ? "border-[#C9687A] bg-[#FDF2F4] text-[#A84D5F]"
                      : "border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#F0B8C2]"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <textarea
              id="seat-change-reason"
              rows={2}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Write why this player is moving seats (saved in audit log & sent to Reception, Cashier, and Player)..."
              className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#C9687A] focus:outline-none focus:ring-2 focus:ring-[#C9687A]/20"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] bg-[#F8FAFC] px-5 py-3.5">
          <p className="text-[10px] text-[#6B7280]">
            Updates live across Floor, Cashier, Kitchen, GR, Dealer, and Player.
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={changeSeatMutation.isPending}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={changeSeatMutation.isPending}
              disabled={!canSubmit}
              leftIcon={<ArrowLeftRight className="h-3.5 w-3.5" />}
            >
              Confirm Seat Change
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

"use client";

import * as React from "react";
import { AlertTriangle, LogOut, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui";

export interface ReleaseSeatTarget {
  seatBookingId: string;
  playerName: string;
  playerCode: string;
  tableName: string;
  chairs: string[];
  zone?: string;
}

export function ReleaseSeatModal({
  target,
  onClose,
  onReleased,
}: {
  target: ReleaseSeatTarget | null;
  onClose: () => void;
  onReleased: () => Promise<void> | void;
}) {
  const [note, setNote] = React.useState("");
  const [overrideReason, setOverrideReason] = React.useState("");
  const [blockerMsg, setBlockerMsg] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    setNote("");
    setOverrideReason("");
    setBlockerMsg("");
  }, [target?.seatBookingId]);

  if (!target) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/chip-custody/bookings/${target.seatBookingId}/release-seat`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            ...(note.trim() ? { note: note.trim() } : {}),
            ...(overrideReason.trim()
              ? { overrideReason: overrideReason.trim() }
              : {}),
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        releasedChairs?: string[];
        promotedWaitlist?: Array<{
          memberName: string;
          chairLabel: string;
          tableLabel: string;
        }>;
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        const msg =
          data.message || data.error || "Could not release seat right now.";
        if (res.status === 409 && msg.toLowerCase().includes("override reason")) {
          setBlockerMsg(msg);
          return;
        }
        throw new Error(msg);
      }
      const promoted = data.promotedWaitlist?.[0];
      if (promoted) {
        toast.success(
          `${target.playerName} released. Queue #1 (${promoted.memberName}) moved into ${promoted.chairLabel} on ${promoted.tableLabel}!`
        );
      } else {
        toast.success(
          `Seat released for ${target.playerName} (${target.chairs.join(", ") || target.tableName} is now free).`
        );
      }
      await onReleased();
      onClose();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not release seat."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Release seat for ${target.playerName}`}
    >
      <div
        className="fixed inset-0 bg-[#111827]/50 backdrop-blur-[2px]"
        onClick={submitting ? undefined : onClose}
        aria-hidden="true"
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-red-50 text-red-600">
              <LogOut className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-[#111827]">
                Release Seat (Player Quit)
              </h3>
              <p className="mt-0.5 text-xs text-[#4B5563]">
                {target.playerName} ({target.playerCode}) · {target.tableName}
                {target.chairs.length ? ` (${target.chairs.join(", ")})` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            disabled={submitting}
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-[#6B7280] hover:bg-[#FDF2F4] disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#4B5563]">
          Releasing the seat checks this player out, stops their play timer, frees{" "}
          <strong className="text-[#111827]">
            {target.chairs.join(", ") || "the chair"}
          </strong>
          , and auto-promotes Queue #1 if someone is waiting.
        </p>

        {blockerMsg && (
          <div className="mt-3 space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <p>{blockerMsg}</p>
            </div>
            <div>
              <label
                htmlFor="gr-release-override"
                className="block text-[11px] font-semibold text-amber-950"
              >
                Override Reason (min 5 chars) <span className="text-red-600">*</span>
              </label>
              <input
                id="gr-release-override"
                required
                minLength={5}
                maxLength={280}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g. Cashier verifying leftover return now, player leaving table"
                className="mt-1 h-9 w-full rounded-lg border border-amber-300 bg-white px-2.5 text-xs text-[#111827] outline-none focus:border-[#C9687A]"
              />
            </div>
          </div>
        )}

        <div className="mt-3 space-y-1">
          <label
            htmlFor="gr-release-note"
            className="text-xs font-semibold text-[#374151]"
          >
            Note <span className="text-[#6B7280]">(optional)</span>
          </label>
          <input
            id="gr-release-note"
            maxLength={280}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Player finished session & left"
            className="h-9 w-full rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs text-[#111827] outline-none focus:border-[#C9687A]"
          />
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            isLoading={submitting}
            disabled={
              submitting ||
              (Boolean(blockerMsg) && overrideReason.trim().length < 5)
            }
            leftIcon={<LogOut className="h-3.5 w-3.5" />}
          >
            {blockerMsg ? "Override & Release Seat" : "Confirm Release Seat"}
          </Button>
        </div>
      </form>
    </div>
  );
}

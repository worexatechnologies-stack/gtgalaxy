"use client";

import * as React from "react";
import { Coins, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { TOKEN_CONVERSION_RATE_INR } from "./types";

export interface AllocationBookingContext {
  bookingId: string;
  playerName: string;
  tableLabel: string;
  zone?: string;
  chairs?: string[];
  checkedInAt: string;
}

interface TokenAllocationModalProps {
  booking: AllocationBookingContext | null;
  onClose: () => void;
  onAllocated: () => void | Promise<void>;
}

const PRESET_AMOUNTS = [10000, 20000, 30000] as const;

export function TokenAllocationModal({
  booking,
  onClose,
  onAllocated,
}: TokenAllocationModalProps) {
  const [amountInput, setAmountInput] = React.useState("10000");
  const [paymentReference, setPaymentReference] = React.useState("");
  const [note, setNote] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    if (!booking) return;
    setAmountInput("10000");
    setPaymentReference("");
    setNote("");
    setError("");
  }, [booking]);

  if (!booking) return null;

  const parsedAmount = Number(amountInput.trim());
  const isValidAmount =
    Number.isInteger(parsedAmount) &&
    parsedAmount >= TOKEN_CONVERSION_RATE_INR &&
    parsedAmount % TOKEN_CONVERSION_RATE_INR === 0 &&
    parsedAmount <= 10_000_000;
  const computedTokens = isValidAmount
    ? parsedAmount / TOKEN_CONVERSION_RATE_INR
    : 0;

  const handleConfirm = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!isValidAmount) {
      setError(
        `Enter a whole amount in multiples of ₹${TOKEN_CONVERSION_RATE_INR} (minimum ₹${TOKEN_CONVERSION_RATE_INR}).`
      );
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/tokens/allocate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          seatBookingId: booking.bookingId,
          amountInr: parsedAmount,
          paymentReference: paymentReference.trim() || undefined,
          note: note.trim() || undefined,
        }),
      });
      const result = (await response.json()) as {
        tokensAllocated?: number;
        error?: string;
        message?: string;
        allocation?: { tokensAllocated: number; amountInr: number };
      };
      if (!response.ok) {
        throw new Error(
          result.message || result.error || "Could not allocate tokens."
        );
      }
      const qty = result.allocation?.tokensAllocated ?? computedTokens;
      toast.success(
        `Allocated ${qty} chip tokens (₹${parsedAmount.toLocaleString("en-IN")}) to ${booking.playerName}.`
      );
      await onAllocated();
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not allocate tokens.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="How much would you like to spend?"
    >
      <div
        className="fixed inset-0 bg-[#111827]/55 backdrop-blur-[2px]"
        onClick={submitting ? undefined : onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-[0_24px_60px_-16px_rgba(15,23,42,0.34)]">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#C9687A] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/15">
              <Coins className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold leading-tight">
                How much would you like to spend?
              </h2>
              <p className="text-[11px] text-white/80">
                Physical chip token allocation after check-in
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close token allocation popup"
            className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="space-y-4 p-5">
          {/* Booking summary */}
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#F6D8DD] bg-[#F8FAFC] p-3 text-xs">
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wide text-[#6B7280]">
                Player
              </p>
              <p className="mt-0.5 font-semibold text-[#111827]">
                {booking.playerName}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wide text-[#6B7280]">
                Booking ID
              </p>
              <p className="mt-0.5 font-mono text-[11px] font-semibold text-[#A84D5F]">
                {booking.bookingId.slice(0, 8).toUpperCase()}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wide text-[#6B7280]">
                Table / Game
              </p>
              <p className="mt-0.5 font-medium text-[#111827]">
                {booking.zone ? `${booking.zone} · ` : ""}
                {booking.tableLabel}
                {booking.chairs?.length ? ` (${booking.chairs.join(", ")})` : ""}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wide text-[#6B7280]">
                Check-in Time
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-[#111827]">
                {new Date(booking.checkedInAt).toLocaleTimeString("en-IN", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })}
              </p>
            </div>
          </div>

          {/* Preset pills */}
          <div className="space-y-1.5">
            <span className="block text-[11px] font-semibold text-[#4B5563]">
              Quick Presets (₹100 = 1 chip token)
            </span>
            <div className="grid grid-cols-3 gap-2">
              {PRESET_AMOUNTS.map((preset) => {
                const active = parsedAmount === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setAmountInput(String(preset));
                      setError("");
                    }}
                    className={`rounded-xl border px-2 py-2 text-center transition cursor-pointer ${
                      active
                        ? "border-[#C9687A] bg-[#C9687A] text-white shadow-xs"
                        : "border-[#E5E7EB] bg-[#F8FAFC] text-[#111827] hover:border-[#C9687A]"
                    }`}
                  >
                    <p className="font-mono text-xs font-bold">
                      ₹{preset.toLocaleString("en-IN")}
                    </p>
                    <p
                      className={`text-[10px] ${
                        active ? "text-white/85" : "text-[#A84D5F]"
                      }`}
                    >
                      {preset / TOKEN_CONVERSION_RATE_INR} tokens
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom amount input */}
          <label className="block space-y-1.5 text-xs font-semibold text-[#111827]">
            Amount to spend (₹ INR)
            <input
              type="number"
              min={TOKEN_CONVERSION_RATE_INR}
              step={TOKEN_CONVERSION_RATE_INR}
              inputMode="numeric"
              required
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value);
                setError("");
              }}
              placeholder="e.g. 10000"
              className="h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 font-mono text-base font-bold text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white focus:ring-2 focus:ring-[#C9687A]/20"
            />
          </label>

          {/* Live token calculation box */}
          <div className="flex items-center justify-between rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] px-4 py-3">
            <div>
              <p className="text-[11px] font-medium text-[#4B5563]">
                Conversion: ₹100 = 1 token
              </p>
              <p className="text-xs font-semibold text-[#A84D5F]">
                {isValidAmount
                  ? `₹${parsedAmount.toLocaleString("en-IN")} → ${computedTokens} chip tokens`
                  : "Enter multiple of ₹100"}
              </p>
            </div>
            <span className="font-mono text-2xl font-bold text-[#A84D5F] tabular-nums">
              {isValidAmount ? computedTokens : "—"}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-[11px] font-medium text-[#4B5563]">
              Payment Ref (optional)
              <input
                maxLength={80}
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder="UPI / Receipt ref"
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 text-xs text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white"
              />
            </label>
            <label className="block space-y-1 text-[11px] font-medium text-[#4B5563]">
              Note (optional)
              <input
                maxLength={200}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional remarks"
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 text-xs text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white"
              />
            </label>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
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
              disabled={!isValidAmount || submitting}
              leftIcon={<Coins className="h-4 w-4" />}
            >
              Confirm Token Allocation
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

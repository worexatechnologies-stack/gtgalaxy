"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ExternalLink, LogOut, ShieldAlert, X } from "lucide-react";
import { toast } from "sonner";
import { Button, ErrorBanner, Skeleton } from "@/components/ui";
import { formatChips } from "@/lib/currencyDisplay";

export interface ReleaseSeatTarget {
  seatBookingId: string;
  playerName: string;
  playerCode: string;
  tableName: string;
  chairs: string[];
  zone?: string;
}

interface QuitBlocker {
  key: string;
  label: string;
  count: number;
  detail: string;
  href: string;
  isChipBlocker: boolean;
}

interface QuitCheckData {
  chipsEverGiven: boolean;
  verifiedBuyInCount: number;
  sessionBuyInInr: number;
  issuedTokens: number;
  returnedTokens: number;
  sessionBalanceInr: number;
  sessionBalanceTokens: number;
  unissuedRequestsCount: number;
  pendingHandoversCount: number;
  pendingReturnsCount: number;
  pendingWithdrawalsCount: number;
  openFoodCount: number;
  hasChipBlocker: boolean;
  canQuit: boolean;
  blockers: QuitBlocker[];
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
  const [checking, setChecking] = React.useState(false);
  const [checkError, setCheckError] = React.useState<string | null>(null);
  const [check, setCheck] = React.useState<QuitCheckData | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const runQuitCheck = React.useCallback(async (bookingId: string) => {
    setChecking(true);
    setCheckError(null);
    try {
      const res = await fetch(`/api/chip-custody/bookings/${bookingId}/quit-check`, {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as QuitCheckData & {
        message?: string;
      };
      if (!res.ok) {
        throw new Error(data.message || `Could not check chip clearance (${res.status}).`);
      }
      setCheck(data);
    } catch (err) {
      setCheck(null);
      setCheckError(
        err instanceof Error ? err.message : "Could not check chip clearance."
      );
    } finally {
      setChecking(false);
    }
  }, []);

  React.useEffect(() => {
    setNote("");
    setOverrideReason("");
    setCheck(null);
    setCheckError(null);
    if (target?.seatBookingId) {
      void runQuitCheck(target.seatBookingId);
    }
  }, [runQuitCheck, target?.seatBookingId]);

  if (!target) return null;

  const hasChipBlocker = Boolean(check?.hasChipBlocker);
  const needsFoodOverride = Boolean(
    check && !check.hasChipBlocker && check.openFoodCount > 0
  );
  const submitDisabled =
    submitting ||
    checking ||
    Boolean(checkError) ||
    !check ||
    hasChipBlocker ||
    (needsFoodOverride && overrideReason.trim().length < 5);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitDisabled) return;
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
        blockers?: QuitBlocker[];
      };
      if (!res.ok) {
        if (res.status === 409) {
          void runQuitCheck(target.seatBookingId);
        }
        throw new Error(data.message || data.error || "Could not release seat right now.");
      }
      const promoted = data.promotedWaitlist?.[0];
      if (promoted) {
        toast.success(
          `${target.playerName} quit & seat released. Queue #1 (${promoted.memberName}) moved into ${promoted.chairLabel} on ${promoted.tableLabel}!`
        );
      } else {
        toast.success(
          `${target.playerName} quit & seat released (${target.chairs.join(", ") || target.tableName} is now free).`
        );
      }
      await onReleased();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not quit player.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Quit player ${target.playerName}`}
    >
      <div
        className="fixed inset-0 bg-[#111827]/50 backdrop-blur-[2px]"
        onClick={submitting ? undefined : onClose}
        aria-hidden="true"
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#E5E7EB] bg-[#FDF2F4]/55 p-4">
          <div className="flex items-start gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-red-50 text-red-600">
              <LogOut className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-[#111827]">
                Quit Player · Chip Clearance Check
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
            className="cursor-pointer rounded-lg p-1.5 text-[#6B7280] hover:bg-white disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="gt-scroll flex-1 space-y-3.5 p-4">
          {checking ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full rounded-xl" />
              <Skeleton className="h-9 w-full rounded-xl" />
              <Skeleton className="h-9 w-full rounded-xl" />
              <Skeleton className="h-9 w-full rounded-xl" />
            </div>
          ) : checkError ? (
            <ErrorBanner
              title="Could not verify chip clearance"
              message={checkError}
              onRetry={() => void runQuitCheck(target.seatBookingId)}
            />
          ) : check ? (
            <>
              {/* Chip Summary Header */}
              <div
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                  check.hasChipBlocker
                    ? "border-red-300 bg-red-50 text-red-950"
                    : "border-emerald-200 bg-emerald-50 text-emerald-950"
                }`}
              >
                {check.hasChipBlocker ? (
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-bold">
                    {check.hasChipBlocker
                      ? "Cannot Quit Yet — Chips / Settlements Not Cleared"
                      : !check.chipsEverGiven
                        ? "Cleared — No Chips Were Given"
                        : "Cleared — All Chips Settled / 0 Balance"}
                  </p>
                  <p className="mt-0.5 text-[11px] opacity-90">
                    {check.chipsEverGiven
                      ? `Issued: ${formatChips(check.issuedTokens)} · Returned: ${formatChips(check.returnedTokens)} · Balance: ${formatChips(check.sessionBalanceTokens)}`
                      : "Player did not take any chips during this session."}
                  </p>
                </div>
              </div>

              {/* 5-Point Clearance Checklist */}
              <div className="divide-y divide-[#E5E7EB] overflow-hidden rounded-xl border border-[#E5E7EB] bg-white text-xs">
                {[
                  {
                    label: "Remaining Playable Balance",
                    ok: check.sessionBalanceTokens === 0,
                    value:
                      check.sessionBalanceTokens === 0
                        ? "0 chips (Clear)"
                        : `${formatChips(check.sessionBalanceTokens)} active`,
                    href: "/gr/returns",
                    actionLabel: "Off Load →",
                  },
                  {
                    label: "Open Chip Requests",
                    ok: check.unissuedRequestsCount === 0,
                    value:
                      check.unissuedRequestsCount === 0
                        ? "None (Clear)"
                        : `${check.unissuedRequestsCount} pending`,
                    href: "/gr/history",
                    actionLabel: "View →",
                  },
                  {
                    label: "Pending GR Handovers",
                    ok: check.pendingHandoversCount === 0,
                    value:
                      check.pendingHandoversCount === 0
                        ? "None (Clear)"
                        : `${check.pendingHandoversCount} waiting`,
                    href: "/gr/handover",
                    actionLabel: "Handover →",
                  },
                  {
                    label: "Pending Off Loading / Returns",
                    ok: check.pendingReturnsCount === 0 && check.pendingWithdrawalsCount === 0,
                    value:
                      check.pendingReturnsCount === 0 && check.pendingWithdrawalsCount === 0
                        ? "None (Clear)"
                        : `${check.pendingReturnsCount + check.pendingWithdrawalsCount} pending`,
                    href: "/gr/returns",
                    actionLabel: "Open →",
                  },
                  {
                    label: "Open Food / Drink Orders",
                    ok: check.openFoodCount === 0,
                    value:
                      check.openFoodCount === 0
                        ? "None (Clear)"
                        : `${check.openFoodCount} open`,
                    href: "/orders",
                    actionLabel: "Orders →",
                  },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-2 px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {row.ok ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                      )}
                      <span className="truncate font-semibold text-[#111827]">
                        {row.label}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`font-mono text-[11px] font-bold ${
                          row.ok ? "text-emerald-700" : "text-red-700"
                        }`}
                      >
                        {row.value}
                      </span>
                      {!row.ok && (
                        <Link
                          href={row.href}
                          onClick={onClose}
                          className="inline-flex items-center gap-0.5 rounded-md border border-[#F0B8C2] bg-[#FDF2F4] px-2 py-0.5 text-[10px] font-bold text-[#A84D5F] hover:bg-[#C9687A] hover:text-white"
                        >
                          {row.actionLabel}
                          <ExternalLink className="h-2.5 w-2.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {needsFoodOverride && (
                <div className="space-y-1.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                  <label
                    htmlFor="gr-release-override"
                    className="block font-semibold"
                  >
                    Food order override reason (min 5 chars){" "}
                    <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="gr-release-override"
                    required
                    minLength={5}
                    maxLength={280}
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="e.g. Player taking order to lounge"
                    className="h-9 w-full rounded-lg border border-amber-300 bg-white px-2.5 text-xs text-[#111827] outline-none focus:border-[#C9687A]"
                  />
                </div>
              )}

              {!hasChipBlocker && (
                <div className="space-y-1">
                  <label
                    htmlFor="gr-release-note"
                    className="text-xs font-semibold text-[#374151]"
                  >
                    Quit note <span className="text-[#6B7280]">(optional)</span>
                  </label>
                  <input
                    id="gr-release-note"
                    maxLength={280}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g. Finished Call Time & quit"
                    className="h-9 w-full rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs text-[#111827] outline-none focus:border-[#C9687A]"
                  />
                </div>
              )}
            </>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={checking || submitting}
            onClick={() => void runQuitCheck(target.seatBookingId)}
          >
            Re-check
          </Button>
          <div className="flex items-center gap-2">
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
              disabled={submitDisabled}
              leftIcon={<LogOut className="h-3.5 w-3.5" />}
            >
              {hasChipBlocker ? "Clear Chips First" : "Confirm Quit Player"}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

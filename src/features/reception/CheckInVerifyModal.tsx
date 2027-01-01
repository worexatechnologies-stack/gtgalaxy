"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { Button, StatusBadge } from "@/components/ui";

export interface CheckInVerifyBooking {
  id: string;
  bookingCode?: string;
  playerCode?: string;
  userId: string;
  fullName: string;
  phone: string;
  email: string;
  kycStatus: string;
  profilePhotoUrl: string | null;
  zone: "VIP" | "NORMAL";
  tableName: string;
  tableNumber: string;
  chairs: string[];
  requestedAt: string;
  documents?: Array<{
    field: string;
    label: string;
    fileName: string;
    url: string;
  }>;
}

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") || "M"
  );
}

export function CheckInVerifyModal({
  booking,
  busy,
  onClose,
  onConfirm,
  onPreviewDoc,
}: {
  booking: CheckInVerifyBooking | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: (bookingId: string) => void | Promise<void>;
  onPreviewDoc?: (guestName: string, doc: NonNullable<CheckInVerifyBooking["documents"]>[number]) => void;
}) {
  if (!booking) return null;

  const isKycApproved = booking.kycStatus === "APPROVED";
  const bookingCode = booking.bookingCode || booking.id.slice(0, 8).toUpperCase();
  const playerCode = booking.playerCode || `PK-${booking.userId.slice(0, 6).toUpperCase()}`;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Verify guest and check in"
    >
      <div
        className="fixed inset-0 bg-[#111827]/50 backdrop-blur-[2px]"
        onClick={busy ? undefined : onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-lg overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-[0_24px_60px_-16px_rgba(15,23,42,0.34)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#C9687A] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/15">
              <UserCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold leading-tight">
                Verify &amp; Check-In Guest
              </h2>
              <p className="text-[11px] text-white/85">
                Confirm identity, KYC status &amp; assigned seat before entry
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close verification modal"
            className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Guest Identity */}
          <div className="flex items-center gap-3.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5">
            <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[#F0B8C2] bg-[#C9687A] text-white">
              {booking.profilePhotoUrl ? (
                <Image
                  src={booking.profilePhotoUrl}
                  alt={booking.fullName}
                  width={56}
                  height={56}
                  unoptimized
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="grid h-full w-full place-items-center text-base font-bold">
                  {initials(booking.fullName)}
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-[#111827]">
                {booking.fullName}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] font-semibold">
                <span className="rounded bg-[#FDF2F4] px-1.5 py-0.5 text-[#A84D5F]">
                  {playerCode}
                </span>
                <span className="rounded border border-[#E5E7EB] bg-white px-1.5 py-0.5 text-[#4B5563]">
                  Booking #{bookingCode}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#4B5563]">
                +91 {booking.phone || "—"}
                {booking.email ? ` · ${booking.email}` : ""}
              </p>
            </div>
          </div>

          {/* 2-Card Verification Checks */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* KYC Verification */}
            <div
              className={`rounded-xl border p-3.5 ${
                isKycApproved
                  ? "border-emerald-200 bg-emerald-50/60"
                  : "border-amber-200 bg-amber-50/70"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#4B5563]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#C9687A]" />
                  KYC Status
                </span>
                <StatusBadge
                  label={isKycApproved ? "Approved" : booking.kycStatus}
                  variant={isKycApproved ? "success" : "warning"}
                />
              </div>
              {isKycApproved ? (
                <p className="mt-2 flex items-center gap-1 text-xs font-medium text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Verified &amp; cleared for entry
                </p>
              ) : (
                <div className="mt-2 space-y-1.5">
                  <p className="flex items-center gap-1 text-xs font-medium text-amber-900">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Approve KYC before check-in
                  </p>
                  <Link
                    href={`/kyc/${booking.userId}`}
                    className="inline-block text-[11px] font-semibold text-[#A84D5F] underline"
                  >
                    Open KYC Review →
                  </Link>
                </div>
              )}
            </div>

            {/* Assigned Seat */}
            <div className="rounded-xl border border-[#F0B8C2] bg-[#FDF2F4]/50 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#A84D5F]">
                Table &amp; Seat
              </p>
              <p className="mt-1.5 text-sm font-bold text-[#111827]">
                {booking.zone} · {booking.tableName}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {booking.chairs.length > 0 ? (
                  booking.chairs.map((seat) => (
                    <span
                      key={seat}
                      className="rounded-md bg-[#C9687A] px-2 py-0.5 font-mono text-[11px] font-semibold text-white"
                    >
                      {seat}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-[#6B7280]">No chair linked</span>
                )}
              </div>
              <p className="mt-1.5 text-[10px] text-[#4B5563]">
                Booked{" "}
                {new Date(booking.requestedAt).toLocaleString("en-IN", {
                  timeZone: "Asia/Kolkata",
                  day: "2-digit",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </div>
          </div>

          {/* ID Documents preview pills */}
          {booking.documents && booking.documents.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-[#4B5563]">
                ID Documents on File
              </p>
              <div className="flex flex-wrap gap-1.5">
                {booking.documents.map((doc) => (
                  <button
                    key={doc.field}
                    type="button"
                    onClick={() => onPreviewDoc?.(booking.fullName, doc)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#A84D5F] hover:border-[#C9687A] hover:bg-[#FDF2F4] cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    {doc.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Note about GR chip handoff */}
          <p className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 text-[11px] text-[#4B5563]">
            Clicking <strong className="text-[#111827]">Confirm Check-In</strong>{" "}
            records the exact server timestamp, marks the seat{" "}
            <strong className="text-red-700">OCCUPIED</strong>, starts the live
            playing timer, and notifies GR to give chips &amp; log the time.
          </p>

          <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] pt-3.5">
            <Button variant="outline" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={busy}
              disabled={!isKycApproved || busy}
              leftIcon={<UserCheck className="h-4 w-4" />}
              onClick={() => void onConfirm(booking.id)}
            >
              Confirm Check-In
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

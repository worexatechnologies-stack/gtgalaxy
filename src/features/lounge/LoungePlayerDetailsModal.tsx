"use client";

import * as React from "react";
import Link from "next/link";
import { Clock, Grid2x2, LogOut, Phone, ShieldCheck } from "lucide-react";
import { Button, Modal, StatusBadge, ViewProfilePhotoButton } from "@/components/ui";
import { KYC_STATUS_META } from "@/features/players/constants";
import { usePlayersStore } from "@/store";
import type { ClubEntryRecord } from "@/types";
import { LOUNGE_STATUS_META, formatWaitingDuration } from "./utils";

export interface LoungePlayerDetailsModalProps {
  entry: ClubEntryRecord | null;
  nowMs: number;
  onClose: () => void;
  onOpenAssign: (entry: ClubEntryRecord, mode: "table" | "seat") => void;
  onCheckOut: (entry: ClubEntryRecord) => void;
}

export function LoungePlayerDetailsModal({
  entry,
  nowMs,
  onClose,
  onOpenAssign,
  onCheckOut,
}: LoungePlayerDetailsModalProps) {
  const players = usePlayersStore((s) => s.players);
  if (!entry) return null;

  const matchedPlayer = players.find((p) => p.playerId === entry.playerId);
  const kycMeta = KYC_STATUS_META[entry.kycStatus];
  const loungeMeta = LOUNGE_STATUS_META[entry.loungeStatus];
  const waitDuration = formatWaitingDuration(entry.entryTimestamp, nowMs);

  return (
    <Modal
      open={Boolean(entry)}
      onClose={onClose}
      title={`Lounge Player Details · ${entry.playerName}`}
      description={`${entry.playerId} · Entry ${entry.id}`}
      size="md"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          {entry.loungeStatus === "SEATED" ? (
            <span className="text-[11px] text-[#806C6D]">
              Unseating requires the Table Settlement workflow.
            </span>
          ) : (
            <Button
              variant="outline"
              size="sm"
              leftIcon={<LogOut className="h-3.5 w-3.5" />}
              onClick={() => {
                onCheckOut(entry);
                onClose();
              }}
            >
              Check Out
            </Button>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {entry.loungeStatus === "SEATED" && entry.assignedTableId ? (
              <Link href={`/tables/${entry.assignedTableId}`} onClick={onClose}>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Grid2x2 className="h-3.5 w-3.5" />}
                >
                  Open Table & Settlement
                </Button>
              </Link>
            ) : (
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Grid2x2 className="h-3.5 w-3.5" />}
                onClick={() => {
                  onClose();
                  onOpenAssign(entry, "seat");
                }}
              >
                Assign Table & Seat
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0]/70 p-4">
          <div className="flex items-center gap-3">
            <ViewProfilePhotoButton
              src={matchedPlayer?.profilePhotoUrl}
              name={entry.playerName}
              size="md"
              rounded="xl"
            />
            <div>
              <p className="text-sm font-semibold text-[#49363A]">
                {entry.playerName}
              </p>
              <p className="font-mono text-xs text-[#806C6D]">
                {entry.playerId} · {entry.loyaltyTier} Tier
              </p>
            </div>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            <StatusBadge label={loungeMeta.label} variant={loungeMeta.variant} />
            <StatusBadge label={kycMeta.label} variant={kycMeta.variant} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-lg border border-[#E8D5CF] p-3">
            <p className="flex items-center gap-1.5 text-[#806C6D]">
              <Clock className="h-3.5 w-3.5" /> Entry Time
            </p>
            <p className="mt-1 font-mono font-semibold text-[#49363A]">
              {entry.entryDateDisplay}
            </p>
          </div>

          <div className="rounded-lg border border-[#E8D5CF] p-3">
            <p className="flex items-center gap-1.5 text-[#806C6D]">
              <Clock className="h-3.5 w-3.5 text-[#92505B]" /> Waiting Duration
            </p>
            <p className="mt-1 font-mono font-semibold text-[#49363A]">
              {entry.loungeStatus === "SEATED"
                ? `Seated (${entry.seatedAt ?? "Active"})`
                : waitDuration}
            </p>
          </div>

          <div className="rounded-lg border border-[#E8D5CF] p-3">
            <p className="flex items-center gap-1.5 text-[#806C6D]">
              <Phone className="h-3.5 w-3.5" /> Mobile Number
            </p>
            <p className="mt-1 font-mono font-medium text-[#49363A]">
              {entry.mobileNumber}
            </p>
          </div>

          <div className="rounded-lg border border-[#E8D5CF] p-3">
            <p className="flex items-center gap-1.5 text-[#806C6D]">
              <ShieldCheck className="h-3.5 w-3.5" /> Entry Type
            </p>
            <p className="mt-1 font-medium text-[#49363A]">
              {entry.entryType} (by {entry.checkedInBy})
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-[#E8D5CF] p-3 text-xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[#806C6D]">Preferred Game</span>
            <span className="font-semibold text-[#49363A]">
              {entry.preferredGame}
            </span>
          </div>
          {entry.assignedTableName && (
            <div className="flex items-center justify-between">
              <span className="text-[#806C6D]">Assigned Table & Seat</span>
              <span className="font-semibold text-[#92505B]">
                {entry.assignedTableName} · Seat {entry.assignedSeatNumber}
              </span>
            </div>
          )}
          {entry.notes && (
            <div className="border-t border-[#F5EBDD] pt-2 text-[#806C6D]">
              <span className="font-medium text-[#49363A]">Desk Note:</span>{" "}
              {entry.notes}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

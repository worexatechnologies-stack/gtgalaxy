"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CalendarCheck, Gamepad2, ShieldCheck } from "lucide-react";
import { Button, Modal, StatusBadge } from "@/components/ui";
import type { Player } from "@/types";
import { formatCurrency } from "@/utils";
import { KYC_STATUS_META } from "./constants";

export interface PlayerHistoryModalProps {
  player: Player | null;
  onClose: () => void;
}

export function PlayerHistoryModal({
  player,
  onClose,
}: PlayerHistoryModalProps) {
  if (!player) return null;

  return (
    <Modal
      open={Boolean(player)}
      onClose={onClose}
      title={`Player History · ${player.fullName}`}
      description={`${player.playerId} · Registered ${player.registrationDate}`}
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Link href={`/players/${player.playerId}`} onClick={onClose}>
            <Button
              variant="primary"
              rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
            >
              Open Full 7-Tab Profile
            </Button>
          </Link>
        </>
      }
    >
      <div className="space-y-5">
        {/* Recent KYC Timeline */}
        <section className="space-y-2.5">
          <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#4B5563]">
            <ShieldCheck className="h-4 w-4 text-[#A84D5F]" />
            KYC & Verification History ({player.kycHistory.length})
          </h4>
          {player.kycHistory.length === 0 ? (
            <p className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2.5 text-xs text-[#4B5563]">
              No KYC history entries recorded.
            </p>
          ) : (
            <div className="space-y-2">
              {player.kycHistory.map((entry) => {
                const meta = KYC_STATUS_META[entry.status];
                return (
                  <div
                    key={entry.id}
                    className="flex flex-col gap-1 rounded-lg border border-[#F6D8DD] bg-[#FEF2F2] px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#111827]">
                          {entry.actionLabel}
                        </span>
                        <StatusBadge label={meta.label} variant={meta.variant} />
                      </div>
                      <span className="font-mono text-[11px] text-[#6B7280]">
                        {entry.timestamp}
                      </span>
                    </div>
                    {entry.notes && (
                      <p className="text-[#4B5563]">{entry.notes}</p>
                    )}
                    <p className="text-[11px] text-[#6B7280]">
                      By {entry.reviewerName} ({entry.reviewerRole})
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Club Visits & Game Sessions */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <section className="space-y-2">
            <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#4B5563]">
              <CalendarCheck className="h-4 w-4 text-[#A84D5F]" />
              Recent Visits ({player.clubVisits.length})
            </h4>
            {player.clubVisits.length === 0 ? (
              <p className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2.5 text-xs text-[#4B5563]">
                No club visits logged yet.
              </p>
            ) : (
              <div className="space-y-2">
                {player.clubVisits.slice(0, 3).map((visit) => (
                  <div
                    key={visit.id}
                    className="rounded-lg border border-[#E5E7EB] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#111827]">
                        {visit.entryType}
                      </span>
                      <StatusBadge
                        label={visit.status}
                        variant={visit.status === "Active" ? "success" : "neutral"}
                      />
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-[#4B5563]">
                      In: {visit.checkInAt}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#4B5563]">
              <Gamepad2 className="h-4 w-4 text-[#A84D5F]" />
              Recent Sessions ({player.gameSessions.length})
            </h4>
            {player.gameSessions.length === 0 ? (
              <p className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2.5 text-xs text-[#4B5563]">
                No table sessions recorded yet.
              </p>
            ) : (
              <div className="space-y-2">
                {player.gameSessions.slice(0, 3).map((ses) => (
                  <div
                    key={ses.id}
                    className="rounded-lg border border-[#E5E7EB] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#111827]">
                        {ses.tableName}
                      </span>
                      <span
                        className={
                          ses.netResult >= 0
                            ? "font-mono font-semibold text-[#C9687A]"
                            : "font-mono font-semibold text-[#C9687A]"
                        }
                      >
                        {ses.netResult >= 0 ? "+" : ""}
                        {formatCurrency(ses.netResult)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#4B5563]">
                      {ses.date} · {ses.stakes} · {ses.duration}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </Modal>
  );
}

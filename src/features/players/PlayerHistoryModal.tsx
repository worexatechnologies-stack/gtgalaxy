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
          <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#806C6D]">
            <ShieldCheck className="h-4 w-4 text-[#92505B]" />
            KYC & Verification History ({player.kycHistory.length})
          </h4>
          {player.kycHistory.length === 0 ? (
            <p className="rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] px-3 py-2.5 text-xs text-[#806C6D]">
              No KYC history entries recorded.
            </p>
          ) : (
            <div className="space-y-2">
              {player.kycHistory.map((entry) => {
                const meta = KYC_STATUS_META[entry.status];
                return (
                  <div
                    key={entry.id}
                    className="flex flex-col gap-1 rounded-lg border border-[#E8C6BE] bg-[#FDF2F3] px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#49363A]">
                          {entry.actionLabel}
                        </span>
                        <StatusBadge label={meta.label} variant={meta.variant} />
                      </div>
                      <span className="font-mono text-[11px] text-[#A18B8C]">
                        {entry.timestamp}
                      </span>
                    </div>
                    {entry.notes && (
                      <p className="text-[#806C6D]">{entry.notes}</p>
                    )}
                    <p className="text-[11px] text-[#A18B8C]">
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
            <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#806C6D]">
              <CalendarCheck className="h-4 w-4 text-[#92505B]" />
              Recent Visits ({player.clubVisits.length})
            </h4>
            {player.clubVisits.length === 0 ? (
              <p className="rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] px-3 py-2.5 text-xs text-[#806C6D]">
                No club visits logged yet.
              </p>
            ) : (
              <div className="space-y-2">
                {player.clubVisits.slice(0, 3).map((visit) => (
                  <div
                    key={visit.id}
                    className="rounded-lg border border-[#E8D5CF] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#49363A]">
                        {visit.entryType}
                      </span>
                      <StatusBadge
                        label={visit.status}
                        variant={visit.status === "Active" ? "success" : "neutral"}
                      />
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-[#806C6D]">
                      In: {visit.checkInAt}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#806C6D]">
              <Gamepad2 className="h-4 w-4 text-[#92505B]" />
              Recent Sessions ({player.gameSessions.length})
            </h4>
            {player.gameSessions.length === 0 ? (
              <p className="rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] px-3 py-2.5 text-xs text-[#806C6D]">
                No table sessions recorded yet.
              </p>
            ) : (
              <div className="space-y-2">
                {player.gameSessions.slice(0, 3).map((ses) => (
                  <div
                    key={ses.id}
                    className="rounded-lg border border-[#E8D5CF] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#49363A]">
                        {ses.tableName}
                      </span>
                      <span
                        className={
                          ses.netResult >= 0
                            ? "font-mono font-semibold text-[#B76E79]"
                            : "font-mono font-semibold text-[#B76E79]"
                        }
                      >
                        {ses.netResult >= 0 ? "+" : ""}
                        {formatCurrency(ses.netResult)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#806C6D]">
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

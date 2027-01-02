"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { CheckCircle2, Clock3, RefreshCw, Timer } from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorBanner,
  PageHeader,
  Pagination,
  StatusBadge,
  TableSkeleton,
} from "@/components/ui";
import { CallTimePicker, formatCallTime } from "@/features/gr/CallTimePicker";
import { useMarkSidebarViewed } from "@/hooks/useMarkSidebarViewed";
import { usePagination } from "@/hooks/usePagination";
import { canSeeExactInr, formatChips } from "@/lib/currencyDisplay";
import { useAuthStore } from "@/store";
import { chipsToCash, formatIstDateTime } from "@/features/gr/chipRequestTypes";
import {
  CoinBreakdownPills,
  SectionNavPills,
  formatChipCount,
  formatRupees,
  useCustodyData,
  type CustodyIssueRow,
} from "@/features/gr/ChipCustodyShared";

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") || "P"
  );
}

export default function GrHandoverPage() {
  const user = useAuthStore((s) => s.user);
  const isGr = user?.role === "GAME_RUNNER" || user?.role === "SUPER_ADMIN";
  const showInr = canSeeExactInr(user?.role);
  const custody = useCustodyData();
  useMarkSidebarViewed("gr-handover", !custody.loading);
  const [refreshing, setRefreshing] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [noteById, setNoteById] = React.useState<Record<string, string>>({});
  const [callTimeById, setCallTimeById] = React.useState<Record<string, number | null>>({});
  const completedRef = React.useRef<HTMLDivElement>(null);

  const pendingHandovers = React.useMemo(
    () => custody.issues.filter((i) => !i.grHandedAt),
    [custody.issues]
  );
  const completedHandovers = React.useMemo(
    () => custody.issues.filter((i) => Boolean(i.grHandedAt)),
    [custody.issues]
  );
  const completedPg = usePagination(completedHandovers, { initialPageSize: 10 });

  const getEffectiveCallTime = (iss: CustodyIssueRow): number | null => {
    if (Object.prototype.hasOwnProperty.call(callTimeById, iss.id)) {
      return callTimeById[iss.id] ?? null;
    }
    return iss.bookingPlannedMinutes && iss.bookingPlannedMinutes > 0
      ? iss.bookingPlannedMinutes
      : null;
  };

  const handleConfirm = async (iss: CustodyIssueRow) => {
    if (!isGr) return;
    const isFirstHandover = !iss.bookingSeatInAt;
    const callTimeMinutes = getEffectiveCallTime(iss);

    if (isFirstHandover && (!callTimeMinutes || callTimeMinutes < 1)) {
      toast.error(
        "Ask the player for their Call Time (e.g. 10m, 1h–10h, or custom minutes) before handing chips and starting the timer."
      );
      return;
    }

    setBusyId(iss.id);
    try {
      const res = await fetch(
        `/api/chip-custody/issues/${iss.id}/confirm-gr-handover`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            note: (noteById[iss.id] ?? "").trim() || undefined,
            ...(callTimeMinutes && callTimeMinutes > 0
              ? { callTimeMinutes }
              : {}),
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        seatInStarted?: boolean;
        resumedFromBreak?: boolean;
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        throw new Error(data.message || data.error || "Could not confirm handover.");
      }
      toast.success(
        data.seatInStarted
          ? `Handed ${iss.issueCode} to ${iss.playerName} — Call Time ${formatCallTime(callTimeMinutes)} started!`
          : data.resumedFromBreak
            ? `Handed re-buy ${iss.issueCode} to ${iss.playerName} — Play resumed!`
            : `Handed extra pack ${iss.issueCode} to ${iss.playerName}.`
      );
      await custody.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Handover failed.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
      <PageHeader
        title="GR Coin Handover Queue"
        description="Set the player's Call Time before starting the game and confirm handing physical coins to the member. The play timer counts down to Call Time on the Leaderboard."
        breadcrumbs={[
          { label: "Game Runner (GR)", href: "/gr" },
          { label: "Handover Queue" },
        ]}
        actions={
          <Button
            variant="outline"
            size="sm"
            isLoading={refreshing}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => {
              setRefreshing(true);
              void custody.reload().finally(() => setRefreshing(false));
            }}
          >
            Sync Queue
          </Button>
        }
      />

      <SectionNavPills
        items={[
          { href: "/gr", label: "New Chip Request" },
          {
            href: "/gr/handover",
            label: "Handover Queue",
            count: pendingHandovers.length,
          },
          { href: "/gr/returns", label: "Off Loading" },
          { href: "/gr/sessions", label: "Game Results & P&L" },
          { href: "/gr/history", label: "Request History" },
        ]}
      />

      {custody.error && (
        <ErrorBanner
          title="Could not refresh handover queue"
          message={custody.error}
          onRetry={() => {
            setRefreshing(true);
            void custody.reload().finally(() => setRefreshing(false));
          }}
          isRetrying={refreshing}
        />
      )}

      <Card className="overflow-hidden border-[#F0B8C2] bg-white">
        <CardHeader className="border-b border-[#E5E7EB] bg-[#FDF2F4]/55 py-3.5">
          <CardTitle className="flex items-center gap-2 text-base text-[#111827]">
            <Timer className="h-4.5 w-4.5 text-[#A84D5F]" />
            Coins Issued by Cashier — Ready to Hand to Member ({pendingHandovers.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {custody.loading ? (
            <div className="p-3">
              <TableSkeleton rows={4} columns={4} />
            </div>
          ) : pendingHandovers.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-[#6B7280]">
              No packs waiting to be handed to members right now.
            </p>
          ) : (
            <div className="divide-y divide-[#E5E7EB]">
              {pendingHandovers.map((iss) => {
                const isFirst = !iss.bookingSeatInAt;
                const effectiveCallTime = getEffectiveCallTime(iss);
                const missingRequiredCallTime = isFirst && !effectiveCallTime;
                return (
                  <div key={iss.id} className="space-y-3 p-4">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div className="flex items-start gap-3">
                        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[#F0B8C2] bg-[#C9687A] text-white">
                          {iss.profilePhotoUrl ? (
                            <Image
                              src={iss.profilePhotoUrl}
                              alt={iss.playerName}
                              width={48}
                              height={48}
                              unoptimized
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span className="grid h-full w-full place-items-center text-sm font-bold">
                              {initials(iss.playerName)}
                            </span>
                          )}
                        </div>
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-[#A84D5F]">
                              {iss.issueCode}
                            </span>
                            <span className="rounded-full bg-[#FDF2F4] px-2 py-0.5 text-[10px] font-bold text-[#A84D5F]">
                              Round {iss.roundNumber ?? 1}
                            </span>
                            <StatusBadge
                              label={isFirst ? "First Start · Call Time Required" : "Re-Buy"}
                              variant={isFirst ? "warning" : "info"}
                            />
                          </div>
                          <p className="text-sm font-bold text-[#111827]">
                            <Link
                              href={iss.playerId ? `/players/${iss.playerId}` : "#"}
                              className="hover:text-[#A84D5F] hover:underline"
                            >
                              {iss.playerName}
                            </Link>{" "}
                            <span className="font-mono text-xs font-semibold text-[#A84D5F]">
                              {iss.playerCode}
                            </span>
                          </p>
                          <p className="text-[11px] text-[#4B5563]">
                            {iss.tableLabel} · Seat {iss.seatLabels.join(", ") || "—"} ·{" "}
                            {iss.playerPhone || "No phone"}
                          </p>
                          <p className="font-mono text-[11px] font-semibold text-[#111827]">
                            {showInr ? (
                              <>
                                Invested{" "}
                                {formatRupees(
                                  iss.investedCashInr ?? chipsToCash(iss.totalChipValueInr)
                                )}{" "}
                                →{" "}
                              </>
                            ) : null}
                            {formatChips(iss.totalChipValueInr)} ({formatChipCount(iss.totalChipCount)})
                            {iss.compactBreakdown ? ` · ${iss.compactBreakdown}` : ""}
                          </p>
                          <CoinBreakdownPills items={iss.items} />
                          <p className="text-[10px] text-[#6B7280]">
                            Issued by {iss.issuedByName} at {formatIstDateTime(iss.createdAt)}
                            {iss.cashierAcceptedAt
                              ? ` · Verified ${formatIstDateTime(iss.cashierAcceptedAt)}`
                              : ""}
                          </p>
                        </div>
                      </div>

                      {isGr && (
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:shrink-0">
                          <input
                            value={noteById[iss.id] ?? ""}
                            onChange={(e) =>
                              setNoteById((prev) => ({ ...prev, [iss.id]: e.target.value }))
                            }
                            placeholder="Optional handover note"
                            className="h-9 rounded-lg border border-[#E5E7EB] px-3 text-xs outline-none focus:border-[#C9687A]"
                          />
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={missingRequiredCallTime || Boolean(busyId)}
                            isLoading={busyId === iss.id}
                            leftIcon={<CheckCircle2 className="h-4 w-4" />}
                            onClick={() => void handleConfirm(iss)}
                          >
                            {isFirst
                              ? missingRequiredCallTime
                                ? "Select Call Time First"
                                : `Start (${formatCallTime(effectiveCallTime)}) & Hand Chips`
                              : "Hand Re-Buy Chips"}
                          </Button>
                        </div>
                      )}
                    </div>

                    {isGr && (
                      <CallTimePicker
                        compact
                        required={isFirst}
                        label={
                          isFirst
                            ? "Call Time — Ask player before handing first chips"
                            : "Call Time (Keep existing or update)"
                        }
                        valueMinutes={effectiveCallTime}
                        onChangeMinutes={(mins) =>
                          setCallTimeById((prev) => ({ ...prev, [iss.id]: mins }))
                        }
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <div ref={completedRef}>
        <Card className="overflow-hidden border-[#E5E7EB] bg-white">
          <CardHeader className="border-b border-[#E5E7EB] py-3">
            <CardTitle className="flex items-center gap-2 text-sm text-[#111827]">
              <Clock3 className="h-4 w-4 text-emerald-700" />
              Completed Handovers ({completedHandovers.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {custody.loading ? (
              <div className="p-3">
                <TableSkeleton rows={5} columns={5} />
              </div>
            ) : completedHandovers.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-[#6B7280]">
                No completed handovers yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase text-[#6B7280]">
                    <tr>
                      <th className="px-4 py-2.5">Issue / Round</th>
                      <th className="px-3 py-2.5">Player / Seat</th>
                      <th className="px-3 py-2.5">Coins Breakdown</th>
                      <th className="px-3 py-2.5">Timings (IST)</th>
                      <th className="px-4 py-2.5 text-right">{showInr ? "Amount" : "Chips"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {completedPg.pageItems.map((iss) => (
                      <tr key={iss.id} className="hover:bg-[#F8FAFC]">
                        <td className="whitespace-nowrap px-4 py-3">
                          <p className="font-mono font-bold text-[#A84D5F]">{iss.issueCode}</p>
                          <p className="text-[10px] text-[#6B7280]">
                            R{iss.roundNumber ?? 1} · {iss.requestCode}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-semibold text-[#111827]">{iss.playerName}</p>
                          <p className="text-[10px] text-[#6B7280]">
                            {iss.playerCode} · {iss.tableLabel} ({iss.seatLabels.join(", ") || "—"})
                          </p>
                        </td>
                        <td className="px-3 py-3 font-mono text-[11px] text-[#111827]">
                          {iss.compactBreakdown}
                        </td>
                        <td className="px-3 py-3 text-[10px] text-[#4B5563]">
                          <p>Issued: {formatIstDateTime(iss.createdAt)}</p>
                          <p className="font-semibold text-emerald-700">
                            Handed (Seat-In): {formatIstDateTime(iss.grHandedAt)}
                          </p>
                          {iss.bookingPlannedMinutes && iss.bookingPlannedMinutes > 0 && (
                            <p className="font-semibold text-[#A84D5F]">
                              Call Time: {formatCallTime(iss.bookingPlannedMinutes)}
                            </p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-mono">
                          {showInr && (
                            <p className="font-bold text-[#111827]">
                              {formatRupees(
                                iss.investedCashInr ?? chipsToCash(iss.totalChipValueInr)
                              )}
                            </p>
                          )}
                          <p
                            className={
                              showInr
                                ? "text-[10px] text-[#A84D5F]"
                                : "font-bold text-[#A84D5F]"
                            }
                          >
                            {formatChips(iss.totalChipValueInr)}
                          </p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {!custody.loading && (
              <Pagination
                page={completedPg.page}
                pageSize={completedPg.pageSize}
                totalItems={completedPg.totalItems}
                totalPages={completedPg.totalPages}
                onPageChange={completedPg.setPage}
                onPageSizeChange={completedPg.setPageSize}
                pageSizeOptions={[10, 25, 50]}
                itemLabel="handovers"
                scrollTargetRef={completedRef}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

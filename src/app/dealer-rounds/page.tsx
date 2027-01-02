"use client";

import * as React from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Coins,
  History,
  RefreshCw,
  Spade,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  StatusBadge,
} from "@/components/ui";
import { DealerTipsPanel } from "@/features/dealer/DealerTipsPanel";
import { useMarkSidebarViewed } from "@/hooks/useMarkSidebarViewed";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useAuthStore } from "@/store";

interface DealerRoundItem {
  id: string;
  dealerId: string;
  dealerName: string;
  dealerCode: string;
  tableLabel: string | null;
  roundNumber: number;
  dateKey: string;
  dayOfWeek: string;
  dateLabel: string;
  timeWithSecLabel: string;
  fullTimestampLabel: string;
  gapFromPrevSeconds: number | null;
  isUndone: boolean;
  playedAt: string;
}

interface DealerSummaryCard {
  dealerId: string;
  dealerName: string;
  dealerCode: string;
  email: string;
  roundsCount: number;
  undoneCount: number;
  lastRoundAt: string | null;
  lastDayOfWeek: string | null;
  lastDateLabel: string | null;
  lastTimeWithSecLabel: string | null;
  lastFullTimestampLabel: string | null;
  lastTableLabel: string | null;
  rounds: DealerRoundItem[];
}

interface Payload {
  dateKey: string;
  todayKey: string;
  summary: {
    totalDealers: number;
    activeDealers: number;
    totalRounds: number;
    latestTimestampLabel: string | null;
    latestDealerName: string | null;
  };
  dealers: DealerSummaryCard[];
  rounds: DealerRoundItem[];
}

function todayIstKey(): string {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
}

function shiftDateKey(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + delta));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
}

function formatGap(seconds: number | null): string {
  if (seconds === null || seconds < 0) return "First round";
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

function playMonitorChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
    window.setTimeout(() => void ctx.close(), 400);
  } catch {
    // Ignore audio block
  }
}

export default function DealerRoundsMonitorPage() {
  const user = useAuthStore((s) => s.user);
  const [dateFilter, setDateFilter] = React.useState<string>(() => todayIstKey());
  const [monitorTab, setMonitorTab] = React.useState<"ROUNDS" | "TIPS">("ROUNDS");
  const [selectedDealerId, setSelectedDealerId] = React.useState<string>("");
  const [soundAlert, setSoundAlert] = React.useState(false);
  const [data, setData] = React.useState<Payload | null>(null);
  const [loading, setLoading] = React.useState(true);
  useMarkSidebarViewed("dealer-rounds-monitor", !loading);
  const [refreshing, setRefreshing] = React.useState(false);
  const prevCountRef = React.useRef<number | null>(null);

  const loadData = React.useCallback(
    async (playAlertOnIncrease = false) => {
      try {
        const qs = new URLSearchParams();
        qs.set("date", dateFilter);
        if (selectedDealerId) qs.set("dealerId", selectedDealerId);
        const res = await fetch(`/api/dealer-rounds?${qs.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const payload = (await res.json()) as Payload;
        const nextTotal = payload.summary?.totalRounds ?? 0;
        if (
          playAlertOnIncrease &&
          soundAlert &&
          prevCountRef.current !== null &&
          nextTotal > prevCountRef.current
        ) {
          playMonitorChime();
        }
        prevCountRef.current = nextTotal;
        setData(payload);
      } catch {
        // Retry on next update
      }
    },
    [dateFilter, selectedDealerId, soundAlert]
  );

  React.useEffect(() => {
    let active = true;
    void loadData(false).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  useRealtimeRefresh(
    ["dealer-rounds.updated"],
    React.useCallback(() => loadData(true), [loadData])
  );

  const summary = data?.summary ?? {
    totalDealers: 0,
    activeDealers: 0,
    totalRounds: 0,
    latestTimestampLabel: null,
    latestDealerName: null,
  };
  const dealers = data?.dealers ?? [];
  const rounds = data?.rounds ?? [];
  const isAllDates = dateFilter === "all";
  const todayKey = data?.todayKey || todayIstKey();

  if (
    user &&
    user.role !== "GAME_RUNNER" &&
    user.role !== "SUPER_ADMIN" &&
    user.role !== "MANAGER"
  ) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-[#E5E7EB] bg-white p-8 text-center text-sm font-semibold text-[#111827]">
        GR or Super Admin access required to view all dealer rounds.
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-10">
      <PageHeader
        title="Dealer Game Rounds (Live)"
        description="Real-time buzzer tracker showing every dealer, total rounds played, and exact day, date, and seconds for each round."
        breadcrumbs={[
          { label: user?.role === "GAME_RUNNER" ? "Game Runner (GR)" : "Super Admin" },
          { label: "Dealer Rounds" },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              leftIcon={
                soundAlert ? (
                  <Volume2 className="h-3.5 w-3.5 text-emerald-700" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5 text-[#6B7280]" />
                )
              }
              onClick={() => setSoundAlert((v) => !v)}
            >
              {soundAlert ? "Buzz Alert ON" : "Buzz Alert OFF"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              isLoading={refreshing}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => {
                setRefreshing(true);
                void loadData(false).finally(() => setRefreshing(false));
              }}
            >
              Sync Live
            </Button>
          </div>
        }
      />

      {/* Monitor Tab Bar: Rounds vs Dealer Tips */}
      <div className="inline-flex rounded-xl border border-[#E5E7EB] bg-white p-1">
        <button
          type="button"
          onClick={() => setMonitorTab("ROUNDS")}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
            monitorTab === "ROUNDS"
              ? "bg-[#C9687A] text-white"
              : "text-[#4B5563] hover:bg-[#FDF2F4]"
          }`}
        >
          <Spade className="h-3.5 w-3.5" />
          Game Rounds ({summary.totalRounds})
        </button>
        <button
          type="button"
          onClick={() => setMonitorTab("TIPS")}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
            monitorTab === "TIPS"
              ? "bg-[#C9687A] text-white"
              : "text-[#4B5563] hover:bg-[#FDF2F4]"
          }`}
        >
          <Coins className="h-3.5 w-3.5" />
          Dealer Tips
        </button>
      </div>

      {monitorTab === "TIPS" ? (
        <DealerTipsPanel mode="monitor" />
      ) : (
      <>
      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
              Total Dealers
            </p>
            <Users className="h-4 w-4 text-[#A84D5F]" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827] tabular-nums">
            {summary.totalDealers}
          </p>
          <p className="text-[11px] text-[#4B5563]">
            {summary.activeDealers} active in this view
          </p>
        </div>

        <div className="rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4]/70 p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#A84D5F]">
              Total Rounds Played
            </p>
            <Trophy className="h-4 w-4 text-[#C9687A]" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827] tabular-nums">
            {summary.totalRounds}
          </p>
          <p className="text-[11px] text-[#4B5563]">
            {isAllDates ? "All dates combined" : dateFilter}
          </p>
        </div>

        <div className="col-span-2 rounded-2xl border border-emerald-200 bg-emerald-50/65 p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-900">
              Latest Buzz
            </p>
            <Clock3 className="h-4 w-4 text-emerald-700" />
          </div>
          <p className="mt-1 truncate text-sm font-extrabold text-emerald-950">
            {summary.latestDealerName || "No rounds buzzed yet"}
          </p>
          <p className="font-mono text-xs text-emerald-800">
            {summary.latestTimestampLabel || "Waiting for a dealer to press the buzzer"}
          </p>
        </div>
      </div>

      {/* Calendar Date Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#E5E7EB] bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <CalendarDays className="h-4 w-4 text-[#C9687A]" />
          <span className="text-xs font-bold text-[#111827]">Date:</span>
          <button
            type="button"
            disabled={isAllDates}
            onClick={() =>
              setDateFilter(shiftDateKey(isAllDates ? todayKey : dateFilter, -1))
            }
            className="grid h-8 w-8 place-items-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] cursor-pointer disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <input
            type="date"
            aria-label="Filter rounds by date"
            value={isAllDates ? "" : dateFilter}
            onChange={(e) => setDateFilter(e.target.value || todayKey)}
            className="h-8 rounded-lg border border-[#E5E7EB] bg-white px-2.5 font-mono text-xs font-semibold outline-none focus:border-[#C9687A]"
          />
          <button
            type="button"
            disabled={isAllDates}
            onClick={() =>
              setDateFilter(shiftDateKey(isAllDates ? todayKey : dateFilter, 1))
            }
            className="grid h-8 w-8 place-items-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] cursor-pointer disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setDateFilter(todayKey)}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
              dateFilter === todayKey
                ? "border-[#C9687A] bg-[#C9687A] text-white"
                : "border-[#E5E7EB] bg-[#F8FAFC] text-[#374151]"
            }`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setDateFilter("all")}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
              isAllDates
                ? "border-[#C9687A] bg-[#C9687A] text-white"
                : "border-[#E5E7EB] bg-[#F8FAFC] text-[#374151]"
            }`}
          >
            All Dates
          </button>
        </div>

        {selectedDealerId && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSelectedDealerId("")}
          >
            Show All Dealers
          </Button>
        )}
      </div>

      {/* Dealer Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {dealers.map((dealer) => {
          const active = selectedDealerId === dealer.dealerId;
          return (
            <button
              key={dealer.dealerId}
              type="button"
              onClick={() =>
                setSelectedDealerId((prev) =>
                  prev === dealer.dealerId ? "" : dealer.dealerId
                )
              }
              className={`flex flex-col gap-3 rounded-2xl border p-4 text-left transition cursor-pointer ${
                active
                  ? "border-[#C9687A] bg-[#FDF2F4] ring-2 ring-[#C9687A]/25"
                  : "border-[#E5E7EB] bg-white hover:border-[#C9687A]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#C9687A] text-white">
                    <Spade className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-[#111827]">
                      {dealer.dealerName}
                    </p>
                    <p className="font-mono text-[11px] font-semibold text-[#A84D5F]">
                      {dealer.dealerCode}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-mono text-2xl font-black text-[#111827] tabular-nums">
                    {dealer.roundsCount}
                  </p>
                  <p className="text-[10px] font-bold uppercase text-[#6B7280]">
                    {dealer.roundsCount === 1 ? "Round" : "Rounds"}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 text-[11px]">
                {dealer.lastFullTimestampLabel ? (
                  <>
                    <p className="font-semibold text-[#111827]">
                      Last played:{" "}
                      <span className="text-[#A84D5F]">
                        {dealer.lastDayOfWeek}
                      </span>{" "}
                      · {dealer.lastDateLabel}
                    </p>
                    <p className="mt-0.5 font-mono font-bold text-[#111827] tabular-nums">
                      {dealer.lastTimeWithSecLabel}
                      {dealer.lastTableLabel ? ` · ${dealer.lastTableLabel}` : ""}
                    </p>
                  </>
                ) : (
                  <p className="text-[#6B7280]">
                    No rounds buzzed {isAllDates ? "yet" : `on ${dateFilter}`}.
                  </p>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Exact Round-by-Round Table */}
      <Card className="border-[#E5E7EB] bg-white">
        <CardHeader className="border-b border-[#E5E7EB] py-3.5">
          <div className="flex items-center gap-2">
            <History className="h-4.5 w-4.5 text-[#A84D5F]" />
            <div>
              <CardTitle className="text-base text-[#111827]">
                Round-by-Round Log ({rounds.length})
              </CardTitle>
              <CardDescription className="text-xs text-[#4B5563]">
                Exact day of week, date, and IST time down to the second for every dealer round.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="m-5 h-24 animate-pulse rounded-xl bg-[#FDF2F4]" />
          ) : rounds.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-[#6B7280]">
              No dealer rounds recorded for this date.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#FDF2F4]/60 text-[10px] font-bold uppercase tracking-wider text-[#A84D5F]">
                  <tr>
                    <th className="px-4 py-2.5">Dealer</th>
                    <th className="px-3 py-2.5">Round</th>
                    <th className="px-3 py-2.5">Day</th>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Exact Time (Sec)</th>
                    <th className="px-3 py-2.5">Table</th>
                    <th className="px-3 py-2.5">Gap</th>
                    <th className="px-4 py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {rounds.map((r) => (
                    <tr
                      key={r.id}
                      className={
                        r.isUndone
                          ? "bg-[#F8FAFC] opacity-60 line-through"
                          : "hover:bg-[#F8FAFC]"
                      }
                    >
                      <td className="px-4 py-2.5">
                        <p className="font-bold text-[#111827]">{r.dealerName}</p>
                        <p className="font-mono text-[10px] text-[#A84D5F]">
                          {r.dealerCode}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 font-mono font-extrabold text-[#A84D5F]">
                        #{r.roundNumber}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-[#111827]">
                        {r.dayOfWeek}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[#374151]">
                        {r.dateLabel}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-[#111827] tabular-nums">
                        {r.timeWithSecLabel}
                      </td>
                      <td className="px-3 py-2.5 text-[#374151]">
                        {r.tableLabel || "—"}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-[#6B7280]">
                        {r.isUndone ? "—" : formatGap(r.gapFromPrevSeconds)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <StatusBadge
                          label={r.isUndone ? "Undone" : "Played"}
                          variant={r.isUndone ? "neutral" : "success"}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
      </>
      )}
    </div>
  );
}

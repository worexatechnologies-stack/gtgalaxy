"use client";

import * as React from "react";
import {
  Clock3,
  Coins,
  History,
  RotateCcw,
  Spade,
  Volume2,
  VolumeX,
} from "lucide-react";
import { toast } from "sonner";
import { Button, ConfirmDialog, StatusBadge } from "@/components/ui";
import { DealerTipsPanel } from "@/features/dealer/DealerTipsPanel";
import { PlayerBreakStrip } from "@/features/gr/PlayerBreakStrip";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useAuthStore } from "@/store";

interface TableOption {
  id: string;
  name: string;
  zone: "VIP" | "NORMAL";
}

interface DealerRoundRow {
  id: string;
  dealerId: string;
  dealerName: string;
  dealerCode: string;
  tableId: string | null;
  tableLabel: string | null;
  roundNumber: number;
  dateKey: string;
  dayOfWeek: string;
  dateLabel: string;
  timeWithSecLabel: string;
  fullTimestampLabel: string;
  note: string | null;
  playedAt: string;
  gapFromPrevSeconds: number | null;
  isUndone: boolean;
}

interface DealerRoundsPayload {
  dateKey: string;
  todayKey: string;
  tables: TableOption[];
  summary: { totalRounds: number };
  rounds: DealerRoundRow[];
}

function formatGap(seconds: number | null): string {
  if (seconds === null || seconds < 0) return "First";
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

function formatLiveFullClock(ms: number): {
  day: string;
  date: string;
  time: string;
} {
  const d = new Date(ms);
  return {
    day: new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      weekday: "long",
    }).format(d),
    date: new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(d),
    time: `${new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(d)} IST`,
  };
}

/** Plays a loud, reliable poker-room buzzer using a persistent unlocked AudioContext. */
function triggerLoudBuzzer(ctx: AudioContext, testOnly = false) {
  const now = ctx.currentTime;
  const master = ctx.createGain();
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-16, now);
  compressor.ratio.setValueAtTime(8, now);
  master.gain.setValueAtTime(testOnly ? 0.35 : 0.65, now);
  master.connect(compressor);
  compressor.connect(ctx.destination);

  // Two crisp buzzer hits ("BUZZ-BUZZ!") so it cuts clearly through room chatter
  const pulses = testOnly ? [0] : [0, 0.19];
  for (const offset of pulses) {
    const t0 = now + offset;
    const dur = testOnly ? 0.18 : 0.16;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc1.type = "sawtooth";
    osc2.type = "square";
    osc1.frequency.setValueAtTime(440, t0);
    osc2.frequency.setValueAtTime(554.37, t0); // bright major-third game buzzer
    if (!testOnly && offset > 0) {
      osc1.frequency.setValueAtTime(523.25, t0);
      osc2.frequency.setValueAtTime(659.25, t0);
    }

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(2200, t0);

    env.gain.setValueAtTime(0.001, t0);
    env.gain.linearRampToValueAtTime(0.9, t0 + 0.015);
    env.gain.setValueAtTime(0.8, t0 + dur - 0.03);
    env.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(env);
    env.connect(master);

    osc1.start(t0);
    osc2.start(t0);
    osc1.stop(t0 + dur + 0.02);
    osc2.stop(t0 + dur + 0.02);
  }
}

export default function DealerRoundsBuzzerPage() {
  const user = useAuthStore((s) => s.user);
  const isDealer = user?.role === "DEALER" || user?.role === "SUPER_ADMIN";

  const [tables, setTables] = React.useState<TableOption[]>([]);
  const [selectedTableId, setSelectedTableId] = React.useState<string>("");
  const [activeTab, setActiveTab] = React.useState<"BUZZER" | "TIPS">("BUZZER");
  const [rounds, setRounds] = React.useState<DealerRoundRow[]>([]);
  const [todayCount, setTodayCount] = React.useState(0);
  const [soundOn, setSoundOn] = React.useState(true);
  const [buzzing, setBuzzing] = React.useState(false);
  const [cooldownMs, setCooldownMs] = React.useState(0);
  const [pulse, setPulse] = React.useState(false);
  const [undoTarget, setUndoTarget] = React.useState<DealerRoundRow | null>(null);
  const [undoing, setUndoing] = React.useState(false);
  const [clock, setClock] = React.useState<{
    day: string;
    date: string;
    time: string;
  } | null>(null);

  const audioCtxRef = React.useRef<AudioContext | null>(null);
  const cooldownUntilRef = React.useRef<number>(0);

  const ensureAudioContext = React.useCallback((): AudioContext | null => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === "suspended") {
        void audioCtxRef.current.resume();
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  React.useEffect(() => {
    return () => {
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        void audioCtxRef.current.close();
      }
    };
  }, []);

  // Live 1s IST clock + cooldown countdown
  React.useEffect(() => {
    const tick = () => {
      const now = Date.now();
      setClock(formatLiveFullClock(now));
      const left = Math.max(0, cooldownUntilRef.current - now);
      setCooldownMs(left);
    };
    const init = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 200);
    return () => {
      window.clearTimeout(init);
      window.clearInterval(timer);
    };
  }, []);

  const loadData = React.useCallback(async () => {
    try {
      const res = await fetch("/api/dealer-rounds", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as DealerRoundsPayload;
      setTables(data.tables ?? []);
      setRounds(data.rounds ?? []);
      setTodayCount(data.summary?.totalRounds ?? 0);
    } catch {
      // Transient fetch error retried on next event or buzz
    }
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  useRealtimeRefresh(["dealer-rounds.updated"], loadData);

  const activeRounds = React.useMemo(
    () => rounds.filter((r) => !r.isUndone),
    [rounds]
  );
  const lastActiveRound = activeRounds[0] ?? null;

  const avgGapSeconds = React.useMemo(() => {
    const gaps = activeRounds
      .map((r) => r.gapFromPrevSeconds)
      .filter((g): g is number => typeof g === "number" && g > 0);
    if (!gaps.length) return null;
    return Math.round(gaps.reduce((sum, g) => sum + g, 0) / gaps.length);
  }, [activeRounds]);

  const isCoolingDown = cooldownMs > 0;

  const playTestSound = () => {
    const ctx = ensureAudioContext();
    if (!ctx) {
      toast.error("Browser audio is not available on this device.");
      return;
    }
    triggerLoudBuzzer(ctx, true);
  };

  const handleBuzz = React.useCallback(async () => {
    if (!isDealer || buzzing || cooldownUntilRef.current > Date.now()) return;

    // Fire audio SYNCHRONOUSLY inside user gesture so browsers never block it!
    if (soundOn) {
      const ctx = ensureAudioContext();
      if (ctx) {
        triggerLoudBuzzer(ctx, false);
      }
    }

    setPulse(true);
    window.setTimeout(() => setPulse(false), 600);
    cooldownUntilRef.current = Date.now() + 2000;
    setCooldownMs(2000);
    setBuzzing(true);

    try {
      const res = await fetch("/api/dealer-rounds/buzz", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tableId: selectedTableId || undefined,
        }),
      });
      const result = (await res.json().catch(() => ({}))) as {
        round?: DealerRoundRow;
        message?: string;
        error?: string;
      };
      if (!res.ok || !result.round) {
        throw new Error(
          result.message || result.error || "Could not record round."
        );
      }
      toast.success(
        `Round #${result.round.roundNumber} · ${result.round.fullTimestampLabel}`
      );
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Buzzer failed.");
    } finally {
      setBuzzing(false);
    }
  }, [isDealer, buzzing, soundOn, ensureAudioContext, selectedTableId, loadData]);

  // Keyboard shortcut: Space buzzes (only when buzzer tab active & no modal/input focused)
  React.useEffect(() => {
    if (!isDealer || activeTab !== "BUZZER") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (undoTarget) return;
      if (e.code !== "Space") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") {
        return;
      }
      e.preventDefault();
      void handleBuzz();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDealer, activeTab, undoTarget, handleBuzz]);

  const handleConfirmUndo = async () => {
    if (!undoTarget) return;
    setUndoing(true);
    try {
      const res = await fetch(`/api/dealer-rounds/${undoTarget.id}/undo`, {
        method: "POST",
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as {
          message?: string;
        };
        throw new Error(err.message || "Could not undo round.");
      }
      toast.info(`Round #${undoTarget.roundNumber} marked undone.`);
      setUndoTarget(null);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Undo failed.");
    } finally {
      setUndoing(false);
    }
  };

  return (
    <div
      className={`mx-auto flex w-full max-w-[1440px] flex-col gap-3 ${
        activeTab === "BUZZER" ? "lg:h-[calc(100dvh-5.25rem)] lg:overflow-hidden" : "pb-8"
      }`}
    >
      {/* Compact Single-Row Control Header */}
      <div className="flex shrink-0 flex-col gap-2.5 rounded-2xl border border-[#F0B8C2] bg-white px-4 py-3 shadow-[0_6px_18px_-12px_rgba(15,23,42,0.12)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#C9687A] text-white">
              <Spade className="h-4.5 w-4.5" />
            </span>
            <div className="leading-tight">
              <h1 className="text-base font-bold text-[#111827]">
                {user?.name || "Dealer"}{" "}
                <span className="ml-1 rounded-full bg-[#FDF2F4] px-2 py-0.5 text-[10px] font-bold text-[#A84D5F]">
                  Round Buzzer
                </span>
              </h1>
              <p className="text-[11px] text-[#6B7280]">
                Live sync to GR &amp; Super Admin
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-1.5 font-mono text-[11px] font-bold text-[#111827] tabular-nums">
              <Clock3 className="h-3.5 w-3.5 shrink-0 text-[#C9687A]" />
              {clock ? (
                <span>
                  <span className="text-[#A84D5F]">{clock.day}</span> ·{" "}
                  {clock.date} · {clock.time}
                </span>
              ) : (
                <span>IST Clock</span>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                const next = !soundOn;
                setSoundOn(next);
                if (next) {
                  const ctx = ensureAudioContext();
                  if (ctx) triggerLoudBuzzer(ctx, true);
                }
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition cursor-pointer ${
                soundOn
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  : "border-[#E5E7EB] bg-[#F8FAFC] text-[#6B7280] hover:bg-[#F3F4F6]"
              }`}
            >
              {soundOn ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span>{soundOn ? "Sound ON" : "Muted"}</span>
            </button>

            <button
              type="button"
              onClick={playTestSound}
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-[#F0B8C2] bg-white px-2.5 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#FDF2F4] cursor-pointer"
            >
              Test Buzz
            </button>

            <div className="inline-flex items-center rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-0.5">
              <button
                type="button"
                onClick={() => setActiveTab("BUZZER")}
                className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-bold transition ${
                  activeTab === "BUZZER"
                    ? "bg-[#C9687A] text-white"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                <Spade className="h-3.5 w-3.5" />
                Rounds
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("TIPS")}
                className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-bold transition ${
                  activeTab === "TIPS"
                    ? "bg-[#C9687A] text-white"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                <Coins className="h-3.5 w-3.5" />
                Player Tips
              </button>
            </div>
          </div>
        </div>

        {/* Table Selector Strip (Inline, Zero Vertical Bloat) */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="shrink-0 pr-1 text-[10px] font-bold uppercase tracking-wider text-[#6B7280]">
            Table:
          </span>
          <button
            type="button"
            onClick={() => setSelectedTableId("")}
            className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
              selectedTableId === ""
                ? "border-[#C9687A] bg-[#C9687A] text-white"
                : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563] hover:border-[#C9687A]"
            }`}
          >
            Any
          </button>
          {tables.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSelectedTableId(t.id)}
              className={`shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                selectedTableId === t.id
                  ? "border-[#C9687A] bg-[#C9687A] text-white"
                  : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563] hover:border-[#C9687A]"
              }`}
            >
              {t.name}
            </button>
          ))}
        </div>
      </div>

      {/* Main Zero-Scroll Cockpit OR Dealer Tips Panel */}
      {activeTab === "TIPS" ? (
        <DealerTipsPanel
          mode="dealer"
          selectedTableId={selectedTableId}
          onTableChange={setSelectedTableId}
        />
      ) : (
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
        {/* LEFT: Buzzer Hero Stage */}
        <section className="flex flex-col items-center justify-center gap-5 rounded-2xl border border-[#F0B8C2] bg-white px-5 py-6 shadow-[0_14px_34px_-18px_rgba(168,77,95,0.28)] lg:col-span-6">
          <div className="text-center">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#6B7280]">
              Today&apos;s Games Played
            </p>
            <p className="mt-0.5 font-mono text-6xl font-black leading-none tracking-tight text-[#111827] tabular-nums sm:text-7xl">
              {todayCount}
            </p>
          </div>

          <div className="relative flex items-center justify-center">
            {pulse && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute h-60 w-60 animate-ping rounded-full bg-[#C9687A]/40 sm:h-64 sm:w-64"
              />
            )}
            <button
              type="button"
              disabled={!isDealer || buzzing || isCoolingDown}
              onClick={() => void handleBuzz()}
              className={`relative z-10 flex h-48 w-48 flex-col items-center justify-center rounded-full border-[10px] text-white transition active:scale-95 sm:h-56 sm:w-56 ${
                !isDealer || isCoolingDown
                  ? "cursor-not-allowed border-amber-200 bg-gradient-to-b from-[#D497A2] to-[#A86B76] opacity-85 shadow-md"
                  : "cursor-pointer border-[#F6D8DD] bg-gradient-to-b from-[#E07C8E] via-[#C9687A] to-[#8F3D4E] shadow-[0_18px_36px_-10px_rgba(143,61,78,0.65),inset_0_4px_12px_rgba(255,255,255,0.38)] hover:brightness-105"
              }`}
            >
              <Volume2 className="h-9 w-9 drop-shadow-sm sm:h-11 sm:w-11" />
              <span className="mt-1.5 text-2xl font-black uppercase tracking-wider sm:text-3xl">
                {buzzing
                  ? "Saving..."
                  : isCoolingDown
                    ? `Wait ${Math.ceil(cooldownMs / 1000)}s`
                    : "ROUND"}
              </span>
              <span className="mt-1 rounded-full bg-white/20 px-3 py-0.5 text-[10px] font-bold uppercase tracking-widest">
                Tap Buzzer (+1)
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-[#6B7280]">
            <span className="rounded-md border border-[#E5E7EB] bg-[#F8FAFC] px-2 py-0.5 font-mono font-semibold text-[#374151]">
              Space
            </span>
            <span>or tap button ·</span>
            <span
              className={`font-bold ${
                isCoolingDown ? "text-amber-700" : "text-emerald-700"
              }`}
            >
              {isCoolingDown ? "Cooldown active" : "Ready to buzz"}
            </span>
          </div>
        </section>

        {/* RIGHT: Compact Stats + Internally Scrollable Round Log */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-[0_8px_24px_-14px_rgba(15,23,42,0.12)] lg:col-span-6">
          {/* 3 Mini Stat Pills */}
          <div className="grid shrink-0 grid-cols-3 gap-2 border-b border-[#E5E7EB] bg-[#FDF2F4]/50 p-3">
            <div className="rounded-xl border border-[#F0B8C2] bg-white px-3 py-2">
              <p className="text-[10px] font-bold uppercase text-[#6B7280]">
                Rounds
              </p>
              <p className="font-mono text-lg font-black text-[#A84D5F] tabular-nums">
                {todayCount}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-white px-3 py-2">
              <p className="text-[10px] font-bold uppercase text-[#6B7280]">
                Last Time
              </p>
              <p className="truncate font-mono text-xs font-extrabold text-[#111827] tabular-nums">
                {lastActiveRound ? lastActiveRound.timeWithSecLabel.replace(" IST", "") : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-white px-3 py-2">
              <p className="text-[10px] font-bold uppercase text-[#6B7280]">
                Avg Gap
              </p>
              <p className="font-mono text-xs font-extrabold text-[#111827] tabular-nums">
                {avgGapSeconds ? formatGap(avgGapSeconds) : "—"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-between border-b border-[#E5E7EB] px-4 py-2.5">
            <div className="flex items-center gap-1.5">
              <History className="h-4 w-4 text-[#A84D5F]" />
              <h2 className="text-xs font-bold uppercase tracking-wide text-[#111827]">
                Today&apos;s Round Log ({activeRounds.length})
              </h2>
            </div>
            {lastActiveRound && isDealer && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<RotateCcw className="h-3 w-3" />}
                onClick={() => setUndoTarget(lastActiveRound)}
              >
                Undo #{lastActiveRound.roundNumber}
              </Button>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {rounds.length === 0 ? (
              <div className="flex h-full min-h-[160px] flex-col items-center justify-center px-5 text-center text-xs text-[#6B7280]">
                <p className="font-semibold text-[#374151]">No rounds recorded today</p>
                <p className="mt-1">
                  Tap the big <strong className="text-[#A84D5F]">ROUND</strong> buzzer to log Round #1 with exact day, date, and seconds.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[#E5E7EB]">
                {rounds.map((r) => (
                  <li
                    key={r.id}
                    className={`flex items-center justify-between gap-3 px-4 py-2.5 text-xs ${
                      r.isUndone
                        ? "bg-[#F8FAFC] opacity-55 line-through"
                        : "hover:bg-[#FDF2F4]/35"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#FDF2F4] font-mono text-xs font-extrabold text-[#A84D5F]">
                        #{r.roundNumber}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-mono font-bold text-[#111827] tabular-nums">
                          {r.timeWithSecLabel}
                          {r.tableLabel ? (
                            <span className="ml-1.5 font-sans text-[10px] font-semibold text-[#A84D5F]">
                              · {r.tableLabel}
                            </span>
                          ) : null}
                        </p>
                        <p className="text-[10px] text-[#6B7280]">
                          {r.dayOfWeek} · {r.dateLabel} · Gap:{" "}
                          {r.isUndone ? "—" : formatGap(r.gapFromPrevSeconds)}
                        </p>
                      </div>
                    </div>

                    <StatusBadge
                      label={r.isUndone ? "Undone" : "Recorded"}
                      variant={r.isUndone ? "neutral" : "success"}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Player Break / Pause Timer for Dealer & Super Admin */}
          <div className="shrink-0 border-t border-[#E5E7EB] p-3">
            <PlayerBreakStrip
              tableId={selectedTableId || undefined}
              compact
            />
          </div>
        </section>
      </div>
      )}

      <ConfirmDialog
        open={Boolean(undoTarget)}
        onClose={() => {
          if (!undoing) setUndoTarget(null);
        }}
        onConfirm={() => void handleConfirmUndo()}
        isLoading={undoing}
        title={
          undoTarget
            ? `Undo Round #${undoTarget.roundNumber}?`
            : "Undo Last Round?"
        }
        description={
          undoTarget
            ? `Marks Round #${undoTarget.roundNumber} (${undoTarget.fullTimestampLabel}) as Undone in the audit log and subtracts 1 from today's count.`
            : ""
        }
        confirmLabel="Yes, Undo Round"
      />
    </div>
  );
}

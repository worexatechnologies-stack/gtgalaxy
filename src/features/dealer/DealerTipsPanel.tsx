"use client";

import * as React from "react";
import {
  CalendarDays,
  Coins,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorBanner,
  Pagination,
  StatusBadge,
  TableSkeleton,
} from "@/components/ui";
import { usePagination } from "@/hooks/usePagination";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useAuthStore } from "@/store";

interface TipTableOption {
  id: string;
  name: string;
  number: string;
  zone: "VIP" | "NORMAL";
}

interface TipActivePlayer {
  playerCode: string;
  playerName: string;
  tableId: string;
  tableLabel: string;
  zone: "VIP" | "NORMAL";
  seatLabels: string[];
}

export interface DealerTipRow {
  tipCode: string;
  dealerCode: string;
  dealerName: string;
  playerCode: string;
  playerName: string;
  tableId: string | null;
  tableLabel: string;
  seatLabel: string | null;
  amountChips: number;
  note: string | null;
  dateKey: string;
  dateLabel: string;
  timeLabel: string;
  fullTimestampLabel: string;
  createdAt: string;
}

interface DealerTipTotal {
  dealerCode: string;
  dealerName: string;
  tipsCount: number;
  totalTipChips: number;
  tables: string[];
}

interface DealerTipsResponse {
  dateKey: string;
  todayKey: string;
  tables: TipTableOption[];
  activePlayers: TipActivePlayer[];
  summary: {
    totalTipsCount: number;
    totalTipChips: number;
    todayTipsCount: number;
    todayTipChips: number;
    uniqueDealers: number;
    uniquePlayers: number;
  };
  dealerTotals: DealerTipTotal[];
  tips: DealerTipRow[];
}

const QUICK_TIP_CHIPS = [10, 25, 50, 100, 200, 500] as const;

function todayIstKey(): string {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
}

export function DealerTipsPanel({
  mode,
  selectedTableId,
  onTableChange,
}: {
  mode: "dealer" | "monitor";
  selectedTableId?: string;
  onTableChange?: (tableId: string) => void;
}) {
  const user = useAuthStore((s) => s.user);
  const canRecord = user?.role === "DEALER" || user?.role === "SUPER_ADMIN";
  const canDelete = user?.role === "SUPER_ADMIN";

  const [dateKey, setDateKey] = React.useState(todayIstKey);
  const [dealerFilter, setDealerFilter] = React.useState("");
  const [data, setData] = React.useState<DealerTipsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Record tip form state (dealer mode)
  const [localTableId, setLocalTableId] = React.useState(selectedTableId ?? "");
  const [playerCode, setPlayerCode] = React.useState("");
  const [seatLabel, setSeatLabel] = React.useState("");
  const [amountInput, setAmountInput] = React.useState("50");
  const [note, setNote] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [deletingCode, setDeletingCode] = React.useState("");
  const tableRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (selectedTableId !== undefined) {
      setLocalTableId(selectedTableId);
    }
  }, [selectedTableId]);

  const effectiveTableId =
    mode === "dealer" ? (selectedTableId ?? localTableId) : "";

  const loadData = React.useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (mode === "monitor") qs.set("date", dateKey);
      else qs.set("date", todayIstKey());
      if (mode === "monitor" && dealerFilter) qs.set("dealerCode", dealerFilter);
      const res = await fetch(`/api/dealer-tips?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message || `Could not load dealer tips (${res.status}).`);
      }
      const payload = (await res.json()) as DealerTipsResponse;
      setData(payload);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load dealer tips.");
    }
  }, [dateKey, dealerFilter, mode]);

  React.useEffect(() => {
    void loadData().finally(() => setLoading(false));
  }, [loadData]);

  useRealtimeRefresh(
    ["dealer-tips.updated", "dealer-rounds.updated", "checkin.updated"],
    loadData
  );

  const tables = data?.tables ?? [];
  const activePlayers = data?.activePlayers ?? [];
  const tips = data?.tips ?? [];
  const dealerTotals = data?.dealerTotals ?? [];
  const summary = data?.summary ?? {
    totalTipsCount: 0,
    totalTipChips: 0,
    todayTipsCount: 0,
    todayTipChips: 0,
    uniqueDealers: 0,
    uniquePlayers: 0,
  };

  const playersAtSelectedTable = React.useMemo(() => {
    if (!effectiveTableId) return activePlayers;
    return activePlayers.filter((p) => p.tableId === effectiveTableId);
  }, [activePlayers, effectiveTableId]);

  const tipsPg = usePagination(tips, {
    initialPageSize: mode === "dealer" ? 8 : 10,
    resetKey: `${dateKey}|${dealerFilter}|${effectiveTableId}`,
  });

  const handleSelectPlayer = (p: TipActivePlayer) => {
    setPlayerCode(p.playerCode);
    setSeatLabel(p.seatLabels.join(", "));
    if (!effectiveTableId) {
      setLocalTableId(p.tableId);
      onTableChange?.(p.tableId);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canRecord || submitting) return;
    const amt = Number.parseInt(amountInput.trim() || "0", 10);
    if (!Number.isInteger(amt) || amt < 1) {
      toast.error("Enter a valid whole chip tip amount.");
      return;
    }
    if (!playerCode.trim()) {
      toast.error("Select a player or enter their Emp ID (e.g. GT-001).");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/dealer-tips", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          playerCode: playerCode.trim().toUpperCase(),
          tableId: effectiveTableId || undefined,
          seatLabel: seatLabel.trim() || undefined,
          amountChips: amt,
          note: note.trim() || undefined,
        }),
      });
      const result = (await res.json().catch(() => ({}))) as {
        tip?: DealerTipRow;
        message?: string;
        error?: string;
      };
      if (!res.ok || !result.tip) {
        throw new Error(result.message || result.error || "Could not record tip.");
      }
      toast.success(
        `${result.tip.tipCode}: +${result.tip.amountChips} chips from ${result.tip.playerCode} (${result.tip.seatLabel || result.tip.tableLabel}) sent to Super Admin & GR.`
      );
      setNote("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not record tip.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (tipCode: string) => {
    if (!canDelete || deletingCode) return;
    setDeletingCode(tipCode);
    try {
      const res = await fetch(`/api/dealer-tips/${encodeURIComponent(tipCode)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message || "Delete failed.");
      }
      toast.info(`Removed ${tipCode}.`);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setDeletingCode("");
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <ErrorBanner
          title="Could not load dealer tips"
          message={error}
          onRetry={() => {
            setRefreshing(true);
            void loadData().finally(() => setRefreshing(false));
          }}
          isRetrying={refreshing}
        />
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4]/70 p-3.5">
          <p className="text-[10px] font-bold uppercase text-[#A84D5F]">
            {mode === "monitor" && dateKey === "all" ? "Total Tip Chips" : "Today's Tip Chips"}
          </p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827] tabular-nums">
            {summary.totalTipChips.toLocaleString("en-IN")}
          </p>
          <p className="text-[10px] text-[#4B5563]">
            {summary.totalTipsCount} tip{summary.totalTipsCount === 1 ? "" : "s"}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
          <p className="text-[10px] font-bold uppercase text-emerald-900">Today Total</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-950 tabular-nums">
            {summary.todayTipChips.toLocaleString("en-IN")}
          </p>
          <p className="text-[10px] text-emerald-800">
            {summary.todayTipsCount} recorded today
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5">
          <p className="text-[10px] font-bold uppercase text-[#6B7280]">Dealers With Tips</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827] tabular-nums">
            {summary.uniqueDealers}
          </p>
          <p className="text-[10px] text-[#6B7280]">Emp ID tracked</p>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5">
          <p className="text-[10px] font-bold uppercase text-blue-900">Tipping Players</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-blue-950 tabular-nums">
            {summary.uniquePlayers}
          </p>
          <p className="text-[10px] text-blue-800">Notifies SA &amp; GR</p>
        </div>
      </div>

      {/* Dealer Record Tip Form */}
      {mode === "dealer" && canRecord && (
        <Card className="border-[#F0B8C2] bg-white">
          <CardHeader className="border-b border-[#E5E7EB] bg-[#FDF2F4]/55 py-3">
            <CardTitle className="flex items-center gap-2 text-sm text-[#111827]">
              <Sparkles className="h-4 w-4 text-[#A84D5F]" />
              Record Player Tip
            </CardTitle>
            <CardDescription className="text-xs text-[#4B5563]">
              Pick the player at your assigned table, enter the tip in chips, and submit. Super Admin &amp; GR are notified immediately.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4">
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Assigned table selector */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wide text-[#A84D5F]">
                  1. Assigned Table
                </label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setLocalTableId("");
                      onTableChange?.("");
                    }}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                      !effectiveTableId
                        ? "border-[#C9687A] bg-[#C9687A] text-white"
                        : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563]"
                    }`}
                  >
                    All Tables
                  </button>
                  {tables.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setLocalTableId(t.id);
                        onTableChange?.(t.id);
                      }}
                      className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                        effectiveTableId === t.id
                          ? "border-[#C9687A] bg-[#C9687A] text-white"
                          : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563]"
                      }`}
                    >
                      {t.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Active players at selected table */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#A84D5F]">
                    2. Select Player (Emp ID &amp; Seat)
                  </span>
                  <span className="text-[10px] text-[#6B7280]">
                    {playersAtSelectedTable.length} checked-in
                  </span>
                </div>
                {playersAtSelectedTable.length > 0 ? (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {playersAtSelectedTable.map((p) => {
                      const active = playerCode.trim().toUpperCase() === p.playerCode.toUpperCase();
                      return (
                        <button
                          key={`${p.playerCode}-${p.tableId}`}
                          type="button"
                          onClick={() => handleSelectPlayer(p)}
                          className={`cursor-pointer rounded-xl border p-2.5 text-left transition ${
                            active
                              ? "border-[#C9687A] bg-[#FDF2F4] ring-2 ring-[#C9687A]/20"
                              : "border-[#E5E7EB] bg-[#F8FAFC] hover:border-[#F0B8C2]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="truncate text-xs font-bold text-[#111827]">
                              {p.playerName}
                            </span>
                            <span className="shrink-0 rounded border border-[#F0B8C2] bg-white px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#A84D5F]">
                              {p.playerCode}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[10px] text-[#4B5563]">
                            {p.tableLabel} · Seat {p.seatLabels.join(", ") || "—"}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2.5 text-[11px] text-[#6B7280]">
                    No checked-in players at this table right now. You can type the player Emp ID (e.g. GT-001) below.
                  </p>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="space-y-1 text-xs font-semibold text-[#374151]">
                    Player Emp ID <span className="text-red-600">*</span>
                    <input
                      required
                      value={playerCode}
                      onChange={(e) => setPlayerCode(e.target.value.toUpperCase())}
                      placeholder="e.g. GT-001"
                      className="h-9 w-full rounded-xl border border-[#E5E7EB] bg-white px-3 font-mono text-xs font-bold uppercase outline-none focus:border-[#C9687A]"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-semibold text-[#374151]">
                    Seat Label
                    <input
                      value={seatLabel}
                      onChange={(e) => setSeatLabel(e.target.value)}
                      placeholder="e.g. N-T1-C3"
                      className="h-9 w-full rounded-xl border border-[#E5E7EB] bg-white px-3 font-mono text-xs outline-none focus:border-[#C9687A]"
                    />
                  </label>
                </div>
              </div>

              {/* Tip Chips Amount + Quick Buttons */}
              <div className="space-y-2">
                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#A84D5F]">
                  3. Tip Amount (Chips)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    required
                    type="number"
                    min={1}
                    max={1000000}
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="h-10 w-36 rounded-xl border border-[#F0B8C2] bg-white px-3 font-mono text-sm font-extrabold outline-none focus:border-[#C9687A]"
                  />
                  {QUICK_TIP_CHIPS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAmountInput(String(c))}
                      className={`cursor-pointer rounded-lg border px-2.5 py-1.5 font-mono text-xs font-bold ${
                        amountInput === String(c)
                          ? "border-[#C9687A] bg-[#C9687A] text-white"
                          : "border-[#E5E7EB] bg-[#F8FAFC] text-[#374151] hover:border-[#C9687A]"
                      }`}
                    >
                      +{c}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={240}
                  placeholder="Optional note (e.g. Big pot tip)"
                  className="h-10 flex-1 rounded-xl border border-[#E5E7EB] px-3 text-xs outline-none focus:border-[#C9687A]"
                />
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={submitting}
                  leftIcon={<Send className="h-4 w-4" />}
                >
                  Save Tip &amp; Notify SA / GR
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Monitor Mode: Per-Dealer Breakdown & Date Filter */}
      {mode === "monitor" && dealerTotals.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {dealerTotals.map((d) => {
            const active = dealerFilter === d.dealerCode;
            return (
              <button
                key={d.dealerCode}
                type="button"
                onClick={() => setDealerFilter(active ? "" : d.dealerCode)}
                className={`cursor-pointer rounded-2xl border p-3.5 text-left transition ${
                  active
                    ? "border-[#C9687A] bg-[#FDF2F4]"
                    : "border-[#E5E7EB] bg-white hover:border-[#F0B8C2]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-bold text-[#111827]">{d.dealerName}</p>
                  <span className="shrink-0 rounded border border-[#F0B8C2] bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#A84D5F]">
                    {d.dealerCode}
                  </span>
                </div>
                <p className="mt-1 font-mono text-xl font-extrabold text-emerald-800 tabular-nums">
                  {d.totalTipChips.toLocaleString("en-IN")} chips
                </p>
                <p className="text-[10px] text-[#6B7280]">
                  {d.tipsCount} tip{d.tipsCount === 1 ? "" : "s"}
                  {d.tables.length ? ` · ${d.tables.join(", ")}` : ""}
                </p>
              </button>
            );
          })}
        </div>
      )}

      {/* Tips Table */}
      <div ref={tableRef}>
        <Card className="overflow-hidden border-[#E5E7EB] bg-white">
          <CardHeader className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] py-3">
            <CardTitle className="flex items-center gap-2 text-sm text-[#111827]">
              <Coins className="h-4 w-4 text-[#A84D5F]" />
              {mode === "dealer" ? "My Tips Today" : "Dealer Tips Log"} ({tips.length})
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              {mode === "monitor" && (
                <>
                  <label className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-semibold">
                    <CalendarDays className="h-3.5 w-3.5 text-[#A84D5F]" />
                    <input
                      type="date"
                      value={dateKey === "all" ? "" : dateKey}
                      onChange={(e) => setDateKey(e.target.value || "all")}
                      className="bg-transparent outline-none"
                    />
                  </label>
                  <Button
                    size="sm"
                    variant={dateKey === "all" ? "primary" : "outline"}
                    onClick={() => setDateKey(dateKey === "all" ? todayIstKey() : "all")}
                  >
                    {dateKey === "all" ? "All Dates" : "Show All"}
                  </Button>
                </>
              )}
              <Button
                size="sm"
                variant="outline"
                isLoading={refreshing}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={() => {
                  setRefreshing(true);
                  void loadData().finally(() => setRefreshing(false));
                }}
              >
                Sync
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="p-3">
                <TableSkeleton rows={5} columns={mode === "monitor" ? 7 : 6} />
              </div>
            ) : tips.length === 0 ? (
              <p className="px-4 py-10 text-center text-xs text-[#6B7280]">
                No dealer tips recorded for this period.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="border-b border-[#E5E7EB] bg-[#FDF2F4]/60 text-[10px] font-semibold uppercase text-[#A84D5F]">
                    <tr>
                      <th className="px-4 py-2.5">Tip ID / Time</th>
                      {mode === "monitor" && <th className="px-3 py-2.5">Dealer (Emp ID)</th>}
                      <th className="px-3 py-2.5">Player (Emp ID)</th>
                      <th className="px-3 py-2.5">Table / Seat</th>
                      <th className="px-3 py-2.5 text-right">Tip (Chips)</th>
                      <th className="px-3 py-2.5">Note</th>
                      {canDelete && <th className="px-4 py-2.5 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {tipsPg.pageItems.map((t) => (
                      <tr key={t.tipCode} className="hover:bg-[#F8FAFC]">
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <p className="font-mono font-bold text-[#A84D5F]">{t.tipCode}</p>
                          <p className="text-[10px] text-[#6B7280]">{t.fullTimestampLabel}</p>
                        </td>
                        {mode === "monitor" && (
                          <td className="px-3 py-2.5">
                            <p className="font-bold text-[#111827]">{t.dealerName}</p>
                            <p className="font-mono text-[10px] font-semibold text-[#A84D5F]">
                              {t.dealerCode}
                            </p>
                          </td>
                        )}
                        <td className="px-3 py-2.5">
                          <p className="font-bold text-[#111827]">{t.playerName}</p>
                          <p className="font-mono text-[10px] font-semibold text-[#A84D5F]">
                            {t.playerCode}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <p className="font-semibold text-[#111827]">{t.tableLabel}</p>
                          <p className="text-[10px] text-[#6B7280]">
                            Seat {t.seatLabel || "—"}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right">
                          <StatusBadge
                            label={`+${t.amountChips.toLocaleString("en-IN")} chips`}
                            variant="success"
                            dot={false}
                          />
                        </td>
                        <td className="max-w-[200px] truncate px-3 py-2.5 text-[11px] text-[#4B5563]">
                          {t.note || "—"}
                        </td>
                        {canDelete && (
                          <td className="px-4 py-2.5 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              isLoading={deletingCode === t.tipCode}
                              leftIcon={<Trash2 className="h-3.5 w-3.5 text-red-600" />}
                              onClick={() => void handleDelete(t.tipCode)}
                            >
                              Remove
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {!loading && (
              <Pagination
                page={tipsPg.page}
                pageSize={tipsPg.pageSize}
                totalItems={tipsPg.totalItems}
                totalPages={tipsPg.totalPages}
                onPageChange={tipsPg.setPage}
                onPageSizeChange={tipsPg.setPageSize}
                pageSizeOptions={[10, 25, 50]}
                itemLabel="tips"
                scrollTargetRef={tableRef}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Coins,
  Download,
  History,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Spade,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorBanner,
  LoadingState,
  PageHeader,
  Pagination,
  StatusBadge,
  TableSkeleton,
} from "@/components/ui";
import { PokerChipIcon } from "@/features/tokens/ChipTokenVisual";
import { usePagination } from "@/hooks/usePagination";
import {
  useDailyChipReportQuery,
  useVaultActionMutation,
  useVaultQuery,
  type VaultTxType,
} from "@/hooks/useVaultQueries";
import { canSeeExactInr, formatChips } from "@/lib/currencyDisplay";
import { useAuthStore } from "@/store";
import { cn, formatNumber } from "@/utils";
import { CHIP_DENOMINATION_META } from "./constants";
import type { ChipDenomination } from "@/types";

type VaultTab = "DAILY" | "INVENTORY";
type ModalMode = "RESTOCK" | "MARK_DAMAGED" | "MARK_MISSING" | "RECOVER_MISSING";

const MODAL_META: Record<ModalMode, { title: string; button: string; notePlaceholder: string }> = {
  RESTOCK: {
    title: "Restock Vault Coins",
    button: "Add to Vault",
    notePlaceholder: "Source / tray count reference (optional)",
  },
  MARK_DAMAGED: {
    title: "Mark Coins Damaged",
    button: "Record Damaged",
    notePlaceholder: "Required: describe damage reason",
  },
  MARK_MISSING: {
    title: "Mark Coins Missing",
    button: "Record Missing",
    notePlaceholder: "Required: table / count discrepancy detail",
  },
  RECOVER_MISSING: {
    title: "Recover Missing Coins",
    button: "Return to Vault",
    notePlaceholder: "Where recovered / verified by",
  },
};

const TX_META: Record<
  VaultTxType,
  { label: string; variant: "success" | "info" | "warning" | "danger" | "gold" | "neutral" }
> = {
  RESTOCK: { label: "Restock Vault", variant: "success" },
  ISSUE_TO_PLAYER: { label: "Issued to Player", variant: "gold" },
  ALLOCATE_TO_DEALER: { label: "Allocated to Dealer", variant: "info" },
  RETURN_FROM_PLAYER: { label: "Off Loaded / Returned", variant: "success" },
  RETURN_FROM_DEALER: { label: "Returned (Dealer)", variant: "success" },
  MARK_DAMAGED: { label: "Marked Damaged", variant: "danger" },
  MARK_MISSING: { label: "Marked Missing", variant: "danger" },
  RECOVER_MISSING: { label: "Recovered Missing", variant: "info" },
  REQUEST_LOG: { label: "Chip Request", variant: "warning" },
};

function todayIst(): string {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
}

function fmtIstTime(iso: string) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

function fmtIstDateTime(iso: string) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

export function ChipManagementView() {
  const user = useAuthStore((s) => s.user);
  const canMutate = user?.role === "CASHIER" || user?.role === "SUPER_ADMIN";
  const showInr = canSeeExactInr(user?.role);

  const [tab, setTab] = React.useState<VaultTab>("DAILY");
  const [reportDate, setReportDate] = React.useState(todayIst);
  const [filterDenom, setFilterDenom] = React.useState("ALL");
  const [filterType, setFilterType] = React.useState("ALL");
  const [page, setPage] = React.useState(1);
  const [vaultPageSize, setVaultPageSize] = React.useState(25);
  const movementsRef = React.useRef<HTMLDivElement>(null);
  const vaultLogRef = React.useRef<HTMLDivElement>(null);

  const [modalMode, setModalMode] = React.useState<ModalMode | null>(null);
  const [modalDenom, setModalDenom] = React.useState<ChipDenomination>(100);
  const [modalQty, setModalQty] = React.useState("10");
  const [modalNote, setModalNote] = React.useState("");

  const dailyQuery = useDailyChipReportQuery(reportDate, true);
  const vaultQuery = useVaultQuery(filterDenom, filterType, page, vaultPageSize);
  const vaultMutation = useVaultActionMutation();

  const daily = dailyQuery.data;
  const vault = vaultQuery.data;
  const isFetching = dailyQuery.isFetching || vaultQuery.isFetching;
  const movementsPg = usePagination(daily?.movements ?? [], {
    initialPageSize: 10,
    resetKey: reportDate,
  });

  const refreshAll = async () => {
    await Promise.all([dailyQuery.refetch(), vaultQuery.refetch()]);
  };

  const openModal = (mode: ModalMode, denom: ChipDenomination = 100) => {
    setModalMode(mode);
    setModalDenom(denom);
    setModalQty("10");
    setModalNote("");
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalMode) return;
    const qty = Number.parseInt(modalQty.trim() || "0", 10);
    if (!Number.isInteger(qty) || qty < 1) {
      toast.error("Enter a valid whole chip quantity.");
      return;
    }
    if (
      (modalMode === "MARK_DAMAGED" || modalMode === "MARK_MISSING") &&
      modalNote.trim().length < 3
    ) {
      toast.error("Enter a reason (at least 3 characters).");
      return;
    }
    try {
      await vaultMutation.mutateAsync({
        denomination: modalDenom,
        type: modalMode,
        quantity: qty,
        note: modalNote.trim() || undefined,
      });
      toast.success(`Vault updated: ${MODAL_META[modalMode].title} (${qty} × ${modalDenom}).`);
      setModalMode(null);
      await refreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update vault.");
    }
  };

  const exportDailyCsv = () => {
    if (!daily) return;
    const headers = [
      "Time (IST)",
      "Code",
      "Direction",
      "Action",
      "Table",
      "Seat",
      "Player ID",
      "Player Name",
      "Dealer at Table",
      "GR Handover",
      "Cashier",
      "Coins Breakdown",
      "Coin Count",
      "Chip Points",
      ...(showInr ? ["Cash (INR)"] : []),
      "Payment Method",
      "Note",
    ];
    const esc = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
    const lines = [
      headers.map(esc).join(","),
      ...daily.movements.map((m) =>
        [
          fmtIstTime(m.timestamp),
          m.code,
          m.direction,
          m.actionLabel,
          m.tableLabel ?? "",
          m.seatLabels.join(" "),
          m.playerCode ?? "",
          m.playerName ?? "",
          m.dealerName ?? "",
          m.grName ?? "",
          m.cashierName ?? "",
          m.breakdown,
          m.coinCount,
          m.chips,
          ...(showInr ? [m.cashInr] : []),
          m.paymentMethod ?? "",
          m.note ?? "",
        ]
          .map(esc)
          .join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gt-galaxy-daily-chips-${daily.date}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (vaultQuery.isLoading && dailyQuery.isLoading) {
    return (
      <LoadingState
        title="Loading vault inventory"
        description="Fetching official 6-coin stock and daily chip report..."
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1480px] space-y-4 pb-10">
      <PageHeader
        title="Vault & Daily Chip Tracking"
        description="Official 6-coin stock (Black 50 · White 100 · Blue 500 · Green 1,000 · Pink 5,000 · Purple 25,000 BIG) with per-day Issued vs Returned tracking across Player, Dealer, GR & Cashier."
        breadcrumbs={[
          { label: "Cashier", href: "/cashier" },
          { label: "Vault & Daily Report" },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold">
              <Calendar className="h-3.5 w-3.5 text-[#A84D5F]" />
              <input
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="bg-transparent outline-none"
              />
            </label>
            <Button
              variant="outline"
              size="sm"
              isLoading={isFetching}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void refreshAll()}
            >
              Sync
            </Button>
            {canMutate && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<AlertTriangle className="h-3.5 w-3.5 text-amber-600" />}
                  onClick={() => openModal("MARK_DAMAGED")}
                >
                  Damaged
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<ShieldAlert className="h-3.5 w-3.5 text-red-600" />}
                  onClick={() => openModal("MARK_MISSING")}
                >
                  Missing
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                  onClick={() => openModal("RESTOCK")}
                >
                  Restock Vault
                </Button>
              </>
            )}
          </div>
        }
      />

      {/* Clean KPI Strip */}
      {(dailyQuery.isError || vaultQuery.isError) && (
        <ErrorBanner
          title="Could not load some vault data"
          error={dailyQuery.error ?? vaultQuery.error}
          onRetry={() => void refreshAll()}
          isRetrying={isFetching}
        />
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5">
          <p className="text-[10px] font-bold uppercase text-[#6B7280]">Available in Vault</p>
          <p className="mt-1 font-mono text-xl font-extrabold text-[#111827] tabular-nums">
            {formatNumber(daily?.totals.currentVaultQty ?? vault?.summary.availableQty ?? 0)} coins
          </p>
          <p className="text-[10px] text-[#4B5563] tabular-nums">
            {formatChips(daily?.totals.currentVaultChips ?? vault?.summary.availableValueInr ?? 0)}
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase text-amber-900">Issued Today</p>
            <ArrowUpRight className="h-3.5 w-3.5 text-amber-700" />
          </div>
          <p className="mt-1 font-mono text-xl font-extrabold text-amber-950 tabular-nums">
            {formatChips(daily?.totals.issuedChips ?? 0)}
          </p>
          <p className="text-[10px] text-amber-800">
            {daily?.totals.issuedQty ?? 0} coins
            {showInr ? ` · ${(daily?.totals.issuedCashInr ?? 0).toLocaleString("en-IN")} cash` : ""}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase text-emerald-900">Returned Today</p>
            <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-700" />
          </div>
          <p className="mt-1 font-mono text-xl font-extrabold text-emerald-950 tabular-nums">
            {formatChips(daily?.totals.returnedChips ?? 0)}
          </p>
          <p className="text-[10px] text-emerald-800">
            {daily?.totals.returnedQty ?? 0} coins
            {showInr ? ` · ${(daily?.totals.returnedCashInr ?? 0).toLocaleString("en-IN")} cash` : ""}
          </p>
        </div>

        <div className="rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4]/70 p-3.5">
          <p className="text-[10px] font-bold uppercase text-[#A84D5F]">Net Out Today</p>
          <p className="mt-1 font-mono text-xl font-extrabold text-[#111827] tabular-nums">
            {(daily?.totals.netOutChips ?? 0) > 0 ? "+" : ""}
            {formatChips(daily?.totals.netOutChips ?? 0)}
          </p>
          <p className="text-[10px] text-[#4B5563]">Issued − Returned</p>
        </div>

        <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-3.5">
          <p className="text-[10px] font-bold uppercase text-blue-900">Restocked Today</p>
          <p className="mt-1 font-mono text-xl font-extrabold text-blue-950 tabular-nums">
            {formatNumber(daily?.totals.restockedQty ?? 0)} coins
          </p>
          <p className="text-[10px] text-blue-800">
            {formatChips(daily?.totals.restockedChips ?? 0)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5">
          <p className="text-[10px] font-bold uppercase text-[#6B7280]">Damaged / Missing</p>
          <p className="mt-1 font-mono text-xl font-extrabold text-[#111827] tabular-nums">
            {vault?.summary.damagedQty ?? 0} / {vault?.summary.missingQty ?? 0}
          </p>
          <p className="text-[10px] text-[#6B7280]">Lifetime vault total</p>
        </div>
      </div>

      {/* Tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-[#E5E7EB] bg-white p-1">
          <button
            type="button"
            onClick={() => setTab("DAILY")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition",
              tab === "DAILY" ? "bg-[#C9687A] text-white" : "text-[#4B5563] hover:bg-[#FDF2F4]"
            )}
          >
            <Coins className="h-3.5 w-3.5" />
            Daily Chip Report ({reportDate})
          </button>
          <button
            type="button"
            onClick={() => setTab("INVENTORY")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition",
              tab === "INVENTORY" ? "bg-[#C9687A] text-white" : "text-[#4B5563] hover:bg-[#FDF2F4]"
            )}
          >
            <History className="h-3.5 w-3.5" />
            Vault Stock &amp; Full Ledger
          </button>
        </div>

        {tab === "DAILY" && (
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Download className="h-3.5 w-3.5" />}
            onClick={exportDailyCsv}
            disabled={!daily || daily.movements.length === 0}
          >
            Export CSV ({reportDate})
          </Button>
        )}
      </div>

      {tab === "DAILY" ? (
        <div className="space-y-4">
          {/* Active Dealers Sitting on Tables Today */}
          {daily && daily.activeDealers.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-[#111827]">
                <Spade className="h-3.5 w-3.5 text-[#A84D5F]" />
                Dealers Active on {reportDate}:
              </span>
              {daily.activeDealers.map((d) => (
                <span
                  key={`${d.tableId}-${d.dealerId}`}
                  className="rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-2.5 py-0.5 font-semibold text-[#A84D5F]"
                >
                  {d.dealerName} ({d.dealerCode}) · {d.tableId.replace("club-table-", "Table ")}
                </span>
              ))}
            </div>
          )}

          {/* 6-Coin Per-Day Summary Table */}
          <Card className="border-[#E5E7EB] bg-white">
            <CardHeader className="border-b border-[#E5E7EB] py-3">
              <CardTitle className="text-sm text-[#111827]">
                Per-Coin Summary · {reportDate}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="border-b border-[#E5E7EB] bg-[#FDF2F4]/60 text-[10px] font-semibold uppercase text-[#A84D5F]">
                    <tr>
                      <th className="px-4 py-2.5">Coin</th>
                      <th className="px-3 py-2.5 text-right">Current Vault Qty</th>
                      <th className="px-3 py-2.5 text-right">Restocked Today</th>
                      <th className="px-3 py-2.5 text-right">Issued Today</th>
                      <th className="px-3 py-2.5 text-right">Returned Today</th>
                      <th className="px-3 py-2.5 text-right">Damaged</th>
                      <th className="px-4 py-2.5 text-right">Missing</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {(daily?.perCoin ?? []).map((c) => {
                      const meta = CHIP_DENOMINATION_META[c.denomination as ChipDenomination];
                      return (
                        <tr key={c.denomination} className="hover:bg-[#F8FAFC]">
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2">
                              <PokerChipIcon
                                tone={meta?.tone ?? "white"}
                                label={c.denomination >= 1000 ? `${c.denomination / 1000}K` : String(c.denomination)}
                                size="sm"
                                big={c.isBigCoin}
                              />
                              <span className="font-bold text-[#111827]">
                                {c.colorName} {c.denomination.toLocaleString("en-IN")}
                              </span>
                              {c.isBigCoin && (
                                <span className="rounded-full bg-purple-100 px-1.5 py-0.5 text-[9px] font-bold text-purple-800">
                                  BIG COIN
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">
                            {formatNumber(c.currentAvailableQty)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-blue-700 tabular-nums">
                            {c.restockedQty > 0 ? `+${c.restockedQty}` : "—"}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold text-amber-800 tabular-nums">
                            {c.issuedQty > 0 ? `−${c.issuedQty}` : "—"}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                            {c.returnedQty > 0 ? `+${c.returnedQty}` : "—"}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-red-700 tabular-nums">
                            {c.damagedQty || "—"}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-red-700 tabular-nums">
                            {c.missingQty || "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Detailed Daily Movements: Player + Dealer + GR + Cashier */}
          <div ref={movementsRef}>
          <Card className="overflow-hidden border-[#E5E7EB] bg-white">
            <CardHeader className="border-b border-[#E5E7EB] py-3">
              <CardTitle className="text-sm text-[#111827]">
                Detailed Chip Movements · {reportDate} ({daily?.movements.length ?? 0})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {dailyQuery.isLoading ? (
                <div className="p-3">
                  <TableSkeleton rows={6} columns={8} />
                </div>
              ) : !daily || daily.movements.length === 0 ? (
                <p className="px-4 py-10 text-center text-xs text-[#6B7280]">
                  No chip movements recorded for {reportDate}.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1080px] text-left text-xs">
                    <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase text-[#6B7280]">
                      <tr>
                        <th className="px-4 py-2.5">Time / Code</th>
                        <th className="px-3 py-2.5">Action</th>
                        <th className="px-3 py-2.5">Player / Table</th>
                        <th className="px-3 py-2.5">Dealer at Table</th>
                        <th className="px-3 py-2.5">GR Handover</th>
                        <th className="px-3 py-2.5">Cashier</th>
                        <th className="px-3 py-2.5">6-Coin Mix</th>
                        <th className="px-4 py-2.5 text-right">
                          {showInr ? "Chips / Cash" : "Chips"}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E7EB]">
                      {movementsPg.pageItems.map((m) => (
                        <tr key={m.id} className="align-top hover:bg-[#F8FAFC]">
                          <td className="whitespace-nowrap px-4 py-2.5">
                            <p className="font-mono font-bold text-[#111827]">{fmtIstTime(m.timestamp)}</p>
                            <p className="font-mono text-[10px] text-[#A84D5F]">{m.code}</p>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <StatusBadge
                              label={m.actionLabel}
                              variant={
                                m.direction === "ISSUED"
                                  ? "warning"
                                  : m.direction === "RETURNED"
                                    ? "success"
                                    : "info"
                              }
                            />
                            {m.paymentMethod && (
                              <p className="mt-0.5 text-[10px] text-[#6B7280]">{m.paymentMethod}</p>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            {m.playerId && m.playerName ? (
                              <Link
                                href={`/players/${m.playerId}`}
                                className="font-bold text-[#111827] hover:text-[#A84D5F] hover:underline"
                              >
                                {m.playerName}
                              </Link>
                            ) : (
                              <span className="text-[#6B7280]">Vault</span>
                            )}
                            {m.playerCode && (
                              <p className="font-mono text-[10px] font-semibold text-[#A84D5F]">
                                {m.playerCode}
                              </p>
                            )}
                            {m.tableLabel && (
                              <p className="text-[10px] text-[#6B7280]">
                                {m.tableLabel}
                                {m.seatLabels.length ? ` · ${m.seatLabels.join(", ")}` : ""}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2.5 font-medium text-[#111827]">
                            {m.dealerName || <span className="text-[#9CA3AF]">—</span>}
                          </td>
                          <td className="px-3 py-2.5 font-medium text-[#111827]">
                            {m.grName || <span className="text-[#9CA3AF]">—</span>}
                          </td>
                          <td className="px-3 py-2.5 font-medium text-[#111827]">
                            {m.cashierName || <span className="text-[#9CA3AF]">—</span>}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-[#374151]">
                            {m.breakdown || "—"}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono">
                            <p
                              className={cn(
                                "font-extrabold tabular-nums",
                                m.direction === "ISSUED"
                                  ? "text-amber-800"
                                  : m.direction === "RETURNED"
                                    ? "text-emerald-700"
                                    : "text-[#111827]"
                              )}
                            >
                              {m.direction === "ISSUED" ? "−" : m.direction === "RETURNED" ? "+" : ""}
                              {formatChips(m.chips)}
                            </p>
                            {showInr && (
                              <p className="text-[10px] text-[#6B7280]">
                                {m.cashInr.toLocaleString("en-IN")} INR
                              </p>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {!dailyQuery.isLoading && (
                <Pagination
                  page={movementsPg.page}
                  pageSize={movementsPg.pageSize}
                  totalItems={movementsPg.totalItems}
                  totalPages={movementsPg.totalPages}
                  onPageChange={movementsPg.setPage}
                  onPageSizeChange={movementsPg.setPageSize}
                  pageSizeOptions={[10, 25, 50]}
                  itemLabel="movements"
                  scrollTargetRef={movementsRef}
                />
              )}
            </CardContent>
          </Card>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* 6 Official Coin Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(vault?.inventory ?? []).map((row) => {
              const meta = CHIP_DENOMINATION_META[row.denomination];
              return (
                <Card
                  key={row.denomination}
                  className={cn(
                    "border-[#E5E7EB] bg-white",
                    row.isBigCoin && "border-purple-300 ring-1 ring-purple-200"
                  )}
                >
                  <CardContent className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <PokerChipIcon
                          tone={meta?.tone ?? "white"}
                          label={row.denomination >= 1000 ? `${row.denomination / 1000}K` : String(row.denomination)}
                          size="md"
                          big={row.isBigCoin}
                        />
                        <div>
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-bold text-[#111827]">
                              {row.colorName} {row.denomination.toLocaleString("en-IN")}
                            </p>
                            {row.isBigCoin && (
                              <span className="rounded-full bg-purple-100 px-1.5 py-0.5 text-[9px] font-bold text-purple-800">
                                BIG COIN
                              </span>
                            )}
                          </div>
                          <p className="font-mono text-xs font-semibold text-[#A84D5F]">
                            {formatNumber(row.availableQty)} in vault · {formatChips(row.availableValueInr)}
                          </p>
                        </div>
                      </div>
                      {canMutate && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openModal("RESTOCK", row.denomination)}
                        >
                          + Add
                        </Button>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F8FAFC] p-2.5 font-mono text-[10px]">
                      <div>
                        <p className="text-[#6B7280]">Issued</p>
                        <p className="font-bold text-amber-800">{row.issuedToPlayersQty}</p>
                      </div>
                      <div>
                        <p className="text-[#6B7280]">Returned</p>
                        <p className="font-bold text-emerald-700">{row.returnedQty}</p>
                      </div>
                      <div>
                        <p className="text-[#6B7280]">Dmg / Miss</p>
                        <p className="font-bold text-red-700">
                          {row.damagedQty} / {row.missingQty}
                        </p>
                      </div>
                    </div>

                    {canMutate && row.missingQty > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        leftIcon={<RotateCcw className="h-3 w-3" />}
                        onClick={() => openModal("RECOVER_MISSING", row.denomination)}
                      >
                        Recover Missing ({row.missingQty})
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Full Vault Transaction Ledger */}
          <div ref={vaultLogRef}>
          <Card className="overflow-hidden border-[#E5E7EB] bg-white">
            <CardHeader className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] py-3">
              <CardTitle className="text-sm text-[#111827]">
                Immutable Vault Transaction Log ({vault?.pagination.total ?? 0})
              </CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={filterDenom}
                  onChange={(e) => {
                    setFilterDenom(e.target.value);
                    setPage(1);
                  }}
                  className="h-8 rounded-lg border border-[#E5E7EB] bg-white px-2 text-xs font-semibold outline-none"
                >
                  <option value="ALL">All Coins</option>
                  {[50, 100, 500, 1000, 5000, 25000].map((d) => (
                    <option key={d} value={String(d)}>
                      {d.toLocaleString("en-IN")}
                    </option>
                  ))}
                </select>
                <select
                  value={filterType}
                  onChange={(e) => {
                    setFilterType(e.target.value);
                    setPage(1);
                  }}
                  className="h-8 rounded-lg border border-[#E5E7EB] bg-white px-2 text-xs font-semibold outline-none"
                >
                  <option value="ALL">All Types</option>
                  {Object.entries(TX_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] text-left text-xs">
                  <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase text-[#6B7280]">
                    <tr>
                      <th className="px-4 py-2.5">Date / Time</th>
                      <th className="px-3 py-2.5">Type</th>
                      <th className="px-3 py-2.5">Coin</th>
                      <th className="px-3 py-2.5 text-right">Qty / Chips</th>
                      <th className="px-3 py-2.5">Player / Dealer</th>
                      <th className="px-3 py-2.5">Actor</th>
                      <th className="px-4 py-2.5">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {(vault?.transactions ?? []).map((tx) => {
                      const meta = TX_META[tx.type];
                      return (
                        <tr key={tx.id} className="hover:bg-[#F8FAFC]">
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px]">
                            {fmtIstDateTime(tx.createdAt)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <StatusBadge label={meta.label} variant={meta.variant} />
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono font-bold">
                            {tx.denomination.toLocaleString("en-IN")}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-bold">
                            {tx.quantity}× ({formatChips(tx.totalValueInr)})
                          </td>
                          <td className="px-3 py-2.5 text-[11px]">
                            {tx.playerName && <p className="font-semibold">{tx.playerName}</p>}
                            {tx.dealerName && (
                              <p className="text-[10px] text-[#A84D5F]">Dealer: {tx.dealerName}</p>
                            )}
                            {tx.tableLabel && (
                              <p className="text-[10px] text-[#6B7280]">{tx.tableLabel}</p>
                            )}
                            {!tx.playerName && !tx.dealerName && !tx.tableLabel && "—"}
                          </td>
                          <td className="px-3 py-2.5 text-[11px]">
                            {tx.actorName}
                          </td>
                          <td className="max-w-[260px] truncate px-4 py-2.5 text-[10px] text-[#4B5563]">
                            {tx.note || "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {vault && (
                <Pagination
                  page={vault.pagination.page}
                  pageSize={vaultPageSize}
                  totalItems={vault.pagination.total}
                  totalPages={vault.pagination.totalPages}
                  onPageChange={setPage}
                  onPageSizeChange={(next) => {
                    setVaultPageSize(next);
                    setPage(1);
                  }}
                  pageSizeOptions={[15, 25, 50]}
                  itemLabel="transactions"
                  scrollTargetRef={vaultLogRef}
                />
              )}
            </CardContent>
          </Card>
          </div>
        </div>
      )}

      {/* Clean Vault Action Modal (Restock / Damaged / Missing / Recover) */}
      {modalMode && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="fixed inset-0 bg-[#111827]/50 backdrop-blur-[2px]"
            onClick={vaultMutation.isPending ? undefined : () => setModalMode(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleModalSubmit}
            className="relative z-10 w-full max-w-md space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#111827]">{MODAL_META[modalMode].title}</h3>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="cursor-pointer rounded-lg p-1 text-[#6B7280] hover:bg-[#FDF2F4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs font-semibold">
                Coin Denomination
                <select
                  value={modalDenom}
                  onChange={(e) => setModalDenom(Number(e.target.value) as ChipDenomination)}
                  className="h-10 w-full rounded-xl border border-[#E5E7EB] bg-white px-3 font-mono outline-none focus:border-[#C9687A]"
                >
                  <option value={50}>Black 50</option>
                  <option value={100}>White 100</option>
                  <option value={500}>Blue 500</option>
                  <option value={1000}>Green 1,000</option>
                  <option value={5000}>Pink 5,000</option>
                  <option value={25000}>Purple 25,000 (BIG)</option>
                </select>
              </label>
              <label className="space-y-1 text-xs font-semibold">
                Quantity (coins)
                <input
                  type="number"
                  min={1}
                  max={1000000}
                  value={modalQty}
                  onChange={(e) => setModalQty(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[#E5E7EB] px-3 font-mono font-bold outline-none focus:border-[#C9687A]"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs font-semibold">
              Note / Reason
              <input
                value={modalNote}
                onChange={(e) => setModalNote(e.target.value)}
                maxLength={300}
                placeholder={MODAL_META[modalMode].notePlaceholder}
                className="h-10 w-full rounded-xl border border-[#E5E7EB] px-3 text-xs outline-none focus:border-[#C9687A]"
              />
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setModalMode(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={vaultMutation.isPending}>
                {MODAL_META[modalMode].button}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

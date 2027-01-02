"use client";

import * as React from "react";
import Link from "next/link";
import {
  Banknote,
  Calendar,
  CheckCircle2,
  Coins,
  RefreshCw,
  Search,
  Wallet,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardSkeletonGrid,
  ErrorBanner,
  Input,
  PageHeader,
  Pagination,
  StatusBadge,
  TableSkeleton,
} from "@/components/ui";
import { useMarkSidebarViewed } from "@/hooks/useMarkSidebarViewed";
import { usePagination } from "@/hooks/usePagination";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { CashierNavPills } from "@/features/cashier/CashierDashboardView";
import { PlayerFinancialStatementView } from "@/features/accounting/PlayerFinancialStatementView";
import { denomToTone, formatIstDateTime } from "@/features/gr/chipRequestTypes";
import { PokerChipIcon } from "@/features/tokens/ChipTokenVisual";
import { useAuthStore } from "@/store";

type TabId = "WITHDRAWALS" | "STATEMENTS" | "DAILY";

interface WithdrawalRow {
  id: string;
  settlementCode: string;
  playerId: string;
  playerCode: string;
  playerName: string;
  category: string;
  paymentMethod: string;
  tokenQty: number;
  amountInr: number;
  requestedCashTokens?: number;
  requestedWalletTokens?: number;
  requestedCashInr?: number;
  requestedWalletInr?: number;
  originalInvestmentInr?: number;
  winningAmountInr?: number;
  returnedChipBreakdown?: Array<{ denomination: number; quantity: number }>;
  cashPaidToPlayerInr: number | null;
  walletCreditedInr: number | null;
  remainingBalanceAfterInr: number | null;
  status: string;
  paymentReference: string | null;
  failureReason: string | null;
  grName: string | null;
  cashierName: string | null;
  createdAt: string;
}

interface PlayerRow {
  playerId: string;
  playerCode: string;
  fullName: string;
  totalInvestedInr: number;
  availableBalanceInr: number;
  netProfitLossInr: number;
  separateWalletBalanceInr: number;
}

function fmt(n: number) {
  return Math.round(n || 0).toLocaleString("en-IN");
}

function todayIst(): string {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
}

export default function CashierStatementsPage() {
  const user = useAuthStore((s) => s.user);
  const canAct = user?.role === "CASHIER" || user?.role === "SUPER_ADMIN";

  const [tab, setTab] = React.useState<TabId>("WITHDRAWALS");
  const [search, setSearch] = React.useState("");
  const [dailyDate, setDailyDate] = React.useState(todayIst);
  const [cashRedemptionEnabled, setCashRedemptionEnabled] = React.useState(false);

  const [withdrawals, setWithdrawals] = React.useState<WithdrawalRow[]>([]);
  const [wdSummary, setWdSummary] = React.useState({
    pendingCount: 0,
    approvedCount: 0,
    paidCashCount: 0,
    walletCreditedCount: 0,
    paidSplitCount: 0,
    failedCount: 0,
    pendingAmountInr: 0,
    paidCashAmountInr: 0,
    walletCreditedAmountInr: 0,
    failedAmountInr: 0,
  });
  const [players, setPlayers] = React.useState<PlayerRow[]>([]);
  const [selectedPlayerId, setSelectedPlayerId] = React.useState("");
  const [dailySummary, setDailySummary] = React.useState<{
    totalInvestedInr: number;
    totalTokensIssued: number;
    totalTokensReturned: number;
    totalGameProfitInr: number;
    totalGameLossInr: number;
    totalCashPayoutsInr: number;
    totalWalletPayoutsInr: number;
    pendingWithdrawalInr: number;
    failedWithdrawalInr: number;
  } | null>(null);

  const [actionTarget, setActionTarget] = React.useState<{
    row: WithdrawalRow;
    action: "CASH" | "WALLET" | "SPLIT" | "FAIL" | "REJECT";
  } | null>(null);
  const [cashReceivedInput, setCashReceivedInput] = React.useState("");
  const [coinsConfirmed, setCoinsConfirmed] = React.useState(false);
  const [playerConfirmed, setPlayerConfirmed] = React.useState(false);
  const [actionText, setActionText] = React.useState("");
  const [busyId, setBusyId] = React.useState("");
  const [refreshing, setRefreshing] = React.useState(false);
  const [hasLoaded, setHasLoaded] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const wdRef = React.useRef<HTMLDivElement>(null);
  const playersRef = React.useRef<HTMLDivElement>(null);
  useMarkSidebarViewed("cashier-statements", hasLoaded);

  const load = React.useCallback(async () => {
    try {
      const [wdRes, ovRes, drRes] = await Promise.all([
        fetch(`/api/accounting/withdrawals?search=${encodeURIComponent(search.trim())}`, { cache: "no-store" }),
        fetch(`/api/accounting/overview?search=${encodeURIComponent(search.trim())}`, { cache: "no-store" }),
        fetch(`/api/accounting/daily-report?date=${encodeURIComponent(dailyDate)}`, { cache: "no-store" }),
      ]);
      if (!wdRes.ok && !ovRes.ok && !drRes.ok) {
        throw new Error("Could not load cashier settlement records.");
      }
      const failedParts: string[] = [];
      if (wdRes.ok) {
        const d = (await wdRes.json()) as {
          cashRedemptionEnabled?: boolean;
          summary?: typeof wdSummary;
          withdrawals?: WithdrawalRow[];
        };
        setCashRedemptionEnabled(Boolean(d.cashRedemptionEnabled));
        if (d.summary) setWdSummary(d.summary);
        setWithdrawals(d.withdrawals ?? []);
      } else {
        failedParts.push("settlements");
      }
      if (ovRes.ok) {
        const d = (await ovRes.json()) as { players?: PlayerRow[] };
        setPlayers(d.players ?? []);
      } else {
        failedParts.push("player statements");
      }
      if (drRes.ok) {
        const d = (await drRes.json()) as { summary?: typeof dailySummary };
        if (d.summary) setDailySummary(d.summary);
      } else {
        failedParts.push("daily report");
      }
      setError(
        failedParts.length > 0
          ? `Some sections failed to refresh: ${failedParts.join(", ")}.`
          : null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load settlements.");
    } finally {
      setHasLoaded(true);
    }
  }, [dailyDate, search]);

  const wdPg = usePagination(withdrawals, {
    initialPageSize: 10,
    resetKey: search,
  });
  const playersPg = usePagination(players, {
    initialPageSize: 12,
    resetKey: search,
  });

  React.useEffect(() => {
    void load();
  }, [load]);

  useRealtimeRefresh(["accounting.updated", "cashier.updated", "chip-custody.updated"], load);

  const handleActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionTarget) return;
    const { row, action } = actionTarget;
    setBusyId(row.id);
    try {
      let url = "";
      let body: Record<string, unknown> = {};
      if (action === "CASH") {
        url = `/api/accounting/withdrawals/${row.id}/complete-cash`;
        body = {
          cashReceivedFromGrInr: Number.parseInt(cashReceivedInput || "0", 10),
          coinsConfirmed,
          playerConfirmedReceived: playerConfirmed,
          paymentReference: actionText.trim(),
        };
      } else if (action === "WALLET") {
        url = `/api/accounting/withdrawals/${row.id}/complete-wallet`;
        body = { note: actionText.trim() || undefined };
      } else if (action === "SPLIT") {
        url = `/api/accounting/withdrawals/${row.id}/complete-split`;
        body = {
          cashReceivedFromGrInr: Number.parseInt(cashReceivedInput || "0", 10),
          coinsConfirmed,
          playerConfirmedReceived: playerConfirmed,
          paymentReference: actionText.trim(),
        };
      } else if (action === "FAIL") {
        url = `/api/accounting/withdrawals/${row.id}/mark-failed`;
        body = { failureReason: actionText.trim() };
      } else {
        url = `/api/accounting/withdrawals/${row.id}/reject`;
        body = { reason: actionText.trim() };
      }
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) throw new Error(data.message || "Settlement action failed.");
      toast.success(
        action === "CASH"
          ? `PAID_CASH completed for ${row.settlementCode} (Wallet credit = 0).`
          : action === "WALLET"
            ? `WALLET_CREDITED completed for ${row.settlementCode} (Cash payout = 0).`
            : action === "SPLIT"
              ? `PAID_SPLIT completed for ${row.settlementCode} (${row.requestedWalletTokens ?? 0}W / ${row.requestedCashTokens ?? 0}C).`
              : `Updated ${row.settlementCode}.`
      );
      setActionTarget(null);
      setActionText("");
      setCashReceivedInput("");
      setCoinsConfirmed(false);
      setPlayerConfirmed(false);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-10">
      <PageHeader
        title="Cashier Settlements — Cash vs Wallet & Statements"
        description="Complete Cash payouts (never credits wallet) or Wallet payouts (never pays cash), review player statements, and view daily reports."
        breadcrumbs={[
          { label: "Cashier", href: "/cashier" },
          { label: "Statements & Payouts" },
        ]}
        actions={
          <Button
            variant="outline"
            size="sm"
            isLoading={refreshing}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
          >
            Sync
          </Button>
        }
      />

      <CashierNavPills />

      {error && (
        <ErrorBanner
          title="Could not load some settlement data"
          message={error}
          onRetry={() => {
            setRefreshing(true);
            void load().finally(() => setRefreshing(false));
          }}
          isRetrying={refreshing}
        />
      )}

      <div className="grid grid-cols-1 gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-xs text-emerald-950 md:grid-cols-3">
        <div className="flex items-start gap-2">
          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">1</span>
          <div>
            <p className="font-bold">GR Sends Request</p>
            <p className="text-[11px] text-emerald-900">GR updates round wins/losses and sends Winning + Balance + physical coins.</p>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">2</span>
          <div>
            <p className="font-bold">Confirm Coins &amp; Cash</p>
            <p className="text-[11px] text-emerald-900">Count exact coins received and verify exact INR amount directly — no Super Admin unlock needed.</p>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">3</span>
          <div>
            <p className="font-bold">Give Cash Out · Wallet = 0</p>
            <p className="text-[11px] text-emerald-900">CASH payout hands physical cash to player and keeps separate Club Wallet at 0.</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "WITHDRAWALS", label: `Settlements (${withdrawals.length})` },
              { id: "STATEMENTS", label: `Player Statements (${players.length})` },
              { id: "DAILY", label: "Daily Report" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                tab === item.id
                  ? "border-[#C9687A] bg-[#C9687A] text-white"
                  : "border-[#E5E7EB] bg-white text-[#4B5563]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
          placeholder="Search settlement, player, ref..."
          containerClassName="w-full sm:max-w-xs"
        />
      </div>

      {tab === "WITHDRAWALS" ? (
        <div className="space-y-4">
          {!hasLoaded ? (
            <CardSkeletonGrid count={4} />
          ) : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
              <p className="text-[11px] font-semibold uppercase text-amber-900">Pending</p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-amber-950">{fmt(wdSummary.pendingAmountInr)}</p>
              <p className="text-[11px] text-amber-800">{wdSummary.pendingCount + wdSummary.approvedCount} requests</p>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
              <p className="text-[11px] font-semibold uppercase text-emerald-900">Paid Cash</p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-950">{fmt(wdSummary.paidCashAmountInr)}</p>
              <p className="text-[11px] text-emerald-800">
                {wdSummary.paidCashCount} cash{wdSummary.paidSplitCount > 0 ? ` + ${wdSummary.paidSplitCount} split` : ""}
              </p>
            </div>
            <div className="rounded-2xl border border-purple-200 bg-purple-50/70 p-4">
              <p className="text-[11px] font-semibold uppercase text-purple-900">Wallet Credited</p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-purple-950">{fmt(wdSummary.walletCreditedAmountInr)}</p>
              <p className="text-[11px] text-purple-800">
                {wdSummary.walletCreditedCount} wallet{wdSummary.paidSplitCount > 0 ? ` + ${wdSummary.paidSplitCount} split` : ""}
              </p>
            </div>
            <div className="rounded-2xl border border-red-200 bg-red-50/70 p-4">
              <p className="text-[11px] font-semibold uppercase text-red-900">Failed (Excluded)</p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-red-950">{fmt(wdSummary.failedAmountInr)}</p>
              <p className="text-[11px] text-red-800">{wdSummary.failedCount} failed</p>
            </div>
          </div>
          )}

          <div ref={wdRef}>
          <Card className="overflow-hidden border-[#E5E7EB] bg-white">
            <CardContent className="p-0">
              {!hasLoaded ? (
                <div className="p-3">
                  <TableSkeleton rows={6} columns={canAct ? 8 : 7} />
                </div>
              ) : withdrawals.length === 0 ? (
                <p className="px-4 py-10 text-center text-xs text-[#6B7280]">No settlement requests yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[960px] text-left text-xs">
                    <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase text-[#6B7280]">
                      <tr>
                        <th className="px-4 py-2.5">ID / Time</th>
                        <th className="px-3 py-2.5">Player</th>
                        <th className="px-3 py-2.5">Type / Coins</th>
                        <th className="px-3 py-2.5 text-right">Winning / Balance</th>
                        <th className="px-3 py-2.5 text-right">Payout / Rem</th>
                        <th className="px-3 py-2.5 text-right">Cash / Wallet</th>
                        <th className="px-3 py-2.5">Status</th>
                        {canAct && <th className="px-4 py-2.5 text-right">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E7EB]">
                      {wdPg.pageItems.map((row) => {
                        const isOpen = row.status === "PENDING" || row.status === "APPROVED";
                        return (
                          <tr key={row.id} className="hover:bg-[#F8FAFC]">
                            <td className="px-4 py-3 whitespace-nowrap">
                              <p className="font-mono font-bold text-[#A84D5F]">{row.settlementCode}</p>
                              <p className="text-[10px] text-[#6B7280]">{formatIstDateTime(row.createdAt)}</p>
                            </td>
                            <td className="px-3 py-3">
                              <Link href={`/players/${row.playerId}`} className="font-semibold hover:underline">
                                {row.playerName}
                              </Link>
                              <p className="font-mono text-[10px] text-[#6B7280]">{row.playerCode}</p>
                            </td>
                            <td className="px-3 py-3">
                              <p className="font-bold">
                                {row.category.replaceAll("_", " ")} ·{" "}
                                {row.paymentMethod === "SPLIT"
                                  ? `SPLIT (${row.requestedWalletTokens ?? 0}W / ${row.requestedCashTokens ?? 0}C)`
                                  : row.paymentMethod}
                              </p>
                              {(row.returnedChipBreakdown ?? []).length > 0 ? (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {(row.returnedChipBreakdown ?? []).map((it) => (
                                    <span
                                      key={it.denomination}
                                      className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                                    >
                                      <PokerChipIcon tone={denomToTone(it.denomination)} label="" size="sm" className="h-3 w-3" />
                                      {it.denomination}×{it.quantity}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-[10px] text-[#6B7280]">{row.tokenQty} chips</p>
                              )}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-[11px] whitespace-nowrap">
                              <p className="font-semibold text-emerald-700">Win: {fmt(row.winningAmountInr ?? 0)}</p>
                              <p className="text-[#4B5563]">Bal: {fmt(row.originalInvestmentInr ?? 0)}</p>
                            </td>
                            <td className="px-3 py-3 text-right font-mono whitespace-nowrap">
                              <p className="font-bold text-[#111827]">{fmt(row.amountInr)} INR</p>
                              <p className="text-[10px] text-[#6B7280]">{row.tokenQty} chips · Rem: {fmt(row.remainingBalanceAfterInr ?? 0)}</p>
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-[11px] whitespace-nowrap">
                              <p>Cash: {fmt(row.cashPaidToPlayerInr ?? 0)}</p>
                              <p className="text-purple-800">Wallet: {fmt(row.walletCreditedInr ?? 0)}</p>
                            </td>
                            <td className="px-3 py-3">
                              <StatusBadge
                                label={row.status.replaceAll("_", " ")}
                                variant={
                                  row.status === "PAID_CASH" ||
                                  row.status === "WALLET_CREDITED" ||
                                  row.status === "PAID_SPLIT" ||
                                  row.status === "PAID"
                                    ? "success"
                                    : row.status === "FAILED" || row.status === "REJECTED"
                                      ? "danger"
                                      : "warning"
                                }
                              />
                            </td>
                            {canAct && (
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                {isOpen ? (
                                  <div className="inline-flex gap-1.5">
                                    {row.paymentMethod === "WALLET" ? (
                                      <Button
                                        size="sm"
                                        variant="primary"
                                        leftIcon={<Wallet className="h-3.5 w-3.5" />}
                                        onClick={() => {
                                          setActionTarget({ row, action: "WALLET" });
                                          setActionText("");
                                        }}
                                      >
                                        Credit Wallet
                                      </Button>
                                    ) : row.paymentMethod === "SPLIT" ? (
                                      <Button
                                        size="sm"
                                        variant="primary"
                                        leftIcon={<Coins className="h-3.5 w-3.5" />}
                                        onClick={() => {
                                          const cashSliceInr =
                                            row.requestedCashInr ??
                                            (row.requestedCashTokens ?? 0) * 100;
                                          setActionTarget({ row, action: "SPLIT" });
                                          setCashReceivedInput(String(cashSliceInr));
                                          setCoinsConfirmed(false);
                                          setPlayerConfirmed(false);
                                          setActionText("");
                                        }}
                                      >
                                        Confirm Split Payout
                                      </Button>
                                    ) : (
                                      <Button
                                        size="sm"
                                        variant="primary"
                                        leftIcon={<Banknote className="h-3.5 w-3.5" />}
                                        onClick={() => {
                                          setActionTarget({ row, action: "CASH" });
                                          setCashReceivedInput(String(row.amountInr));
                                          setCoinsConfirmed(false);
                                          setPlayerConfirmed(false);
                                          setActionText("");
                                        }}
                                      >
                                        Confirm &amp; Pay Cash
                                      </Button>
                                    )}
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      leftIcon={<XCircle className="h-3.5 w-3.5 text-red-600" />}
                                      onClick={() => {
                                        setActionTarget({ row, action: "FAIL" });
                                        setActionText("");
                                      }}
                                    >
                                      Fail
                                    </Button>
                                  </div>
                                ) : (
                                  <span className="text-[10px] text-[#6B7280]">{row.paymentReference || "Done"}</span>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {hasLoaded && (
                <Pagination
                  page={wdPg.page}
                  pageSize={wdPg.pageSize}
                  totalItems={wdPg.totalItems}
                  totalPages={wdPg.totalPages}
                  onPageChange={wdPg.setPage}
                  onPageSizeChange={wdPg.setPageSize}
                  pageSizeOptions={[10, 25, 50]}
                  itemLabel="settlements"
                  scrollTargetRef={wdRef}
                />
              )}
            </CardContent>
          </Card>
          </div>
        </div>
      ) : tab === "STATEMENTS" ? (
        <div ref={playersRef} className="space-y-4">
          {!hasLoaded ? (
            <CardSkeletonGrid count={4} />
          ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {playersPg.pageItems.map((p) => (
              <button
                key={p.playerId}
                type="button"
                onClick={() => setSelectedPlayerId(p.playerId)}
                className={`cursor-pointer rounded-xl border p-3 text-left transition ${
                  selectedPlayerId === p.playerId ? "border-[#C9687A] bg-[#FDF2F4]" : "border-[#E5E7EB] bg-white"
                }`}
              >
                <p className="text-xs font-bold text-[#111827]">{p.fullName}</p>
                <p className="font-mono text-[10px] text-[#A84D5F]">{p.playerCode}</p>
                <p className="mt-1 font-mono text-[11px] text-[#4B5563]">
                  Inv {fmt(p.totalInvestedInr)} · Avail {fmt(p.availableBalanceInr)}
                </p>
                <p className="font-mono text-[10px] text-purple-800">
                  Wallet: {fmt(p.separateWalletBalanceInr)}
                </p>
              </button>
            ))}
          </div>
          )}
          {hasLoaded && (
            <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
              <Pagination
                page={playersPg.page}
                pageSize={playersPg.pageSize}
                totalItems={playersPg.totalItems}
                totalPages={playersPg.totalPages}
                onPageChange={playersPg.setPage}
                onPageSizeChange={playersPg.setPageSize}
                pageSizeOptions={[12, 24, 48]}
                itemLabel="players"
                scrollTargetRef={playersRef}
                className="border-t-0"
              />
            </div>
          )}
          {selectedPlayerId && <PlayerFinancialStatementView mode="player" playerId={selectedPlayerId} />}
        </div>
      ) : (
        <Card className="border-[#E5E7EB] bg-white">
          <CardHeader className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] py-3.5">
            <CardTitle className="text-sm">Daily Settlement Report · {dailyDate}</CardTitle>
            <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E5E7EB] px-3 text-xs font-semibold">
              <Calendar className="h-3.5 w-3.5 text-[#A84D5F]" />
              <input type="date" value={dailyDate} onChange={(e) => setDailyDate(e.target.value)} className="bg-transparent outline-none" />
            </label>
          </CardHeader>
          <CardContent className="p-4">
            {dailySummary && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-[#E5E7EB] p-3">
                  <p className="text-[10px] font-semibold uppercase text-[#6B7280]">Deposits Received</p>
                  <p className="mt-1 font-mono text-xl font-extrabold">{fmt(dailySummary.totalInvestedInr)}</p>
                </div>
                <div className="rounded-xl border border-[#E5E7EB] p-3">
                  <p className="text-[10px] font-semibold uppercase text-[#6B7280]">Issued / Returned (tok)</p>
                  <p className="mt-1 font-mono text-lg font-extrabold">{fmt(dailySummary.totalTokensIssued)} / {fmt(dailySummary.totalTokensReturned)}</p>
                </div>
                <div className="rounded-xl border border-[#E5E7EB] p-3">
                  <p className="text-[10px] font-semibold uppercase text-[#6B7280]">Game Win / Loss</p>
                  <p className="font-mono text-sm font-bold text-emerald-700">+{fmt(dailySummary.totalGameProfitInr)}</p>
                  <p className="font-mono text-sm font-bold text-red-700">-{fmt(dailySummary.totalGameLossInr)}</p>
                </div>
                <div className="rounded-xl border border-[#E5E7EB] p-3">
                  <p className="text-[10px] font-semibold uppercase text-[#6B7280]">Cash / Wallet / Failed</p>
                  <p className="mt-1 font-mono text-xs font-bold">
                    {fmt(dailySummary.totalCashPayoutsInr)} / {fmt(dailySummary.totalWalletPayoutsInr)} / <span className="text-red-700">{fmt(dailySummary.failedWithdrawalInr)}</span>
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {actionTarget && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-[#111827]/50 backdrop-blur-[2px]" onClick={() => setActionTarget(null)} />
          <form onSubmit={handleActionSubmit} className="relative z-10 w-full max-w-md space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-2xl">
            <h3 className="text-base font-bold text-[#111827]">
              {actionTarget.action === "CASH"
                ? `Complete Cash Payment · ${actionTarget.row.settlementCode}`
                : actionTarget.action === "WALLET"
                  ? `Complete Wallet Payout · ${actionTarget.row.settlementCode}`
                  : actionTarget.action === "SPLIT"
                    ? `Confirm Split Payout · ${actionTarget.row.settlementCode}`
                    : `Mark Failed · ${actionTarget.row.settlementCode}`}
            </h3>
            <div className="space-y-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 text-xs">
              <div className="flex justify-between">
                <span className="text-[#4B5563]">Player</span>
                <strong>{actionTarget.row.playerName} ({actionTarget.row.playerCode})</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#4B5563]">Original Balance</span>
                <strong className="font-mono">{fmt(actionTarget.row.originalInvestmentInr ?? 0)} INR</strong>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Winning (Profit)</span>
                <strong className="font-mono">{fmt(actionTarget.row.winningAmountInr ?? 0)} INR</strong>
              </div>
              <div className="flex justify-between border-t border-[#E5E7EB] pt-1.5 text-sm font-extrabold">
                <span>Total Payout</span>
                <span className="font-mono">{fmt(actionTarget.row.amountInr)} INR ({actionTarget.row.tokenQty} chips)</span>
              </div>
              <div className="flex justify-between text-[11px] text-[#6B7280]">
                <span>Remaining Balance After</span>
                <span className="font-mono">{fmt(actionTarget.row.remainingBalanceAfterInr ?? 0)} INR</span>
              </div>
              {actionTarget.action === "SPLIT" && (
                <div className="grid grid-cols-2 gap-2 border-t border-[#E5E7EB] pt-2">
                  <div className="rounded-lg border border-purple-200 bg-purple-50 px-2.5 py-2 text-purple-950">
                    <p className="text-[10px] font-bold uppercase text-purple-800">Keep in Wallet</p>
                    <p className="font-mono text-sm font-extrabold">
                      {actionTarget.row.requestedWalletTokens ?? 0} tok
                    </p>
                    <p className="font-mono text-[10px] text-purple-800">
                      {fmt(
                        actionTarget.row.requestedWalletInr ??
                          (actionTarget.row.requestedWalletTokens ?? 0) * 100
                      )}{" "}
                      INR
                    </p>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-emerald-950">
                    <p className="text-[10px] font-bold uppercase text-emerald-800">Cash Refund</p>
                    <p className="font-mono text-sm font-extrabold">
                      {actionTarget.row.requestedCashTokens ?? 0} tok
                    </p>
                    <p className="font-mono text-[10px] text-emerald-800">
                      {fmt(
                        actionTarget.row.requestedCashInr ??
                          (actionTarget.row.requestedCashTokens ?? 0) * 100
                      )}{" "}
                      INR
                    </p>
                  </div>
                </div>
              )}
              {(actionTarget.row.returnedChipBreakdown ?? []).length > 0 && (
                <div className="border-t border-[#E5E7EB] pt-2">
                  <p className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase text-[#A84D5F]">
                    <Coins className="h-3.5 w-3.5" />
                    Coins to Confirm Physically
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(actionTarget.row.returnedChipBreakdown ?? []).map((it) => (
                      <span
                        key={it.denomination}
                        className="inline-flex items-center gap-1 rounded-full border border-[#F0B8C2] bg-white px-2 py-0.5 font-mono text-[11px] font-bold"
                      >
                        <PokerChipIcon tone={denomToTone(it.denomination)} label="" size="sm" className="h-3.5 w-3.5" />
                        {it.denomination}×{it.quantity}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {(actionTarget.action === "CASH" || actionTarget.action === "SPLIT") && (
              <>
                <div>
                  <label className="text-xs font-semibold text-[#374151]">
                    {actionTarget.action === "SPLIT"
                      ? `Exact Cash Refund Slice (INR · ${actionTarget.row.requestedCashTokens ?? 0} tokens)`
                      : "Exact Cash Payout Amount (INR)"}
                  </label>
                  <input
                    type="number"
                    required
                    value={cashReceivedInput}
                    onChange={(e) => setCashReceivedInput(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-[#E5E7EB] px-3 font-mono text-sm font-bold"
                  />
                </div>
                <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[#F0B8C2] bg-[#FDF2F4]/60 p-2.5 text-xs text-[#111827]">
                  <input
                    type="checkbox"
                    checked={coinsConfirmed}
                    onChange={(e) => setCoinsConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#C9687A]"
                  />
                  <span>I physically counted and confirmed the <strong>{actionTarget.row.tokenQty} chips</strong>{((actionTarget.row.returnedChipBreakdown ?? []).length > 0) ? " (all coin colors match)." : "."}</span>
                </label>
                <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-950">
                  <input
                    type="checkbox"
                    checked={playerConfirmed}
                    onChange={(e) => setPlayerConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-emerald-600"
                  />
                  {actionTarget.action === "SPLIT" ? (
                    <span>
                      I handed <strong>{fmt(actionTarget.row.requestedCashInr ?? (actionTarget.row.requestedCashTokens ?? 0) * 100)} INR cash</strong> to the player. The remaining <strong>{fmt(actionTarget.row.requestedWalletInr ?? (actionTarget.row.requestedWalletTokens ?? 0) * 100)} INR ({actionTarget.row.requestedWalletTokens ?? 0} tok)</strong> goes to their Club Wallet.
                    </span>
                  ) : (
                    <span>I handed <strong>{fmt(actionTarget.row.amountInr)} INR cash</strong> to the player. Separate Club Wallet stays <strong>0</strong>.</span>
                  )}
                </label>
              </>
            )}
            <input
              required={actionTarget.action !== "WALLET"}
              minLength={actionTarget.action === "CASH" || actionTarget.action === "SPLIT" ? 3 : actionTarget.action === "FAIL" ? 4 : 0}
              value={actionText}
              onChange={(e) => setActionText(e.target.value)}
              placeholder={
                actionTarget.action === "CASH" || actionTarget.action === "SPLIT"
                  ? "Cash receipt / slip #..."
                  : actionTarget.action === "WALLET"
                    ? "Optional wallet payout note..."
                    : "Failure reason..."
              }
              className="h-10 w-full rounded-xl border border-[#E5E7EB] px-3 text-xs outline-none focus:border-[#C9687A]"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setActionTarget(null)}>Cancel</Button>
              <Button
                type="submit"
                variant="primary"
                leftIcon={actionTarget.action === "CASH" || actionTarget.action === "SPLIT" ? <CheckCircle2 className="h-4 w-4" /> : undefined}
                isLoading={Boolean(busyId)}
                disabled={
                  (actionTarget.action === "CASH" &&
                    (!coinsConfirmed ||
                      !playerConfirmed ||
                      Number.parseInt(cashReceivedInput || "0", 10) !== actionTarget.row.amountInr)) ||
                  (actionTarget.action === "SPLIT" &&
                    (!coinsConfirmed ||
                      !playerConfirmed ||
                      Number.parseInt(cashReceivedInput || "0", 10) !==
                        (actionTarget.row.requestedCashInr ??
                          (actionTarget.row.requestedCashTokens ?? 0) * 100)))
                }
              >
                {actionTarget.action === "CASH"
                  ? "Confirm Coins & Pay Cash (Wallet = 0)"
                  : actionTarget.action === "WALLET"
                    ? "Credit Wallet (Cash = 0)"
                    : actionTarget.action === "SPLIT"
                      ? `Confirm Split (${actionTarget.row.requestedWalletTokens ?? 0}W / ${actionTarget.row.requestedCashTokens ?? 0}C)`
                      : "Confirm"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

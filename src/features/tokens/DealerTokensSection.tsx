"use client";

import * as React from "react";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Flame,
  History,
  RefreshCw,
  RotateCcw,
  Search,
  Undo2,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  StatusBadge,
  ViewProfilePhotoButton,
} from "@/components/ui";
import { useAuthStore } from "@/store";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { ChipTokenPill, PokerChipIcon } from "./ChipTokenVisual";
import {
  TOKEN_CONVERSION_RATE_INR,
  TOKEN_TX_META,
  type DealerPlayerTokenRow,
  type TableTokenTotalRow,
  type TokenTransactionRecord,
} from "./types";

type DealerActionKind =
  | "MOVE_TO_TABLE"
  | "CHIPS_RECEIVED"
  | "CHIPS_USED"
  | "CHIPS_RETURNED"
  | "TRANSFER";

const ACTION_LABELS: Record<
  DealerActionKind,
  {
    title: string;
    shortLabel: string;
    description: string;
    defaultSource: "TABLE" | "WALLET";
  }
> = {
  MOVE_TO_TABLE: {
    title: "Give Chips to Table",
    shortLabel: "To Table",
    description:
      "Moves chips from the player's ready wallet onto the poker table.",
    defaultSource: "WALLET",
  },
  CHIPS_RECEIVED: {
    title: "Take Back to Wallet",
    shortLabel: "To Wallet",
    description:
      "Moves chips from the poker table back into the player's ready wallet.",
    defaultSource: "TABLE",
  },
  CHIPS_USED: {
    title: "Record Chips Used",
    shortLabel: "Used",
    description: "Marks chips as played/used. Cannot go below zero.",
    defaultSource: "TABLE",
  },
  CHIPS_RETURNED: {
    title: "Return Chips to Cage",
    shortLabel: "Return",
    description:
      "Records physical chips handed back for Cashier reconciliation.",
    defaultSource: "TABLE",
  },
  TRANSFER: {
    title: "Transfer to Another Player",
    shortLabel: "Transfer",
    description:
      "Moves chips safely from this player to another checked-in player.",
    defaultSource: "TABLE",
  },
};

export function DealerTokensSection() {
  const user = useAuthStore((s) => s.user);
  const canMutate = user?.role === "DEALER";

  const [players, setPlayers] = React.useState<DealerPlayerTokenRow[]>([]);
  const [tableTotals, setTableTotals] = React.useState<TableTokenTotalRow[]>([]);
  const [transactions, setTransactions] = React.useState<TokenTransactionRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  const [selectedTableId, setSelectedTableId] = React.useState<string>("ALL");
  const [searchQuery, setSearchQuery] = React.useState("");

  const [actionTarget, setActionTarget] = React.useState<{
    player: DealerPlayerTokenRow;
    kind: DealerActionKind;
  } | null>(null);
  const [quantity, setQuantity] = React.useState("10");
  const [source, setSource] = React.useState<"TABLE" | "WALLET">("TABLE");
  const [targetBookingId, setTargetBookingId] = React.useState("");
  const [note, setNote] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [reversingId, setReversingId] = React.useState<string | null>(null);

  const loadDealerTokens = React.useCallback(async () => {
    const response = await fetch("/api/tokens/dealer", { cache: "no-store" });
    if (!response.ok) return;
    const data = (await response.json()) as {
      players?: DealerPlayerTokenRow[];
      tableTotals?: TableTokenTotalRow[];
      transactions?: TokenTransactionRecord[];
    };
    setPlayers(data.players ?? []);
    setTableTotals(data.tableTotals ?? []);
    setTransactions(data.transactions ?? []);
  }, []);

  React.useEffect(() => {
    void loadDealerTokens().finally(() => setLoading(false));
  }, [loadDealerTokens]);

  useRealtimeRefresh(
    ["tokens.updated", "checkin.updated", "booking.updated"],
    loadDealerTokens
  );

  const openAction = (player: DealerPlayerTokenRow, kind: DealerActionKind) => {
    setActionTarget({ player, kind });
    setSource(ACTION_LABELS[kind].defaultSource);
    setQuantity("10");
    setNote("");
    const other = players.find((p) => p.seatBookingId !== player.seatBookingId);
    setTargetBookingId(other?.seatBookingId ?? "");
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadDealerTokens();
    } finally {
      setRefreshing(false);
    }
  };

  const submitAction = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!actionTarget || !canMutate) return;
    const qty = Number(quantity.trim());
    if (!Number.isInteger(qty) || qty < 1) {
      toast.error("Enter a whole chip quantity (minimum 1).");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/tokens/dealer/transaction", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type: actionTarget.kind,
          seatBookingId: actionTarget.player.seatBookingId,
          targetSeatBookingId:
            actionTarget.kind === "TRANSFER" ? targetBookingId : undefined,
          quantity: qty,
          source,
          note: note.trim() || undefined,
        }),
      });
      const result = (await response.json()) as {
        message?: string;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(
          result.message || result.error || "Could not record chip movement."
        );
      }
      toast.success(
        `${ACTION_LABELS[actionTarget.kind].title} recorded (${qty} chips).`
      );
      setActionTarget(null);
      await loadDealerTokens();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Transaction failed."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleReverse = async (tx: TokenTransactionRecord) => {
    if (!canMutate) return;
    setReversingId(tx.id);
    try {
      const response = await fetch("/api/tokens/dealer/transaction", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type: "REVERSAL",
          reversalOfId: tx.id,
          note: `Dealer reversed ${TOKEN_TX_META[tx.type].label}`,
        }),
      });
      const result = (await response.json()) as {
        message?: string;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(
          result.message || result.error || "Could not reverse entry."
        );
      }
      toast.success("Reversed with an immutable correction entry.");
      await loadDealerTokens();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Reversal failed.");
    } finally {
      setReversingId(null);
    }
  };

  const canReverse = (tx: TokenTransactionRecord) =>
    canMutate &&
    !tx.isReversed &&
    ["MOVE_TO_TABLE", "CHIPS_RECEIVED", "CHIPS_USED", "CHIPS_RETURNED"].includes(
      tx.type
    );

  const totals = React.useMemo(() => {
    const totalAllocated = players.reduce((s, p) => s + p.allocatedTokens, 0);
    const totalAvailable = players.reduce((s, p) => s + p.availableTokens, 0);
    const totalAtTable = players.reduce((s, p) => s + p.tokensAtTable, 0);
    return {
      players: players.length,
      totalAllocated,
      totalAvailable,
      totalAtTable,
    };
  }, [players]);

  const visiblePlayers = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return players.filter((p) => {
      const matchesTable =
        selectedTableId === "ALL" || p.tableId === selectedTableId;
      const matchesSearch =
        !q ||
        p.playerName.toLowerCase().includes(q) ||
        p.playerCode.toLowerCase().includes(q) ||
        p.tableName.toLowerCase().includes(q) ||
        p.chairs.some((c) => c.toLowerCase().includes(q));
      return matchesTable && matchesSearch;
    });
  }, [players, selectedTableId, searchQuery]);

  return (
    <div className="space-y-5">
      {/* Top 4 Live Chip KPI Cards */}
      <section
        aria-label="Live chip summary"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_6px_18px_-10px_rgba(15,23,42,0.10)]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
              Players Checked-In
            </p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827] tabular-nums">
              {totals.players}
            </p>
            <p className="text-[11px] text-[#4B5563]">Active at floor</p>
          </div>
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#FDF2F4] text-[#A84D5F]">
            <Users className="h-5 w-5" />
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4] p-4 shadow-[0_6px_18px_-10px_rgba(15,23,42,0.10)]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#A84D5F]">
              Ready In Wallets
            </p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-[#A84D5F] tabular-nums">
              {totals.totalAvailable}
            </p>
            <p className="text-[11px] text-[#4B5563]">
              ₹{(totals.totalAvailable * TOKEN_CONVERSION_RATE_INR).toLocaleString("en-IN")}
            </p>
          </div>
          <PokerChipIcon
            tone="green"
            label={totals.totalAvailable > 999 ? "★" : totals.totalAvailable}
            size="md"
          />
        </div>

        <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/75 p-4 shadow-[0_6px_18px_-10px_rgba(15,23,42,0.10)]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-900">
              On Tables Now
            </p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-amber-950 tabular-nums">
              {totals.totalAtTable}
            </p>
            <p className="text-[11px] text-amber-900/80">
              ₹{(totals.totalAtTable * TOKEN_CONVERSION_RATE_INR).toLocaleString("en-IN")}
            </p>
          </div>
          <PokerChipIcon
            tone="gold"
            label={totals.totalAtTable > 999 ? "★" : totals.totalAtTable}
            size="md"
          />
        </div>

        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_6px_18px_-10px_rgba(15,23,42,0.10)]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
              Total Chips Issued
            </p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827] tabular-nums">
              {totals.totalAllocated}
            </p>
            <p className="text-[11px] text-[#4B5563]">
              ₹{(totals.totalAllocated * TOKEN_CONVERSION_RATE_INR).toLocaleString("en-IN")}
            </p>
          </div>
          <PokerChipIcon
            tone="emerald"
            label={totals.totalAllocated > 999 ? "★" : totals.totalAllocated}
            size="md"
          />
        </div>
      </section>

      {/* Conversion Guide & Table Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5E7EB] bg-white px-4 py-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedTableId("ALL")}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              selectedTableId === "ALL"
                ? "border-[#C9687A] bg-[#C9687A] text-white"
                : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563] hover:border-[#C9687A]"
            }`}
          >
            All Tables ({players.length})
          </button>
          {tableTotals.map((t) => (
            <button
              key={t.tableId}
              type="button"
              onClick={() =>
                setSelectedTableId(selectedTableId === t.tableId ? "ALL" : t.tableId)
              }
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                selectedTableId === t.tableId
                  ? "border-[#C9687A] bg-[#C9687A] text-white"
                  : "border-[#E5E7EB] bg-[#F8FAFC] text-[#111827] hover:border-[#C9687A]"
              }`}
            >
              <span>{t.tableName}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                  selectedTableId === t.tableId
                    ? "bg-white/20 text-white"
                    : "bg-[#FDF2F4] text-[#A84D5F]"
                }`}
              >
                {t.activePlayers}p · {t.totalAtTable} table
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7280]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search player or seat…"
              className="h-9 w-48 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] pl-8 pr-3 text-xs text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white"
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            isLoading={refreshing}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => void handleRefresh()}
          >
            Sync
          </Button>
        </div>
      </div>

      {/* Clear Player Chip Cards Grid */}
      {loading ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-56 animate-pulse rounded-2xl bg-[#FDF2F4]" />
          ))}
        </div>
      ) : visiblePlayers.length === 0 ? (
        <Card className="border-dashed border-[#F6D8DD] bg-[#F8FAFC]">
          <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
            <PokerChipIcon tone="emerald" label="₹" size="lg" />
            <p className="text-sm font-semibold text-[#111827]">
              {players.length === 0
                ? "No players checked in right now"
                : "No players match your filter"}
            </p>
            <p className="max-w-sm text-xs text-[#4B5563]">
              When Reception checks in a player and allocates chips (₹100 = 1 token), their chip card appears here live.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visiblePlayers.map((p) => (
            <article
              key={p.seatBookingId}
              className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#F6D8DD] bg-white shadow-[0_8px_22px_-12px_rgba(15,23,42,0.14)]"
            >
              {/* Colored Table Strip */}
              <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F8FAFC] px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-[#C9687A] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                    {p.zone}
                  </span>
                  <span className="text-xs font-bold text-[#111827]">
                    {p.tableName}
                  </span>
                </div>
                <span className="rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#A84D5F]">
                  {p.chairs.join(", ") || "Seated"}
                </span>
              </div>

              <div className="flex flex-1 flex-col gap-3.5 p-4">
                {/* Player identity */}
                <div className="flex items-center gap-3">
                  <ViewProfilePhotoButton
                    src={p.profilePhotoUrl}
                    name={p.playerName}
                    size="lg"
                    rounded="xl"
                    className="h-12 w-12 shrink-0 border border-[#F0B8C2]"
                  />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-bold text-[#111827]">
                      {p.playerName}
                    </h3>
                    <p className="font-mono text-[11px] text-[#6B7280]">
                      {p.playerCode}
                    </p>
                    <p className="text-[11px] text-[#4B5563]">
                      {p.amountInr > 0
                        ? `₹${p.amountInr.toLocaleString("en-IN")} spent · ${p.receptionistName ?? "Reception"}`
                        : "Awaiting token allocation at Reception"}
                    </p>
                  </div>
                </div>

                {/* 4 Crisp Physical Chip Counters */}
                <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-2.5 text-center">
                  <div className="flex flex-col items-center gap-1">
                    <PokerChipIcon tone="emerald" label={p.allocatedTokens > 999 ? "★" : p.allocatedTokens} size="sm" />
                    <span className="text-[10px] font-medium text-[#6B7280]">Total</span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <PokerChipIcon tone="green" label={p.availableTokens > 999 ? "★" : p.availableTokens} size="sm" />
                    <span className="text-[10px] font-semibold text-[#A84D5F]">Ready</span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <PokerChipIcon tone="gold" label={p.tokensAtTable > 999 ? "★" : p.tokensAtTable} size="sm" />
                    <span className="text-[10px] font-semibold text-amber-900">Table</span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <PokerChipIcon tone="slate" label={p.tokensUsed > 999 ? "★" : p.tokensUsed} size="sm" />
                    <span className="text-[10px] font-medium text-[#4B5563]">Used</span>
                  </div>
                </div>

                {/* Clear Action Buttons */}
                <div className="mt-auto space-y-1.5">
                  {canMutate ? (
                    <>
                      <div className="grid grid-cols-2 gap-1.5">
                        <Button
                          variant="primary"
                          size="sm"
                          className="w-full"
                          leftIcon={<ArrowUpFromLine className="h-3.5 w-3.5" />}
                          onClick={() => openAction(p, "MOVE_TO_TABLE")}
                        >
                          Give to Table
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full"
                          leftIcon={<ArrowDownToLine className="h-3.5 w-3.5" />}
                          onClick={() => openAction(p, "CHIPS_RECEIVED")}
                        >
                          Take Back
                        </Button>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full px-2"
                          leftIcon={<Flame className="h-3 w-3" />}
                          onClick={() => openAction(p, "CHIPS_USED")}
                        >
                          Used
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full px-2"
                          leftIcon={<RotateCcw className="h-3 w-3" />}
                          onClick={() => openAction(p, "CHIPS_RETURNED")}
                        >
                          Return
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          className="w-full px-2"
                          disabled={players.length < 2}
                          leftIcon={<ArrowLeftRight className="h-3 w-3" />}
                          onClick={() => openAction(p, "TRANSFER")}
                        >
                          Move
                        </Button>
                      </div>
                    </>
                  ) : (
                    <p className="rounded-lg bg-[#F8FAFC] py-2 text-center text-[11px] font-medium text-[#6B7280]">
                      Super Admin monitor view · Sign in as Dealer to record movements
                    </p>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Immutable Chip Transaction History */}
      <Card className="overflow-hidden border-[#E5E7EB] bg-white shadow-2xs">
        <CardHeader className="border-b border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-sm text-[#111827]">
              <History className="h-4 w-4 text-[#C9687A]" />
              Chip Movement History ({transactions.length})
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2 text-[10px]">
              <ChipTokenPill count={1} label="= ₹100" tone="emerald" />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {transactions.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-[#4B5563]">
              Every token allocation, table move, transfer, return, and reversal is permanently recorded here.
            </p>
          ) : (
            <div className="max-h-80 overflow-auto">
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead className="sticky top-0 border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#4B5563]">
                  <tr>
                    <th className="px-4 py-2.5">Time</th>
                    <th className="px-3 py-2.5">Player</th>
                    <th className="px-3 py-2.5">Action</th>
                    <th className="px-3 py-2.5">Table</th>
                    <th className="px-3 py-2.5 text-right">Chips</th>
                    <th className="px-3 py-2.5">Recorded By / Note</th>
                    {canMutate && <th className="px-4 py-2.5 text-right">Undo</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] bg-white">
                  {transactions.map((tx) => {
                    const meta = TOKEN_TX_META[tx.type];
                    return (
                      <tr key={tx.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-2.5 font-mono text-[10px] text-[#4B5563] whitespace-nowrap">
                          {new Date(tx.createdAt).toLocaleString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-[#111827]">
                          {tx.playerName || "—"}
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge label={meta.label} variant={meta.variant} />
                          {tx.isReversed && (
                            <span className="ml-1.5 text-[10px] font-semibold text-[#6B7280]">
                              (Reversed)
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-[#4B5563]">
                          {tx.tableLabel || "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-[#A84D5F] tabular-nums">
                          {tx.quantity}
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-[#4B5563]">
                          {tx.dealerName || tx.receptionistName || tx.cashierName || "—"}
                          {tx.note ? ` · ${tx.note}` : ""}
                        </td>
                        {canMutate && (
                          <td className="px-4 py-2.5 text-right">
                            {canReverse(tx) ? (
                              <button
                                type="button"
                                disabled={reversingId === tx.id}
                                onClick={() => void handleReverse(tx)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2 py-1 text-[10px] font-semibold text-[#111827] hover:border-[#C9687A] hover:text-[#A84D5F] cursor-pointer disabled:opacity-50"
                              >
                                <Undo2 className="h-3 w-3" />
                                Reverse
                              </button>
                            ) : (
                              <span className="text-[10px] text-[#6B7280]">—</span>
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
        </CardContent>
      </Card>

      {/* Action Modal */}
      {actionTarget && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={ACTION_LABELS[actionTarget.kind].title}
        >
          <div
            className="fixed inset-0 bg-[#111827]/55 backdrop-blur-[2px]"
            onClick={submitting ? undefined : () => setActionTarget(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#C9687A] px-5 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <PokerChipIcon
                  tone={actionTarget.kind === "MOVE_TO_TABLE" ? "gold" : "green"}
                  label="₹"
                  size="sm"
                />
                <div>
                  <h3 className="text-base font-semibold leading-tight">
                    {ACTION_LABELS[actionTarget.kind].title}
                  </h3>
                  <p className="text-[11px] text-white/80">
                    {actionTarget.player.playerName} · {actionTarget.player.tableName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActionTarget(null)}
                className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={submitAction} className="space-y-4 p-5">
              <p className="text-xs text-[#4B5563]">
                {ACTION_LABELS[actionTarget.kind].description}
              </p>

              <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#F6D8DD] bg-[#F8FAFC] p-3 text-center">
                <div className="flex flex-col items-center gap-1">
                  <PokerChipIcon tone="green" label={actionTarget.player.availableTokens} size="md" />
                  <p className="text-[10px] font-semibold text-[#A84D5F]">Ready Wallet</p>
                </div>
                <div className="flex flex-col items-center gap-1">
                  <PokerChipIcon tone="gold" label={actionTarget.player.tokensAtTable} size="md" />
                  <p className="text-[10px] font-semibold text-amber-900">On Table</p>
                </div>
              </div>

              {["CHIPS_USED", "CHIPS_RETURNED", "TRANSFER"].includes(
                actionTarget.kind
              ) && (
                <div className="space-y-1">
                  <span className="block text-xs font-semibold text-[#111827]">
                    Take From
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {(["TABLE", "WALLET"] as const).map((pool) => (
                      <button
                        key={pool}
                        type="button"
                        onClick={() => setSource(pool)}
                        className={`rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer ${
                          source === pool
                            ? "border-[#C9687A] bg-[#C9687A] text-white"
                            : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563]"
                        }`}
                      >
                        {pool === "TABLE" ? "Table Chips" : "Ready Wallet"}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {actionTarget.kind === "TRANSFER" && (
                <label className="block space-y-1 text-xs font-semibold text-[#111827]">
                  Send To Player
                  <select
                    required
                    value={targetBookingId}
                    onChange={(e) => setTargetBookingId(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-sm text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white"
                  >
                    {players
                      .filter(
                        (p) => p.seatBookingId !== actionTarget.player.seatBookingId
                      )
                      .map((p) => (
                        <option key={p.seatBookingId} value={p.seatBookingId}>
                          {p.playerName} ({p.tableName})
                        </option>
                      ))}
                  </select>
                </label>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#111827]">
                  Chip Token Quantity (1 chip = ₹100)
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[5, 10, 25, 50].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setQuantity(String(preset))}
                      className={`rounded-lg border py-1.5 font-mono text-xs font-bold cursor-pointer ${
                        Number(quantity) === preset
                          ? "border-[#C9687A] bg-[#C9687A] text-white"
                          : "border-[#E5E7EB] bg-[#F8FAFC] text-[#111827]"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 font-mono text-base font-bold text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white"
                />
              </div>

              <label className="block space-y-1 text-xs font-medium text-[#4B5563]">
                Note (optional)
                <input
                  maxLength={240}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional table remark"
                  className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-xs text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white"
                />
              </label>

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => setActionTarget(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" isLoading={submitting}>
                  Save Chip Movement
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Coins,
  History,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Spade,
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
  LoadingState,
  PageHeader,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import {
  CoinChipLegend,
  PokerChipIcon,
} from "@/features/tokens/ChipTokenVisual";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useAuthStore } from "@/store";
import { cn, formatINR, formatNumber } from "@/utils";
import { CHIP_DENOMINATION_META } from "./constants";
import type { ChipDenomination } from "@/types";

type VaultTxType =
  | "RESTOCK"
  | "ISSUE_TO_PLAYER"
  | "ALLOCATE_TO_DEALER"
  | "RETURN_FROM_PLAYER"
  | "RETURN_FROM_DEALER"
  | "MARK_DAMAGED"
  | "MARK_MISSING"
  | "RECOVER_MISSING"
  | "REQUEST_LOG";

type VaultInventoryRow = {
  denomination: ChipDenomination;
  colorName: string;
  label: string;
  isBigCoin: boolean;
  availableQty: number;
  availableValueInr: number;
  issuedToPlayersQty: number;
  allocatedToDealersQty: number;
  returnedQty: number;
  damagedQty: number;
  missingQty: number;
  updatedByName: string | null;
  updatedAt: string;
};

type VaultSummary = {
  availableQty: number;
  availableValueInr: number;
  issuedToPlayersQty: number;
  issuedToPlayersValueInr: number;
  allocatedToDealersQty: number;
  allocatedToDealersValueInr: number;
  returnedQty: number;
  returnedValueInr: number;
  damagedQty: number;
  damagedValueInr: number;
  missingQty: number;
  missingValueInr: number;
};

type VaultCompliance = {
  cashRedemptionEnabled: boolean;
  refundsEnabled: boolean;
  legalApprovalNote: string | null;
  approvedAt: string | null;
  updatedByName: string | null;
};

type VaultTxRow = {
  id: string;
  denomination: number;
  type: VaultTxType;
  quantity: number;
  source: string | null;
  totalValueInr: number;
  paymentStatus: string;
  actorName: string;
  actorRole: string;
  playerName: string | null;
  dealerName: string | null;
  tableLabel: string | null;
  note: string | null;
  createdAt: string;
};

type VaultOptions = {
  dealers: { id: string; fullName: string; role: string; employeeId: string | null }[];
  players: { id: string; fullName: string; phone: string | null }[];
  tables: { id: string; number: string; name: string; zone: string }[];
};

type VaultResponse = {
  inventory: VaultInventoryRow[];
  summary: VaultSummary;
  compliance: VaultCompliance;
  transactions: VaultTxRow[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  options: VaultOptions;
};

const TX_META: Record<
  VaultTxType,
  { label: string; variant: "success" | "info" | "warning" | "danger" | "gold" | "neutral" }
> = {
  RESTOCK: { label: "Restock Vault", variant: "success" },
  ISSUE_TO_PLAYER: { label: "Issued to Player", variant: "gold" },
  ALLOCATE_TO_DEALER: { label: "Allocated to Dealer", variant: "info" },
  RETURN_FROM_PLAYER: { label: "Returned (Player)", variant: "success" },
  RETURN_FROM_DEALER: { label: "Returned (Dealer)", variant: "success" },
  MARK_DAMAGED: { label: "Marked Damaged", variant: "danger" },
  MARK_MISSING: { label: "Marked Missing", variant: "danger" },
  RECOVER_MISSING: { label: "Recovered Missing", variant: "info" },
  REQUEST_LOG: { label: "Chip Request", variant: "warning" },
};

const ACTION_CONFIG: Record<
  VaultTxType,
  {
    title: string;
    subtitle: string;
    needsSource?: boolean;
    needsPlayer?: boolean;
    needsDealer?: boolean;
    needsTable?: boolean;
  }
> = {
  RESTOCK: {
    title: "Add / Restock Chips to Vault",
    subtitle: "Increases total available physical chips for the selected denomination.",
  },
  ISSUE_TO_PLAYER: {
    title: "Issue Chips to Player",
    subtitle: "Moves chips from Vault → Players. Does NOT mark a payment completed.",
    needsPlayer: true,
    needsTable: true,
  },
  ALLOCATE_TO_DEALER: {
    title: "Allocate Chips to Dealer",
    subtitle: "Moves chips from Vault → Dealer tray.",
    needsDealer: true,
    needsTable: true,
  },
  RETURN_FROM_PLAYER: {
    title: "Return Chips from Player",
    subtitle: "Moves chips from Players back to Vault and adds to Returned count.",
    needsPlayer: true,
    needsTable: true,
  },
  RETURN_FROM_DEALER: {
    title: "Return Chips from Dealer",
    subtitle: "Moves chips from Dealer tray back to Vault and adds to Returned count.",
    needsDealer: true,
    needsTable: true,
  },
  MARK_DAMAGED: {
    title: "Mark Chips Damaged",
    subtitle: "Moves damaged chips out of stock into the separate Damaged tracker.",
    needsSource: true,
  },
  MARK_MISSING: {
    title: "Mark Chips Missing",
    subtitle: "Moves missing chips out of stock into the separate Missing tracker.",
    needsSource: true,
  },
  RECOVER_MISSING: {
    title: "Recover Missing Chips",
    subtitle: "Returns recovered chips from Missing back into Available Vault stock.",
  },
  REQUEST_LOG: {
    title: "Log Chip Request",
    subtitle: "Records a request only — does NOT reduce stock or complete a payment.",
    needsPlayer: true,
    needsDealer: true,
    needsTable: true,
  },
};

const EMPTY_SUMMARY: VaultSummary = {
  availableQty: 0,
  availableValueInr: 0,
  issuedToPlayersQty: 0,
  issuedToPlayersValueInr: 0,
  allocatedToDealersQty: 0,
  allocatedToDealersValueInr: 0,
  returnedQty: 0,
  returnedValueInr: 0,
  damagedQty: 0,
  damagedValueInr: 0,
  missingQty: 0,
  missingValueInr: 0,
};

export function ChipManagementView() {
  const user = useAuthStore((s) => s.user);
  const isCashier = user?.role === "CASHIER" || user?.role === "SUPER_ADMIN";
  const canLogRequest =
    user?.role === "SUPER_ADMIN" ||
    user?.role === "CASHIER" ||
    user?.role === "DEALER" ||
    user?.role === "GAME_RUNNER" ||
    user?.role === "RECEPTIONIST";

  const [inventory, setInventory] = React.useState<VaultInventoryRow[]>([]);
  const [summary, setSummary] = React.useState<VaultSummary>(EMPTY_SUMMARY);
  const [compliance, setCompliance] = React.useState<VaultCompliance>({
    cashRedemptionEnabled: false,
    refundsEnabled: false,
    legalApprovalNote: null,
    approvedAt: null,
    updatedByName: null,
  });
  const [transactions, setTransactions] = React.useState<VaultTxRow[]>([]);
  const [pagination, setPagination] = React.useState({
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 1,
  });
  const [options, setOptions] = React.useState<VaultOptions>({
    dealers: [],
    players: [],
    tables: [],
  });

  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  const [denomFilter, setDenomFilter] = React.useState<string>("ALL");
  const [typeFilter, setTypeFilter] = React.useState<string>("ALL");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);

  const [actionType, setActionType] = React.useState<VaultTxType | null>(null);
  const [denom, setDenom] = React.useState<ChipDenomination>(100);
  const [quantity, setQuantity] = React.useState("10");
  const [source, setSource] = React.useState<"VAULT" | "PLAYER" | "DEALER">("VAULT");
  const [playerUserId, setPlayerUserId] = React.useState("");
  const [dealerUserId, setDealerUserId] = React.useState("");
  const [tableId, setTableId] = React.useState("");
  const [note, setNote] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const loadVault = React.useCallback(async () => {
    const params = new URLSearchParams({
      page: String(page),
      limit: "25",
    });
    if (denomFilter !== "ALL") params.set("denomination", denomFilter);
    if (typeFilter !== "ALL") params.set("type", typeFilter);

    const response = await fetch(`/api/chip-vault?${params.toString()}`, {
      cache: "no-store",
    });
    if (!response.ok) {
      const err = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || "Could not load physical chip vault.");
    }
    const data = (await response.json()) as VaultResponse;
    setInventory(data.inventory ?? []);
    setSummary(data.summary ?? EMPTY_SUMMARY);
    setCompliance(
      data.compliance ?? {
        cashRedemptionEnabled: false,
        refundsEnabled: false,
        legalApprovalNote: null,
        approvedAt: null,
        updatedByName: null,
      }
    );
    setTransactions(data.transactions ?? []);
    setPagination(data.pagination ?? { page: 1, limit: 25, total: 0, totalPages: 1 });
    setOptions(data.options ?? { dealers: [], players: [], tables: [] });
  }, [denomFilter, page, typeFilter]);

  React.useEffect(() => {
    let active = true;
    void loadVault()
      .catch((err: unknown) => {
        if (active) {
          toast.error(err instanceof Error ? err.message : "Could not load vault.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadVault]);

  useRealtimeRefresh("chip-vault.updated", loadVault);

  const openAction = (type: VaultTxType, presetDenom?: ChipDenomination) => {
    setActionType(type);
    setDenom(presetDenom ?? 100);
    setQuantity("10");
    setSource("VAULT");
    setPlayerUserId("");
    setDealerUserId("");
    setTableId("");
    setNote("");
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadVault();
      toast.success("Chip vault synced.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sync failed.");
    } finally {
      setRefreshing(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!actionType) return;
    const qty = Number(quantity.trim());
    if (!Number.isInteger(qty) || qty < 1) {
      toast.error("Enter a valid whole chip quantity (minimum 1).");
      return;
    }

    setSubmitting(true);
    try {
      const isRequest = actionType === "REQUEST_LOG";
      const response = await fetch(
        isRequest ? "/api/chip-vault/requests" : "/api/chip-vault/transactions",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            ...(isRequest ? {} : { type: actionType, source }),
            denomination: denom,
            quantity: qty,
            playerUserId: playerUserId || undefined,
            dealerUserId: dealerUserId || undefined,
            tableId: tableId || undefined,
            note: note.trim() || undefined,
          }),
        }
      );
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || "Could not record vault update.");
      }
      toast.success(
        isRequest
          ? `Logged request for ${qty} × ${formatINR(denom)} chips (not a completed payment).`
          : `${TX_META[actionType].label}: ${qty} × ${formatINR(denom)} saved.`
      );
      setActionType(null);
      await loadVault();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const visibleTransactions = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return transactions;
    return transactions.filter(
      (tx) =>
        tx.actorName.toLowerCase().includes(q) ||
        (tx.playerName ?? "").toLowerCase().includes(q) ||
        (tx.dealerName ?? "").toLowerCase().includes(q) ||
        (tx.tableLabel ?? "").toLowerCase().includes(q) ||
        (tx.note ?? "").toLowerCase().includes(q) ||
        String(tx.denomination).includes(q)
    );
  }, [transactions, search]);

  if (loading) {
    return (
      <LoadingState
        title="Loading Physical Chip Vault"
        description="Fetching all 6 chip denomination balances and history from PostgreSQL..."
      />
    );
  }

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title="Physical Chip Denominations & Vault"
        description="Separate real-time inventory for Black 50, White 100, Blue 500, Green 1,000, Pink 5,000, and Purple 25,000 Big Coin."
        breadcrumbs={[
          { label: "Table Operations" },
          { label: "Physical Chip Vault" },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              isLoading={refreshing}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void handleRefresh()}
            >
              Refresh
            </Button>
            {canLogRequest && (
              <Button
                variant="outline"
                size="sm"
                leftIcon={<ClipboardList className="h-3.5 w-3.5" />}
                onClick={() => openAction("REQUEST_LOG")}
              >
                Log Chip Request
              </Button>
            )}
            {isCashier && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<ArrowUpRight className="h-3.5 w-3.5" />}
                  onClick={() => openAction("ISSUE_TO_PLAYER")}
                >
                  Issue to Player
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Spade className="h-3.5 w-3.5" />}
                  onClick={() => openAction("ALLOCATE_TO_DEALER")}
                >
                  Allocate to Dealer
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                  onClick={() => openAction("RETURN_FROM_PLAYER")}
                >
                  Return Chips
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus className="h-4 w-4" />}
                  onClick={() => openAction("RESTOCK")}
                >
                  Restock Vault
                </Button>
              </>
            )}
          </div>
        }
      />

      {/* Legal Compliance & Non-Payment Guard Notice */}
      <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 text-xs text-amber-950">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div className="space-y-0.5">
            <p className="font-semibold">
              Compliance Controls Active · Non-Negative Database Inventory
            </p>
            <p className="text-[11px] text-amber-900">
              Chip requests are logged separately and are{" "}
              <span className="font-semibold">not</span> treated as completed
              payments. Cash redemption and refunds stay disabled until legally
              approved and explicitly enabled by an authorized administrator.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <StatusBadge
            label={
              compliance.cashRedemptionEnabled
                ? "Cash Redemption: Enabled"
                : "Cash Redemption: Disabled"
            }
            variant={compliance.cashRedemptionEnabled ? "warning" : "neutral"}
          />
          <StatusBadge
            label={
              compliance.refundsEnabled ? "Refunds: Enabled" : "Refunds: Disabled"
            }
            variant={compliance.refundsEnabled ? "warning" : "neutral"}
          />
        </div>
      </div>

      {/* Top 6 Live KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <SummaryCard
          title="Total Vault Value"
          value={formatINR(summary.availableValueInr)}
          subtitle={`${formatNumber(summary.availableQty)} available chips`}
          icon={<Coins className="h-4 w-4" />}
          accent="gold"
        />
        <SummaryCard
          title="Available in Vault"
          value={formatNumber(summary.availableQty)}
          subtitle="Locked ≥ 0 stock"
          icon={<Coins className="h-4 w-4" />}
        />
        <SummaryCard
          title="Issued to Players"
          value={formatNumber(summary.issuedToPlayersQty)}
          subtitle={formatINR(summary.issuedToPlayersValueInr)}
          icon={<Users className="h-4 w-4" />}
        />
        <SummaryCard
          title="Allocated to Dealers"
          value={formatNumber(summary.allocatedToDealersQty)}
          subtitle={formatINR(summary.allocatedToDealersValueInr)}
          icon={<Spade className="h-4 w-4" />}
        />
        <SummaryCard
          title="Returned Chips"
          value={formatNumber(summary.returnedQty)}
          subtitle={formatINR(summary.returnedValueInr)}
          icon={<ArrowDownLeft className="h-4 w-4" />}
        />
        <SummaryCard
          title="Damaged / Missing"
          value={`${formatNumber(summary.damagedQty)} / ${formatNumber(summary.missingQty)}`}
          subtitle={formatINR(summary.damagedValueInr + summary.missingValueInr)}
          icon={<AlertTriangle className="h-4 w-4" />}
        />
      </div>

      {/* Official 6-Coin Reference Strip (Purple 25,000 Big Coin) */}
      <CoinChipLegend />

      {/* 6 Separate Denomination Inventory Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {inventory.map((item) => {
          const meta = CHIP_DENOMINATION_META[item.denomination];
          return (
            <Card
              key={item.denomination}
              className={cn(
                "border-t-2 bg-white",
                meta?.ringClass ?? "border-[#E5E7EB]",
                item.isBigCoin && "ring-1 ring-amber-300/80"
              )}
            >
              <CardContent className="space-y-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex w-13 shrink-0 items-center justify-center">
                      <PokerChipIcon
                        tone={meta?.tone ?? "slate"}
                        label={meta?.shortFace ?? item.denomination}
                        size={item.isBigCoin ? "lg" : "md"}
                        big={item.isBigCoin}
                        className={item.isBigCoin ? "h-13 w-13" : "h-10 w-10"}
                      />
                    </div>
                    <div>
                      <span
                        className={cn(
                          "inline-block rounded-lg border px-2 py-0.5 font-mono text-xs font-bold",
                          meta?.badgeClass ?? "bg-slate-800 text-white"
                        )}
                      >
                        {formatINR(item.denomination)}
                      </span>
                      <p className="mt-0.5 text-[11px] font-medium text-[#4B5563]">
                        {item.colorName}
                        {item.isBigCoin ? " · Big Coin" : ""}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
                      Vault Value
                    </p>
                    <p className="font-mono text-base font-bold text-[#111827] tabular-nums">
                      {formatINR(item.availableValueInr)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-2.5 text-center text-xs tabular-nums">
                  <div>
                    <p className="text-[10px] text-[#6B7280]">Available</p>
                    <p className="font-mono font-bold text-emerald-700">
                      {formatNumber(item.availableQty)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#6B7280]">Players</p>
                    <p className="font-mono font-bold text-[#111827]">
                      {formatNumber(item.issuedToPlayersQty)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#6B7280]">Dealers</p>
                    <p className="font-mono font-bold text-blue-700">
                      {formatNumber(item.allocatedToDealersQty)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs tabular-nums">
                  <div className="rounded-lg border border-[#E5E7EB] bg-white py-1.5">
                    <p className="text-[10px] text-[#6B7280]">Returned</p>
                    <p className="font-mono font-semibold text-[#A84D5F]">
                      {formatNumber(item.returnedQty)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-red-200 bg-red-50/50 py-1.5">
                    <p className="text-[10px] text-red-700">Damaged</p>
                    <p className="font-mono font-semibold text-red-800">
                      {formatNumber(item.damagedQty)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-amber-200 bg-amber-50/60 py-1.5">
                    <p className="text-[10px] text-amber-800">Missing</p>
                    <p className="font-mono font-semibold text-amber-900">
                      {formatNumber(item.missingQty)}
                    </p>
                  </div>
                </div>

                {isCashier && (
                  <div className="grid grid-cols-3 gap-1.5 border-t border-[#E5E7EB] pt-2.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openAction("RESTOCK", item.denomination)}
                    >
                      + Stock
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openAction("MARK_DAMAGED", item.denomination)}
                    >
                      Damaged
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openAction("MARK_MISSING", item.denomination)}
                    >
                      Missing
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Complete Immutable Vault Transaction History */}
      <Card className="overflow-hidden border-[#F6D8DD] bg-white">
        <CardHeader className="space-y-3 border-b border-[#E5E7EB] bg-[#F8FAFC] px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base text-[#111827]">
                <History className="h-4.5 w-4.5 text-[#C9687A]" />
                Vault Transaction History ({pagination.total})
              </CardTitle>
              <p className="mt-0.5 text-[11px] text-[#4B5563]">
                Immutable PostgreSQL ledger of restocks, player issuances, dealer allocations, returns, damaged/missing chips, and non-payment requests.
              </p>
            </div>
            {isCashier && (
              <div className="flex flex-wrap gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openAction("RETURN_FROM_DEALER")}
                >
                  Dealer Return
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openAction("RECOVER_MISSING")}
                >
                  Recover Missing
                </Button>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7280]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search actor, player, dealer, table, or note..."
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white pl-9 pr-3 text-xs text-[#111827] outline-none focus:border-[#C9687A]"
              />
            </div>
            <select
              aria-label="Filter by denomination"
              value={denomFilter}
              onChange={(e) => {
                setDenomFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-[#111827] outline-none focus:border-[#C9687A]"
            >
              <option value="ALL">All Denominations</option>
              <option value="50">50 · Black</option>
              <option value="100">100 · White</option>
              <option value="500">500 · Blue</option>
              <option value="1000">1,000 · Green</option>
              <option value="5000">5,000 · Pink</option>
              <option value="25000">25,000 · Purple (Big)</option>
            </select>
            <select
              aria-label="Filter by transaction type"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-[#111827] outline-none focus:border-[#C9687A]"
            >
              <option value="ALL">All Actions</option>
              {(Object.keys(TX_META) as VaultTxType[]).map((key) => (
                <option key={key} value={key}>
                  {TX_META[key].label}
                </option>
              ))}
            </select>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {visibleTransactions.length === 0 ? (
            <div className="px-4 py-12 text-center text-xs text-[#4B5563]">
              No vault transactions recorded yet. Restock chips or log a movement to start the ledger.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#FDF2F4]/60 text-[10px] font-semibold uppercase tracking-wider text-[#4B5563]">
                  <tr>
                    <th className="px-4 py-2.5">Time (IST)</th>
                    <th className="px-3 py-2.5">Action</th>
                    <th className="px-3 py-2.5">Denomination</th>
                    <th className="px-3 py-2.5 text-right">Qty / Value</th>
                    <th className="px-3 py-2.5">Payment Status</th>
                    <th className="px-3 py-2.5">Player / Dealer / Table</th>
                    <th className="px-4 py-2.5">By / Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] bg-white">
                  {visibleTransactions.map((tx) => {
                    const meta = TX_META[tx.type];
                    const dMeta =
                      CHIP_DENOMINATION_META[tx.denomination as ChipDenomination];
                    return (
                      <tr key={tx.id} className="hover:bg-[#FDF2F4]/30">
                        <td className="px-4 py-3 font-mono text-[10px] text-[#4B5563] whitespace-nowrap">
                          {new Date(tx.createdAt).toLocaleString("en-IN", {
                            timeZone: "Asia/Kolkata",
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge label={meta.label} variant={meta.variant} />
                          {tx.source && (
                            <span className="ml-1.5 text-[10px] text-[#6B7280]">
                              ({tx.source})
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={cn(
                              "inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold",
                              dMeta?.badgeClass ?? "bg-slate-700 text-white"
                            )}
                          >
                            {formatINR(tx.denomination)}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <span className="font-mono font-bold text-[#111827] tabular-nums">
                            {formatNumber(tx.quantity)} chips
                          </span>
                          <span className="block font-mono text-[10px] text-[#A84D5F] tabular-nums">
                            {formatINR(tx.totalValueInr)}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          {tx.paymentStatus === "REQUEST_NOT_PAYMENT" ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                              <ShieldAlert className="h-3 w-3" />
                              Request · Not Paid
                            </span>
                          ) : tx.paymentStatus === "UNVERIFIED_PAYMENT" ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                              Unverified Payment
                            </span>
                          ) : (
                            <span className="text-[10px] text-[#6B7280]">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-[11px] text-[#4B5563]">
                          {[tx.playerName, tx.dealerName, tx.tableLabel]
                            .filter(Boolean)
                            .join(" · ") || "—"}
                        </td>
                        <td className="px-4 py-3 text-[11px] text-[#4B5563]">
                          <span className="font-medium text-[#111827]">
                            {tx.actorName}
                          </span>
                          {tx.note ? ` · ${tx.note}` : ""}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-[#E5E7EB] px-4 py-3 text-xs text-[#4B5563]">
              <span>
                Page {pagination.page} of {pagination.totalPages} · {pagination.total} entries
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  leftIcon={<ChevronLeft className="h-3.5 w-3.5" />}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Prev
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= pagination.totalPages}
                  rightIcon={<ChevronRight className="h-3.5 w-3.5" />}
                  onClick={() =>
                    setPage((p) => Math.min(pagination.totalPages, p + 1))
                  }
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Vault Movement / Chip Request Modal */}
      {actionType && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={ACTION_CONFIG[actionType].title}
        >
          <div
            className="fixed inset-0 bg-[#111827]/55 backdrop-blur-[2px]"
            onClick={submitting ? undefined : () => setActionType(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#C9687A] px-5 py-4 text-white">
              <div>
                <h2 className="text-base font-semibold">
                  {ACTION_CONFIG[actionType].title}
                </h2>
                <p className="text-[11px] text-white/85">
                  {ACTION_CONFIG[actionType].subtitle}
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setActionType(null)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-5">
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-semibold text-[#111827]">
                  Denomination
                  <select
                    value={denom}
                    onChange={(e) =>
                      setDenom(Number(e.target.value) as ChipDenomination)
                    }
                    className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 text-xs font-medium text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white"
                  >
                    <option value={50}>Black · 50</option>
                    <option value={100}>White · 100</option>
                    <option value={500}>Blue · 500</option>
                    <option value={1000}>Green · 1,000</option>
                    <option value={5000}>Pink · 5,000</option>
                    <option value={25000}>Purple · 25,000 (Big)</option>
                  </select>
                </label>

                <label className="block space-y-1 text-xs font-semibold text-[#111827]">
                  Quantity
                  <input
                    type="number"
                    min={1}
                    max={1_000_000}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 font-mono text-sm font-bold text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white"
                  />
                </label>
              </div>

              {ACTION_CONFIG[actionType].needsSource && (
                <label className="block space-y-1 text-xs font-semibold text-[#111827]">
                  Source Location
                  <select
                    value={source}
                    onChange={(e) =>
                      setSource(e.target.value as "VAULT" | "PLAYER" | "DEALER")
                    }
                    className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 text-xs font-medium text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white"
                  >
                    <option value="VAULT">Vault (Available stock)</option>
                    <option value="PLAYER">Issued to Players</option>
                    <option value="DEALER">Allocated to Dealers</option>
                  </select>
                </label>
              )}

              {ACTION_CONFIG[actionType].needsPlayer && (
                <label className="block space-y-1 text-xs font-semibold text-[#111827]">
                  Player (optional)
                  <select
                    value={playerUserId}
                    onChange={(e) => setPlayerUserId(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 text-xs text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white"
                  >
                    <option value="">— Select player —</option>
                    {options.players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName}
                        {p.phone ? ` (${p.phone.slice(-4)})` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {ACTION_CONFIG[actionType].needsDealer && (
                <label className="block space-y-1 text-xs font-semibold text-[#111827]">
                  Dealer / GR (optional)
                  <select
                    value={dealerUserId}
                    onChange={(e) => setDealerUserId(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 text-xs text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white"
                  >
                    <option value="">— Select dealer / GR —</option>
                    {options.dealers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.fullName} ({d.employeeId || d.role})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {ACTION_CONFIG[actionType].needsTable && (
                <label className="block space-y-1 text-xs font-semibold text-[#111827]">
                  Table (optional)
                  <select
                    value={tableId}
                    onChange={(e) => setTableId(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 text-xs text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white"
                  >
                    <option value="">— Select table —</option>
                    {options.tables.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.zone} · {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] px-3.5 py-2.5 text-xs flex items-center justify-between">
                <span className="font-medium text-[#4B5563]">Total Chip Value</span>
                <span className="font-mono text-base font-bold text-[#A84D5F] tabular-nums">
                  {formatINR((Number(quantity) || 0) * denom)}
                </span>
              </div>

              <label className="block space-y-1 text-xs font-semibold text-[#111827]">
                Note (optional)
                <input
                  maxLength={300}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Reason, tray ref, or remarks"
                  className="h-9.5 w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-xs text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white"
                />
              </label>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => setActionType(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" isLoading={submitting}>
                  Save Entry
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

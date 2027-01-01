"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  Coins,
  CreditCard,
  HandCoins,
  PackageCheck,
  RefreshCw,
  Scale,
  ShieldAlert,
} from "lucide-react";
import { Button, Card, CardContent, CardHeader, CardTitle, PageHeader, StatusBadge } from "@/components/ui";
import { CoinChipLegend } from "@/features/tokens/ChipTokenVisual";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import {
  CoinBreakdownPills,
  formatRupees,
  formatTableHeading,
  SectionNavPills,
  useCustodyData,
} from "@/features/gr/ChipCustodyShared";
import type { ChipRequestRecord, ChipRequestSummary } from "@/features/gr/chipRequestTypes";

export function CashierNavPills({
  pendingRequests,
  readyToIssue,
  pendingReturns,
}: {
  pendingRequests?: number;
  readyToIssue?: number;
  pendingReturns?: number;
}) {
  const [live, setLive] = React.useState<{
    pendingRequests: number;
    readyToIssue: number;
    pendingReturns: number;
  }>({ pendingRequests: 0, readyToIssue: 0, pendingReturns: 0 });
  const autoLoad =
    pendingRequests === undefined ||
    readyToIssue === undefined ||
    pendingReturns === undefined;

  const loadCounts = React.useCallback(async () => {
    if (!autoLoad) return;
    try {
      const [reqRes, cusRes] = await Promise.all([
        fetch("/api/chip-requests", { cache: "no-store" }),
        fetch("/api/chip-custody", { cache: "no-store" }),
      ]);
      const reqJson = reqRes.ok
        ? ((await reqRes.json()) as { requests?: ChipRequestRecord[] })
        : {};
      const cusJson = cusRes.ok
        ? ((await cusRes.json()) as {
            summary?: { pendingReturns?: number; discrepancyHolds?: number };
          })
        : {};
      const list = reqJson.requests ?? [];
      setLive({
        pendingRequests: list.filter((r) => r.status === "PENDING").length,
        readyToIssue: list.filter(
          (r) => r.status === "PAYMENT_VERIFIED" && !r.chipIssue
        ).length,
        pendingReturns:
          (cusJson.summary?.pendingReturns ?? 0) +
          (cusJson.summary?.discrepancyHolds ?? 0),
      });
    } catch {
      // Non-blocking badge refresh
    }
  }, [autoLoad]);

  React.useEffect(() => {
    void loadCounts();
  }, [loadCounts]);

  useRealtimeRefresh(
    ["chip-requests.updated", "chip-custody.updated", "tokens.updated"],
    loadCounts
  );

  return (
    <SectionNavPills
      items={[
        { href: "/cashier", label: "Overview" },
        {
          href: "/cashier/requests",
          label: "GR Requests",
          count: pendingRequests ?? live.pendingRequests,
        },
        {
          href: "/cashier/issue",
          label: "Issue to GR",
          count: readyToIssue ?? live.readyToIssue,
        },
        {
          href: "/cashier/returns",
          label: "Leftover Returns",
          count: pendingReturns ?? live.pendingReturns,
        },
        { href: "/cashier/amount", label: "Amount" },
        { href: "/cashier/reference", label: "Reference" },
        { href: "/cashier/bonus", label: "Bonus" },
        { href: "/cashier/remarks", label: "Remark" },
        { href: "/cashier/balance", label: "Balance" },
        { href: "/chips", label: "Vault" },
      ]}
    />
  );
}

export function CashierDashboardView() {
  const custody = useCustodyData();
  const [reqSummary, setReqSummary] = React.useState<ChipRequestSummary>({
    total: 0,
    pending: 0,
    verified: 0,
    rejected: 0,
    cancelled: 0,
    extraCount: 0,
    pendingValueInr: 0,
    verifiedValueInr: 0,
  });
  const [requests, setRequests] = React.useState<ChipRequestRecord[]>([]);
  const [refreshing, setRefreshing] = React.useState(false);

  const loadRequests = React.useCallback(async () => {
    const res = await fetch("/api/chip-requests", { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as {
      summary?: ChipRequestSummary;
      requests?: ChipRequestRecord[];
    };
    if (data.summary) setReqSummary(data.summary);
    setRequests(data.requests ?? []);
  }, []);

  React.useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  useRealtimeRefresh(["chip-requests.updated", "chip-custody.updated", "tokens.updated"], loadRequests);

  const pendingRequests = requests.filter((r) => r.status === "PENDING");
  const readyToIssue = requests.filter(
    (r) => r.status === "PAYMENT_VERIFIED" && !r.chipIssue
  );
  const pendingReturns = custody.returns.filter((r) => r.status === "PENDING_COUNT");
  const discrepancyHolds = custody.returns.filter((r) => r.status === "DISCREPANCY_HOLD");
  const vaultAvailableInr = custody.inventory.reduce(
    (s, row) => s + row.availableValueInr,
    0
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([loadRequests(), custody.reload()]);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
      <PageHeader
        title="Cashier Overview"
        description="Real-time physical chip custody pipeline — verify GR requests, issue coins to GR, and reconcile GR leftover returns (Balance / Cash Payout)."
        breadcrumbs={[{ label: "Cage & Settlements" }, { label: "Cashier" }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              isLoading={refreshing}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void handleRefresh()}
            >
              Sync Live
            </Button>
            <Link
              href="/notifications"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F0B8C2] bg-white px-3 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#FDF2F4]"
            >
              <Bell className="h-3.5 w-3.5 text-[#C9687A]" />
              <span>Notifications</span>
            </Link>
          </div>
        }
      />

      <CashierNavPills
        pendingRequests={pendingRequests.length}
        readyToIssue={readyToIssue.length}
        pendingReturns={pendingReturns.length + discrepancyHolds.length}
      />

      {/* Unified 5-Card Physical Chip Pipeline KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Link
          href="/cashier/requests"
          className="rounded-2xl border border-amber-200 bg-amber-50/75 p-4 transition hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wide text-amber-900">
              Pending GR Requests
            </span>
            <CreditCard className="h-4 w-4 text-amber-700" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-amber-950 tabular-nums">
            {reqSummary.pending}
          </p>
          <p className="text-[11px] text-amber-800 tabular-nums">
            {formatRupees(reqSummary.pendingValueInr)} to verify
          </p>
        </Link>

        <Link
          href="/cashier/issue"
          className="rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4]/75 p-4 transition hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wide text-[#A84D5F]">
              Ready To Issue
            </span>
            <HandCoins className="h-4 w-4 text-[#C9687A]" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827] tabular-nums">
            {readyToIssue.length}
          </p>
          <p className="text-[11px] text-[#4B5563] tabular-nums">
            {formatRupees(readyToIssue.reduce((s, r) => s + r.totalChipValueInr, 0))} verified
          </p>
        </Link>

        <Link
          href="/cashier/returns"
          className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 transition hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wide text-blue-900">
              Pending Returns
            </span>
            <Scale className="h-4 w-4 text-blue-700" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-blue-950 tabular-nums">
            {pendingReturns.length}
          </p>
          <p className="text-[11px] text-blue-800">Awaiting physical count</p>
        </Link>

        <Link
          href="/cashier/returns"
          className="rounded-2xl border border-red-200 bg-red-50/70 p-4 transition hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wide text-red-900">
              Discrepancy Holds
            </span>
            <AlertTriangle className="h-4 w-4 text-red-700" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-red-950 tabular-nums">
            {discrepancyHolds.length}
          </p>
          <p className="text-[11px] text-red-800">Supervisor approval needed</p>
        </Link>

        <Link
          href="/chips"
          className="col-span-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 transition hover:shadow-md lg:col-span-1"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-900">
              Vault Available
            </span>
            <Coins className="h-4 w-4 text-emerald-700" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-950 tabular-nums">
            {formatRupees(vaultAvailableInr)}
          </p>
          <p className="text-[11px] text-emerald-800">6 coin denominations</p>
        </Link>
      </div>

      {/* Exact Incoming GR Requests Snapshot — Who, Which Table, Seat & Exact Coins */}
      {readyToIssue.length > 0 && vaultAvailableInr === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/85 px-4 py-3 text-xs text-red-950">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
            <div>
              <p className="font-bold">
                Physical Vault stock is 0 — cannot issue {readyToIssue.length} verified request{readyToIssue.length === 1 ? "" : "s"} yet
              </p>
              <p className="mt-0.5 text-[11px] text-red-900">
                Open Vault Inventory and add opening physical chips (Restock) before issuing chips to tables.
              </p>
            </div>
          </div>
          <Link
            href="/chips"
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-red-700 px-3 text-[11px] font-semibold text-white transition hover:bg-red-800"
          >
            Restock Vault <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="border-[#E5E7EB] bg-white">
          <CardHeader className="flex flex-row items-center justify-between border-b border-[#E5E7EB] py-3">
            <CardTitle className="text-sm text-[#111827]">
              Incoming GR Requests ({pendingRequests.length})
            </CardTitle>
            <Link
              href="/cashier/requests"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#A84D5F] hover:underline"
            >
              Open Queue <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[#E5E7EB] p-0">
            {pendingRequests.length === 0 ? (
              <div className="flex items-center gap-2 px-4 py-8 text-xs text-[#6B7280]">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                No pending GR payment requests right now.
              </div>
            ) : (
              pendingRequests.slice(0, 4).map((req) => (
                <div key={req.id} className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#111827]">
                        {req.playerName}{" "}
                        <span className="font-mono text-xs text-[#A84D5F]">
                          ({req.playerCode})
                        </span>
                      </p>
                      <p className="text-xs text-[#4B5563]">
                        {formatTableHeading(req.zone, req.tableName)} · Seat {req.seatLabels.join(", ") || "—"} ·{" "}
                        <span className="font-mono font-semibold">{req.requestCode}</span>
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-base font-extrabold text-[#111827]">
                        {formatRupees(req.totalChipValueInr)}
                      </p>
                      <StatusBadge
                        label={req.paymentMethod === "BALANCE" ? "Club Balance" : req.paymentMethod}
                        variant={
                          req.paymentMethod === "BALANCE"
                            ? "success"
                            : req.paymentMethod === "UPI"
                              ? "info"
                              : "neutral"
                        }
                        dot={false}
                      />
                    </div>
                  </div>
                  <CoinBreakdownPills items={req.items} />
                  <div className="flex items-center justify-between text-[11px] text-[#6B7280]">
                    <span>
                      Ref: <strong className="font-mono">{req.paymentReference || "—"}</strong> · by {req.requestedByName}
                    </span>
                    <Link
                      href="/cashier/requests"
                      className="font-semibold text-[#A84D5F] hover:underline"
                    >
                      Verify Payment →
                    </Link>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="border-[#E5E7EB] bg-white">
          <CardHeader className="flex flex-row items-center justify-between border-b border-[#E5E7EB] py-3">
            <CardTitle className="text-sm text-[#111827]">
              Verified — Ready To Issue ({readyToIssue.length})
            </CardTitle>
            <Link
              href="/cashier/issue"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#A84D5F] hover:underline"
            >
              Open Issue Desk <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[#E5E7EB] p-0">
            {readyToIssue.length === 0 ? (
              <div className="flex items-center gap-2 px-4 py-8 text-xs text-[#6B7280]">
                <PackageCheck className="h-4 w-4 text-[#C9687A]" />
                All verified GR requests have been issued from the vault.
              </div>
            ) : (
              readyToIssue.slice(0, 4).map((req) => (
                <div key={req.id} className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#111827]">
                        {req.playerName}{" "}
                        <span className="font-mono text-xs text-[#A84D5F]">
                          ({req.playerCode})
                        </span>
                      </p>
                      <p className="text-xs text-[#4B5563]">
                        {formatTableHeading(req.zone, req.tableName)} · Seat {req.seatLabels.join(", ") || "—"}
                      </p>
                    </div>
                    <p className="font-mono text-base font-extrabold text-emerald-800">
                      {formatRupees(req.totalChipValueInr)}
                    </p>
                  </div>
                  <CoinBreakdownPills items={req.items} />
                  <div className="flex items-center justify-between text-[11px]">
                    <StatusBadge label="Payment Verified" variant="success" />
                    <Link
                      href="/cashier/issue"
                      className="font-semibold text-[#A84D5F] hover:underline"
                    >
                      Count &amp; Issue →
                    </Link>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Compliance Guardrail */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#F6D8DD] bg-[#FDF2F4]/55 px-4 py-2.5 text-xs text-[#4B5563]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#A84D5F]" />
        <p>
          <strong className="text-[#111827]">Unified Calculation &amp; Compliance:</strong>{" "}
          All physical chip totals on Cashier, GR, and Vault equal{" "}
          <span className="font-mono font-semibold">sum(denomination × qty)</span>. Cash redemption and refunds remain locked unless legally approved. Older 100 = 1 token records are cleanly separated under{" "}
          <Link href="/cashier/wallet" className="font-semibold text-[#A84D5F] underline">
            Wallet Ledger
          </Link>
          .
        </p>
      </div>

      <CoinChipLegend />
    </div>
  );
}

"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { AlertCircle, ExternalLink, RefreshCw, Search } from "lucide-react";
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
  Skeleton,
  StatusBadge,
} from "@/components/ui";
import { useMarkSidebarViewed } from "@/hooks/useMarkSidebarViewed";
import { usePagination } from "@/hooks/usePagination";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { CashierNavPills } from "@/features/cashier/CashierDashboardView";
import { formatRupees } from "@/features/gr/ChipCustodyShared";
import { cashToChips, formatIstDateTime } from "@/features/gr/chipRequestTypes";

interface RemarkRow {
  id: string;
  requestCode: string;
  roundNumber: number;
  isWithdrawal: boolean;
  remark: string;
  requestedAmountInr: number;
  paymentMethod: "CASH" | "UPI" | "BALANCE";
  paymentReference: string | null;
  compactBreakdown: string;
  tableLabel: string;
  seatLabels: string[];
  requestedByName: string;
  requestedAt: string;
  verifiedByName: string | null;
  cashierAcceptedAt: string | null;
  cancelledByName: string | null;
  cancelledAt: string;
  player: {
    id: string;
    playerCode: string;
    fullName: string;
    phone: string;
    email: string;
    kycStatus: string;
    profilePhotoUrl: string | null;
    balanceInr: number;
    totalVisits: number;
    totalRequests: number;
  };
}

export default function CashierRemarksPage() {
  const [search, setSearch] = React.useState("");
  const [remarks, setRemarks] = React.useState<RemarkRow[]>([]);
  const [summary, setSummary] = React.useState({
    totalRemarks: 0,
    midSessionWithdrawals: 0,
    totalCancelledValueInr: 0,
  });
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  useMarkSidebarViewed("cashier-remarks", !loading);
  const [refreshing, setRefreshing] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const q = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
      const res = await fetch(`/api/cashier/remarks${q}`, { cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message || `Failed to load remarks (${res.status}).`);
      }
      const data = (await res.json()) as {
        summary?: typeof summary;
        remarks?: RemarkRow[];
      };
      if (data.summary) setSummary(data.summary);
      setRemarks(data.remarks ?? []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load remarks.");
    }
  }, [search]);

  const remarksPg = usePagination(remarks, {
    initialPageSize: 6,
    resetKey: search,
  });

  React.useEffect(() => {
    void load().finally(() => setLoading(false));
  }, [load]);

  useRealtimeRefresh(["chip-requests.updated", "cashier.updated"], load);

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
      <PageHeader
        title="Remarks — Mid-Session Withdrawals & Cancellations"
        description="Whenever a player withdraws or cancels a chip request, GR logs the mandatory remark here with the exact player photo, full profile details, timings, and history link."
        breadcrumbs={[
          { label: "Cashier", href: "/cashier" },
          { label: "Remark" },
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
          title="Could not load remarks"
          message={error}
          onRetry={() => {
            setRefreshing(true);
            void load().finally(() => setRefreshing(false));
          }}
          isRetrying={refreshing}
        />
      )}

      {loading ? (
        <CardSkeletonGrid count={3} />
      ) : (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-red-200 bg-red-50/70 p-4">
          <p className="text-[11px] font-semibold uppercase text-red-900">Mid-Session Withdrawals</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-red-950">{summary.midSessionWithdrawals}</p>
        </div>
        <div className="rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4]/70 p-4">
          <p className="text-[11px] font-semibold uppercase text-[#A84D5F]">Total Remarks</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827]">{summary.totalRemarks}</p>
        </div>
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase text-[#6B7280]">Cancelled / Withdrawn Value</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827]">{formatRupees(summary.totalCancelledValueInr)}</p>
        </div>
      </div>
      )}

      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        leftIcon={<Search className="h-4 w-4" />}
        placeholder="Search by player name, PK-ID, CR-ID, remark reason..."
        containerClassName="max-w-md"
      />

      {loading ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-5 w-44" />
                <Skeleton className="h-5 w-20" />
              </div>
              <div className="flex items-center gap-3">
                <Skeleton className="h-16 w-16 shrink-0 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-3 w-48" />
                  <Skeleton className="h-3 w-40" />
                </div>
              </div>
              <Skeleton className="h-14 w-full rounded-xl" />
            </div>
          ))}
        </div>
      ) : remarks.length === 0 ? (
        <Card className="border-[#E5E7EB] bg-white">
          <CardContent className="py-12 text-center text-xs text-[#6B7280]">
            No withdrawals or cancellation remarks recorded.
          </CardContent>
        </Card>
      ) : (
        <div ref={listRef} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {remarksPg.pageItems.map((r) => (
            <Card key={r.id} className="border-red-200 bg-white">
              <CardHeader className="border-b border-red-100 bg-red-50/45 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 text-red-700" />
                    <CardTitle className="font-mono text-sm text-[#111827]">
                      {r.requestCode} · Round {r.roundNumber}
                    </CardTitle>
                    <StatusBadge
                      label={r.isWithdrawal ? "Withdrew After Payment" : "Cancelled"}
                      variant="danger"
                    />
                  </div>
                  <div className="text-right">
                    <span className="font-mono text-sm font-extrabold text-red-800">
                      {formatRupees(r.requestedAmountInr)}
                    </span>
                    <p className="font-mono text-[10px] text-[#A84D5F]">
                      {formatRupees(cashToChips(r.requestedAmountInr))} pts
                    </p>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 p-4">
                <div className="flex items-start gap-3">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#F0B8C2] bg-[#C9687A] text-white">
                    {r.player.profilePhotoUrl ? (
                      <Image
                        src={r.player.profilePhotoUrl}
                        alt={r.player.fullName}
                        width={64}
                        height={64}
                        unoptimized
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="grid h-full w-full place-items-center text-lg font-bold">
                        {r.player.fullName.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5 text-xs">
                    <p className="text-sm font-bold text-[#111827]">{r.player.fullName}</p>
                    <p className="font-mono text-[11px] font-semibold text-[#A84D5F]">
                      {r.player.playerCode} · KYC: {r.player.kycStatus}
                    </p>
                    <p className="text-[11px] text-[#4B5563]">
                      {r.player.phone || "No phone"} · {r.player.email || "No email"}
                    </p>
                    <p className="text-[10px] text-[#6B7280]">
                      Visits: {r.player.totalVisits} · Requests: {r.player.totalRequests} · Balance:{" "}
                      <strong>{formatRupees(r.player.balanceInr)}</strong>
                    </p>
                  </div>
                  <Link
                    href={`/players/${r.player.id}`}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[#F0B8C2] bg-[#FDF2F4] px-2.5 text-[11px] font-semibold text-[#A84D5F] hover:bg-[#C9687A] hover:text-white"
                  >
                    Full History <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>

                <div className="rounded-xl border border-red-200 bg-red-50/70 p-3 text-xs text-red-950">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-red-800">
                    Remark Reason
                  </p>
                  <p className="mt-1 font-medium">{r.remark}</p>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[10px] text-[#4B5563]">
                  <p>Table / Seat: <strong>{r.tableLabel} ({r.seatLabels.join(", ") || "—"})</strong></p>
                  <p>Coins: <strong className="font-mono">{r.compactBreakdown}</strong></p>
                  <p>Payment: <strong>{r.paymentMethod === "BALANCE" ? "Club Balance" : r.paymentMethod} {r.paymentReference ? `· ${r.paymentReference}` : ""}</strong></p>
                  <p>GR Requested: <strong>{formatIstDateTime(r.requestedAt)}</strong></p>
                  {r.cashierAcceptedAt && <p>Cashier Accepted: <strong>{formatIstDateTime(r.cashierAcceptedAt)}</strong></p>}
                  <p>Cancelled By: <strong>{r.cancelledByName ?? "—"} · {formatIstDateTime(r.cancelledAt)}</strong></p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
        <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
          <Pagination
            page={remarksPg.page}
            pageSize={remarksPg.pageSize}
            totalItems={remarksPg.totalItems}
            totalPages={remarksPg.totalPages}
            onPageChange={remarksPg.setPage}
            onPageSizeChange={remarksPg.setPageSize}
            pageSizeOptions={[6, 12, 24]}
            itemLabel="remarks"
            scrollTargetRef={listRef}
            className="border-t-0"
          />
        </div>
        </div>
      )}
    </div>
  );
}

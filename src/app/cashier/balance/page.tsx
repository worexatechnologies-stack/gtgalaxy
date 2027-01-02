"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { RefreshCw, Wallet } from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardSkeletonGrid,
  ErrorBanner,
  PageHeader,
  Pagination,
  StatusBadge,
  TableSkeleton,
} from "@/components/ui";
import { usePagination } from "@/hooks/usePagination";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { CashierNavPills } from "@/features/cashier/CashierDashboardView";
import { formatRupees } from "@/features/gr/ChipCustodyShared";
import { formatIstDateTime } from "@/features/gr/chipRequestTypes";

interface BalanceAccount {
  userId: string;
  playerCode: string;
  playerName: string;
  playerPhone: string;
  profilePhotoUrl: string | null;
  balanceInr: number;
  totalCreditedInr: number;
  totalDebitedInr?: number;
  updatedAt: string;
}

interface BalanceTx {
  id: string;
  userId: string;
  playerCode: string;
  playerName: string;
  type: string;
  amountInr: number;
  balanceAfterInr: number;
  note: string | null;
  actorName: string;
  createdAt: string;
}

export default function CashierBalancePage() {
  const [accounts, setAccounts] = React.useState<BalanceAccount[]>([]);
  const [transactions, setTransactions] = React.useState<BalanceTx[]>([]);
  const [summary, setSummary] = React.useState({
    playersWithBalance: 0,
    totalBalanceInr: 0,
    totalCreditedInr: 0,
    totalDebitedInr: 0,
  });
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const accountsRef = React.useRef<HTMLDivElement>(null);
  const ledgerRef = React.useRef<HTMLDivElement>(null);

  const load = React.useCallback(async () => {
    try {
      const res = await fetch("/api/cashier/balances", { cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message || `Failed to load balances (${res.status}).`);
      }
      const data = (await res.json()) as {
        summary?: typeof summary;
        accounts?: BalanceAccount[];
        transactions?: BalanceTx[];
      };
      if (data.summary) setSummary(data.summary);
      setAccounts(data.accounts ?? []);
      setTransactions(data.transactions ?? []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load balances.");
    }
  }, []);

  const accountsPg = usePagination(accounts, { initialPageSize: 10 });
  const txPg = usePagination(transactions, { initialPageSize: 10 });

  React.useEffect(() => {
    void load().finally(() => setLoading(false));
  }, [load]);

  useRealtimeRefresh(["chip-custody.updated", "cashier.updated"], load);

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
      <PageHeader
        title="Player Balances (Off Loading)"
        description="Live ledger of player balances credited from off loading coins marked 'Keep in Balance' and debited when players buy in with Club Balance via GR → Cashier."
        breadcrumbs={[
          { label: "Cashier", href: "/cashier" },
          { label: "Balance" },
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
          title="Could not load player balances"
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
        <div className="rounded-2xl border border-amber-200 bg-amber-50/75 p-4">
          <p className="text-[11px] font-semibold uppercase text-amber-900">Players With Balance</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-amber-950">{summary.playersWithBalance}</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/75 p-4">
          <p className="text-[11px] font-semibold uppercase text-emerald-900">Total Saved Balance</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-950">{formatRupees(summary.totalBalanceInr)}</p>
        </div>
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase text-[#6B7280]">Cumulative Credited</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827]">{formatRupees(summary.totalCreditedInr)}</p>
          {(summary.totalDebitedInr ?? 0) > 0 && (
            <p className="mt-0.5 text-[11px] font-semibold text-red-700">
              Used in buy-ins: −{formatRupees(summary.totalDebitedInr ?? 0)}
            </p>
          )}
        </div>
      </div>
      )}

      <div ref={accountsRef}>
      <Card className="overflow-hidden border-[#E5E7EB] bg-white">
        <CardHeader className="border-b border-[#E5E7EB] py-3">
          <CardTitle className="flex items-center gap-2 text-sm text-[#111827]">
            <Wallet className="h-4 w-4 text-[#A84D5F]" />
            Saved Balances ({accounts.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-3">
              <TableSkeleton rows={5} columns={6} />
            </div>
          ) : accounts.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-[#6B7280]">
              No off loading balances credited yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase text-[#6B7280]">
                  <tr>
                    <th className="px-4 py-2.5">Player</th>
                    <th className="px-3 py-2.5">Phone</th>
                    <th className="px-3 py-2.5 text-right">Total Credited</th>
                    <th className="px-3 py-2.5 text-right">Used (Buy-Ins)</th>
                    <th className="px-3 py-2.5 text-right">Current Balance</th>
                    <th className="px-4 py-2.5 text-right">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {accountsPg.pageItems.map((a) => (
                    <tr key={a.userId} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <Link href={`/players/${a.userId}`} className="flex items-center gap-2.5 hover:text-[#A84D5F]">
                          <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-[#C9687A] text-white">
                            {a.profilePhotoUrl ? (
                              <Image src={a.profilePhotoUrl} alt={a.playerName} width={36} height={36} unoptimized className="h-full w-full object-cover" />
                            ) : (
                              <span className="grid h-full w-full place-items-center text-[10px] font-bold">
                                {a.playerName.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                          </div>
                          <div>
                            <p className="font-bold text-[#111827] hover:underline">{a.playerName}</p>
                            <p className="font-mono text-[10px] text-[#A84D5F]">{a.playerCode}</p>
                          </div>
                        </Link>
                      </td>
                      <td className="px-3 py-3 text-[#4B5563]">{a.playerPhone || "—"}</td>
                      <td className="px-3 py-3 text-right font-mono text-[#4B5563]">{formatRupees(a.totalCreditedInr)}</td>
                      <td className="px-3 py-3 text-right font-mono text-red-700">{(a.totalDebitedInr ?? 0) > 0 ? `−${formatRupees(a.totalDebitedInr ?? 0)}` : "—"}</td>
                      <td className="px-3 py-3 text-right font-mono text-sm font-extrabold text-emerald-800">{formatRupees(a.balanceInr)}</td>
                      <td className="px-4 py-3 text-right text-[10px] text-[#6B7280]">{formatIstDateTime(a.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!loading && (
            <Pagination
              page={accountsPg.page}
              pageSize={accountsPg.pageSize}
              totalItems={accountsPg.totalItems}
              totalPages={accountsPg.totalPages}
              onPageChange={accountsPg.setPage}
              onPageSizeChange={accountsPg.setPageSize}
              pageSizeOptions={[10, 25, 50]}
              itemLabel="accounts"
              scrollTargetRef={accountsRef}
            />
          )}
        </CardContent>
      </Card>
      </div>

      <div ref={ledgerRef}>
      <Card className="overflow-hidden border-[#E5E7EB] bg-white">
        <CardHeader className="border-b border-[#E5E7EB] py-3">
          <CardTitle className="text-sm text-[#111827]">
            Immutable Balance Ledger ({transactions.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-3">
              <TableSkeleton rows={5} columns={6} />
            </div>
          ) : transactions.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-[#6B7280]">No balance transactions yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase text-[#6B7280]">
                  <tr>
                    <th className="px-4 py-2.5">Player</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5">Note</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                    <th className="px-3 py-2.5 text-right">After</th>
                    <th className="px-4 py-2.5">By / Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {txPg.pageItems.map((t) => {
                    const isDebit = t.type === "BUYIN_DEBIT";
                    return (
                      <tr key={t.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 font-semibold text-[#111827]">
                          {t.playerName} <span className="font-mono text-[10px] text-[#A84D5F]">{t.playerCode}</span>
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge
                            label={t.type.replaceAll("_", " ")}
                            variant={isDebit ? "warning" : "success"}
                            dot={false}
                          />
                        </td>
                        <td className="px-3 py-3 text-[11px] text-[#4B5563]">{t.note || "—"}</td>
                        <td className={`px-3 py-3 text-right font-mono font-bold ${isDebit ? "text-red-700" : "text-emerald-800"}`}>
                          {isDebit ? "−" : "+"}{formatRupees(t.amountInr)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-bold text-[#111827]">{formatRupees(t.balanceAfterInr)}</td>
                        <td className="px-4 py-3 text-[10px] text-[#6B7280]">{t.actorName} · {formatIstDateTime(t.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {!loading && (
            <Pagination
              page={txPg.page}
              pageSize={txPg.pageSize}
              totalItems={txPg.totalItems}
              totalPages={txPg.totalPages}
              onPageChange={txPg.setPage}
              onPageSizeChange={txPg.setPageSize}
              pageSizeOptions={[10, 25, 50]}
              itemLabel="entries"
              scrollTargetRef={ledgerRef}
            />
          )}
        </CardContent>
      </Card>
      </div>
    </div>
  );
}

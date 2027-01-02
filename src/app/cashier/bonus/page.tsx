"use client";

import * as React from "react";
import Link from "next/link";
import { Plus, RefreshCw, Trophy } from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  PageHeader,
  StatusBadge,
} from "@/components/ui";
import { useAuthStore } from "@/store";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { CashierNavPills } from "@/features/cashier/CashierDashboardView";
import { formatRupees } from "@/features/gr/ChipCustodyShared";
import { formatIstDateTime } from "@/features/gr/chipRequestTypes";

interface BonusRow {
  id: string;
  playerId: string;
  playerCode: string;
  playerName: string;
  playerPhone: string;
  tableLabel: string | null;
  amountInr: number;
  bonusType: string;
  reason: string;
  issuedByName: string;
  createdAt: string;
}

interface BonusPlayerOption {
  id: string;
  playerCode: string;
  fullName: string;
  phone: string;
  activeBookingId: string | null;
  activeTableLabel: string | null;
}

export default function CashierBonusPage() {
  const user = useAuthStore((s) => s.user);
  const canIssueBonus = user?.role === "GAME_RUNNER" || user?.role === "SUPER_ADMIN";
  const [bonuses, setBonuses] = React.useState<BonusRow[]>([]);
  const [players, setPlayers] = React.useState<BonusPlayerOption[]>([]);
  const [summary, setSummary] = React.useState({ count: 0, totalBonusInr: 0 });
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  const [playerId, setPlayerId] = React.useState("");
  const [amountInr, setAmountInr] = React.useState("");
  const [bonusType, setBonusType] = React.useState("LOYALTY");
  const [reason, setReason] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const load = React.useCallback(async () => {
    const res = await fetch("/api/cashier/bonuses", { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as {
      summary?: typeof summary;
      bonuses?: BonusRow[];
      players?: BonusPlayerOption[];
    };
    if (data.summary) setSummary(data.summary);
    setBonuses(data.bonuses ?? []);
    setPlayers(data.players ?? []);
  }, []);

  React.useEffect(() => {
    void load().finally(() => setLoading(false));
  }, [load]);

  useRealtimeRefresh("cashier.updated", load);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canIssueBonus || !playerId) return;
    const chosen = players.find((p) => p.id === playerId);
    setSubmitting(true);
    try {
      const res = await fetch("/api/cashier/bonuses", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          playerId,
          seatBookingId: chosen?.activeBookingId ?? undefined,
          amountInr: Number(amountInr),
          bonusType,
          reason: reason.trim(),
        }),
      });
      const result = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!res.ok) throw new Error(result.message || result.error || "Could not add bonus.");
      toast.success(`Bonus recorded for ${chosen?.fullName ?? "player"}.`);
      setAmountInr("");
      setReason("");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add bonus.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
      <PageHeader
        title="Player Bonuses"
        description="Read-only bonus audit log for Cashier. Bonuses are issued only by GR or Super Admin (including during Off Loading)."
        breadcrumbs={[
          { label: "Cashier", href: "/cashier" },
          { label: "Bonus" },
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

      {canIssueBonus && (
        <Card className="border-[#F0B8C2] bg-white">
          <CardHeader className="border-b border-[#E5E7EB] bg-[#FDF2F4]/55 py-3">
            <CardTitle className="flex items-center gap-2 text-sm text-[#111827]">
              <Trophy className="h-4 w-4 text-[#A84D5F]" />
              Issue New Player Bonus
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4">
            <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <select
                required
                value={playerId}
                onChange={(e) => setPlayerId(e.target.value)}
                className="h-10 rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs font-semibold outline-none focus:border-[#C9687A]"
              >
                <option value="">Select player...</option>
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} ({p.playerCode}) {p.activeTableLabel ? `· ${p.activeTableLabel}` : ""}
                  </option>
                ))}
              </select>
              <input
                type="number"
                required
                min={1}
                max={1000000}
                placeholder="Amount"
                value={amountInr}
                onChange={(e) => setAmountInr(e.target.value)}
                className="h-10 rounded-xl border border-[#E5E7EB] px-3 font-mono text-xs font-bold outline-none focus:border-[#C9687A]"
              />
              <select
                value={bonusType}
                onChange={(e) => setBonusType(e.target.value)}
                className="h-10 rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs font-semibold outline-none"
              >
                <option value="LOYALTY">Loyalty</option>
                <option value="REFERRAL">Referral</option>
                <option value="PROMO">Promo</option>
                <option value="MANUAL">Manual</option>
              </select>
              <input
                required
                minLength={3}
                placeholder="Reason / note..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="h-10 rounded-xl border border-[#E5E7EB] px-3 text-xs outline-none focus:border-[#C9687A]"
              />
              <Button
                type="submit"
                variant="primary"
                isLoading={submitting}
                leftIcon={<Plus className="h-4 w-4" />}
              >
                Record Bonus
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card className="border-[#E5E7EB] bg-white">
        <CardHeader className="border-b border-[#E5E7EB] py-3">
          <CardTitle className="text-sm text-[#111827]">
            Bonus History ({summary.count}) · Total {formatRupees(summary.totalBonusInr)}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="m-4 h-24 animate-pulse rounded-xl bg-[#FDF2F4]" />
          ) : bonuses.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-[#6B7280]">No bonuses recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase text-[#6B7280]">
                  <tr>
                    <th className="px-4 py-2.5">Player</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5">Reason</th>
                    <th className="px-3 py-2.5">Issued By / Time</th>
                    <th className="px-4 py-2.5 text-right">Bonus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {bonuses.map((b) => (
                    <tr key={b.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <Link href={`/players/${b.playerId}`} className="font-bold text-[#111827] hover:text-[#A84D5F] hover:underline">
                          {b.playerName}
                        </Link>
                        <p className="font-mono text-[10px] text-[#A84D5F]">{b.playerCode} {b.tableLabel ? `· ${b.tableLabel}` : ""}</p>
                      </td>
                      <td className="px-3 py-3"><StatusBadge label={b.bonusType} variant="gold" dot={false} /></td>
                      <td className="px-3 py-3 text-[#374151]">{b.reason}</td>
                      <td className="px-3 py-3 text-[10px] text-[#6B7280]">
                        {b.issuedByName} · {formatIstDateTime(b.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-extrabold text-emerald-800">
                        {formatRupees(b.amountInr)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

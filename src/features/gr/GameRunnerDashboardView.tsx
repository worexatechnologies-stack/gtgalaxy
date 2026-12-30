"use client";

import * as React from "react";
import Link from "next/link";
import { Bell, Footprints } from "lucide-react";
import { PageHeader, StatusBadge } from "@/components/ui";
import { useAuthStore } from "@/store";
import { CashierFloorTokensSection } from "@/features/tokens/DealerTokensSection";
import { PokerChipIcon } from "@/features/tokens/ChipTokenVisual";

export function GameRunnerDashboardView() {
  const user = useAuthStore((s) => s.user);
  const isGameRunner = user?.role === "GAME_RUNNER";

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
      <PageHeader
        title="Game Runner (GR) Dashboard"
        description="Coordinate active tables and floor chip movements between wallets and tables — synced live with Reception, Cashier, and Players."
        breadcrumbs={[
          { label: "Table Operations" },
          { label: "Game Runner (GR)" },
        ]}
        badge={
          isGameRunner ? (
            <StatusBadge label="Floor Runner Controls" variant="info" />
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-3 py-1.5 text-xs font-semibold text-[#A84D5F]">
              <PokerChipIcon tone="gold" label="100" size="sm" className="h-6 w-6" />
              <span>1 Chip = ₹100</span>
            </div>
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

      <div className="flex items-start gap-2.5 rounded-xl border border-[#F6D8DD] bg-[#FDF2F4]/50 px-4 py-3 text-xs text-[#4B5563]">
        <Footprints className="mt-0.5 h-4 w-4 shrink-0 text-[#C9687A]" />
        <p>
          <span className="font-semibold text-[#111827]">GR Coordination Scope:</span>{" "}
          Move chips between a player&apos;s Ready Wallet and their Table, take chips back to Wallet, or transfer between seated players. Cage returns, chips used, reversals, and reconciliation are handled exclusively by Cashier.
        </p>
      </div>

      <CashierFloorTokensSection mode="gr" />
    </div>
  );
}

"use client";

import * as React from "react";
import { PageHeader, StatusBadge } from "@/components/ui";
import { useAuthStore } from "@/store";
import { DealerTokensSection } from "@/features/tokens/DealerTokensSection";
import { PokerChipIcon } from "@/features/tokens/ChipTokenVisual";

export function DealerDashboardView() {
  const user = useAuthStore((s) => s.user);
  const isDealer = user?.role === "DEALER";

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
      <PageHeader
        title="Dealer Dashboard"
        description="Real-time player seats and physical chip tokens synced with Reception, Cashier, and Players."
        breadcrumbs={[
          { label: "Table Operations" },
          { label: "Dealer" },
        ]}
        badge={
          <StatusBadge
            label={isDealer ? "Live Floor Controls" : "Monitor View"}
            variant="success"
          />
        }
        actions={
          <div className="inline-flex items-center gap-2 rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-3 py-1.5 text-xs font-semibold text-[#A84D5F]">
            <PokerChipIcon tone="gold" label="100" size="sm" className="h-6 w-6" />
            <span>1 Chip Token = ₹100</span>
          </div>
        }
      />

      <DealerTokensSection />
    </div>
  );
}

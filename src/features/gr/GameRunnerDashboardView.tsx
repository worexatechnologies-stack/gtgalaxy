"use client";

import * as React from "react";
import { ArrowRight, Coins } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { GrChipRequestsSection } from "./GrChipRequestsSection";

export function GameRunnerDashboardView() {
  return (
    <div className="mx-auto w-full max-w-[1480px] space-y-3.5 pb-8">
      <PageHeader
        title="New Chip Request"
        description="Pick a player on the left, enter cash received, match the 6 coins, and send to Cashier."
        breadcrumbs={[{ label: "Game Runner (GR)" }, { label: "New Chip Request" }]}
        actions={
          <div className="flex items-center gap-2">
            <Link
              href="/gr/handover"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#F0B8C2] bg-white px-3 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#FDF2F4]"
            >
              <Coins className="h-3.5 w-3.5 text-[#C9687A]" />
              <span>Handover Queue</span>
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        }
      />

      <GrChipRequestsSection mode="form" />
    </div>
  );
}

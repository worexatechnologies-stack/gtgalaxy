"use client";

import * as React from "react";
import { Bell, Footprints } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { CoinChipLegend } from "@/features/tokens/ChipTokenVisual";
import { SectionNavPills } from "./ChipCustodyShared";
import { GrChipRequestsSection } from "./GrChipRequestsSection";

export function GameRunnerDashboardView() {
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
      <PageHeader
        title="New Player Chip Request"
        description="Select a checked-in player, pick exact physical coin denominations, record Cash or UPI details, and forward to Cashier as Pending."
        breadcrumbs={[{ label: "Game Runner (GR)" }, { label: "New Chip Request" }]}
        actions={
          <Link
            href="/notifications"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F0B8C2] bg-white px-3 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#FDF2F4]"
          >
            <Bell className="h-3.5 w-3.5 text-[#C9687A]" />
            <span>Notifications</span>
          </Link>
        }
      />

      <SectionNavPills
        items={[
          { href: "/gr", label: "New Chip Request" },
          { href: "/gr/handover", label: "Handover Queue" },
          { href: "/gr/returns", label: "Leftover Return" },
          { href: "/gr/history", label: "Request History" },
        ]}
      />

      <CoinChipLegend />

      <div className="flex items-start gap-2.5 rounded-xl border border-[#F6D8DD] bg-[#FDF2F4]/55 px-4 py-2.5 text-xs text-[#4B5563]">
        <Footprints className="mt-0.5 h-4 w-4 shrink-0 text-[#C9687A]" />
        <p>
          <strong className="text-[#111827]">GR ↔ Cashier Flow:</strong> Enter amount → coins auto-fill → send to Cashier as{" "}
          <strong className="text-amber-800">Pending</strong>. Once Cashier issues physical coins, open{" "}
          <Link href="/gr/handover" className="font-bold text-[#A84D5F] underline">Handover Queue</Link> to hand coins to the member and <strong>start their play timer</strong>.
        </p>
      </div>

      <GrChipRequestsSection mode="form" />
    </div>
  );
}

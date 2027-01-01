"use client";

import * as React from "react";
import { PageHeader } from "@/components/ui";
import { CashierFloorTokensSection } from "@/features/tokens/DealerTokensSection";
import { SectionNavPills } from "@/features/gr/ChipCustodyShared";

export default function GrFloorPage() {
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
      <PageHeader
        title="Table Balances (Legacy Wallet Ledger)"
        description="Wallet-to-table token coordination (100 = 1 token) preserved separately from physical 6-coin chip requests."
        breadcrumbs={[{ label: "Game Runner (GR)", href: "/gr" }, { label: "Table Balances" }]}
      />

      <SectionNavPills
        items={[
          { href: "/gr", label: "New Chip Request" },
          { href: "/gr/history", label: "Request History" },
          { href: "/gr/floor", label: "Table Balances" },
        ]}
      />

      <CashierFloorTokensSection mode="gr" />
    </div>
  );
}

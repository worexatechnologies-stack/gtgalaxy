"use client";

import * as React from "react";
import { PageHeader } from "@/components/ui";
import { CashierChipRequestsPanel } from "@/features/cashier/CashierChipRequestsPanel";
import { CashierChipCustodyPanel } from "@/features/cashier/CashierChipCustodyPanel";
import { CashierNavPills } from "@/features/cashier/CashierDashboardView";

export default function CashierIssuePage() {
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
      <PageHeader
        title="Issue Physical Coins to GR"
        description="Count approved chips against live vault stock, generate unique CI transaction IDs, and hand coins to GR to start each player's play timer."
        breadcrumbs={[{ label: "Cashier", href: "/cashier" }, { label: "Issue to GR" }]}
      />
      <CashierNavPills />
      <CashierChipRequestsPanel mode="issue" />
      <CashierChipCustodyPanel mode="issues" />
    </div>
  );
}

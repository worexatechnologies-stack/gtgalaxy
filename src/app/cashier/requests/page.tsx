"use client";

import * as React from "react";
import { PageHeader } from "@/components/ui";
import { CashierChipRequestsPanel } from "@/features/cashier/CashierChipRequestsPanel";
import { CashierNavPills } from "@/features/cashier/CashierDashboardView";

export default function CashierRequestsPage() {
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
      <PageHeader
        title="Incoming GR Chip Requests"
        description="Inspect exact player, table, seat, coin denominations, payment method (Cash/UPI) and reference before verifying payment."
        breadcrumbs={[{ label: "Cashier", href: "/cashier" }, { label: "GR Requests" }]}
      />
      <CashierNavPills />
      <CashierChipRequestsPanel mode="requests" />
    </div>
  );
}

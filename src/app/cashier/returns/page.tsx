"use client";

import * as React from "react";
import { PageHeader } from "@/components/ui";
import { CashierChipCustodyPanel } from "@/features/cashier/CashierChipCustodyPanel";
import { CashierNavPills } from "@/features/cashier/CashierDashboardView";

export default function CashierReturnsPage() {
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
      <PageHeader
        title="Leftover Chip Returns & Reconciliation"
        description="Physically count leftover coins submitted by GR, credit Keep-in-Balance or authorized Cash Payouts, and hold mismatches for supervisor approval."
        breadcrumbs={[{ label: "Cashier", href: "/cashier" }, { label: "Leftover Returns" }]}
      />
      <CashierNavPills />
      <CashierChipCustodyPanel mode="returns" />
    </div>
  );
}

"use client";

import * as React from "react";
import { PageHeader } from "@/components/ui";
import { CashierTokensSection } from "@/features/tokens/CashierTokensSection";
import { CashierFloorTokensSection } from "@/features/tokens/DealerTokensSection";
import { CashierNavPills } from "@/features/cashier/CashierDashboardView";

export default function CashierWalletPage() {
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
      <PageHeader
        title="Wallet Ledger (Legacy 100 = 1 Token)"
        description="Existing member token balances & floor token ledger preserved separately from the 6-denomination physical chip custody flow."
        breadcrumbs={[{ label: "Cashier", href: "/cashier" }, { label: "Wallet Ledger" }]}
      />
      <CashierNavPills />
      <CashierTokensSection />
      <CashierFloorTokensSection mode="cashier" />
    </div>
  );
}

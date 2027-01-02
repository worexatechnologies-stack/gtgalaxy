"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { CashierChipCustodyPanel } from "@/features/cashier/CashierChipCustodyPanel";

export default function CashierReturnsPage() {
  return (
    <div className="mx-auto w-full max-w-[1480px] space-y-4 pb-8">
      <PageHeader
        title="Physical Coin Returns (Legacy Archive)"
        description="For active GR Off Loading Cash/Wallet payouts (WD-...), open Off Loading Payouts. Legacy RET-... physical returns remain below."
        breadcrumbs={[{ label: "Cashier", href: "/cashier" }, { label: "Legacy Returns" }]}
        actions={
          <Link
            href="/cashier/statements"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#C9687A] px-3.5 text-xs font-bold text-white transition hover:bg-[#A84D5F]"
          >
            <span>Open Off Loading Payouts (WD)</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      />
      <CashierChipCustodyPanel mode="returns" />
    </div>
  );
}

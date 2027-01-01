"use client";

import * as React from "react";
import { PageHeader } from "@/components/ui";
import { GrChipRequestsSection } from "@/features/gr/GrChipRequestsSection";
import { SectionNavPills } from "@/features/gr/ChipCustodyShared";

export default function GrHistoryPage() {
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
      <PageHeader
        title="GR Chip Request History"
        description="Track every CR-ID chip request, extra mid-session request, Cashier payment verification status, and linked CI-issue code."
        breadcrumbs={[{ label: "Game Runner (GR)", href: "/gr" }, { label: "Request History" }]}
      />

      <SectionNavPills
        items={[
          { href: "/gr", label: "New Chip Request" },
          { href: "/gr/handover", label: "Handover Queue" },
          { href: "/gr/returns", label: "Leftover Return" },
          { href: "/gr/history", label: "Request History" },
        ]}
      />

      <GrChipRequestsSection mode="history" />
    </div>
  );
}

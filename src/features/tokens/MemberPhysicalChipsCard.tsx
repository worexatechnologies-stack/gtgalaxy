"use client";

import * as React from "react";
import { ChevronDown, ChevronUp, Coins, History } from "lucide-react";
import { Card, CardContent, StatusBadge } from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { PokerChipIcon } from "./ChipTokenVisual";
import {
  CHIP_REQUEST_STATUS_META,
  chipsToCash,
  denomToTone,
  formatIstDateTime,
  type ChipRequestDenominationItem,
  type ChipRequestStatus,
} from "@/features/gr/chipRequestTypes";
import { formatChips, inrToChips } from "@/lib/currencyDisplay";
import { RETURN_STATUS_META } from "@/features/gr/ChipCustodyShared";

interface MyPhysicalChipSummary {
  totalRequestedInr: number;
  totalVerifiedInr: number;
  totalIssuedInr: number;
  totalConfirmedInr: number;
  totalReturnedInr: number;
  expectedInPlayInr: number;
  balanceInr?: number;
  totalBonusInr?: number;
  pendingRequests: number;
  awaitingIssueCount: number;
}

interface MyPhysicalChipRequest {
  id: string;
  requestCode: string;
  tableLabel: string;
  seatLabels: string[];
  isExtraRequest: boolean;
  paymentMethod: "CASH" | "UPI" | "BALANCE";
  paymentReference: string | null;
  status: ChipRequestStatus;
  items: ChipRequestDenominationItem[];
  totalChipValueInr: number;
  totalChipCount: number;
  issueCode: string | null;
  grHandedAt?: string | null;
  dealerConfirmedAt: string | null;
  createdAt: string;
}

interface MyPhysicalChipReturn {
  id: string;
  returnCode: string;
  tableLabel: string;
  status: "PENDING_COUNT" | "DISCREPANCY_HOLD" | "CLOSED" | "REJECTED";
  dealerTotalInr: number;
  countedTotalInr: number | null;
  discrepancyInr: number | null;
  items: ChipRequestDenominationItem[];
  createdAt: string;
}

const EMPTY_SUMMARY: MyPhysicalChipSummary = {
  totalRequestedInr: 0,
  totalVerifiedInr: 0,
  totalIssuedInr: 0,
  totalConfirmedInr: 0,
  totalReturnedInr: 0,
  expectedInPlayInr: 0,
  pendingRequests: 0,
  awaitingIssueCount: 0,
};

export function MemberPhysicalChipsCard() {
  const [summary, setSummary] = React.useState<MyPhysicalChipSummary>(EMPTY_SUMMARY);
  const [requests, setRequests] = React.useState<MyPhysicalChipRequest[]>([]);
  const [returns, setReturns] = React.useState<MyPhysicalChipReturn[]>([]);
  const [showDetails, setShowDetails] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const res = await fetch("/api/chip-custody/my", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        summary?: MyPhysicalChipSummary;
        requests?: MyPhysicalChipRequest[];
        returns?: MyPhysicalChipReturn[];
      };
      if (data.summary) setSummary(data.summary);
      setRequests(data.requests ?? []);
      setReturns(data.returns ?? []);
    } catch {
      // Non-blocking
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  useRealtimeRefresh(
    ["chip-requests.updated", "chip-custody.updated", "tokens.updated"],
    load
  );

  if (requests.length === 0 && returns.length === 0) return null;

  return (
    <Card className="w-full overflow-hidden rounded-2xl border-[#F0B8C2] bg-white shadow-[0_6px_22px_-10px_rgba(15,23,42,0.10)]">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#111827] px-4 py-3 text-white sm:px-5">
        <div className="flex items-center gap-2.5">
          <Coins className="h-5 w-5 text-[#F0B8C2]" />
          <div>
            <h2 className="text-sm font-semibold sm:text-base">
              My Physical Chip Requests &amp; Custody
            </h2>
            <p className="text-[11px] text-white/75">
              Live 6-coin status from GR ↔ Cashier (Saved Balance: {formatChips(inrToChips(summary.balanceInr ?? 0))} · Bonus: {formatChips(inrToChips(summary.totalBonusInr ?? 0))})
            </p>
          </div>
        </div>
        {summary.awaitingIssueCount > 0 ? (
          <StatusBadge
            label={`${summary.awaitingIssueCount} Verified · Awaiting Issue`}
            variant="info"
          />
        ) : summary.pendingRequests > 0 ? (
          <StatusBadge
            label={`${summary.pendingRequests} Pending Verification`}
            variant="warning"
          />
        ) : (
          <StatusBadge label="Synced" variant="success" />
        )}
      </div>

      <CardContent className="space-y-3.5 p-4 sm:p-5">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3">
            <p className="text-[10px] font-semibold uppercase text-[#6B7280]">Requested</p>
            <p className="mt-1 font-mono text-base font-extrabold text-[#111827] tabular-nums">
              {formatChips(inrToChips(summary.totalRequestedInr))}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
            <p className="text-[10px] font-semibold uppercase text-emerald-900">Verified</p>
            <p className="mt-1 font-mono text-base font-extrabold text-emerald-950 tabular-nums">
              {formatChips(inrToChips(summary.totalVerifiedInr))}
            </p>
          </div>
          <div className="rounded-xl border border-[#F0B8C2] bg-[#FDF2F4]/70 p-3">
            <p className="text-[10px] font-semibold uppercase text-[#A84D5F]">Issued</p>
            <p className="mt-1 font-mono text-base font-extrabold text-[#111827] tabular-nums">
              {formatChips(inrToChips(summary.totalIssuedInr))}
            </p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
            <p className="text-[10px] font-semibold uppercase text-amber-900">In Play (Est.)</p>
            <p className="mt-1 font-mono text-base font-extrabold text-amber-950 tabular-nums">
              {formatChips(inrToChips(summary.expectedInPlayInr))}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowDetails((prev) => !prev)}
          className="flex w-full items-center justify-between rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#111827] transition hover:border-[#C9687A] cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <History className="h-3.5 w-3.5 text-[#C9687A]" />
            Chip Requests &amp; Returns ({requests.length + returns.length})
          </span>
          {showDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {showDetails && (
          <div className="divide-y divide-[#E5E7EB] overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]">
            {requests.map((req) => {
              const meta = CHIP_REQUEST_STATUS_META[req.status];
              return (
                <div key={req.id} className="space-y-1.5 px-3.5 py-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-bold text-[#A84D5F]">
                        {req.requestCode}
                      </span>
                      {req.isExtraRequest && (
                        <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                          EXTRA
                        </span>
                      )}
                      <StatusBadge label={meta.label} variant={meta.variant} />
                      {req.issueCode && (
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                          {req.issueCode}
                          {req.grHandedAt ? " · Handed to You" : " · With GR"}
                        </span>
                      )}
                    </div>
                    <span className="font-mono font-extrabold text-[#111827]">
                      {formatChips(req.totalChipValueInr)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {req.items.map((it) => (
                      <span
                        key={it.denomination}
                        className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-2 py-0.5 text-[10px] font-semibold"
                      >
                        <PokerChipIcon
                          tone={denomToTone(it.denomination)}
                          label=""
                          size="sm"
                          className="h-3.5 w-3.5"
                        />
                        {it.quantity}× {it.denomination.toLocaleString("en-IN")}
                      </span>
                    ))}
                  </div>
                  <p className="text-[10px] text-[#6B7280]">
                    {req.tableLabel} · {req.paymentMethod === "BALANCE" ? "Club Balance" : req.paymentMethod} · {formatIstDateTime(req.createdAt)}
                  </p>
                </div>
              );
            })}

            {returns.map((ret) => {
              const meta = RETURN_STATUS_META[ret.status];
              return (
                <div key={ret.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3 text-xs">
                  <div>
                    <span className="font-mono font-bold text-[#111827]">{ret.returnCode}</span>{" "}
                    <StatusBadge label={`Return · ${meta.label}`} variant={meta.variant} />
                    <p className="mt-0.5 text-[10px] text-[#6B7280]">
                      {ret.tableLabel} · {formatIstDateTime(ret.createdAt)}
                    </p>
                  </div>
                  <span className="font-mono font-bold text-[#111827]">
                    {formatChips(ret.countedTotalInr ?? ret.dealerTotalInr)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

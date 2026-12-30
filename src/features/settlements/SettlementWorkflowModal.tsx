"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CreditCard,
  History,
  Lock,
  Scale,
  ShieldX,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  ConfirmDialog,
  Input,
  Modal,
  Select,
  StatusBadge,
} from "@/components/ui";
import { CHIP_DENOMINATIONS } from "@/features/chips/constants";
import { computeCountsTotal } from "@/store/useDealerRunnerStore";
import {
  useAuthStore,
  useChipsCashierStore,
  useClubOperationsStore,
  useDealerRunnerStore,
  usePlayersStore,
  useSettlementsStore,
} from "@/store";
import type {
  ChipDenomination,
  DenominationCounts,
  PlayerSettlementRecord,
} from "@/types";
import { formatINR } from "@/utils";
import { SETTLEMENT_STATUS_META } from "./constants";

export interface SettlementWorkflowModalProps {
  open: boolean;
  onClose: () => void;
  settlementId: string | null;
}

function DenominationInputsGrid({
  counts,
  onChange,
  title,
}: {
  counts: DenominationCounts;
  onChange: (denom: ChipDenomination, value: number) => void;
  title: string;
}) {
  const total = computeCountsTotal(counts);
  const totalChips =
    (counts[50] ?? 0) +
    (counts[100] ?? 0) +
    (counts[500] ?? 0) +
    (counts[1000] ?? 0) +
    (counts[5000] ?? 0) +
    (counts[25000] ?? 0);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#4B5563]">
          {title}
        </p>
        <span className="font-mono text-xs font-bold text-[#A84D5F] tabular-nums">
          {totalChips} chips = {formatINR(total)}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {CHIP_DENOMINATIONS.map((denom) => (
          <div
            key={denom}
            className="rounded-xl border border-[#F6D8DD] bg-[#FEF2F2] p-2.5 space-y-1.5"
          >
            <p className="font-mono text-xs font-bold text-[#A84D5F]">
              {formatINR(denom)}
            </p>
            <Input
              aria-label={`Quantity for ${denom}`}
              type="number"
              min={0}
              value={String(counts[denom])}
              onChange={(e) =>
                onChange(denom, Math.max(0, Math.floor(Number(e.target.value) || 0)))
              }
              className="font-mono h-8 text-xs"
            />
            <p className="font-mono text-[10px] text-[#4B5563] text-right tabular-nums">
              {formatINR(counts[denom] * denom)}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function SettlementWorkflowBody({
  settlement,
  onClose,
}: {
  settlement: PlayerSettlementRecord;
  onClose: () => void;
}) {
  const user = useAuthStore((s) => s.user);
  const transactions = useChipsCashierStore((s) => s.transactions);
  const returnSettlementCountsToVault = useChipsCashierStore(
    (s) => s.returnSettlementCountsToVault
  );
  const completeSeatSettlementAndUnseat = useClubOperationsStore(
    (s) => s.completeSeatSettlementAndUnseat
  );
  const entries = useClubOperationsStore((s) => s.entries);
  const endActiveSessionForPlayer = useDealerRunnerStore(
    (s) => s.endActiveSessionForPlayer
  );
  const updatePlayerStatus = usePlayersStore((s) => s.updatePlayerStatus);
  const recordClubCheckOut = usePlayersStore((s) => s.recordClubCheckOut);
  const recordPlayerSettlement = usePlayersStore(
    (s) => s.recordPlayerSettlement
  );
  const addPlayerGameSession = usePlayersStore((s) => s.addPlayerGameSession);

  const submitDraftSettlement = useSettlementsStore(
    (s) => s.submitDraftSettlement
  );
  const recordManagerChipCount = useSettlementsStore(
    (s) => s.recordManagerChipCount
  );
  const submitRunnerSettlementVerification = useSettlementsStore(
    (s) => s.submitRunnerSettlementVerification
  );
  const resolveDisputedOrRejected = useSettlementsStore(
    (s) => s.resolveDisputedOrRejected
  );
  const cashierApproveSettlement = useSettlementsStore(
    (s) => s.cashierApproveSettlement
  );
  const cashierRejectSettlement = useSettlementsStore(
    (s) => s.cashierRejectSettlement
  );
  const recordDemoPayoutHandover = useSettlementsStore(
    (s) => s.recordDemoPayoutHandover
  );
  const recordCollectionConfirmation = useSettlementsStore(
    (s) => s.recordCollectionConfirmation
  );
  const completeSettlement = useSettlementsStore(
    (s) => s.completeSettlement
  );

  const actor = {
    name: user?.name ?? "Club Operator",
    role: user?.roleLabel ?? "Staff",
  };

  const canActManager =
    user?.role === "RECEPTIONIST" || user?.role === "SUPER_ADMIN";
  const canActRunner =
    user?.role === "CHIP_RUNNER" || user?.role === "SUPER_ADMIN";
  const canActCashier =
    user?.role === "CASHIER" || user?.role === "SUPER_ADMIN";

  const [counts, setCounts] = React.useState<DenominationCounts>(
    () => settlement.returnedCounts
  );
  const [actionNote, setActionNote] = React.useState("");
  const [rejectReason, setRejectReason] = React.useState("");
  const [payoutMethod, setPayoutMethod] = React.useState<
    "Demo Cash Handover" | "Demo Cage Voucher" | "No Payout Due"
  >("Demo Cash Handover");
  const [payoutRef, setPayoutRef] = React.useState(
    `CSH-${settlement.id.replace("SET-", "")}`
  );
  const [collectionBy, setCollectionBy] = React.useState(settlement.playerName);
  const [postDestination, setPostDestination] = React.useState<
    "LOUNGE" | "CHECKED_OUT"
  >("LOUNGE");

  const [confirmAction, setConfirmAction] = React.useState<
    | null
    | "MANAGER_COUNT"
    | "RUNNER_VERIFY"
    | "RUNNER_DISPUTE"
    | "CASHIER_APPROVE"
    | "CASHIER_REJECT"
    | "PAYOUT_HANDOVER"
    | "COMPLETE"
  >(null);

  const linkedChipTransactions = React.useMemo(
    () =>
      transactions.filter(
        (tx) =>
          tx.playerId === settlement.playerId &&
          tx.tableId === settlement.tableId
      ),
    [transactions, settlement.playerId, settlement.tableId]
  );

  const statusMeta = SETTLEMENT_STATUS_META[settlement.status];

  const handleDenomChange = (denom: ChipDenomination, value: number) => {
    setCounts((prev) => ({ ...prev, [denom]: value }));
  };

  const executeConfirmedAction = () => {
    if (!confirmAction) return;
    const currentAction = confirmAction;
    setConfirmAction(null);

    if (currentAction === "MANAGER_COUNT") {
      const res =
        settlement.status === "DISPUTED" || settlement.status === "REJECTED"
          ? resolveDisputedOrRejected({
              settlementId: settlement.id,
              counts,
              actor,
              notes: actionNote,
            })
          : recordManagerChipCount({
              settlementId: settlement.id,
              counts,
              actor,
              notes: actionNote,
            });
      if (!res.success) {
        toast.error(res.error ?? "Failed to record manager count.");
        return;
      }
      toast.success("Manager chip count recorded → Awaiting Verification.");
      setActionNote("");
      return;
    }

    if (currentAction === "RUNNER_VERIFY" || currentAction === "RUNNER_DISPUTE") {
      const isDisputed = currentAction === "RUNNER_DISPUTE";
      const res = submitRunnerSettlementVerification({
        settlementId: settlement.id,
        counts,
        isDisputed,
        actor,
        notes: actionNote,
      });
      if (!res.success) {
        toast.error(res.error ?? "Verification failed.");
        return;
      }
      if (isDisputed || computeCountsTotal(counts) !== settlement.finalChipValue) {
        toast.warning("Settlement marked as Disputed for Manager review.");
      } else {
        toast.success("Chip Runner verified → Awaiting Cashier Approval.");
      }
      setActionNote("");
      return;
    }

    if (currentAction === "CASHIER_APPROVE") {
      const res = cashierApproveSettlement({
        settlementId: settlement.id,
        actor,
        notes: actionNote,
      });
      if (!res.success) {
        toast.error(res.error ?? "Cashier approval blocked.");
        return;
      }
      toast.success("Cashier approved settlement.");
      setActionNote("");
      return;
    }

    if (currentAction === "CASHIER_REJECT") {
      const res = cashierRejectSettlement({
        settlementId: settlement.id,
        reason: rejectReason,
        actor,
      });
      if (!res.success) {
        toast.error(res.error ?? "Rejection blocked.");
        return;
      }
      toast.error("Settlement rejected by Cashier.");
      setRejectReason("");
      return;
    }

    if (currentAction === "PAYOUT_HANDOVER") {
      const res = recordDemoPayoutHandover({
        settlementId: settlement.id,
        payoutMethod,
        payoutReference: payoutRef,
        actor,
        notes: actionNote,
      });
      if (!res.success) {
        toast.error(res.error ?? "Failed to record demo payout handover.");
        return;
      }
      toast.success("Demo payout handover recorded → Paid.");
      setActionNote("");
      return;
    }

    if (currentAction === "COMPLETE") {
      const res = completeSettlement({
        settlementId: settlement.id,
        actor,
        notes: actionNote,
      });

      if (!res.success || !res.settlement) {
        toast.error(res.error ?? "Cannot complete settlement.");
        return;
      }

      // 1. Release seat & update table availability + seating history
      completeSeatSettlementAndUnseat({
        tableId: settlement.tableId,
        seatNumber: settlement.seatNumber,
        cashOutAmount: settlement.finalChipValue,
        performedBy: actor.name,
        postUnseatDestination: postDestination,
        notes: `Completed ${settlement.id} (${formatINR(settlement.finalChipValue)}).`,
      });

      // 2. End active dealer session automatically
      const endedSession = endActiveSessionForPlayer({
        playerId: settlement.playerId,
        tableId: settlement.tableId,
        performedBy: actor.name,
      });

      // 3. Return counted chips to vault inventory
      returnSettlementCountsToVault(settlement.returnedCounts);

      // 4. Update player status & settlement/game history
      const nowIso = new Date().toISOString();
      const nowDate = nowIso.slice(0, 10);
      const nowTime = nowIso.slice(11, 16);

      recordPlayerSettlement({
        playerId: settlement.playerId,
        settlementId: settlement.id,
        shiftDate: nowDate,
        totalBuyIn:
          settlement.originalChipIssuance +
          settlement.additionalChipTransactionsTotal,
        totalCashOut: settlement.finalChipValue,
      });

      if (endedSession && settlement.playerId.startsWith("PK-")) {
        addPlayerGameSession({
          playerId: settlement.playerId,
          tableName: `Table #${settlement.tableNumber} · ${settlement.tableName}`,
          gameType: "Poker Session",
          stakes: "Club Table",
          seatNumber: settlement.seatNumber,
          buyInTotal: settlement.originalChipIssuance,
          duration: `${Math.max(15, endedSession.handsPlayed * 2)}m`,
        });
      }

      if (postDestination === "CHECKED_OUT") {
        const entry = entries.find(
          (e) => e.playerId.toLowerCase() === settlement.playerId.toLowerCase()
        );
        recordClubCheckOut({
          playerId: settlement.playerId,
          restoreStatus: entry?.previousPlayerStatus ?? "ACTIVE",
          checkOutAt: `${nowDate} ${nowTime}`,
        });
      } else {
        updatePlayerStatus(settlement.playerId, "INSIDE_CLUB");
      }

      toast.success(
        `Settlement ${settlement.id} Completed! Seat ${settlement.seatNumber} released and active session ended.`
      );
      onClose();
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Top 11-field Snapshot Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 p-3">
          <p className="text-[#4B5563]">Player</p>
          <p className="mt-1 font-semibold text-[#111827]">
            {settlement.playerName}
          </p>
          <p className="font-mono text-[11px] text-[#4B5563]">
            {settlement.playerId}
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 p-3">
          <p className="text-[#4B5563]">Table & Seat</p>
          <p className="mt-1 font-semibold text-[#111827]">
            Table #{settlement.tableNumber} · Seat {settlement.seatNumber}
          </p>
          <p className="text-[11px] text-[#4B5563]">{settlement.tableName}</p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 p-3">
          <p className="text-[#4B5563]">Original + Additional</p>
          <p className="mt-1 font-mono font-semibold text-[#111827]">
            {formatINR(settlement.originalChipIssuance)} +{" "}
            {formatINR(settlement.additionalChipTransactionsTotal)}
          </p>
          <p className="text-[11px] text-[#4B5563]">
            {settlement.additionalChipTransactionsCount} additional tx(s)
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 p-3">
          <p className="text-[#4B5563]">Final Chip Value</p>
          <p className="mt-1 font-mono text-base font-bold text-[#A84D5F]">
            {formatINR(settlement.finalChipValue)}
          </p>
          <StatusBadge label={statusMeta.label} variant={statusMeta.variant} />
        </div>
      </div>

      {/* Verification Badges Row */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-[#E5E7EB] p-3 flex items-center justify-between gap-2">
          <div>
            <p className="text-[#4B5563]">Manager Verification</p>
            <p className="mt-0.5 font-semibold text-[#111827]">
              {settlement.managerVerification.verified
                ? `${settlement.managerVerification.actorName} (${formatINR(settlement.managerVerification.totalValue ?? 0)})`
                : "Pending Manager Count"}
            </p>
          </div>
          <StatusBadge
            label={
              settlement.managerVerification.verified ? "Verified" : "Pending"
            }
            variant={
              settlement.managerVerification.verified ? "success" : "warning"
            }
          />
        </div>

        <div className="rounded-xl border border-[#E5E7EB] p-3 flex items-center justify-between gap-2">
          <div>
            <p className="text-[#4B5563]">Chip Runner Verification</p>
            <p className="mt-0.5 font-semibold text-[#111827]">
              {settlement.chipRunnerVerification.verified
                ? `${settlement.chipRunnerVerification.actorName} (${formatINR(settlement.chipRunnerVerification.totalValue ?? 0)})`
                : settlement.status === "DISPUTED"
                  ? "Discrepancy Flagged"
                  : "Pending Runner Count"}
            </p>
          </div>
          <StatusBadge
            label={
              settlement.chipRunnerVerification.verified
                ? "Verified"
                : settlement.status === "DISPUTED"
                  ? "Disputed"
                  : "Pending"
            }
            variant={
              settlement.chipRunnerVerification.verified
                ? "success"
                : settlement.status === "DISPUTED"
                  ? "danger"
                  : "warning"
            }
          />
        </div>
      </div>

      {/* Seat Lock Notice until COMPLETED */}
      {!settlement.seatReleased && (
        <div className="flex items-center gap-2.5 rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] px-3.5 py-2.5 text-[#A84D5F]">
          <Lock className="h-4 w-4 shrink-0 text-[#C9687A]" />
          <span>
            <strong>Seat Locked:</strong> Seat {settlement.seatNumber} on Table #
            {settlement.tableNumber} will only release automatically once all
            verifications, payout handover, and collection confirmation complete.
          </span>
        </div>
      )}

      {/* STAGE ACTIONS */}
      {settlement.status === "DRAFT" && (
        <div className="rounded-xl border border-[#E5E7EB] p-4 space-y-3">
          <p className="font-semibold text-[#111827]">
            Step 2: Submit Draft Settlement
          </p>
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="primary"
              disabled={!canActManager}
              onClick={() => {
                const res = submitDraftSettlement(settlement.id, actor);
                if (res.success) toast.success("Settlement submitted.");
              }}
            >
              Submit Settlement
            </Button>
          </div>
        </div>
      )}

      {(settlement.status === "SUBMITTED" ||
        settlement.status === "DISPUTED" ||
        settlement.status === "REJECTED") && (
        <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/50 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-[#111827]">
              {settlement.status === "DISPUTED" ||
              settlement.status === "REJECTED"
                ? "Reconcile & Resubmit Manager Chip Count"
                : "Step 3: Manager Records Returned Chip Counts"}
            </p>
            {!canActManager && (
              <StatusBadge
                label="Receptionist / Admin Only"
                variant="neutral"
                dot={false}
              />
            )}
          </div>

          {(settlement.disputeReason || settlement.rejectionReason) && (
            <div className="rounded-lg border border-[#F6D8DD] bg-[#FEF2F2] px-3 py-2 text-[#A84D5F]">
              <strong>Issue Note:</strong>{" "}
              {settlement.disputeReason ?? settlement.rejectionReason}
            </div>
          )}

          <DenominationInputsGrid
            title="Returned Chips Breakdown"
            counts={counts}
            onChange={handleDenomChange}
          />

          <Input
            label="Manager Count Note (Optional)"
            value={actionNote}
            onChange={(e) => setActionNote(e.target.value)}
            placeholder="e.g. Rack verified at Seat 5"
          />

          <div className="flex justify-end">
            <Button
              variant="gold"
              disabled={!canActManager}
              leftIcon={<ClipboardCheck className="h-4 w-4" />}
              onClick={() => setConfirmAction("MANAGER_COUNT")}
            >
              Record Count & Send to Chip Runner
            </Button>
          </div>
        </div>
      )}

      {settlement.status === "AWAITING_VERIFICATION" && (
        <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/50 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-[#111827]">
              Step 4: Chip Runner Independent Verification
            </p>
            {!canActRunner && (
              <StatusBadge
                label="Chip Runner / Admin Only"
                variant="neutral"
                dot={false}
              />
            )}
          </div>

          <div className="flex items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#F8FAFC]/70 px-3.5 py-2">
            <span>Manager Recorded Total:</span>
            <span className="font-mono font-bold text-[#A84D5F]">
              {settlement.returnedChipCountTotal} chips ={" "}
              {formatINR(settlement.finalChipValue)}
            </span>
          </div>

          <DenominationInputsGrid
            title="Chip Runner Independent Count"
            counts={counts}
            onChange={handleDenomChange}
          />

          <Input
            label="Verification / Dispute Note"
            value={actionNote}
            onChange={(e) => setActionNote(e.target.value)}
            placeholder="Required if flagging a discrepancy..."
          />

          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="danger"
              disabled={!canActRunner}
              leftIcon={<AlertTriangle className="h-4 w-4" />}
              onClick={() => {
                if (!actionNote.trim()) {
                  toast.error("Enter a note describing the discrepancy.");
                  return;
                }
                setConfirmAction("RUNNER_DISPUTE");
              }}
            >
              Flag Discrepancy
            </Button>
            <Button
              variant="primary"
              disabled={
                !canActRunner ||
                computeCountsTotal(counts) !== settlement.finalChipValue
              }
              leftIcon={<CheckCircle2 className="h-4 w-4 text-[#C9687A]" />}
              onClick={() => setConfirmAction("RUNNER_VERIFY")}
            >
              Confirm Independent Verification
            </Button>
          </div>
        </div>
      )}

      {settlement.status === "AWAITING_CASHIER_APPROVAL" && (
        <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/50 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-[#111827]">
              Steps 5–7: Cashier Transaction Check & Approval
            </p>
            {!canActCashier && (
              <StatusBadge
                label="Cashier / Admin Only"
                variant="neutral"
                dot={false}
              />
            )}
          </div>

          <div className="rounded-lg border border-[#F6D8DD] bg-[#FEF2F2] p-3 space-y-2">
            <p className="font-semibold text-[#111827]">
              Linked Chip Issuance & Rebuy Records ({linkedChipTransactions.length})
            </p>
            {linkedChipTransactions.length === 0 ? (
              <p className="text-[#4B5563]">
                Original buy-in {formatINR(settlement.originalChipIssuance)}; no
                additional mid-session rebuy requests recorded.
              </p>
            ) : (
              <ul className="divide-y divide-[#FDF2F4]">
                {linkedChipTransactions.map((tx) => (
                  <li
                    key={tx.id}
                    className="flex items-center justify-between py-1.5"
                  >
                    <span>
                      <strong className="font-mono">{tx.id}</strong> ·{" "}
                      {tx.quantity} × {formatINR(tx.denomination)} (
                      {tx.paymentMethod ?? "Pending"})
                    </span>
                    <span className="font-mono font-semibold">
                      {formatINR(tx.totalValue)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Cashier Approval Note (Optional)"
              value={actionNote}
              onChange={(e) => setActionNote(e.target.value)}
              placeholder="e.g. Verified all cage buy-ins & runner count"
            />
            <Input
              label="Rejection Reason (Required if Rejecting)"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Pending cage marker balance mismatch"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="danger"
              disabled={!canActCashier}
              leftIcon={<ShieldX className="h-4 w-4" />}
              onClick={() => {
                if (rejectReason.trim().length < 4) {
                  toast.error("Enter a rejection reason first.");
                  return;
                }
                setConfirmAction("CASHIER_REJECT");
              }}
            >
              Reject Settlement
            </Button>
            <Button
              variant="primary"
              disabled={!canActCashier}
              leftIcon={<CheckCircle2 className="h-4 w-4 text-[#C9687A]" />}
              onClick={() => setConfirmAction("CASHIER_APPROVE")}
            >
              Approve Settlement
            </Button>
          </div>
        </div>
      )}

      {(settlement.status === "PAYMENT_READY" ||
        (settlement.status === "APPROVED" && settlement.finalChipValue > 0)) && (
        <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/40 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-[#111827]">
              Step 8: Record Demo Payout Handover ({formatINR(settlement.finalChipValue)})
            </p>
            {!canActCashier && (
              <StatusBadge
                label="Cashier / Admin Only"
                variant="neutral"
                dot={false}
              />
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Demo Payout Method"
              value={payoutMethod}
              onChange={(e) =>
                setPayoutMethod(
                  e.target.value as
                    | "Demo Cash Handover"
                    | "Demo Cage Voucher"
                    | "No Payout Due"
                )
              }
              options={[
                { value: "Demo Cash Handover", label: "Demo Cash Handover" },
                { value: "Demo Cage Voucher", label: "Demo Cage Voucher" },
              ]}
            />
            <Input
              label="Demo Handover Reference"
              required
              value={payoutRef}
              onChange={(e) => setPayoutRef(e.target.value)}
            />
          </div>

          <div className="flex justify-end">
            <Button
              variant="gold"
              disabled={!canActCashier || payoutRef.trim().length < 3}
              leftIcon={<CreditCard className="h-4 w-4" />}
              onClick={() => setConfirmAction("PAYOUT_HANDOVER")}
            >
              Record Demo Cash Handover
            </Button>
          </div>
        </div>
      )}

      {(settlement.status === "PAID" ||
        (settlement.status === "APPROVED" && settlement.finalChipValue === 0)) && (
        <div className="rounded-xl border border-[#F0B8C2] bg-[#FDF2F4]/60 p-4 space-y-4">
          <p className="font-semibold text-[#111827]">
            Steps 9 & 10: Collection Confirmation & Complete Settlement
          </p>

          {!settlement.collectionConfirmed ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Collected / Acknowledged By"
                  value={collectionBy}
                  onChange={(e) => setCollectionBy(e.target.value)}
                />
                <Input
                  label="Collection Note (Optional)"
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                  placeholder="e.g. Player signed cage receipt"
                />
              </div>
              <div className="flex justify-end">
                <Button
                  variant="primary"
                  disabled={!collectionBy.trim()}
                  onClick={() => {
                    const res = recordCollectionConfirmation({
                      settlementId: settlement.id,
                      confirmedBy: collectionBy,
                      actor,
                      notes: actionNote,
                    });
                    if (res.success) {
                      toast.success("Collection confirmation recorded.");
                      setActionNote("");
                    } else {
                      toast.error(res.error ?? "Unable to confirm collection.");
                    }
                  }}
                >
                  Record Collection Confirmation
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-lg border border-[#F0B8C2] bg-[#FEF2F2] px-3.5 py-2.5">
                <span className="text-[#A84D5F] font-medium">
                  Collection confirmed by {settlement.collectionConfirmedBy} (
                  {settlement.collectionConfirmedAt})
                </span>
                <StatusBadge label="Ready to Complete" variant="success" />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label="Post-Unseat Player Destination"
                  value={postDestination}
                  onChange={(e) =>
                    setPostDestination(
                      e.target.value as "LOUNGE" | "CHECKED_OUT"
                    )
                  }
                  options={[
                    {
                      value: "LOUNGE",
                      label: "Return to Lounge (Inside Club)",
                    },
                    {
                      value: "CHECKED_OUT",
                      label: "Check Out of Club",
                    },
                  ]}
                />
                <Input
                  label="Completion Note (Optional)"
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                  placeholder="Final settlement note..."
                />
              </div>

              <div className="flex justify-end">
                <Button
                  variant="gold"
                  leftIcon={<Scale className="h-4 w-4" />}
                  onClick={() => setConfirmAction("COMPLETE")}
                >
                  Complete Settlement & Unseat Player
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Audit History */}
      <div className="space-y-2.5">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#4B5563]">
          <History className="h-4 w-4 text-[#A84D5F]" />
          Settlement Audit History ({settlement.auditHistory.length})
        </p>
        <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
          {[...settlement.auditHistory].reverse().map((item) => {
            const meta = SETTLEMENT_STATUS_META[item.status];
            return (
              <div
                key={item.id}
                className="flex items-start gap-2.5 rounded-xl border border-[#F6D8DD] bg-[#FEF2F2] p-3"
              >
                <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6B7280]" />
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#111827]">
                        {item.actionLabel}
                      </span>
                      <StatusBadge label={meta.label} variant={meta.variant} />
                    </div>
                    <span className="font-mono text-[10px] text-[#6B7280]">
                      {item.timestamp}
                    </span>
                  </div>
                  {item.notes && (
                    <p className="mt-1 text-[#4B5563]">{item.notes}</p>
                  )}
                  <p className="mt-0.5 text-[10px] text-[#6B7280]">
                    {item.actorName} ({item.actorRole})
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        open={confirmAction === "MANAGER_COUNT"}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeConfirmedAction}
        tone="gold"
        title="Confirm Manager Chip Count?"
        description={`Submit returned chip count of ${formatINR(computeCountsTotal(counts))} for Chip Runner independent verification?`}
        confirmLabel="Submit Count"
      />

      <ConfirmDialog
        open={confirmAction === "RUNNER_VERIFY"}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeConfirmedAction}
        tone="navy"
        title="Confirm Chip Runner Verification?"
        description={`Confirm independent count matches ${formatINR(settlement.finalChipValue)} and route to Cashier for approval?`}
        confirmLabel="Confirm Verification"
      />

      <ConfirmDialog
        open={confirmAction === "RUNNER_DISPUTE"}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeConfirmedAction}
        tone="danger"
        title="Flag Chip Count Discrepancy?"
        description={`Mark ${settlement.id} as Disputed? Seat ${settlement.seatNumber} will remain locked until resolved.`}
        confirmLabel="Flag Discrepancy"
      />

      <ConfirmDialog
        open={confirmAction === "CASHIER_APPROVE"}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeConfirmedAction}
        tone="navy"
        title="Approve Player Settlement?"
        description={`Approve settlement ${settlement.id} with Final Chip Value ${formatINR(settlement.finalChipValue)}?`}
        confirmLabel="Approve Settlement"
      />

      <ConfirmDialog
        open={confirmAction === "CASHIER_REJECT"}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeConfirmedAction}
        tone="danger"
        title="Reject Settlement?"
        description={`Reject ${settlement.id}? Reason: ${rejectReason}. Seat will remain locked.`}
        confirmLabel="Reject Settlement"
      />

      <ConfirmDialog
        open={confirmAction === "PAYOUT_HANDOVER"}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeConfirmedAction}
        tone="gold"
        title="Record Demo Payout Handover?"
        description={`Confirm ${payoutMethod} (${payoutRef}) for ${formatINR(settlement.finalChipValue)}?`}
        confirmLabel="Record Handover"
      />

      <ConfirmDialog
        open={confirmAction === "COMPLETE"}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeConfirmedAction}
        tone="navy"
        title="Complete Settlement & Unseat Player?"
        description={`Completing ${settlement.id} will automatically release Seat ${settlement.seatNumber} on Table #${settlement.tableNumber}, end ${settlement.playerName}'s active dealer session, return chips to vault, and update player status.`}
        confirmLabel="Complete & Unseat"
      />
    </div>
  );
}

export function SettlementWorkflowModal({
  open,
  onClose,
  settlementId,
}: SettlementWorkflowModalProps) {
  const settlements = useSettlementsStore((s) => s.settlements);
  const settlement = settlements.find((s) => s.id === settlementId) ?? null;

  return (
    <Modal
      open={open && Boolean(settlement)}
      onClose={onClose}
      title={
        settlement
          ? `Player Settlement Workflow · ${settlement.id}`
          : "Settlement Workflow"
      }
      description="End-to-end verification, Cashier approval, payout handover, and automatic unseating."
      size="xl"
    >
      {open && settlement && (
        <SettlementWorkflowBody
          key={`${settlement.id}-${settlement.status}`}
          settlement={settlement}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

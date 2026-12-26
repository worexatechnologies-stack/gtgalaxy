"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowLeftRight,
  CheckCircle2,
  Coins,
  FileText,
  Play,
  StopCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  EmptyState,
  Input,
  Modal,
  Select,
  StatusBadge,
} from "@/components/ui";
import {
  useAuthStore,
  useClubOperationsStore,
  useDealerRunnerStore,
  usePlayersStore,
} from "@/store";
import type { DealerPlayerSession, PokerTableSeatMap } from "@/types";
import { formatINR } from "@/utils";

const activitySchema = z.object({
  handsDelta: z.coerce
    .number()
    .int("Whole number required")
    .min(0, "Cannot be negative")
    .max(500, "Max 500 hands per entry"),
  notes: z.string().trim().min(2, "Enter hands or game activity note"),
});

const tipSchema = z.object({
  tipAmount: z.coerce
    .number()
    .min(10, "Minimum tip is ₹10")
    .max(100000, "Max ₹1,00,000"),
  notes: z.string().optional(),
});

type ActivityValues = z.infer<typeof activitySchema>;
type TipValues = z.infer<typeof tipSchema>;

function SessionContextBanner({ session }: { session: DealerPlayerSession }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0]/80 px-4 py-3 text-xs">
      <div>
        <p className="font-semibold text-[#49363A]">
          {session.playerName}{" "}
          <span className="font-mono text-[#806C6D]">({session.playerId})</span>
        </p>
        <p className="text-[#806C6D]">
          Table #{session.tableNumber} · {session.tableName} · Seat{" "}
          {session.seatNumber}
        </p>
      </div>
      <StatusBadge label={session.id} variant="gold" dot={false} />
    </div>
  );
}

export function StartSessionModal({
  open,
  onClose,
  tables,
}: {
  open: boolean;
  onClose: () => void;
  tables: PokerTableSeatMap[];
}) {
  const user = useAuthStore((s) => s.user);
  const sessions = useDealerRunnerStore((s) => s.sessions);
  const startPlayerSession = useDealerRunnerStore(
    (s) => s.startPlayerSession
  );

  const candidates = React.useMemo(() => {
    const activePlayerIds = new Set(
      sessions.filter((s) => s.status === "ACTIVE").map((s) => s.playerId)
    );
    const list: {
      key: string;
      playerId: string;
      playerName: string;
      tableId: string;
      tableNumber: string;
      tableName: string;
      seatNumber: number;
      buyInReference: number;
      label: string;
    }[] = [];

    for (const t of tables) {
      for (const seat of Object.values(t?.seats ?? {})) {
        if (
          seat.status === "OCCUPIED" &&
          seat.playerId &&
          seat.playerName &&
          !activePlayerIds.has(seat.playerId)
        ) {
          list.push({
            key: `${t.id}-${seat.seatNumber}`,
            playerId: seat.playerId,
            playerName: seat.playerName,
            tableId: t.id,
            tableNumber: t.tableNumber,
            tableName: t.tableName,
            seatNumber: seat.seatNumber,
            buyInReference: seat.buyInAmount ?? 0,
            label: `${seat.playerName} (${seat.playerId}) — Table #${t.tableNumber}, Seat ${seat.seatNumber}`,
          });
        }
      }
    }
    return list;
  }, [tables, sessions]);

  const [selectedKey, setSelectedKey] = React.useState(
    () => candidates[0]?.key ?? ""
  );
  const [notes, setNotes] = React.useState("");

  const activeKey = candidates.some((c) => c.key === selectedKey)
    ? selectedKey
    : candidates[0]?.key ?? "";

  const handleStart = () => {
    const chosen = candidates.find((c) => c.key === activeKey);
    if (!chosen) return;

    const res = startPlayerSession({
      playerId: chosen.playerId,
      playerName: chosen.playerName,
      tableId: chosen.tableId,
      tableNumber: chosen.tableNumber,
      tableName: chosen.tableName,
      seatNumber: chosen.seatNumber,
      dealerName: user?.name ?? "Dealer",
      buyInReference: chosen.buyInReference,
      notes,
    });

    if (!res.success || !res.session) {
      toast.error(res.error ?? "Unable to start session.");
      return;
    }

    toast.success(
      `Started session ${res.session.id} for ${chosen.playerName} (Seat ${chosen.seatNumber}).`
    );
    setNotes("");
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Start Player Session"
      description="Link a seated player on your assigned table to a tracked dealer session."
      size="md"
      footer={
        candidates.length > 0 ? (
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="gold"
              leftIcon={<Play className="h-3.5 w-3.5" />}
              onClick={handleStart}
            >
              Start Session
            </Button>
          </>
        ) : (
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      {candidates.length === 0 ? (
        <EmptyState
          title="All seated players have active sessions"
          description="Every occupied seat on the selected tables already has an active dealer session running."
          className="py-8"
        />
      ) : (
        <div className="space-y-4">
          <Select
            label="Seated Player"
            required
            value={activeKey}
            onChange={(e) => setSelectedKey(e.target.value)}
            options={candidates.map((c) => ({
              value: c.key,
              label: c.label,
            }))}
          />
          <Input
            label="Initial Table Note (Optional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Player posted blind and dealt in"
          />
        </div>
      )}
    </Modal>
  );
}

export function RecordActivityModal({
  open,
  onClose,
  session,
}: {
  open: boolean;
  onClose: () => void;
  session: DealerPlayerSession | null;
}) {
  const user = useAuthStore((s) => s.user);
  const recordSessionActivity = useDealerRunnerStore(
    (s) => s.recordSessionActivity
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(activitySchema),
    defaultValues: {
      handsDelta: 15,
      notes: "",
    },
  });

  const onSubmit = async (values: ActivityValues) => {
    if (!session) return;
    await new Promise((resolve) => setTimeout(resolve, 200));

    const res = recordSessionActivity({
      sessionId: session.id,
      handsDelta: values.handsDelta,
      notes: values.notes,
      dealerName: user?.name ?? "Dealer",
    });

    if (!res.success) {
      toast.error(res.error ?? "Failed to record activity.");
      return;
    }

    toast.success(
      `Activity recorded for ${session.playerName} (${session.id}).`
    );
    reset({ handsDelta: 15, notes: "" });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record Hands & Game Activity"
      description="Log hands dealt and game activity notes linked to this player session."
      size="md"
    >
      {open && session && (
        <form
          onSubmit={handleSubmit(onSubmit)}
          className="space-y-4"
          noValidate
        >
          <SessionContextBanner session={session} />

          <Input
            label="Hands Played (Add to Session)"
            type="number"
            min={0}
            required
            helperText={`Current session total: ${session.handsPlayed} hands`}
            error={errors.handsDelta?.message}
            {...register("handsDelta")}
          />

          <Input
            label="Game Activity Notes"
            required
            placeholder="e.g. Completed 15-hand down, straddle active"
            error={errors.notes?.message}
            {...register("notes")}
          />

          <div className="flex items-center justify-end gap-2 border-t border-[#E8D5CF] pt-4">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isSubmitting}
              leftIcon={<FileText className="h-3.5 w-3.5" />}
            >
              Record Activity
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function RecordSeatChangeModal({
  open,
  onClose,
  session,
}: {
  open: boolean;
  onClose: () => void;
  session: DealerPlayerSession | null;
}) {
  const user = useAuthStore((s) => s.user);
  const tables = useClubOperationsStore((s) => s.tables);
  const moveSeatedPlayerSeat = useClubOperationsStore(
    (s) => s.moveSeatedPlayerSeat
  );
  const recordSeatChangeActivity = useDealerRunnerStore(
    (s) => s.recordSeatChangeActivity
  );

  const table = session
    ? tables.find((t) => t.id === session.tableId)
    : undefined;

  const availableSeats = React.useMemo(() => {
    if (!table) return [];
    return Object.values(table?.seats ?? {})
      .filter((s) => s.status === "AVAILABLE")
      .map((s) => s.seatNumber);
  }, [table]);

  const [targetSeat, setTargetSeat] = React.useState<string>("");
  const [notes, setNotes] = React.useState("");

  const effectiveTargetSeat = availableSeats.includes(Number(targetSeat))
    ? targetSeat
    : String(availableSeats[0] ?? "");

  const handleConfirm = () => {
    if (!session || !effectiveTargetSeat) return;
    const toSeat = Number(effectiveTargetSeat);

    const tableRes = moveSeatedPlayerSeat({
      tableId: session.tableId,
      fromSeat: session.seatNumber,
      toSeat,
    });

    if (!tableRes.success) {
      toast.error(tableRes.error ?? "Unable to move player seat.");
      return;
    }

    recordSeatChangeActivity({
      sessionId: session.id,
      toSeat,
      notes,
      dealerName: user?.name ?? "Dealer",
    });

    toast.success(
      `${session.playerName} moved from Seat ${session.seatNumber} to Seat ${toSeat}.`
    );
    setNotes("");
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record Seat Change"
      description="Move an active seated player to another available seat on the same table."
      size="md"
      footer={
        availableSeats.length > 0 && session ? (
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              leftIcon={<ArrowLeftRight className="h-3.5 w-3.5" />}
              onClick={handleConfirm}
            >
              Confirm Seat Change
            </Button>
          </>
        ) : (
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      {session && (
        <div className="space-y-4">
          <SessionContextBanner session={session} />

          {availableSeats.length === 0 ? (
            <EmptyState
              title="No open seats on this table"
              description="All other seats at this table are occupied, reserved, or pending settlement."
              className="py-6"
            />
          ) : (
            <>
              <Select
                label={`Move from Seat ${session.seatNumber} to`}
                required
                value={effectiveTargetSeat}
                onChange={(e) => setTargetSeat(e.target.value)}
                options={availableSeats.map((s) => ({
                  value: String(s),
                  label: `Seat ${s} (Available)`,
                }))}
              />
              <Input
                label="Seat Change Reason (Optional)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Player requested corner seat near rail"
              />
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

export function RecordDealerTipModal({
  open,
  onClose,
  session,
}: {
  open: boolean;
  onClose: () => void;
  session: DealerPlayerSession | null;
}) {
  const user = useAuthStore((s) => s.user);
  const recordDealerTip = useDealerRunnerStore((s) => s.recordDealerTip);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(tipSchema),
    defaultValues: {
      tipAmount: 500,
      notes: "",
    },
  });

  const onSubmit = async (values: TipValues) => {
    if (!session) return;
    await new Promise((resolve) => setTimeout(resolve, 200));

    const res = recordDealerTip({
      sessionId: session.id,
      tipAmount: values.tipAmount,
      notes: values.notes,
      dealerName: user?.name ?? "Dealer",
    });

    if (!res.success) {
      toast.error(res.error ?? "Failed to record tip.");
      return;
    }

    toast.success(
      `Recorded ${formatINR(values.tipAmount)} tip from ${session.playerName}.`
    );
    reset({ tipAmount: 500, notes: "" });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record Dealer Tips"
      description="Log dealer tokes/tips linked to the player and active session."
      size="md"
    >
      {open && session && (
        <form
          onSubmit={handleSubmit(onSubmit)}
          className="space-y-4"
          noValidate
        >
          <SessionContextBanner session={session} />

          <Input
            label="Dealer Tip Amount (₹)"
            type="number"
            min={10}
            required
            helperText={`Session tips so far: ${formatINR(session.tipsCollected)}`}
            error={errors.tipAmount?.message}
            {...register("tipAmount")}
          />

          <Input
            label="Tip Note (Optional)"
            placeholder="e.g. Post-hand pot tip"
            {...register("notes")}
          />

          <div className="flex items-center justify-end gap-2 border-t border-[#E8D5CF] pt-4">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="gold"
              isLoading={isSubmitting}
              leftIcon={<Coins className="h-3.5 w-3.5" />}
            >
              Record Tip
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function EndSessionModal({
  open,
  onClose,
  session,
}: {
  open: boolean;
  onClose: () => void;
  session: DealerPlayerSession | null;
}) {
  const user = useAuthStore((s) => s.user);
  const tables = useClubOperationsStore((s) => s.tables);
  const endPlayerSession = useDealerRunnerStore((s) => s.endPlayerSession);
  const addPlayerGameSession = usePlayersStore((s) => s.addPlayerGameSession);

  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  if (!session) return null;

  const handleEnd = async () => {
    setSubmitting(true);
    await new Promise((resolve) => setTimeout(resolve, 250));

    const res = endPlayerSession({
      sessionId: session.id,
      dealerName: user?.name ?? "Dealer",
      notes,
    });

    setSubmitting(false);

    if (!res.success) {
      toast.error(res.error ?? "Unable to end session.");
      return;
    }

    if (session.playerId.startsWith("PK-")) {
      const table = tables.find((t) => t.id === session.tableId);
      addPlayerGameSession({
        playerId: session.playerId,
        tableName: `Table #${session.tableNumber} · ${session.tableName}`,
        gameType: table?.gameType ?? "No-Limit Hold'em",
        stakes: table?.stakes ?? "$2 / $5",
        seatNumber: session.seatNumber,
        buyInTotal: session.buyInReference,
        duration: `${Math.max(15, session.handsPlayed * 2)}m`,
      });
    }

    toast.success(`Ended dealer session ${session.id} for ${session.playerName}.`);
    setNotes("");
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="End Player Dealer Session"
      description="Finalize hands played and tips for this tracked table session."
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Keep Active
          </Button>
          <Button
            variant="danger"
            isLoading={submitting}
            leftIcon={<StopCircle className="h-4 w-4" />}
            onClick={handleEnd}
          >
            End Session
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        <SessionContextBanner session={session} />

        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-lg border border-[#E8D5CF] p-3">
            <p className="text-[#806C6D]">Started</p>
            <p className="mt-1 font-mono font-semibold text-[#49363A]">
              {session.startTime.slice(11)}
            </p>
          </div>
          <div className="rounded-lg border border-[#E8D5CF] p-3">
            <p className="text-[#806C6D]">Hands Played</p>
            <p className="mt-1 font-mono font-semibold text-[#49363A]">
              {session.handsPlayed}
            </p>
          </div>
          <div className="rounded-lg border border-[#E8D5CF] p-3">
            <p className="text-[#806C6D]">Tips Recorded</p>
            <p className="mt-1 font-mono font-semibold text-[#92505B]">
              {formatINR(session.tipsCollected)}
            </p>
          </div>
        </div>

        <Input
          label="Closing Note (Optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. Player racked chips for cashier settlement"
        />

        <div className="flex items-center gap-2 rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] px-3 py-2 text-[11px] text-[#806C6D]">
          <CheckCircle2 className="h-3.5 w-3.5 text-[#B76E79] shrink-0" />
          <span>
            This closes dealer tracking only; player unseating still runs
            through the table Settlement workflow.
          </span>
        </div>
      </div>
    </Modal>
  );
}

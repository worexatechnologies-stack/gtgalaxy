"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  Coins,
  Grid2x2,
  History,
  Lock,
  Phone,
  Scale,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  type DataTableColumn,
  EmptyState,
  Input,
  LoadingState,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import { CHIP_TX_STATUS_META } from "@/features/chips/constants";
import { KYC_STATUS_META } from "@/features/players/constants";
import { canAccessRoute } from "@/lib/roles";
import { getTableOccupancyStats } from "@/store/useClubOperationsStore";
import {
  useAuthStore,
  useChipsCashierStore,
  useClubOperationsStore,
  usePlayersStore,
} from "@/store";
import type { ChipWorkflowTransaction, SeatingHistoryEntry } from "@/types";
import { formatCurrency, formatINR } from "@/utils";
import { ChipRequestModal } from "./ChipRequestModal";
import {
  SEATING_ACTION_META,
  SEAT_STATUS_META,
  TABLE_STATUS_META,
  getSeatBadgeVariant,
} from "./constants";
import { FloorSeatingWizardModal } from "./FloorSeatingWizardModal";
import { PokerTableVisual } from "./PokerTableVisual";
import { SeatSettlementModal } from "./SeatSettlementModal";

export function TableDetailsView({ tableId }: { tableId: string }) {
  const user = useAuthStore((s) => s.user);
  const tables = useClubOperationsStore((s) => s.tables);
  const seatingHistory = useClubOperationsStore((s) => s.seatingHistory);
  const opsHydrated = useClubOperationsStore((s) => s.hasHydrated);
  const transactions = useChipsCashierStore((s) => s.transactions);
  const reserveSeat = useClubOperationsStore((s) => s.reserveSeat);
  const releaseReservedSeat = useClubOperationsStore(
    (s) => s.releaseReservedSeat
  );

  const players = usePlayersStore((s) => s.players);

  const table = React.useMemo(
    () =>
      tables.find(
        (t) =>
          t.id.toLowerCase() === tableId.toLowerCase() ||
          t.tableNumber === tableId
      ),
    [tables, tableId]
  );

  const [selectedSeatNumber, setSelectedSeatNumber] = React.useState<number>(1);
  const [wizardOpen, setWizardOpen] = React.useState(false);
  const [wizardDefaultSeat, setWizardDefaultSeat] = React.useState<
    number | undefined
  >(undefined);
  const [chipModalOpen, setChipModalOpen] = React.useState(false);
  const [settlementModalOpen, setSettlementModalOpen] = React.useState(false);
  const [reserveModalOpen, setReserveModalOpen] = React.useState(false);
  const [reservePlayerId, setReservePlayerId] = React.useState("");
  const [reserveNote, setReserveNote] = React.useState("");

  const canViewPlayerProfile = user
    ? canAccessRoute(user.role, "/players")
    : false;

  const eligibleReservePlayers = React.useMemo(
    () =>
      players.filter(
        (p) =>
          p.kycStatus === "VERIFIED" &&
          p.playerStatus !== "SUSPENDED" &&
          p.playerStatus !== "INACTIVE"
      ),
    [players]
  );

  const tableHistory = React.useMemo(
    () =>
      table
        ? seatingHistory.filter((h) => h.tableId === table.id)
        : [],
    [seatingHistory, table]
  );

  const tableChipRequests = React.useMemo(
    () => (table ? transactions.filter((c) => c.tableId === table.id) : []),
    [transactions, table]
  );

  if (!opsHydrated) {
    return (
      <LoadingState
        title="Loading Poker Table Layout"
        description="Restoring seat occupancy and player assignments..."
      />
    );
  }

  if (!table) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Table Not Found"
          breadcrumbs={[
            { label: "Tables & Seats", href: "/tables" },
            { label: tableId },
          ]}
        />
        <EmptyState
          title={`No table found for ${tableId}`}
          description="The requested poker table does not exist."
          action={
            <Link href="/tables">
              <Button variant="primary">Back to Tables & Seats</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const { occupiedCount, reservedCount, availableCount } =
    getTableOccupancyStats(table);
  const tableStatusMeta = TABLE_STATUS_META[table.status];
  const selectedSeat = table.seats?.[selectedSeatNumber] ??
    table.seats?.[1] ?? {
      seatNumber: 1,
      status: "AVAILABLE" as const,
    };
  const seatMeta = SEAT_STATUS_META[selectedSeat.status];

  const totalBuyInBank = Object.values(table?.seats ?? {}).reduce(
    (sum, s) => sum + (s.buyInAmount ?? 0),
    0
  );

  const handleConfirmReserve = () => {
    const targetPlayer =
      eligibleReservePlayers.find((p) => p.playerId === reservePlayerId) ??
      eligibleReservePlayers[0];
    if (!targetPlayer) {
      toast.error("No eligible verified player selected.");
      return;
    }

    const res = reserveSeat({
      tableId: table.id,
      seatNumber: selectedSeat.seatNumber,
      playerId: targetPlayer.playerId,
      playerName: targetPlayer.fullName,
      playerMobile: targetPlayer.mobileNumber,
      performedBy: user?.name ?? "Receptionist",
      notes: reserveNote,
    });

    if (!res.success) {
      toast.error(res.error ?? "Unable to reserve seat.");
      return;
    }

    toast.success(
      `Seat ${selectedSeat.seatNumber} reserved for ${targetPlayer.fullName}.`
    );
    setReserveModalOpen(false);
    setReserveNote("");
  };

  const chipColumns: DataTableColumn<ChipWorkflowTransaction>[] = [
    {
      key: "id",
      header: "Request ID",
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-[#92505B]">
          {r.id}
        </span>
      ),
    },
    {
      key: "playerName",
      header: "Player & Seat",
      render: (r) => (
        <div>
          <p className="text-xs font-semibold text-[#49363A]">
            {r.playerName}
          </p>
          <p className="font-mono text-[11px] text-[#806C6D]">
            {r.playerId} · Seat {r.seatNumber}
          </p>
        </div>
      ),
    },
    {
      key: "denomination",
      header: "Denomination",
      render: (r) => (
        <span className="font-mono text-xs text-[#49363A]">
          {r.quantity} × {formatINR(r.denomination)}
        </span>
      ),
    },
    {
      key: "totalValue",
      header: "Total Value",
      align: "right",
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-[#49363A] tabular-nums">
          {formatINR(r.totalValue)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => {
        const meta = CHIP_TX_STATUS_META[r.status];
        return <StatusBadge label={meta.label} variant={meta.variant} />;
      },
    },
  ];

  const historyColumns: DataTableColumn<SeatingHistoryEntry>[] = [
    {
      key: "timestamp",
      header: "Time",
      render: (r) => (
        <span className="font-mono text-xs text-[#806C6D]">{r.timestamp}</span>
      ),
    },
    {
      key: "playerName",
      header: "Player",
      render: (r) => (
        <div>
          <p className="text-xs font-semibold text-[#49363A]">
            {r.playerName}
          </p>
          <p className="font-mono text-[11px] text-[#806C6D]">
            {r.playerId} · Seat {r.seatNumber}
          </p>
        </div>
      ),
    },
    {
      key: "action",
      header: "Action",
      render: (r) => {
        const meta = SEATING_ACTION_META[r.action];
        return <StatusBadge label={meta.label} variant={meta.variant} />;
      },
    },
    {
      key: "notes",
      header: "Notes",
      render: (r) => (
        <span className="text-xs text-[#806C6D]">{r.notes ?? "—"}</span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Table #${table.tableNumber} · ${table.tableName}`}
        description={`${table.gameType} · ${table.stakes} · ${table.pitArea} · Dealer: ${table.dealerName}`}
        breadcrumbs={[
          { label: "Table Operations" },
          { label: "Tables & Seats", href: "/tables" },
          { label: `Table #${table.tableNumber}` },
        ]}
        badge={
          <StatusBadge
            label={tableStatusMeta.label}
            variant={tableStatusMeta.variant}
          />
        }
        actions={
          <>
            <Link href="/tables">
              <Button
                variant="outline"
                size="sm"
                leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
              >
                All Tables
              </Button>
            </Link>
            <Button
              variant="gold"
              size="sm"
              disabled={availableCount === 0}
              leftIcon={<UserPlus className="h-4 w-4" />}
              onClick={() => {
                setWizardDefaultSeat(
                  selectedSeat.status === "AVAILABLE"
                    ? selectedSeat.seatNumber
                    : undefined
                );
                setWizardOpen(true);
              }}
            >
              Seat Lounge Player
            </Button>
          </>
        }
      />

      {/* Table Metrics */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <SummaryCard
          title="Total Seats"
          value={table.maxSeats}
          subtitle={`${table.maxSeats}-max configuration`}
          icon={<Grid2x2 className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Occupied Seats"
          value={occupiedCount}
          subtitle={
            reservedCount > 0
              ? `Plus ${reservedCount} reserved`
              : "Active & settlement-pending"
          }
          icon={<Users className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Available Seats"
          value={availableCount}
          subtitle="Open for lounge seating"
          icon={<CheckCircle2 className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Table Buy-In Bank"
          value={formatCurrency(totalBuyInBank)}
          subtitle="Recorded across seated players"
          icon={<Coins className="h-4.5 w-4.5" />}
          accent="gold"
        />
      </div>

      {/* Visual Poker Table + Seat Inspector */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-8">
          <CardHeader>
            <CardTitle>Visual Seat Layout</CardTitle>
            <CardDescription>
              Select any seat around the table to inspect assigned player
              details, issue a chip request, or run settlement.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PokerTableVisual
              table={table}
              selectedSeatNumber={selectedSeat.seatNumber}
              onSelectSeat={(seatNum) => setSelectedSeatNumber(seatNum)}
            />
          </CardContent>
        </Card>

        {/* Seat Details Inspector */}
        <Card className="xl:col-span-4">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle>Seat {selectedSeat.seatNumber} Details</CardTitle>
                <CardDescription>
                  Table #{table.tableNumber} · {table.tableName}
                </CardDescription>
              </div>
              <StatusBadge
                label={seatMeta.label}
                variant={getSeatBadgeVariant(selectedSeat.status)}
              />
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {selectedSeat.status === "AVAILABLE" && (
              <div className="space-y-4">
                <div className="rounded-xl border border-[#D9A0A8] bg-[#F5EBDD]/70 p-4 text-xs text-[#92505B]">
                  <p className="font-semibold">Seat Open for Assignment</p>
                  <p className="mt-1">
                    Seat {selectedSeat.seatNumber} is currently available. Place
                    a waiting player from the Lounge or hold it with a temporary
                    reservation.
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <Button
                    variant="gold"
                    leftIcon={<UserPlus className="h-4 w-4" />}
                    onClick={() => {
                      setWizardDefaultSeat(selectedSeat.seatNumber);
                      setWizardOpen(true);
                    }}
                  >
                    Seat Lounge Player in Seat {selectedSeat.seatNumber}
                  </Button>
                  <Button
                    variant="outline"
                    leftIcon={<Bookmark className="h-4 w-4" />}
                    onClick={() => {
                      setReservePlayerId(
                        eligibleReservePlayers[0]?.playerId ?? ""
                      );
                      setReserveModalOpen(true);
                    }}
                  >
                    Reserve Seat (15m Hold)
                  </Button>
                </div>
              </div>
            )}

            {selectedSeat.status === "RESERVED" && (
              <div className="space-y-4 text-xs">
                <div className="rounded-xl border border-[#E8C6BE] bg-[#FDF2F3]/70 p-4 space-y-2">
                  <p className="font-semibold text-[#49363A]">
                    Reserved for {selectedSeat.playerName}
                  </p>
                  <p className="font-mono text-[#92505B]">
                    {selectedSeat.playerId}{" "}
                    {selectedSeat.playerMobile
                      ? `· ${selectedSeat.playerMobile}`
                      : ""}
                  </p>
                  <p className="text-[#92505B]">
                    Hold Window: {selectedSeat.reservedUntil ?? "15 mins hold"}
                  </p>
                  {selectedSeat.notes && (
                    <p className="text-[#92505B]">{selectedSeat.notes}</p>
                  )}
                </div>

                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    releaseReservedSeat(table.id, selectedSeat.seatNumber);
                    toast.info(
                      `Released reservation on Seat ${selectedSeat.seatNumber}.`
                    );
                  }}
                >
                  Release Reservation
                </Button>
              </div>
            )}

            {(selectedSeat.status === "OCCUPIED" ||
              selectedSeat.status === "SETTLEMENT_PENDING") && (
              <div className="space-y-4 text-xs">
                <div className="rounded-xl border border-[#E8D5CF] bg-[#FFF8F0]/70 p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#49363A]">
                        {selectedSeat.playerName}
                      </p>
                      <p className="font-mono text-xs text-[#806C6D]">
                        {selectedSeat.playerId} ·{" "}
                        {selectedSeat.loyaltyTier ?? "Member"} Tier
                      </p>
                    </div>
                    {selectedSeat.kycStatus && (
                      <StatusBadge
                        label={KYC_STATUS_META[selectedSeat.kycStatus].label}
                        variant={
                          KYC_STATUS_META[selectedSeat.kycStatus].variant
                        }
                      />
                    )}
                  </div>

                  {selectedSeat.playerMobile && (
                    <p className="flex items-center gap-1.5 text-[#806C6D] font-mono">
                      <Phone className="h-3.5 w-3.5 text-[#A18B8C]" />
                      {selectedSeat.playerMobile}
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E8D5CF]">
                    <div>
                      <p className="text-[11px] text-[#806C6D]">Seated Since</p>
                      <p className="font-mono font-semibold text-[#49363A]">
                        {selectedSeat.seatedAt ?? "Active"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#806C6D]">
                        Table Buy-In Total
                      </p>
                      <p className="font-mono font-semibold text-[#49363A]">
                        {formatCurrency(selectedSeat.buyInAmount ?? 0)}
                      </p>
                    </div>
                  </div>

                  {selectedSeat.notes && (
                    <p className="text-[#806C6D] pt-1">{selectedSeat.notes}</p>
                  )}
                </div>

                <div className="rounded-lg border border-[#E8C6BE] bg-[#FDF2F3] p-3 text-[11px] text-[#806C6D] flex items-start gap-2">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[#92505B] mt-0.5" />
                  <span>
                    Direct unseating is disabled. To unseat{" "}
                    <strong>{selectedSeat.playerName}</strong>, complete the{" "}
                    <strong>Settlement Workflow</strong> below.
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  <Button
                    variant="primary"
                    leftIcon={<Coins className="h-4 w-4 text-[#D9A0A8]" />}
                    onClick={() => setChipModalOpen(true)}
                  >
                    Create Chip Request
                  </Button>

                  <Button
                    variant={
                      selectedSeat.status === "SETTLEMENT_PENDING"
                        ? "gold"
                        : "outline"
                    }
                    leftIcon={<Scale className="h-4 w-4" />}
                    onClick={() => setSettlementModalOpen(true)}
                  >
                    {selectedSeat.status === "SETTLEMENT_PENDING"
                      ? "Complete Settlement & Unseat"
                      : "Initiate Settlement to Unseat"}
                  </Button>

                  {canViewPlayerProfile &&
                    selectedSeat.playerId?.startsWith("PK-") && (
                      <Link href={`/players/${selectedSeat.playerId}`}>
                        <Button variant="ghost" size="sm" className="w-full">
                          View Player Profile
                        </Button>
                      </Link>
                    )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Table Chip Requests & Table Seating History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <DataTable
          data={tableChipRequests}
          columns={chipColumns}
          keyExtractor={(r) => r.id}
          emptyTitle="No chip requests for this table"
          emptyDescription="Chip requests created for seated players will appear here."
          toolbar={
            <div className="flex items-center gap-2">
              <Coins className="h-4 w-4 text-[#92505B]" />
              <h2 className="text-sm font-semibold text-[#49363A]">
                Table Chip Requests ({tableChipRequests.length})
              </h2>
            </div>
          }
        />

        <DataTable
          data={tableHistory}
          columns={historyColumns}
          keyExtractor={(r) => r.id}
          emptyTitle="No seating events logged yet"
          emptyDescription="Seat assignments, reservations, and settlements will appear here."
          toolbar={
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#92505B]" />
              <h2 className="text-sm font-semibold text-[#49363A]">
                Table Seating History ({tableHistory.length})
              </h2>
            </div>
          }
        />
      </div>

      {/* 5-Step Receptionist Seating Wizard */}
      <FloorSeatingWizardModal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        defaultTableId={table.id}
        defaultSeatNumber={wizardDefaultSeat}
      />

      {/* Chip Request Modal */}
      {selectedSeat.playerId && selectedSeat.playerName && (
        <ChipRequestModal
          open={chipModalOpen}
          onClose={() => setChipModalOpen(false)}
          tableId={table.id}
          tableNumber={table.tableNumber}
          tableName={table.tableName}
          seatNumber={selectedSeat.seatNumber}
          playerId={selectedSeat.playerId}
          playerName={selectedSeat.playerName}
        />
      )}

      {/* Settlement Workflow Modal (only path to unseat) */}
      <SeatSettlementModal
        open={settlementModalOpen}
        onClose={() => setSettlementModalOpen(false)}
        tableId={table.id}
        tableNumber={table.tableNumber}
        tableName={table.tableName}
        seat={selectedSeat}
      />

      {/* Reserve Seat Modal */}
      <Modal
        open={reserveModalOpen}
        onClose={() => setReserveModalOpen(false)}
        title={`Reserve Seat ${selectedSeat.seatNumber}`}
        description={`Place a 15-minute hold on Table #${table.tableNumber} · ${table.tableName}`}
        size="sm"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setReserveModalOpen(false)}
            >
              Cancel
            </Button>
            <Button variant="primary" onClick={handleConfirmReserve}>
              Confirm Reservation
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select
            label="Verified Player"
            value={reservePlayerId}
            onChange={(e) => setReservePlayerId(e.target.value)}
            options={eligibleReservePlayers.map((p) => ({
              value: p.playerId,
              label: `${p.fullName} (${p.playerId})`,
            }))}
          />
          <Input
            label="Reservation Note (Optional)"
            value={reserveNote}
            onChange={(e) => setReserveNote(e.target.value)}
            placeholder="e.g. Player walking in from valet"
          />
        </div>
      </Modal>
    </div>
  );
}

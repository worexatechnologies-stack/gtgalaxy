"use client";

import * as React from "react";
import {
  ArrowLeftRight,
  Coins,
  FileText,
  Grid2x2,
  History,
  Play,
  RotateCcw,
  Search,
  Spade,
  StopCircle,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  DataTable,
  type DataTableColumn,
  EmptyState,
  Input,
  LoadingState,
  PageHeader,
  Select,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import { getTableOccupancyStats } from "@/store/useClubOperationsStore";
import {
  useAuthStore,
  useClubOperationsStore,
  useDealerRunnerStore,
} from "@/store";
import type {
  DealerActivityEntry,
  DealerActivityType,
  DealerPlayerSession,
  StatusVariant,
} from "@/types";
import { cn, formatINR } from "@/utils";
import {
  EndSessionModal,
  RecordActivityModal,
  RecordDealerTipModal,
  RecordSeatChangeModal,
  StartSessionModal,
} from "./DealerSessionModals";

const ACTIVITY_META: Record<
  DealerActivityType,
  { label: string; variant: StatusVariant }
> = {
  SESSION_STARTED: { label: "Session Started", variant: "success" },
  HANDS_RECORDED: { label: "Hands Played", variant: "info" },
  SEAT_CHANGE: { label: "Seat Change", variant: "gold" },
  TIP_RECORDED: { label: "Dealer Tip", variant: "gold" },
  GAME_NOTE: { label: "Game Note", variant: "neutral" },
  SESSION_ENDED: { label: "Session Ended", variant: "danger" },
};

export function DealerDashboardView() {
  const user = useAuthStore((s) => s.user);
  const tables = useClubOperationsStore((s) => s.tables);
  const opsHydrated = useClubOperationsStore((s) => s.hasHydrated);

  const sessions = useDealerRunnerStore((s) => s.sessions);
  const activityHistory = useDealerRunnerStore((s) => s.activityHistory);
  const drHydrated = useDealerRunnerStore((s) => s.hasHydrated);
  const resetDemoDealerRunner = useDealerRunnerStore(
    (s) => s.resetDemoDealerRunner
  );

  const [tableScope, setTableScope] = React.useState<"ASSIGNED" | "ALL">(
    "ASSIGNED"
  );
  const [selectedTableId, setSelectedTableId] = React.useState<string>("ALL");
  const [activitySearch, setActivitySearch] = React.useState("");
  const [activityFilter, setActivityFilter] = React.useState("ALL");

  const [startModalOpen, setStartModalOpen] = React.useState(false);
  const [activityTarget, setActivityTarget] =
    React.useState<DealerPlayerSession | null>(null);
  const [seatChangeTarget, setSeatChangeTarget] =
    React.useState<DealerPlayerSession | null>(null);
  const [tipTarget, setTipTarget] =
    React.useState<DealerPlayerSession | null>(null);
  const [endTarget, setEndTarget] =
    React.useState<DealerPlayerSession | null>(null);

  const assignedTables = React.useMemo(() => {
    if (!user) return tables;
    if (user.role === "SUPER_ADMIN") {
      return tableScope === "ALL"
        ? tables
        : tables.filter((t) => t.dealerName === "Elena Rostova");
    }
    const own = tables.filter(
      (t) => t.dealerName.toLowerCase() === user.name.toLowerCase()
    );
    return tableScope === "ALL" || own.length === 0 ? tables : own;
  }, [tables, user, tableScope]);

  const visibleTableIds = React.useMemo(() => {
    if (selectedTableId !== "ALL") return new Set([selectedTableId]);
    return new Set(assignedTables.map((t) => t.id));
  }, [assignedTables, selectedTableId]);

  const activeSessions = React.useMemo(
    () =>
      sessions.filter(
        (s) => s.status === "ACTIVE" && visibleTableIds.has(s.tableId)
      ),
    [sessions, visibleTableIds]
  );

  const totalHands = React.useMemo(
    () => activeSessions.reduce((sum, s) => sum + s.handsPlayed, 0),
    [activeSessions]
  );

  const totalTips = React.useMemo(
    () =>
      sessions
        .filter((s) => visibleTableIds.has(s.tableId))
        .reduce((sum, s) => sum + s.tipsCollected, 0),
    [sessions, visibleTableIds]
  );

  const filteredActivity = React.useMemo(() => {
    const q = activitySearch.trim().toLowerCase();
    return activityHistory.filter((a) => {
      const matchesTable = visibleTableIds.has(a.tableId);
      const matchesType =
        activityFilter === "ALL" || a.actionType === activityFilter;
      const matchesSearch =
        !q ||
        a.playerName.toLowerCase().includes(q) ||
        a.playerId.toLowerCase().includes(q) ||
        a.sessionId.toLowerCase().includes(q) ||
        (a.notes ?? "").toLowerCase().includes(q);
      return matchesTable && matchesType && matchesSearch;
    });
  }, [activityHistory, visibleTableIds, activityFilter, activitySearch]);

  const sessionColumns: DataTableColumn<DealerPlayerSession>[] = [
    {
      key: "playerId",
      header: "Player ID",
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold text-[#92505B]">
            {r.playerId}
          </p>
          <p className="font-mono text-[10px] text-[#A18B8C]">{r.id}</p>
        </div>
      ),
    },
    {
      key: "playerName",
      header: "Active Player",
      render: (r) => (
        <div>
          <p className="text-xs font-semibold text-[#49363A]">
            {r.playerName}
          </p>
          <p className="text-[11px] text-[#806C6D]">
            Table #{r.tableNumber} · {r.tableName}
          </p>
        </div>
      ),
    },
    {
      key: "seatNumber",
      header: "Seat",
      align: "center",
      render: (r) => (
        <span className="inline-flex rounded-md border border-[#E8D5CF] bg-[#FFF8F0] px-2 py-0.5 font-mono text-xs font-semibold text-[#49363A]">
          Seat {r.seatNumber}
        </span>
      ),
    },
    {
      key: "startTime",
      header: "Session Start",
      render: (r) => (
        <span className="font-mono text-xs text-[#806C6D] whitespace-nowrap">
          {r.startTime}
        </span>
      ),
    },
    {
      key: "handsPlayed",
      header: "Hands / Tips",
      align: "right",
      render: (r) => (
        <div className="text-right tabular-nums">
          <p className="font-mono text-xs font-semibold text-[#49363A]">
            {r.handsPlayed} hands
          </p>
          <p className="font-mono text-[11px] text-[#92505B]">
            {formatINR(r.tipsCollected)} tips
          </p>
        </div>
      ),
    },
    {
      key: "actions",
      header: "Session Actions",
      align: "right",
      render: (r) => (
        <div className="flex flex-wrap items-center justify-end gap-1">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<FileText className="h-3.5 w-3.5" />}
            onClick={() => setActivityTarget(r)}
          >
            Activity
          </Button>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<ArrowLeftRight className="h-3.5 w-3.5" />}
            onClick={() => setSeatChangeTarget(r)}
          >
            Seat Change
          </Button>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Coins className="h-3.5 w-3.5 text-[#92505B]" />}
            onClick={() => setTipTarget(r)}
          >
            Tip
          </Button>
          <Button
            variant="danger"
            size="sm"
            leftIcon={<StopCircle className="h-3.5 w-3.5" />}
            onClick={() => setEndTarget(r)}
          >
            End
          </Button>
        </div>
      ),
    },
  ];

  const activityColumns: DataTableColumn<DealerActivityEntry>[] = [
    {
      key: "timestamp",
      header: "Timestamp",
      render: (r) => (
        <span className="font-mono text-xs text-[#806C6D] whitespace-nowrap">
          {r.timestamp}
        </span>
      ),
    },
    {
      key: "session",
      header: "Player & Session",
      render: (r) => (
        <div>
          <p className="text-xs font-semibold text-[#49363A]">
            {r.playerName}{" "}
            <span className="font-mono text-[#806C6D]">({r.playerId})</span>
          </p>
          <p className="font-mono text-[11px] text-[#A18B8C]">
            {r.sessionId} · Table #{r.tableNumber}, Seat {r.seatNumber}
          </p>
        </div>
      ),
    },
    {
      key: "actionType",
      header: "Activity Type",
      render: (r) => {
        const meta = ACTIVITY_META[r.actionType];
        return <StatusBadge label={meta.label} variant={meta.variant} />;
      },
    },
    {
      key: "details",
      header: "Recorded Details",
      render: (r) => (
        <div className="text-xs text-[#49363A]">
          {r.handsDelta ? (
            <span className="font-semibold text-[#49363A] mr-1.5">
              +{r.handsDelta} hands ·
            </span>
          ) : null}
          {r.tipAmount ? (
            <span className="font-mono font-semibold text-[#92505B] mr-1.5">
              {formatINR(r.tipAmount)} ·
            </span>
          ) : null}
          {r.fromSeat && r.toSeat ? (
            <span className="font-semibold text-[#92505B] mr-1.5">
              Seat {r.fromSeat} → Seat {r.toSeat} ·
            </span>
          ) : null}
          <span>{r.notes ?? "—"}</span>
        </div>
      ),
    },
  ];

  if (!opsHydrated || !drHydrated) {
    return (
      <LoadingState
        title="Loading Dealer Station"
        description="Synchronizing assigned tables, active seats, and session logs..."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dealer Table & Session Tracking"
        description="Monitor assigned tables, start/end player sessions, record hands played, seat changes, dealer tips, and game notes."
        breadcrumbs={[
          { label: "Table Operations" },
          { label: "Dealer" },
        ]}
        badge={
          <StatusBadge
            label={`${activeSessions.length} Active Sessions`}
            variant="gold"
          />
        }
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={() => {
                resetDemoDealerRunner();
                toast.info("Dealer session logs restored to defaults.");
              }}
            >
              Reset Demo
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setTableScope((prev) =>
                  prev === "ASSIGNED" ? "ALL" : "ASSIGNED"
                )
              }
            >
              {tableScope === "ASSIGNED"
                ? "Show All Floor Tables"
                : "Show My Assigned Table"}
            </Button>
            <Button
              variant="gold"
              size="sm"
              leftIcon={<Play className="h-3.5 w-3.5" />}
              onClick={() => setStartModalOpen(true)}
            >
              Start Session
            </Button>
          </>
        }
      />

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          title="Assigned Tables"
          value={assignedTables.length}
          subtitle={
            tableScope === "ASSIGNED"
              ? `Assigned to ${user?.name ?? "Dealer"}`
              : "All active club tables"
          }
          icon={<Spade className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Active Players"
          value={activeSessions.length}
          subtitle="Live tracked player sessions"
          icon={<Users className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Hands Played"
          value={totalHands}
          subtitle="Across active sessions"
          icon={<Grid2x2 className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Dealer Tips"
          value={formatINR(totalTips)}
          subtitle="Recorded in current shift"
          icon={<Coins className="h-4.5 w-4.5" />}
          accent="gold"
        />
      </div>

      {/* Assigned Tables Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {assignedTables.map((table) => {
          const { occupiedCount, availableCount } =
            getTableOccupancyStats(table);
          const isSelected = selectedTableId === table.id;
          const tableSessionCount = sessions.filter(
            (s) => s.tableId === table.id && s.status === "ACTIVE"
          ).length;

          return (
            <button
              key={table.id}
              type="button"
              onClick={() =>
                setSelectedTableId(isSelected ? "ALL" : table.id)
              }
              className="text-left cursor-pointer"
            >
              <Card
                className={cn(
                  "transition-all",
                  isSelected
                    ? "border-[#92505B] ring-2 ring-[#92505B]/15"
                    : "hover:border-[#E8C6BE]"
                )}
              >
                <CardContent className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="rounded bg-[#92505B] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#D9A0A8]">
                        Table #{table.tableNumber}
                      </span>
                      <p className="mt-1.5 text-sm font-semibold text-[#49363A]">
                        {table.tableName}
                      </p>
                      <p className="text-xs text-[#806C6D]">
                        {table.gameType} ·{" "}
                        <span className="font-mono">{table.stakes}</span>
                      </p>
                    </div>
                    <StatusBadge
                      label={table.dealerName}
                      variant="gold"
                      dot={false}
                    />
                  </div>

                  <div className="flex items-center justify-between border-t border-[#F5EBDD] pt-2.5 text-xs text-[#806C6D] tabular-nums">
                    <span>
                      Occupied: <strong className="text-[#49363A]">{occupiedCount}/{table.maxSeats}</strong>
                    </span>
                    <span>
                      Open: <strong className="text-[#92505B]">{availableCount}</strong>
                    </span>
                    <span>
                      Tracked: <strong className="text-[#92505B]">{tableSessionCount}</strong>
                    </span>
                  </div>
                </CardContent>
              </Card>
            </button>
          );
        })}
      </div>

      {/* Active Player Sessions Table */}
      <DataTable
        data={activeSessions}
        columns={sessionColumns}
        keyExtractor={(r) => r.id}
        emptyTitle="No active player sessions"
        emptyDescription="Click Start Session to begin tracking hands, seat changes, and tips for a seated player."
        emptyAction={
          <Button
            variant="gold"
            size="sm"
            onClick={() => setStartModalOpen(true)}
          >
            Start Session
          </Button>
        }
        toolbar={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#49363A]">
                Active Player Sessions ({activeSessions.length})
              </h2>
              <p className="text-xs text-[#806C6D]">
                Every action recorded below is linked directly to the player ID
                and session ID
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Play className="h-3.5 w-3.5" />}
              onClick={() => setStartModalOpen(true)}
            >
              Start Player Session
            </Button>
          </div>
        }
      />

      {/* Dealer Activity History */}
      {filteredActivity.length === 0 &&
      activitySearch.trim() === "" &&
      activityFilter === "ALL" ? (
        <EmptyState
          icon={<History className="h-5 w-5 text-[#92505B]" />}
          title="No dealer activity logged yet"
          description="Session starts, hands dealt, seat changes, tips, and closing events will appear here."
        />
      ) : (
        <DataTable
          data={filteredActivity}
          columns={activityColumns}
          keyExtractor={(r) => r.id}
          emptyTitle="No activity matches your filters"
          emptyDescription="Clear search or activity type filter to view full dealer history."
          toolbar={
            <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#49363A]">
                  Dealer Activity History ({filteredActivity.length})
                </h2>
                <p className="text-xs text-[#806C6D]">
                  Audit log of all hands, tips, seat moves, and session events
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Input
                  value={activitySearch}
                  onChange={(e) => setActivitySearch(e.target.value)}
                  leftIcon={<Search className="h-4 w-4" />}
                  placeholder="Search player, session, note..."
                  containerClassName="w-56"
                />
                <Select
                  aria-label="Filter dealer activity type"
                  value={activityFilter}
                  onChange={(e) => setActivityFilter(e.target.value)}
                  containerClassName="w-44"
                  options={[
                    { value: "ALL", label: "All Activity Types" },
                    { value: "SESSION_STARTED", label: "Session Started" },
                    { value: "HANDS_RECORDED", label: "Hands Played" },
                    { value: "SEAT_CHANGE", label: "Seat Changes" },
                    { value: "TIP_RECORDED", label: "Dealer Tips" },
                    { value: "GAME_NOTE", label: "Game Notes" },
                    { value: "SESSION_ENDED", label: "Session Ended" },
                  ]}
                />
              </div>
            </div>
          }
        />
      )}

      {/* Session Action Modals */}
      <StartSessionModal
        open={startModalOpen}
        onClose={() => setStartModalOpen(false)}
        tables={assignedTables}
      />

      <RecordActivityModal
        open={Boolean(activityTarget)}
        onClose={() => setActivityTarget(null)}
        session={activityTarget}
      />

      <RecordSeatChangeModal
        open={Boolean(seatChangeTarget)}
        onClose={() => setSeatChangeTarget(null)}
        session={seatChangeTarget}
      />

      <RecordDealerTipModal
        open={Boolean(tipTarget)}
        onClose={() => setTipTarget(null)}
        session={tipTarget}
      />

      <EndSessionModal
        open={Boolean(endTarget)}
        onClose={() => setEndTarget(null)}
        session={endTarget}
      />
    </div>
  );
}

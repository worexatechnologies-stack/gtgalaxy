"use client";

import * as React from "react";
import Link from "next/link";
import {
  Armchair,
  CheckCircle2,
  Clock,
  Eye,
  Grid2x2,
  RefreshCw,
  RotateCcw,
  Search,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardSkeletonGrid,
  EmptyState,
  Input,
  LoadingState,
  PageHeader,
  Select,
  StatusBadge,
  SummaryCard,
  ViewProfilePhotoButton,
} from "@/components/ui";
import { KYC_STATUS_META } from "@/features/players/constants";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { canAccessRoute } from "@/lib/roles";
import {
  useAuthStore,
  useClubOperationsStore,
  usePlayersStore,
} from "@/store";
import type { ClubEntryRecord, Player } from "@/types";
import { cn } from "@/utils";
import { AssignTableSeatModal } from "./AssignTableSeatModal";
import { LoungePlayerDetailsModal } from "./LoungePlayerDetailsModal";
import {
  LOUNGE_STATUS_META,
  formatWaitingDuration,
  getWaitMinutes,
} from "./utils";

export function LoungeDashboardView() {
  const user = useAuthStore((s) => s.user);
  const entries = useClubOperationsStore((s) => s.entries);
  const opsHydrated = useClubOperationsStore((s) => s.hasHydrated);
  const checkOutPlayer = useClubOperationsStore((s) => s.checkOutPlayer);
  const resetDemoOperations = useClubOperationsStore(
    (s) => s.resetDemoOperations
  );
  const recordClubCheckOut = usePlayersStore((s) => s.recordClubCheckOut);
  const players = usePlayersStore((s) => s.players);
  const syncServerPlayers = usePlayersStore((s) => s.syncServerPlayers);

  const loadServerPlayers = React.useCallback(async () => {
    try {
      const response = await fetch("/api/reception/players", { cache: "no-store" });
      if (!response.ok) return;
      const result = (await response.json()) as { players?: Player[] };
      if (Array.isArray(result.players)) syncServerPlayers(result.players);
    } catch {
      // Keep locally cached players on transient network error
    }
  }, [syncServerPlayers]);

  React.useEffect(() => {
    if (!user) return;
    void loadServerPlayers();
  }, [loadServerPlayers, user]);

  useRealtimeRefresh(
    ["member.kyc.updated", "profile.photo.updated", "seat.updated", "booking.updated"],
    loadServerPlayers
  );

  const playerPhotoMap = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const p of players) {
      if (p.profilePhotoUrl) map.set(p.playerId, p.profilePhotoUrl);
    }
    return map;
  }, [players]);

  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());
  const [search, setSearch] = React.useState("");
  const [loungeFilter, setLoungeFilter] = React.useState("ALL");
  const [kycFilter, setKycFilter] = React.useState("ALL");
  const [sortBy, setSortBy] = React.useState("LONGEST_WAIT");
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [successBanner, setSuccessBanner] = React.useState<string | null>(null);

  const [detailsEntry, setDetailsEntry] =
    React.useState<ClubEntryRecord | null>(null);
  const [assignTarget, setAssignTarget] = React.useState<{
    entry: ClubEntryRecord;
    mode: "table" | "seat";
  } | null>(null);

  const canAccessClubEntry = user
    ? canAccessRoute(user.role, "/club-entry")
    : false;
  const canAccessTables = user ? canAccessRoute(user.role, "/tables") : false;

  // Refresh waiting durations every 30 seconds
  React.useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const insideClubEntries = React.useMemo(
    () => entries.filter((e) => e.loungeStatus !== "CHECKED_OUT"),
    [entries]
  );

  const waitingEntries = React.useMemo(
    () => insideClubEntries.filter((e) => e.loungeStatus === "WAITING"),
    [insideClubEntries]
  );

  const seatedEntries = React.useMemo(
    () => insideClubEntries.filter((e) => e.loungeStatus === "SEATED"),
    [insideClubEntries]
  );

  const avgWaitMinutes = React.useMemo(() => {
    if (waitingEntries.length === 0) return 0;
    const total = waitingEntries.reduce(
      (sum, e) => sum + getWaitMinutes(e.entryTimestamp, nowMs),
      0
    );
    return Math.round(total / waitingEntries.length);
  }, [waitingEntries, nowMs]);

  const filteredEntries = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = insideClubEntries.filter((e) => {
      const matchesLounge =
        loungeFilter === "ALL" || e.loungeStatus === loungeFilter;
      const matchesKyc = kycFilter === "ALL" || e.kycStatus === kycFilter;
      const matchesSearch =
        !q ||
        e.playerId.toLowerCase().includes(q) ||
        e.playerName.toLowerCase().includes(q) ||
        e.mobileNumber.toLowerCase().includes(q) ||
        e.preferredGame.toLowerCase().includes(q);
      return matchesLounge && matchesKyc && matchesSearch;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "NAME") {
        return a.playerName.localeCompare(b.playerName);
      }
      if (sortBy === "NEWEST") {
        return (
          new Date(b.entryTimestamp).getTime() -
          new Date(a.entryTimestamp).getTime()
        );
      }
      // LONGEST_WAIT: Waiting players first ordered by oldest entryTimestamp
      if (a.loungeStatus !== b.loungeStatus) {
        return a.loungeStatus === "WAITING" ? -1 : 1;
      }
      return (
        new Date(a.entryTimestamp).getTime() -
        new Date(b.entryTimestamp).getTime()
      );
    });
  }, [insideClubEntries, search, loungeFilter, kycFilter, sortBy]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setNowMs(Date.now());
    setTimeout(() => {
      setIsRefreshing(false);
      toast.success("Lounge floor state synchronized.");
    }, 350);
  };

  const handleCheckOut = (entry: ClubEntryRecord) => {
    const out = checkOutPlayer(entry.id);
    if (!out) return;
    recordClubCheckOut({
      playerId: entry.playerId,
      restoreStatus: entry.previousPlayerStatus,
      checkOutAt: out.checkedOutAt ?? "",
    });
    const msg = `${entry.playerName} (${entry.playerId}) checked out of the club.`;
    setSuccessBanner(msg);
    toast.info(msg);
  };

  if (!opsHydrated) {
    return (
      <LoadingState
        title="Loading Lounge Floor"
        description="Synchronizing checked-in players and table seat availability..."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Floor Lounge & Seating Queue"
        description="Monitor players inside the club, track live waiting durations, and assign players directly to open tables and seats."
        breadcrumbs={[
          { label: "Front Desk & Floor" },
          { label: "Lounge" },
        ]}
        badge={
          <StatusBadge
            label={`${waitingEntries.length} Waiting · ${insideClubEntries.length} Inside Club`}
            variant="gold"
          />
        }
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              isLoading={isRefreshing}
              onClick={handleRefresh}
            >
              Sync Lounge
            </Button>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={() => {
                resetDemoOperations();
                setSuccessBanner(null);
                toast.info("Lounge demo queue restored.");
              }}
            >
              Reset Demo
            </Button>
            {canAccessClubEntry && (
              <Link href="/club-entry">
                <Button variant="outline" size="sm">
                  Club Entry Desk
                </Button>
              </Link>
            )}
            {canAccessTables && (
              <Link href="/tables">
                <Button variant="primary" size="sm">
                  Tables & Seats
                </Button>
              </Link>
            )}
          </>
        }
      />

      {/* Top Metrics */}
      {isRefreshing ? (
        <CardSkeletonGrid count={4} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryCard
            title="Players Inside Club"
            value={insideClubEntries.length}
            subtitle="Active checked-in members"
            icon={<Users className="h-4.5 w-4.5" />}
          />
          <SummaryCard
            title="Waiting for Seating"
            value={waitingEntries.length}
            subtitle="In lounge queue now"
            icon={<Armchair className="h-4.5 w-4.5" />}
            accent="gold"
          />
          <SummaryCard
            title="Seated at Tables"
            value={seatedEntries.length}
            subtitle="Assigned across active pits"
            icon={<UserCheck className="h-4.5 w-4.5" />}
          />
          <SummaryCard
            title="Average Wait Time"
            value={`${avgWaitMinutes}m`}
            subtitle={
              waitingEntries.length > 0
                ? "Across waiting players"
                : "No waitlist backlog"
            }
            icon={<Clock className="h-4.5 w-4.5" />}
            accent="gold"
          />
        </div>
      )}

      {successBanner && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] px-4 py-3 text-xs text-[#A84D5F]"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#C9687A]" />
            <span className="font-medium">{successBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessBanner(null)}
            className="font-semibold text-[#A84D5F] hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search & Filters Bar */}
      <Card>
        <CardContent className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
            placeholder="Search by Player ID, name, mobile, or game..."
            containerClassName="w-full lg:max-w-sm"
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <Select
              aria-label="Filter by lounge status"
              value={loungeFilter}
              onChange={(e) => setLoungeFilter(e.target.value)}
              containerClassName="w-44"
              options={[
                { value: "ALL", label: "All Inside Club" },
                { value: "WAITING", label: "Waiting for Seat" },
                { value: "SEATED", label: "Seated at Table" },
              ]}
            />

            <Select
              aria-label="Filter by KYC status"
              value={kycFilter}
              onChange={(e) => setKycFilter(e.target.value)}
              containerClassName="w-40"
              options={[
                { value: "ALL", label: "All KYC Statuses" },
                { value: "VERIFIED", label: "Verified" },
                { value: "PENDING", label: "Pending KYC" },
                { value: "UNDER_REVIEW", label: "Under Review" },
              ]}
            />

            <Select
              aria-label="Sort lounge players"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              containerClassName="w-44"
              options={[
                { value: "LONGEST_WAIT", label: "Longest Wait First" },
                { value: "NEWEST", label: "Newest Check-In" },
                { value: "NAME", label: "Player Name (A–Z)" },
              ]}
            />

            {(search.trim() !== "" ||
              loungeFilter !== "ALL" ||
              kycFilter !== "ALL") && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearch("");
                  setLoungeFilter("ALL");
                  setKycFilter("ALL");
                }}
              >
                Reset
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Player Cards Grid */}
      {isRefreshing ? (
        <LoadingState
          title="Refreshing Lounge Queue"
          description="Updating waiting timers and open table seats..."
        />
      ) : filteredEntries.length === 0 ? (
        <EmptyState
          icon={<Armchair className="h-5 w-5 text-[#A84D5F]" />}
          title={
            insideClubEntries.length === 0
              ? "No players currently inside the club"
              : "No lounge players match your filters"
          }
          description={
            insideClubEntries.length === 0
              ? "Players checked in at the Club Entry reception desk will appear here automatically."
              : "Clear your search or filter criteria to view all checked-in players."
          }
          action={
            insideClubEntries.length === 0 && canAccessClubEntry ? (
              <Link href="/club-entry">
                <Button variant="primary" size="sm">
                  Go to Club Entry Desk
                </Button>
              </Link>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearch("");
                  setLoungeFilter("ALL");
                  setKycFilter("ALL");
                }}
              >
                Reset Filters
              </Button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredEntries.map((entry) => {
            const loungeMeta = LOUNGE_STATUS_META[entry.loungeStatus];
            const kycMeta = KYC_STATUS_META[entry.kycStatus];
            const waitLabel = formatWaitingDuration(entry.entryTimestamp, nowMs);
            const waitMins = getWaitMinutes(entry.entryTimestamp, nowMs);
            const isWaiting = entry.loungeStatus === "WAITING";

            return (
              <Card
                key={entry.id}
                className={cn(
                  "flex flex-col justify-between transition-shadow duration-150 hover:shadow-sm",
                  isWaiting && "border-[#E5E7EB]/90"
                )}
              >
                <CardContent className="space-y-4">
                  {/* Card Header: Avatar + Name + ID + Badges */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <ViewProfilePhotoButton
                        src={playerPhotoMap.get(entry.playerId)}
                        name={entry.playerName}
                        size="md"
                        rounded="xl"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#111827]">
                          {entry.playerName}
                        </p>
                        <p className="truncate font-mono text-xs text-[#4B5563]">
                          {entry.playerId} · {entry.entryType}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <StatusBadge
                        label={loungeMeta.label}
                        variant={loungeMeta.variant}
                      />
                      <StatusBadge label={kycMeta.label} variant={kycMeta.variant} />
                    </div>
                  </div>

                  {/* Entry Time & Waiting Duration */}
                  <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 p-3 text-xs">
                    <div>
                      <p className="text-[11px] text-[#4B5563]">Entry Time</p>
                      <p className="mt-0.5 font-mono font-medium text-[#111827]">
                        {entry.entryDateDisplay}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#4B5563]">
                        {isWaiting ? "Waiting Duration" : "Table Assignment"}
                      </p>
                      {isWaiting ? (
                        <p
                          className={cn(
                            "mt-0.5 font-mono font-semibold",
                            waitMins >= 20 ? "text-[#A84D5F]" : "text-[#111827]"
                          )}
                        >
                          {waitLabel}
                        </p>
                      ) : (
                        <p className="mt-0.5 font-semibold text-[#A84D5F] truncate">
                          {entry.assignedTableName} · S{entry.assignedSeatNumber}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#4B5563]">Preferred Game</span>
                      <span className="font-medium text-[#111827] truncate">
                        {entry.preferredGame}
                      </span>
                    </div>
                    {entry.notes && (
                      <p className="text-[11px] text-[#4B5563] line-clamp-1">
                        Note: {entry.notes}
                      </p>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-[#FDF2F4] pt-3">
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Eye className="h-3.5 w-3.5" />}
                      onClick={() => setDetailsEntry(entry)}
                    >
                      Details
                    </Button>

                    {isWaiting ? (
                      <>
                        <Button
                          variant="primary"
                          size="sm"
                          leftIcon={<Grid2x2 className="h-3.5 w-3.5" />}
                          onClick={() => setAssignTarget({ entry, mode: "table" })}
                        >
                          Assign Table
                        </Button>

                        <Button
                          variant="gold"
                          size="sm"
                          leftIcon={<Armchair className="h-3.5 w-3.5" />}
                          onClick={() => setAssignTarget({ entry, mode: "seat" })}
                        >
                          Assign Seat
                        </Button>
                      </>
                    ) : (
                      entry.assignedTableId && (
                        <Link href={`/tables/${entry.assignedTableId}`}>
                          <Button
                            variant="outline"
                            size="sm"
                            leftIcon={<Grid2x2 className="h-3.5 w-3.5" />}
                          >
                            View Table Seat
                          </Button>
                        </Link>
                      )
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Player Details Modal */}
      <LoungePlayerDetailsModal
        entry={detailsEntry}
        nowMs={nowMs}
        onClose={() => setDetailsEntry(null)}
        onOpenAssign={(entry, mode) => setAssignTarget({ entry, mode })}
        onCheckOut={handleCheckOut}
      />

      {/* Assign Table / Seat Modal */}
      <AssignTableSeatModal
        open={Boolean(assignTarget)}
        onClose={() => setAssignTarget(null)}
        entry={assignTarget?.entry ?? null}
        mode={assignTarget?.mode ?? "table"}
        onAssigned={(msg) => setSuccessBanner(msg)}
      />
    </div>
  );
}

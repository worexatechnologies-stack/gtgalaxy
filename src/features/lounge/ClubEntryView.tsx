"use client";

import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  DoorOpen,
  LogOut,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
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
  PageHeader,
  Select,
  StatusBadge,
  ViewProfilePhotoButton,
  SummaryCard,
} from "@/components/ui";
import {
  KYC_STATUS_META,
  PLAYER_STATUS_META,
} from "@/features/players/constants";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { canAccessRoute } from "@/lib/roles";
import { PREFERRED_GAME_OPTIONS } from "@/mock-data";
import {
  useAuthStore,
  useClubOperationsStore,
  usePlayersStore,
} from "@/store";
import type { ClubEntryRecord, ClubEntryType, Player } from "@/types";
import { cn } from "@/utils";
import { LOUNGE_STATUS_META, getCurrentDateTimeLocalValue } from "./utils";

const clubEntrySchema = z.object({
  entryType: z.enum(["Member", "VIP Pass", "Guest Pass"]),
  preferredGame: z.string().min(1, "Select a preferred game"),
  entryDateTime: z.string().min(1, "Entry date and time are required"),
  notes: z.string().optional(),
});

type ClubEntryFormValues = z.infer<typeof clubEntrySchema>;

export function ClubEntryView() {
  const user = useAuthStore((s) => s.user);
  const players = usePlayersStore((s) => s.players);
  const playersHydrated = usePlayersStore((s) => s.hasHydrated);
  const syncServerPlayers = usePlayersStore((s) => s.syncServerPlayers);
  const recordClubCheckIn = usePlayersStore((s) => s.recordClubCheckIn);
  const recordClubCheckOut = usePlayersStore((s) => s.recordClubCheckOut);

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

  const entries = useClubOperationsStore((s) => s.entries);
  const opsHydrated = useClubOperationsStore((s) => s.hasHydrated);
  const registerClubEntry = useClubOperationsStore((s) => s.registerClubEntry);
  const checkOutPlayer = useClubOperationsStore((s) => s.checkOutPlayer);
  const resetDemoOperations = useClubOperationsStore(
    (s) => s.resetDemoOperations
  );

  const [searchQuery, setSearchQuery] = React.useState("");
  const [selectedPlayerId, setSelectedPlayerId] = React.useState<string | null>(
    "PK-1004"
  );
  const [lastSuccessMessage, setLastSuccessMessage] = React.useState<
    string | null
  >(null);

  const canViewPlayerProfile = user
    ? canAccessRoute(user.role, "/players")
    : false;
  const canReviewKyc = user ? canAccessRoute(user.role, "/kyc") : false;
  const canOpenLounge = user ? canAccessRoute(user.role, "/lounge") : false;

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ClubEntryFormValues>({
    resolver: zodResolver(clubEntrySchema),
    defaultValues: {
      entryType: "VIP Pass",
      preferredGame: PREFERRED_GAME_OPTIONS[2].value,
      entryDateTime: getCurrentDateTimeLocalValue(),
      notes: "",
    },
  });

  const matchingPlayers = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return players.slice(0, 6);
    return players.filter(
      (p) =>
        p.playerId.toLowerCase().includes(q) ||
        p.fullName.toLowerCase().includes(q) ||
        p.mobileNumber.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q)
    );
  }, [players, searchQuery]);

  const selectedPlayer = React.useMemo(
    () =>
      players.find((p) => p.playerId === selectedPlayerId) ??
      matchingPlayers[0] ??
      null,
    [players, selectedPlayerId, matchingPlayers]
  );

  const activeEntryMap = React.useMemo(() => {
    const map = new Map<string, ClubEntryRecord>();
    for (const e of entries) {
      if (e.loungeStatus !== "CHECKED_OUT") {
        map.set(e.playerId, e);
      }
    }
    return map;
  }, [entries]);

  const activeEntries = React.useMemo(
    () => entries.filter((e) => e.loungeStatus !== "CHECKED_OUT"),
    [entries]
  );

  const waitingCount = activeEntries.filter(
    (e) => e.loungeStatus === "WAITING"
  ).length;
  const seatedCount = activeEntries.filter(
    (e) => e.loungeStatus === "SEATED"
  ).length;

  const eligibility = React.useMemo(() => {
    if (!selectedPlayer) {
      return {
        isEligible: false,
        kycPassed: false,
        standingPassed: false,
        noDuplicatePassed: false,
        reasons: ["Select a player to verify entry eligibility."],
      };
    }

    const kycPassed = selectedPlayer.kycStatus === "VERIFIED";
    const standingPassed =
      selectedPlayer.playerStatus !== "SUSPENDED" &&
      selectedPlayer.playerStatus !== "INACTIVE";
    const existingActive = activeEntryMap.get(selectedPlayer.playerId);
    const noDuplicatePassed = !existingActive;

    const reasons: string[] = [];
    if (!kycPassed) {
      reasons.push(
        `KYC status is ${KYC_STATUS_META[selectedPlayer.kycStatus].label}; verification is required before check-in.`
      );
    }
    if (!standingPassed) {
      reasons.push(
        `Player account status is ${PLAYER_STATUS_META[selectedPlayer.playerStatus].label}.`
      );
    }
    if (!noDuplicatePassed && existingActive) {
      reasons.push(
        `Duplicate entry blocked: player already has active check-in ${existingActive.id} (${LOUNGE_STATUS_META[existingActive.loungeStatus].label}).`
      );
    }

    return {
      isEligible: kycPassed && standingPassed && noDuplicatePassed,
      kycPassed,
      standingPassed,
      noDuplicatePassed,
      reasons,
    };
  }, [selectedPlayer, activeEntryMap]);

  const handleSelectPlayer = (player: Player) => {
    setSelectedPlayerId(player.playerId);
    setLastSuccessMessage(null);
    setValue("entryType", player.loyaltyTier === "Platinum" ? "VIP Pass" : "Member");
    setValue("entryDateTime", getCurrentDateTimeLocalValue());
  };

  const onSubmitEntry = async (values: ClubEntryFormValues) => {
    if (!selectedPlayer) return;

    await new Promise((resolve) => setTimeout(resolve, 280));

    const parsedIso = new Date(values.entryDateTime).toISOString();
    const deskStaff = user?.name ?? "Reception Desk";

    const result = registerClubEntry({
      player: selectedPlayer,
      entryType: values.entryType as ClubEntryType,
      preferredGame: values.preferredGame,
      checkedInBy: deskStaff,
      entryTimestampIso: parsedIso,
      notes: values.notes,
    });

    if (!result.success || !result.entry) {
      toast.error(result.error ?? "Unable to register club entry.");
      return;
    }

    recordClubCheckIn({
      playerId: selectedPlayer.playerId,
      visitId: result.entry.id,
      checkInAt: result.entry.entryDateDisplay,
      entryType: values.entryType,
      deskStaff,
    });

    const msg = `${selectedPlayer.fullName} (${selectedPlayer.playerId}) checked in at ${result.entry.entryDateDisplay}. Player status updated to Inside Club and queued in Lounge.`;
    setLastSuccessMessage(msg);
    toast.success(`Checked in ${selectedPlayer.fullName} → Inside Club`);

    reset({
      entryType: values.entryType,
      preferredGame: values.preferredGame,
      entryDateTime: getCurrentDateTimeLocalValue(),
      notes: "",
    });
  };

  const handleCheckOut = (entry: ClubEntryRecord) => {
    const checkedOut = checkOutPlayer(entry.id);
    if (!checkedOut) return;

    recordClubCheckOut({
      playerId: entry.playerId,
      restoreStatus: entry.previousPlayerStatus,
      checkOutAt: checkedOut.checkedOutAt ?? "",
    });

    toast.info(
      `${entry.playerName} (${entry.playerId}) checked out of the club.`
    );
  };

  const activeColumns: DataTableColumn<ClubEntryRecord>[] = [
    {
      key: "id",
      header: "Entry ID",
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-[#92505B]">
          {r.id}
        </span>
      ),
    },
    {
      key: "playerName",
      header: "Player",
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <ViewProfilePhotoButton
            src={playerPhotoMap.get(r.playerId)}
            name={r.playerName}
            size="sm"
            rounded="lg"
          />
          <div>
            <p className="text-xs font-semibold text-[#49363A]">
              {r.playerName}
            </p>
            <p className="font-mono text-[11px] text-[#806C6D]">
              {r.playerId} · {r.mobileNumber}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "entryDateDisplay",
      header: "Entry Time",
      render: (r) => (
        <span className="font-mono text-xs text-[#49363A] whitespace-nowrap">
          {r.entryDateDisplay}
        </span>
      ),
    },
    {
      key: "preferredGame",
      header: "Game Preference",
      render: (r) => (
        <span className="text-xs text-[#49363A]">{r.preferredGame}</span>
      ),
    },
    {
      key: "loungeStatus",
      header: "Lounge Status",
      render: (r) => {
        const meta = LOUNGE_STATUS_META[r.loungeStatus];
        return (
          <div className="space-y-1">
            <StatusBadge label={meta.label} variant={meta.variant} />
            {r.assignedTableName && (
              <p className="text-[11px] text-[#806C6D]">
                {r.assignedTableName} · Seat {r.assignedSeatNumber}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) =>
        r.loungeStatus === "SEATED" ? (
          <StatusBadge label="Seated (Settle to Exit)" variant="neutral" dot={false} />
        ) : (
          <Button
            variant="outline"
            size="sm"
            leftIcon={<LogOut className="h-3.5 w-3.5" />}
            onClick={() => handleCheckOut(r)}
          >
            Check Out
          </Button>
        ),
    },
  ];

  if (!playersHydrated || !opsHydrated) {
    return (
      <LoadingState
        title="Loading Club Entry Desk"
        description="Synchronizing player registry and active floor entries..."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Club Entry & Player Check-In"
        description="Verify KYC compliance, prevent duplicate active check-ins, and admit eligible players into the club lounge."
        breadcrumbs={[
          { label: "Front Desk & Floor" },
          { label: "Club Entry" },
        ]}
        badge={
          <StatusBadge
            label={`${activeEntries.length} Inside Club`}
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
                resetDemoOperations();
                setLastSuccessMessage(null);
                toast.info("Reset active club entry queue to defaults.");
              }}
            >
              Reset Demo Queue
            </Button>
            {canOpenLounge && (
              <Link href="/lounge">
                <Button variant="primary" size="sm">
                  Open Floor Lounge
                </Button>
              </Link>
            )}
          </>
        }
      />

      {/* Top KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          title="Inside Club Now"
          value={activeEntries.length}
          subtitle="Active checked-in members"
          icon={<DoorOpen className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Waiting in Lounge"
          value={waitingCount}
          subtitle="Queued for table assignment"
          icon={<Clock className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Seated at Tables"
          value={seatedCount}
          subtitle="Currently assigned to seats"
          icon={<Users className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Verified Players"
          value={players.filter((p) => p.kycStatus === "VERIFIED").length}
          subtitle="KYC cleared in registry"
          icon={<ShieldCheck className="h-4.5 w-4.5" />}
        />
      </div>

      {lastSuccessMessage && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D9A0A8] bg-[#F5EBDD] px-4 py-3 text-xs text-[#92505B]"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-[#B76E79]" />
            <span className="font-medium">{lastSuccessMessage}</span>
          </div>
          {canOpenLounge && (
            <Link href="/lounge">
              <Button variant="outline" size="sm">
                View in Lounge
              </Button>
            </Link>
          )}
        </div>
      )}

      {/* Main Two-Column Check-In Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Player Lookup */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>1. Lookup Player</CardTitle>
            <CardDescription>
              Search by Player ID (PK-XXXX), full name, or mobile number.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
              placeholder="Search PK-1004, Hannah, +1 (310)..."
              aria-label="Search player by ID, name, or mobile"
            />

            {/* Quick Demo Test Pills */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-[#A18B8C] mr-1">Quick select:</span>
              {[
                { id: "PK-1004", label: "PK-1004 (Eligible)" },
                { id: "PK-1002", label: "PK-1002 (KYC Pending)" },
                { id: "PK-1010", label: "PK-1010 (Suspended)" },
                { id: "PK-1001", label: "PK-1001 (Inside Club)" },
              ].map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => {
                    setSearchQuery(chip.id);
                    const found = players.find((p) => p.playerId === chip.id);
                    if (found) handleSelectPlayer(found);
                  }}
                  className={cn(
                    "rounded-md border px-2 py-0.5 font-medium transition-colors cursor-pointer",
                    selectedPlayer?.playerId === chip.id
                      ? "border-[#92505B] bg-[#92505B] text-white"
                      : "border-[#E8D5CF] bg-[#FFF8F0] text-[#806C6D] hover:bg-[#F5EBDD]"
                  )}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {matchingPlayers.length === 0 ? (
              <EmptyState
                title="No matching players"
                description="Try another Player ID, name, or mobile number."
                className="py-8"
              />
            ) : (
              <ul className="max-h-[420px] divide-y divide-[#F5EBDD] overflow-y-auto rounded-xl border border-[#E8D5CF]">
                {matchingPlayers.map((p) => {
                  const isSelected = selectedPlayer?.playerId === p.playerId;
                  const kycMeta = KYC_STATUS_META[p.kycStatus];
                  const isInside = activeEntryMap.has(p.playerId);

                  return (
                    <li key={p.playerId}>
                      <div
                        role="button"
                        tabIndex={0}
                        aria-pressed={isSelected}
                        onClick={() => handleSelectPlayer(p)}
                        onKeyDown={(event) => {
                          if (event.target !== event.currentTarget) return;
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            handleSelectPlayer(p);
                          }
                        }}
                        className={cn(
                          "flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#B76E79]",
                          isSelected
                            ? "bg-[#FFF8F0]/70"
                            : "bg-[#FDF2F3] hover:bg-[#F5EBDD]/70"
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ViewProfilePhotoButton
                            src={p.profilePhotoUrl}
                            name={p.fullName}
                            size="sm"
                            rounded="lg"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-[#49363A]">
                              {p.fullName}
                            </p>
                            <p className="truncate font-mono text-[11px] text-[#806C6D]">
                              {p.playerId} · {p.mobileNumber}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <StatusBadge
                            label={kycMeta.label}
                            variant={kycMeta.variant}
                          />
                          {isInside && (
                            <span className="text-[10px] font-semibold text-[#92505B]">
                              Inside Club
                            </span>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Right: Selected Profile + Eligibility Gate + Check-In Form */}
        <div className="space-y-6 lg:col-span-7">
          {selectedPlayer ? (
            <>
              {/* Profile & Eligibility Card */}
              <Card>
                <CardHeader className="sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <ViewProfilePhotoButton
                      src={selectedPlayer.profilePhotoUrl}
                      name={selectedPlayer.fullName}
                      size="lg"
                      rounded="xl"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-base">
                          {selectedPlayer.fullName}
                        </CardTitle>
                        <span className="font-mono text-xs font-semibold text-[#806C6D]">
                          {selectedPlayer.playerId}
                        </span>
                      </div>
                      <CardDescription>
                        {selectedPlayer.mobileNumber} · {selectedPlayer.email}
                      </CardDescription>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 sm:pt-0">
                    <StatusBadge
                      label={
                        PLAYER_STATUS_META[selectedPlayer.playerStatus].label
                      }
                      variant={
                        PLAYER_STATUS_META[selectedPlayer.playerStatus].variant
                      }
                    />
                    <StatusBadge
                      label={KYC_STATUS_META[selectedPlayer.kycStatus].label}
                      variant={
                        KYC_STATUS_META[selectedPlayer.kycStatus].variant
                      }
                    />
                    {canViewPlayerProfile && (
                      <Link href={`/players/${selectedPlayer.playerId}`}>
                        <Button variant="outline" size="sm">
                          Profile
                        </Button>
                      </Link>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* 3-Point Eligibility Gate */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-xs">
                    <div
                      className={cn(
                        "rounded-lg border p-3",
                        eligibility.kycPassed
                          ? "border-[#D9A0A8] bg-[#F5EBDD]/70"
                          : "border-[#E8C6BE] bg-[#FDF2F3]/70"
                      )}
                    >
                      <p className="font-semibold text-[#49363A] flex items-center gap-1.5">
                        {eligibility.kycPassed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#B76E79]" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5 text-[#B76E79]" />
                        )}
                        KYC Check
                      </p>
                      <p className="mt-1 text-[11px] text-[#806C6D]">
                        {KYC_STATUS_META[selectedPlayer.kycStatus].label}
                      </p>
                    </div>

                    <div
                      className={cn(
                        "rounded-lg border p-3",
                        eligibility.standingPassed
                          ? "border-[#D9A0A8] bg-[#F5EBDD]/70"
                          : "border-[#E8C6BE] bg-[#FDF2F3]/70"
                      )}
                    >
                      <p className="font-semibold text-[#49363A] flex items-center gap-1.5">
                        {eligibility.standingPassed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#B76E79]" />
                        ) : (
                          <AlertCircle className="h-3.5 w-3.5 text-[#B76E79]" />
                        )}
                        Club Standing
                      </p>
                      <p className="mt-1 text-[11px] text-[#806C6D]">
                        {PLAYER_STATUS_META[selectedPlayer.playerStatus].label}
                      </p>
                    </div>

                    <div
                      className={cn(
                        "rounded-lg border p-3",
                        eligibility.noDuplicatePassed
                          ? "border-[#D9A0A8] bg-[#F5EBDD]/70"
                          : "border-[#D9A0A8] bg-[#F5EBDD]"
                      )}
                    >
                      <p className="font-semibold text-[#49363A] flex items-center gap-1.5">
                        {eligibility.noDuplicatePassed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#B76E79]" />
                        ) : (
                          <AlertCircle className="h-3.5 w-3.5 text-[#92505B]" />
                        )}
                        Active Entry Check
                      </p>
                      <p className="mt-1 text-[11px] text-[#806C6D]">
                        {eligibility.noDuplicatePassed
                          ? "No active entry"
                          : "Already inside club"}
                      </p>
                    </div>
                  </div>

                  {eligibility.isEligible ? (
                    <div className="flex items-center gap-2.5 rounded-lg border border-[#D9A0A8] bg-[#F5EBDD] px-3.5 py-2.5 text-xs text-[#92505B]">
                      <UserCheck className="h-4 w-4 shrink-0 text-[#B76E79]" />
                      <span>
                        <strong>Eligible for Club Entry:</strong> All KYC,
                        account standing, and duplicate entry checks passed.
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2 rounded-lg border border-[#E8C6BE] bg-[#FDF2F3] px-3.5 py-3 text-xs text-[#92505B]">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <p className="font-semibold">Entry Blocked</p>
                          {eligibility.reasons.map((reason) => (
                            <p key={reason}>{reason}</p>
                          ))}
                        </div>
                        {!eligibility.kycPassed && canReviewKyc && (
                          <Link href={`/kyc/${selectedPlayer.playerId}`}>
                            <Button variant="outline" size="sm">
                              Review KYC
                            </Button>
                          </Link>
                        )}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Register Club Entry Form */}
              <Card>
                <CardHeader>
                  <CardTitle>2. Register Club Entry</CardTitle>
                  <CardDescription>
                    Admitting this player sets their status to Inside Club and
                    notifies the Receptionist lounge.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={handleSubmit(onSubmitEntry)}
                    className="space-y-4"
                    noValidate
                  >
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Select
                        label="Entry Type"
                        required
                        disabled={!eligibility.isEligible}
                        error={errors.entryType?.message}
                        options={[
                          { value: "Member", label: "Member" },
                          { value: "VIP Pass", label: "VIP Pass" },
                          { value: "Guest Pass", label: "Guest Pass" },
                        ]}
                        {...register("entryType")}
                      />

                      <Input
                        label="Entry Date & Time"
                        type="datetime-local"
                        required
                        disabled={!eligibility.isEligible}
                        error={errors.entryDateTime?.message}
                        {...register("entryDateTime")}
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Select
                        label="Preferred Game & Stakes"
                        required
                        disabled={!eligibility.isEligible}
                        error={errors.preferredGame?.message}
                        options={PREFERRED_GAME_OPTIONS}
                        {...register("preferredGame")}
                      />

                      <Input
                        label="Desk Notes (Optional)"
                        disabled={!eligibility.isEligible}
                        placeholder="e.g. Requested Seat 1 or quiet table"
                        {...register("notes")}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E8D5CF] pt-4">
                      <p className="text-xs text-[#806C6D]">
                        Checked in by:{" "}
                        <strong className="text-[#49363A]">
                          {user?.name ?? "Receptionist"}
                        </strong>
                      </p>

                      <Button
                        type="submit"
                        variant="gold"
                        disabled={!eligibility.isEligible}
                        isLoading={isSubmitting}
                        leftIcon={<DoorOpen className="h-4 w-4" />}
                      >
                        Register Club Entry
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            </>
          ) : (
            <EmptyState
              title="No player selected"
              description="Select a player from the lookup list to check KYC eligibility and register club entry."
            />
          )}
        </div>
      </div>

      {/* Active Inside Club Entries Table */}
      <DataTable
        data={activeEntries}
        columns={activeColumns}
        keyExtractor={(r) => r.id}
        emptyTitle="No players currently inside the club"
        emptyDescription="Register a player entry above to populate the active club floor and lounge."
        toolbar={
          <div>
            <h2 className="text-sm font-semibold text-[#49363A]">
              Active Club Entries ({activeEntries.length})
            </h2>
            <p className="text-xs text-[#806C6D]">
              Live check-ins synchronized with the Receptionist lounge
            </p>
          </div>
        }
      />
    </div>
  );
}

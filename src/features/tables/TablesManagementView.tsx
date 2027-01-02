"use client";

import * as React from "react";
import Link from "next/link";
import {
  Box,
  Crown,
  Eye,
  Grid2x2,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Search,
  Spade,
  Trash2,
  Users,
  UserPlus,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  ConfirmDialog,
  EmptyState,
  Input,
  LoadingState,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  SummaryCard,
  ViewProfilePhotoButton,
} from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useAuthStore } from "@/store";
import { cn, formatINR } from "@/utils";
import { BookedSeatMap, formatChairReadable } from "./BookedSeatMap";
import {
  Poker3DSeatSelector,
  type FloorTable,
} from "./Poker3DSeatSelector";

type ClubTableRow = {
  id: string;
  number: string;
  name: string;
  zone: "VIP" | "NORMAL";
  game: string;
  stakes: string;
  seats: number;
  occupiedSeats: number;
  openSeats: number;
  image: string;
  active: boolean;
};

type ReceptionBookingSummary = {
  id: string;
  userId: string;
  fullName: string;
  profilePhotoUrl: string | null;
  phone: string;
  tableId: string;
  chairs: string[];
  checkInStatus: "PENDING" | "CHECKED_IN" | "CHECKED_OUT";
};

type StaffBookingMember = {
  id: string;
  fullName: string;
  phone: string;
  activeBookingLabel: string | null;
};

type TableEditorForm = {
  name: string;
  zone: "VIP" | "NORMAL";
  game: string;
  stakes: string;
  seats: number;
};

export function TablesManagementView() {
  const user = useAuthStore((s) => s.user);
  const hydrated = useAuthStore((s) => s.hasHydrated);
  const isSuperAdmin = user?.role === "SUPER_ADMIN";
  const isReceptionist = user?.role === "RECEPTIONIST";
  const isGameRunner = user?.role === "GAME_RUNNER";
  const canManage = isSuperAdmin || isReceptionist || isGameRunner;
  const canEditSeats = isSuperAdmin || isGameRunner;
  const canEditTables = isSuperAdmin;

  const [tables, setTables] = React.useState<ClubTableRow[]>([]);
  const [floorMap, setFloorMap] = React.useState<Record<string, FloorTable>>({});
  const [occupantsByChair, setOccupantsByChair] = React.useState<
    Record<string, { bookingId: string; userId: string; fullName: string; profilePhotoUrl: string | null; phone: string; checkedIn: boolean }>
  >({});
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [togglingId, setTogglingId] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [zoneFilter, setZoneFilter] = React.useState<"ALL" | "VIP" | "NORMAL">(
    "ALL"
  );
  const [statusFilter, setStatusFilter] = React.useState<
    "ALL" | "ACTIVE" | "INACTIVE"
  >("ALL");
  const [previewTable, setPreviewTable] = React.useState<ClubTableRow | null>(
    null
  );
  const [show3D, setShow3D] = React.useState(true);
  const [memberProfile, setMemberProfile] = React.useState<{
    userId: string;
    fullName: string;
    profilePhotoUrl: string | null;
    phone: string;
    bookingId: string;
    chairId: string;
    chairLabel: string;
    tableName: string;
    checkedIn: boolean;
  } | null>(null);
  const [staffBookingOpen, setStaffBookingOpen] = React.useState(false);
  const [staffBookingMembers, setStaffBookingMembers] = React.useState<StaffBookingMember[]>([]);
  const [loadingStaffMembers, setLoadingStaffMembers] = React.useState(false);
  const [staffMemberSearch, setStaffMemberSearch] = React.useState("");
  const [staffBookingMemberId, setStaffBookingMemberId] = React.useState("");
  const [staffBookingTableId, setStaffBookingTableId] = React.useState("");
  const [staffBookingChairIds, setStaffBookingChairIds] = React.useState<string[]>([]);
  const [savingStaffBooking, setSavingStaffBooking] = React.useState(false);
  const [cancelBookingTarget, setCancelBookingTarget] = React.useState<{ id: string; fullName: string } | null>(null);
  const [cancellingBooking, setCancellingBooking] = React.useState(false);
  const [unbookSeatTarget, setUnbookSeatTarget] = React.useState<{ bookingId: string; chairId: string; chairLabel: string; fullName: string } | null>(null);
  const [unbookingSeat, setUnbookingSeat] = React.useState(false);
  const [maxSeatsPerBooking, setMaxSeatsPerBooking] = React.useState(1);
  const [tableEditor, setTableEditor] = React.useState<
    { mode: "create" } | { mode: "edit"; table: ClubTableRow } | null
  >(null);
  const [tableForm, setTableForm] = React.useState<TableEditorForm>({
    name: "",
    zone: "NORMAL",
    game: "Texas Hold’em",
    stakes: "Normal",
    seats: 7,
  });
  const [savingTable, setSavingTable] = React.useState(false);
  const [deleteTable, setDeleteTable] = React.useState<ClubTableRow | null>(null);
  const [deletingTable, setDeletingTable] = React.useState(false);

  const load = React.useCallback(async () => {
    const requests: Promise<Response>[] = [
      fetch("/api/club-tables", { cache: "no-store" }),
      fetch("/api/bookings/floor-plan", { cache: "no-store" }),
    ];
    if (isSuperAdmin || isReceptionist) {
      requests.push(fetch("/api/reception/bookings", { cache: "no-store" }));
    }
    const [tablesRes, floorRes, bookingsRes] = await Promise.all(requests);

    const tablesData = (await tablesRes.json()) as {
      tables?: ClubTableRow[];
      error?: string;
    };
    if (!tablesRes.ok) {
      throw new Error(tablesData.error || "Could not load club tables.");
    }

    setTables(tablesData.tables ?? []);

    if (floorRes.ok) {
      const floorData = (await floorRes.json()) as {
        vipTables?: FloorTable[];
        normalTables?: FloorTable[];
        maxSeatsPerBooking?: number;
      };
      if (typeof floorData.maxSeatsPerBooking === "number" && floorData.maxSeatsPerBooking > 0) {
        setMaxSeatsPerBooking(Math.min(floorData.maxSeatsPerBooking, 1));
      }
      const nextMap: Record<string, FloorTable> = {};
      for (const t of [
        ...(floorData.vipTables ?? []),
        ...(floorData.normalTables ?? []),
      ]) {
        nextMap[t.id] = t;
      }
      setFloorMap(nextMap);
    }

    if (bookingsRes && bookingsRes.ok) {
      const bookingsData = (await bookingsRes.json()) as {
        bookings?: ReceptionBookingSummary[];
      };
      const nextOccupants: Record<
        string,
        { bookingId: string; userId: string; fullName: string; profilePhotoUrl: string | null; phone: string; checkedIn: boolean }
      > = {};
      for (const b of bookingsData.bookings ?? []) {
        if (b.checkInStatus === "CHECKED_OUT") continue;
        for (const chairLabel of b.chairs ?? []) {
          nextOccupants[chairLabel] = {
            bookingId: b.id,
            userId: b.userId,
            fullName: b.fullName,
            profilePhotoUrl: b.profilePhotoUrl,
            phone: b.phone,
            checkedIn: b.checkInStatus === "CHECKED_IN",
          };
        }
      }
      setOccupantsByChair(nextOccupants);
    }
  }, [isReceptionist, isSuperAdmin]);

  useRealtimeRefresh(
    [
      "club.tables.updated",
      "seat.updated",
      "booking.updated",
      "checkin.updated",
    ],
    load
  );

  React.useEffect(() => {
    if (!hydrated || !canManage) return;
    let active = true;
    void Promise.resolve()
      .then(load)
      .catch((error: unknown) => {
        console.error("Could not load tables & seats.", error);
        if (active) {
          toast.error(
            error instanceof Error
              ? error.message
              : "Could not load live tables."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [canManage, hydrated, load]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await load();
      toast.success("Live table layout refreshed.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not refresh tables."
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleToggleTable = async (table: ClubTableRow) => {
    setTogglingId(table.id);
    try {
      const response = await fetch(`/api/club-tables/${table.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ active: !table.active }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || "Could not update table status.");
      }
      await load();
      toast.success(
        `${table.name} is now ${table.active ? "inactive" : "active"}.`
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not update table status."
      );
    } finally {
      setTogglingId("");
    }
  };

  const openCreateTable = () => {
    setTableForm({ name: "", zone: "NORMAL", game: "Texas Hold’em", stakes: "Normal", seats: 7 });
    setTableEditor({ mode: "create" });
  };

  const openEditTable = (table: ClubTableRow) => {
    setTableForm({ name: table.name, zone: table.zone, game: table.game, stakes: table.stakes, seats: table.seats });
    setTableEditor({ mode: "edit", table });
  };

  const saveTable = async () => {
    const editor = tableEditor;
    if (!canEditSeats || !editor) return;
    if (!isSuperAdmin && editor.mode !== "edit") return;
    setSavingTable(true);
    try {
      const isCreate = editor.mode === "create";
      const url = isCreate ? "/api/club-tables" : `/api/club-tables/${editor.table.id}`;
      const payload = isSuperAdmin
        ? { ...tableForm, seats: Math.floor(Number(tableForm.seats)) }
        : { seats: Math.floor(Number(tableForm.seats)) };
      const response = await fetch(url, {
        method: isCreate ? "POST" : "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json() as { error?: string; table?: { number: string } };
      if (!response.ok) throw new Error(result.error || "Could not save table settings.");
      setTableEditor(null);
      await load();
      toast.success(
        isCreate
          ? `Added ${result.table?.number ?? "table"}.`
          : !isSuperAdmin
            ? `Updated seat count to ${payload.seats}. Players now see ${payload.seats} seats.`
            : "Table settings saved."
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save table settings.");
    } finally {
      setSavingTable(false);
    }
  };

  const confirmDeleteTable = async () => {
    if (!isSuperAdmin || !deleteTable) return;
    setDeletingTable(true);
    try {
      const response = await fetch(`/api/club-tables/${deleteTable.id}`, { method: "DELETE" });
      const result = await response.json() as { error?: string; cancelledBookings?: number };
      if (!response.ok) throw new Error(result.error || "Could not delete this table.");
      const deletedName = deleteTable.name;
      setDeleteTable(null);
      await load();
      const cancelled = result.cancelledBookings ?? 0;
      toast.success(cancelled > 0 ? `${deletedName} deleted; ${cancelled} active booking${cancelled === 1 ? "" : "s"} removed.` : `${deletedName} deleted.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete this table.");
    } finally {
      setDeletingTable(false);
    }
  };

  const totals = React.useMemo(() => {
    const activeTables = tables.filter((t) => t.active).length;
    const totalSeats = tables.reduce((sum, t) => sum + t.seats, 0);
    const occupiedSeats = tables.reduce((sum, t) => sum + t.occupiedSeats, 0);
    const availableSeats = tables.reduce((sum, t) => sum + t.openSeats, 0);
    return {
      totalTables: tables.length,
      activeTables,
      totalSeats,
      occupiedSeats,
      availableSeats,
    };
  }, [tables]);

  const filteredTables = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return tables.filter((t) => {
      const matchesZone = zoneFilter === "ALL" || t.zone === zoneFilter;
      const matchesStatus =
        statusFilter === "ALL" ||
        (statusFilter === "ACTIVE" && t.active) ||
        (statusFilter === "INACTIVE" && !t.active);
      const matchesSearch =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.number.toLowerCase().includes(q) ||
        t.zone.toLowerCase().includes(q);
      return matchesZone && matchesStatus && matchesSearch;
    });
  }, [tables, search, zoneFilter, statusFilter]);

  const selectedStaffTable = floorMap[staffBookingTableId] ?? null;
  const availableStaffTables = tables.filter((table) =>
    table.active && floorMap[table.id]?.chairs.some((chair) => chair.status === "AVAILABLE")
  );
  const selectedStaffMember = staffBookingMembers.find((member) => member.id === staffBookingMemberId) ?? null;
  const matchingStaffMembers = staffBookingMembers.filter((member) => {
    const query = staffMemberSearch.trim().toLowerCase();
    return !query || member.fullName.toLowerCase().includes(query) || member.phone.includes(query);
  });

  const openStaffBooking = () => {
    setLoadingStaffMembers(true);
    void fetch("/api/reception/booking-members", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as { members?: StaffBookingMember[]; error?: string };
        if (!response.ok) throw new Error(result.error || "Could not load members.");
        setStaffBookingMembers(result.members ?? []);
      })
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : "Could not load members.");
      })
      .finally(() => {
        setLoadingStaffMembers(false);
      });
    const firstAvailableTable = tables.find((table) =>
      table.active && floorMap[table.id]?.chairs.some((chair) => chair.status === "AVAILABLE")
    );
    setStaffBookingTableId(firstAvailableTable?.id ?? "");
    setStaffBookingMemberId("");
    setStaffBookingChairIds([]);
    setStaffMemberSearch("");
    setStaffBookingOpen(true);
  };

  const handleStaffBooking = async () => {
    if (!staffBookingMemberId || staffBookingChairIds.length === 0) {
      toast.error("Choose a member and at least one open seat.");
      return;
    }
    setSavingStaffBooking(true);
    try {
      const response = await fetch("/api/bookings/staff", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ memberId: staffBookingMemberId, chairIds: staffBookingChairIds }),
      });
      const result = (await response.json()) as { booking?: { chairs?: string[]; tableLabel?: string; memberName?: string }; error?: string };
      if (!response.ok) throw new Error(result.error || "Could not book seats for this member.");
      toast.success(`Booked ${result.booking?.chairs?.join(", ") ?? "seat"} at ${result.booking?.tableLabel ?? selectedStaffTable?.name ?? "the table"} for ${result.booking?.memberName ?? selectedStaffMember?.fullName ?? "the member"}.`);
      setStaffBookingOpen(false);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not book seats for this member.");
    } finally {
      setSavingStaffBooking(false);
    }
  };

  const handleStaffCancelBooking = async () => {
    if (!cancelBookingTarget) return;
    setCancellingBooking(true);
    try {
      const response = await fetch(`/api/bookings/${encodeURIComponent(cancelBookingTarget.id)}`, { method: "DELETE" });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not cancel this booking.");
      toast.success(`Cancelled ${cancelBookingTarget.fullName}’s table booking.`);
      setCancelBookingTarget(null);
      setMemberProfile(null);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not cancel this booking.");
    } finally {
      setCancellingBooking(false);
    }
  };

  const handleUnbookSeat = async () => {
    if (!unbookSeatTarget) return;
    setUnbookingSeat(true);
    try {
      const response = await fetch(
        `/api/bookings/${encodeURIComponent(unbookSeatTarget.bookingId)}/chairs/${encodeURIComponent(unbookSeatTarget.chairId)}`,
        { method: "DELETE" }
      );
      const result = await response.json() as { error?: string; remainingSeats?: number };
      if (!response.ok) throw new Error(result.error || "Could not unbook this seat.");
      toast.success(
        result.remainingSeats
          ? result.remainingSeats === 1
            ? `Unbooked ${unbookSeatTarget.chairLabel} for ${unbookSeatTarget.fullName}. Their other seat remains booked.`
            : `Unbooked ${unbookSeatTarget.chairLabel} for ${unbookSeatTarget.fullName}. Their ${result.remainingSeats} other seats remain booked.`
          : `Unbooked ${unbookSeatTarget.chairLabel} for ${unbookSeatTarget.fullName}. No seats remain on this booking.`
      );
      setUnbookSeatTarget(null);
      setMemberProfile(null);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not unbook this seat.");
    } finally {
      setUnbookingSeat(false);
    }
  };

  if (!hydrated || !canManage) return null;

  if (loading) {
    return (
      <LoadingState
        title="Loading Tables & Seats"
        description="Fetching live tables, chairs, and occupancy from PostgreSQL..."
      />
    );
  }

  const previewFloorTable = previewTable
    ? (floorMap[previewTable.id] ?? null)
    : null;
  const previewBookedLabels = previewFloorTable
    ? previewFloorTable.chairs
        .filter((c) => c.status === "BOOKED")
        .map((c) => c.label)
    : [];

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title="Tables & Seats"
        description="Live VIP and Normal zone tables, chair availability, and booking visibility synced in real time."
        badge={
          <StatusBadge
            label={`${totals.activeTables} of ${totals.totalTables} Active`}
            variant={totals.activeTables > 0 ? "success" : "neutral"}
          />
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canEditTables && (
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={openCreateTable}
              >
                Add Table
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              isLoading={refreshing}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void handleRefresh()}
            >
              Refresh
            </Button>
          </div>
        }
      />

      {/* Live Floor KPIs */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <SummaryCard
          title="Club Tables"
          value={totals.totalTables}
          subtitle={`${totals.activeTables} active · ${totals.totalTables - totals.activeTables} inactive`}
          icon={<Grid2x2 className="h-4 w-4" />}
        />
        <SummaryCard
          title="Total Chairs"
          value={totals.totalSeats}
          subtitle={`Across ${totals.totalTables} configured tables`}
          icon={<Spade className="h-4 w-4" />}
        />
        <SummaryCard
          title="Occupied Chairs"
          value={totals.occupiedSeats}
          subtitle={`${Math.round((totals.occupiedSeats / Math.max(totals.totalSeats, 1)) * 100)}% floor utilization`}
          icon={<Users className="h-4 w-4" />}
          accent="gold"
        />
        <SummaryCard
          title="Available Chairs"
          value={totals.availableSeats}
          subtitle="Ready to book right now"
          icon={<Crown className="h-4 w-4" />}
          accent="gold"
        />
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
            placeholder="Search table name or code (e.g. VIP Table 1)..."
            containerClassName="w-full sm:max-w-sm"
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <Select
              aria-label="Filter by zone"
              value={zoneFilter}
              onChange={(e) =>
                setZoneFilter(e.target.value as "ALL" | "VIP" | "NORMAL")
              }
              containerClassName="w-36"
              options={[
                { value: "ALL", label: "All Zones" },
                { value: "VIP", label: "VIP Zone" },
                { value: "NORMAL", label: "Normal Zone" },
              ]}
            />

            <Select
              aria-label="Filter by table status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "ALL" | "ACTIVE" | "INACTIVE")
              }
              containerClassName="w-36"
              options={[
                { value: "ALL", label: "All Statuses" },
                { value: "ACTIVE", label: "Active" },
                { value: "INACTIVE", label: "Inactive" },
              ]}
            />
          </div>
        </CardContent>
      </Card>

      {/* Seat Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-xs text-[#4B5563]">
        <span className="font-semibold text-[#111827]">Seat Key:</span>
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-[#C9687A] bg-white" />
            <span>Open</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-[#A84D5F] bg-[#C9687A]" />
            <span>Booked / Occupied</span>
          </span>
        </div>
      </div>

      {/* Live Tables Grid */}
      {filteredTables.length === 0 ? (
        <EmptyState
          title="No tables match your filters"
          description="Clear search and filters to view all configured tables."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch("");
                setZoneFilter("ALL");
                setStatusFilter("ALL");
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredTables.map((table) => {
            const liveFloor = floorMap[table.id];
            const chairs = liveFloor?.chairs ?? [];
            const isBusy = togglingId === table.id;

            return (
              <Card
                key={table.id}
                className={cn(
                  "flex flex-col justify-between overflow-hidden border-[#E5E7EB] bg-white transition",
                  !table.active && "opacity-75"
                )}
              >
                <CardContent className="flex h-full flex-col justify-between space-y-4 p-5">
                  <div className="space-y-4">
                    {/* Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "rounded-md px-2 py-0.5 font-mono text-[11px] font-bold text-white",
                              table.zone === "VIP"
                                ? "bg-[#A84D5F]"
                                : "bg-[#C9687A]"
                            )}
                          >
                            {table.number}
                          </span>
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                            {table.zone === "VIP" ? "VIP Zone" : "Normal Zone"}
                          </span>
                        </div>
                        <h3 className="mt-2 text-lg font-bold tracking-tight text-[#A84D5F] decoration-[#c99a4c] decoration-2 underline-offset-4">
                          {table.name}
                        </h3>
                      </div>

                      <StatusBadge
                        label={table.active ? "Active" : "Inactive"}
                        variant={table.active ? "success" : "neutral"}
                      />
                    </div>

                    {/* Occupancy Metrics */}
                    <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 text-center text-xs tabular-nums">
                      <div>
                        <p className="text-[11px] text-[#4B5563]">Total</p>
                        <p className="mt-0.5 font-mono text-sm font-semibold text-[#111827]">
                          {table.seats}
                        </p>
                      </div>
                      <div className="border-x border-[#E5E7EB]">
                        <p className="text-[11px] text-[#4B5563]">Booked</p>
                        <p className="mt-0.5 font-mono text-sm font-semibold text-[#A84D5F]">
                          {table.occupiedSeats}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#4B5563]">Open</p>
                        <p className="mt-0.5 font-mono text-sm font-semibold text-[#A84D5F]">
                          {table.openSeats}
                        </p>
                      </div>
                    </div>

                    {/* Chair Dots */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(chairs.length > 0
                        ? chairs
                        : Array.from({ length: table.seats }, (_, i) => ({
                            id: `${table.number}-C${i + 1}`,
                            chairNumber: i + 1,
                            label: `${table.number}-C${i + 1}`,
                            status: "AVAILABLE" as const,
                          }))
                      ).map((chair) => {
                        const occupant = occupantsByChair[chair.label];
                        const isBooked = chair.status === "BOOKED";
                        return (
                          <button
                            key={chair.id}
                            type="button"
                            onClick={() => {
                              setShow3D(true);
                              setPreviewTable(table);
                            }}
                            title={
                              isBooked
                                ? `${formatChairReadable(chair.label)} (${chair.label})${occupant ? ` · ${occupant.fullName}` : " · Booked"}`
                                : `${formatChairReadable(chair.label)} (${chair.label}) · Open`
                            }
                            className={cn(
                              "inline-flex h-7 min-w-8 items-center justify-center rounded-md border px-1.5 font-mono text-[10px] font-bold transition cursor-pointer",
                              isBooked
                                ? "border-[#8d2631] bg-[#c73543] text-white shadow-[0_2px_10px_-3px_rgba(199,53,67,0.8)]"
                                : "border-[#C9687A] bg-white text-[#A84D5F] hover:bg-[#FDF2F4]"
                            )}
                          >
                            C{chair.chairNumber}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Footer Actions */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-[#E5E7EB] pt-3.5">
                    <Button
                      variant="primary"
                      size="sm"
                      className="flex-1"
                      leftIcon={<Eye className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setShow3D(true);
                        setPreviewTable(table);
                      }}
                    >
                      View Seats
                    </Button>
                    {canEditSeats && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={Boolean(togglingId || savingTable || deletingTable)}
                        leftIcon={<Pencil className="h-3.5 w-3.5" />}
                        onClick={() => openEditTable(table)}
                      >
                        {canEditTables ? "Edit" : "Edit Seats"}
                      </Button>
                    )}
                    {canEditTables && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={Boolean(togglingId || savingTable || deletingTable)}
                        isLoading={isBusy}
                        leftIcon={<Power className="h-3.5 w-3.5" />}
                        onClick={() => void handleToggleTable(table)}
                      >
                        {table.active ? "Pause" : "Activate"}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Live Seat Map / 3D Modal */}
      {previewTable && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Live seats for ${previewTable.name}`}
        >
          <div
            className="fixed inset-0 bg-[#111827]/45 backdrop-blur-[2px]"
            onClick={() => setPreviewTable(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-semibold text-[#111827]">
                    {previewTable.name}
                  </h3>
                  <StatusBadge
                    label={previewTable.active ? "Active" : "Inactive"}
                    variant={previewTable.active ? "success" : "neutral"}
                  />
                </div>
                <p className="mt-0.5 text-xs text-[#4B5563]">
                  {previewTable.zone === "VIP" ? "VIP Zone" : "Normal Zone"} ·{" "}
                  {previewTable.occupiedSeats} booked · {previewTable.openSeats}{" "}
                  open
                </p>
              </div>
              <div className="flex items-center gap-2">
                {previewFloorTable && (
                  <button
                    type="button"
                    onClick={() => setShow3D((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#F0B8C2] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-[#A84D5F] hover:bg-[#FDF2F4] cursor-pointer"
                  >
                    <Box className="h-3.5 w-3.5" />
                    {show3D ? "Seat Map" : "View in 3D"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewTable(null)}
                  aria-label="Close table layout"
                  className="rounded-lg p-1.5 text-[#4B5563] hover:bg-[#FDF2F4] hover:text-[#111827] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {show3D && previewFloorTable ? (
              <Poker3DSeatSelector
                key={`admin-3d-${previewFloorTable.id}`}
                zone={previewFloorTable.zone}
                tables={[previewFloorTable]}
                selectedChairIds={[]}
                bookingLocked
                readOnlyLabel="Booked"
                onToggleChair={() => {}}
              />
            ) : (
              <BookedSeatMap
                tableName={previewTable.name}
                zone={previewTable.zone}
                highlightedChairLabels={previewBookedLabels}
                table={previewFloorTable}
                highlightLegendLabel="Booked"
              />
            )}

            {/* Live Occupant List */}
            <div className="mt-4 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#A84D5F]">
                Current Chair Status
              </p>
              {previewBookedLabels.length === 0 ? (
                <p className="mt-2 text-xs text-[#4B5563]">
                  All {previewTable.seats} chairs are currently open.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-[#E5E7EB]">
                  {previewBookedLabels.map((label) => {
                    const occupant = occupantsByChair[label];
                    return (
                      <li
                        key={label}
                        className="flex items-center justify-between gap-2 py-2 text-xs"
                      >
                        <span className="font-semibold text-[#111827]">
                          {formatChairReadable(label)}{" "}
                          <span className="font-mono text-[11px] text-[#4B5563]">
                            ({label})
                          </span>
                        </span>
                        <span className="flex items-center gap-2">
                          <div
                            role="button"
                            tabIndex={occupant?.userId && previewFloorTable?.chairs.some((chair) => chair.label === label) ? 0 : -1}
                            aria-disabled={!occupant?.userId || !previewFloorTable?.chairs.some((chair) => chair.label === label)}
                            onClick={() => {
                              const chairId = previewFloorTable?.chairs.find((chair) => chair.label === label)?.id;
                              if (occupant && chairId) setMemberProfile({ bookingId: occupant.bookingId, chairId, userId: occupant.userId, fullName: occupant.fullName, profilePhotoUrl: occupant.profilePhotoUrl, phone: occupant.phone, chairLabel: label, tableName: previewTable.name, checkedIn: occupant.checkedIn });
                            }}
                            onKeyDown={(event) => {
                              if (event.target !== event.currentTarget) return;
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                const chairId = previewFloorTable?.chairs.find((chair) => chair.label === label)?.id;
                                if (occupant && chairId) setMemberProfile({ bookingId: occupant.bookingId, chairId, userId: occupant.userId, fullName: occupant.fullName, profilePhotoUrl: occupant.profilePhotoUrl, phone: occupant.phone, chairLabel: label, tableName: previewTable.name, checkedIn: occupant.checkedIn });
                              }
                            }}
                            className={`inline-flex items-center gap-2 rounded-lg px-1.5 py-1 text-left font-bold text-[#A84D5F] underline decoration-[#c99a4c] decoration-2 underline-offset-2 transition hover:bg-[#eaf0e9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9687A] ${occupant?.userId && previewFloorTable?.chairs.some((chair) => chair.label === label) ? "cursor-pointer" : "cursor-default no-underline opacity-60"}`}
                          >
                            {occupant?.profilePhotoUrl ? (
                              <ViewProfilePhotoButton src={occupant.profilePhotoUrl} name={occupant.fullName} size="sm" rounded="full" className="h-7 w-7 border border-[#d8b66f]" />
                            ) : (
                              <span className="grid h-7 w-7 place-items-center rounded-full bg-[#e7eee7] text-[#42624e]"><UserRound className="h-4 w-4" /></span>
                            )}
                            <span>{occupant?.fullName ?? "Booked Guest"}</span>
                          </div>
                          <StatusBadge
                            label={
                              occupant?.checkedIn ? "Checked In" : "Booked"
                            }
                            variant={occupant?.checkedIn ? "success" : "gold"}
                          />
                          {canEditTables && occupant?.userId && previewFloorTable?.chairs.some((chair) => chair.label === label) && (
                            <button
                              type="button"
                              onClick={() => {
                                const chairId = previewFloorTable.chairs.find((chair) => chair.label === label)?.id;
                                if (chairId) setUnbookSeatTarget({ bookingId: occupant.bookingId, chairId, chairLabel: label, fullName: occupant.fullName });
                              }}
                              className="rounded-lg border border-[#c73543]/35 bg-[#fff1f2] px-2.5 py-1.5 text-[11px] font-bold text-[#a52f3c] transition hover:bg-[#ffe4e6]"
                            >
                              Unbook seat
                            </button>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
      <Modal
        open={staffBookingOpen}
        onClose={() => { if (!savingStaffBooking) setStaffBookingOpen(false); }}
        title="Book a table for a member"
        description="Choose a member, table, and one open seat. This staff booking does not require the member to complete the online checkout."
        size="lg"
        closeOnBackdropClick={!savingStaffBooking}
        footer={
          <>
            <Button variant="outline" disabled={savingStaffBooking} onClick={() => setStaffBookingOpen(false)}>Cancel</Button>
            <Button variant="primary" isLoading={savingStaffBooking} disabled={!staffBookingMemberId || staffBookingChairIds.length === 0 || Boolean(selectedStaffMember?.activeBookingLabel)} onClick={() => void handleStaffBooking()}>
              Book {staffBookingChairIds.length || "seat"}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <Input
            label="Find member"
            value={staffMemberSearch}
            onChange={(event) => setStaffMemberSearch(event.target.value)}
            placeholder="Search by name or mobile number"
            leftIcon={<Search className="h-4 w-4" />}
          />
          <div className="max-h-52 space-y-1 overflow-y-auto rounded-xl border border-[#E5E7EB] bg-white p-1.5">
            {loadingStaffMembers ? (
              <p className="px-3 py-5 text-center text-sm text-[#4B5563]">Loading members…</p>
            ) : matchingStaffMembers.length === 0 ? (
              <p className="px-3 py-5 text-center text-sm text-[#4B5563]">No members match that search.</p>
            ) : matchingStaffMembers.map((member) => {
              const disabled = Boolean(member.activeBookingLabel);
              const selected = member.id === staffBookingMemberId;
              return (
                <button
                  key={member.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => setStaffBookingMemberId(member.id)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition",
                    selected ? "bg-[#e8eee5] ring-1 ring-[#68866c]" : "hover:bg-[#F8FAFC]",
                    disabled && "cursor-not-allowed opacity-55"
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-[#A84D5F]">{member.fullName}</span>
                    <span className="block text-xs text-[#4B5563]">{member.phone ? `+91 ${member.phone}` : "No mobile number"}</span>
                  </span>
                  <span className="shrink-0 text-right text-[11px] font-medium text-[#4B5563]">
                    {member.activeBookingLabel ? `Already booked · ${member.activeBookingLabel}` : selected ? "Selected" : "Available to book"}
                  </span>
                </button>
              );
            })}
          </div>

          {availableStaffTables.length > 0 ? (
            <Select
              label="Table"
              value={staffBookingTableId}
              onChange={(event) => {
                setStaffBookingTableId(event.target.value);
                setStaffBookingChairIds([]);
              }}
              options={availableStaffTables.map((table) => ({ value: table.id, label: `${table.name} · ${table.zone === "VIP" ? "VIP" : "Normal"}` }))}
            />
          ) : (
            <p className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 text-sm text-[#4B5563]">There are no active tables with open seats.</p>
          )}

          {selectedStaffTable && (
            <div className="space-y-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-[#111827]">Choose one seat</p>
                <span className="text-xs font-medium text-[#4B5563]">{staffBookingChairIds.length}/{maxSeatsPerBooking} selected · {selectedStaffTable.chairs.filter((chair) => chair.status === "AVAILABLE").length} open</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {selectedStaffTable.chairs.map((chair) => {
                  const selected = staffBookingChairIds.includes(chair.id);
                  const available = chair.status === "AVAILABLE";
                  return (
                    <button
                      key={chair.id}
                      type="button"
                      disabled={!available}
                      onClick={() => setStaffBookingChairIds((current) => {
                        if (current.includes(chair.id)) return current.filter((id) => id !== chair.id);
                        if (current.length >= maxSeatsPerBooking) {
                          toast.info("A member can book only one seat.");
                          return current;
                        }
                        return [...current, chair.id];
                      })}
                      className={cn(
                        "min-w-20 rounded-lg border px-3 py-2 text-xs font-bold transition",
                        selected ? "border-[#A84D5F] bg-[#A84D5F] text-white shadow-sm" : available ? "border-[#68866c] bg-white text-[#A84D5F] hover:bg-[#e8eee5]" : "cursor-not-allowed border-[#cbd0ca] bg-[#e5e7e4] text-[#7c817b]"
                      )}
                    >
                      {chair.label}
                      <span className="mt-0.5 block text-[10px] font-medium opacity-80">
                        {selected ? "Selected" : available ? formatINR(chair.price ?? 0) : chair.status === "RESERVED" ? "Held" : "Booked"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {selectedStaffMember?.activeBookingLabel && (
            <p className="rounded-xl border border-[#c73543]/25 bg-[#fff1f2] p-3 text-sm text-[#a52f3c]">This member already has an active booking at {selectedStaffMember.activeBookingLabel}. Cancel it before assigning another table.</p>
          )}
        </div>
      </Modal>
      <Modal
        open={Boolean(tableEditor)}
        onClose={() => { if (!savingTable) setTableEditor(null); }}
        title={
          tableEditor?.mode === "create"
            ? "Add table"
            : canEditTables
              ? "Edit table settings"
              : "Edit table seat count"
        }
        description={
          canEditTables
            ? "Set the table details and seat capacity (2–12 seats). Changes show live to players."
            : "Set how many seats (2–12) are active on this table. The exact same seat count shows immediately to players."
        }
        closeOnBackdropClick={!savingTable}
        footer={
          <>
            {canEditTables && tableEditor?.mode === "edit" && (
              <Button
                variant="ghost"
                disabled={savingTable}
                leftIcon={<Trash2 className="h-3.5 w-3.5 text-[#A84D5F]" />}
                onClick={() => {
                  const target = tableEditor.table;
                  setTableEditor(null);
                  setDeleteTable(target);
                }}
              >
                Delete
              </Button>
            )}
            <Button variant="outline" disabled={savingTable} onClick={() => setTableEditor(null)}>Cancel</Button>
            <Button
              variant="primary"
              isLoading={savingTable}
              disabled={
                !Number.isInteger(Number(tableForm.seats)) ||
                tableForm.seats < 2 ||
                tableForm.seats > 12 ||
                (canEditTables && (!tableForm.name.trim() || !tableForm.game.trim() || !tableForm.stakes.trim()))
              }
              onClick={() => void saveTable()}
            >
              {tableEditor?.mode === "create" ? "Add table" : canEditTables ? "Save changes" : "Save seats"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {tableEditor?.mode === "edit" && (
            <div className="flex items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#FDF2F4]/60 px-3 py-2 text-xs">
              <div>
                <span className="text-[#4B5563]">Table code: </span>
                <span className="font-mono font-semibold text-[#111827]">{tableEditor.table.number}</span>
              </div>
              {!canEditTables && (
                <span className="font-semibold text-[#A84D5F]">{tableEditor.table.name}</span>
              )}
            </div>
          )}
          {canEditTables ? (
            <>
              <Input label="Table name" required maxLength={60} value={tableForm.name} onChange={(event) => setTableForm((form) => ({ ...form, name: event.target.value }))} placeholder="Example: VIP Table 2" />
              <div className="grid gap-4 sm:grid-cols-2">
                <Select label="Zone" value={tableForm.zone} onChange={(event) => setTableForm((form) => ({ ...form, zone: event.target.value as "VIP" | "NORMAL" }))} options={[{ value: "NORMAL", label: "Normal" }, { value: "VIP", label: "VIP" }]} />
                <Input label="Seats" required type="number" min={2} max={12} value={String(tableForm.seats)} helperText="Between 2 and 12 · synced live to users" onChange={(event) => setTableForm((form) => ({ ...form, seats: Number(event.target.value) }))} />
              </div>
              <Input label="Game" required maxLength={80} value={tableForm.game} onChange={(event) => setTableForm((form) => ({ ...form, game: event.target.value }))} placeholder="Example: Texas Hold’em" />
              <Input label="Stakes" required maxLength={50} value={tableForm.stakes} onChange={(event) => setTableForm((form) => ({ ...form, stakes: event.target.value }))} placeholder="Example: 1/2" />
            </>
          ) : (
            <Input
              label="Number of Seats"
              required
              type="number"
              min={2}
              max={12}
              value={String(tableForm.seats)}
              helperText="Between 2 and 12 seats · updates live for all players immediately"
              onChange={(event) => setTableForm((form) => ({ ...form, seats: Number(event.target.value) }))}
            />
          )}
          {tableEditor?.mode === "edit" && (
            <p className="rounded-lg bg-[#F8FAFC] p-3 text-xs leading-relaxed text-[#4B5563]">
              {canEditTables
                ? "Table name, zone, game, and stakes can be changed after current bookings are checked out. Reducing seats requires the removed seats to be empty. The updated seat count reflects live on every player’s booking screen."
                : "Reducing seats requires the removed seats to be empty. Once saved, the exact same number of seats shows live on every player’s booking screen."}
            </p>
          )}
        </div>
      </Modal>
      <ConfirmDialog
        open={Boolean(deleteTable)}
        onClose={() => { if (!deletingTable) setDeleteTable(null); }}
        onConfirm={() => void confirmDeleteTable()}
        isLoading={deletingTable}
        tone="danger"
        title="Delete this table and its bookings?"
        description={deleteTable ? `This permanently deletes ${deleteTable.name} (${deleteTable.number}), cancels its active bookings and requests, checks out any checked-in guests, and deletes its saved booking and check-in history. At least one table must remain configured. This cannot be undone.` : "This permanently deletes this table, its active bookings, and its saved history."}
        confirmLabel="Delete table and bookings"
      />
      <ConfirmDialog
        open={Boolean(cancelBookingTarget)}
        onClose={() => { if (!cancellingBooking) setCancelBookingTarget(null); }}
        onConfirm={() => void handleStaffCancelBooking()}
        isLoading={cancellingBooking}
        tone="danger"
        title="Cancel this table booking?"
        description={cancelBookingTarget ? `This releases the active seat booking for ${cancelBookingTarget.fullName}. If they are checked in, they will be checked out as part of cancellation.` : "This releases the member’s active seat booking."}
        confirmLabel="Cancel whole booking"
      />
      <ConfirmDialog
        open={Boolean(unbookSeatTarget)}
        onClose={() => { if (!unbookingSeat) setUnbookSeatTarget(null); }}
        onConfirm={() => void handleUnbookSeat()}
        isLoading={unbookingSeat}
        tone="danger"
        title="Unbook this seat?"
        description={unbookSeatTarget ? `This releases ${unbookSeatTarget.chairLabel} for ${unbookSeatTarget.fullName}. Their other booked seats will remain assigned. If this is their last seat, their booking will be cancelled.` : "This releases only the selected seat from the member’s booking."}
        confirmLabel="Unbook seat"
      />
      {memberProfile && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#15241f]/55 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={`${memberProfile.fullName} profile`} onClick={() => setMemberProfile(null)}>
          <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-[#d8b66f] bg-[#fffaf0] shadow-[0_28px_90px_-25px_rgba(11,27,21,0.7)]" onClick={(event) => event.stopPropagation()}>
            <div className="h-24 bg-gradient-to-br from-[#9A4052] via-[#285542] to-[#bd9148]" />
            <button type="button" aria-label="Close member profile" onClick={() => setMemberProfile(null)} className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-[#fffaf0]/90 text-[#A84D5F] shadow-md transition hover:rotate-90 hover:bg-white"><X className="h-4 w-4" /></button>
            <div className="px-6 pb-6">
              <div className="-mt-12 flex items-end justify-between">
                <ViewProfilePhotoButton src={memberProfile.profilePhotoUrl} name={memberProfile.fullName} size="xl" rounded="full" className="h-[88px] w-[88px] border-4 border-[#fffaf0] shadow-lg" />
                <StatusBadge label={memberProfile.checkedIn ? "Checked In" : "Booked"} variant={memberProfile.checkedIn ? "success" : "gold"} />
              </div>
              <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.2em] text-[#96733c]">GT Galaxy member</p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#A84D5F]">{memberProfile.fullName}</h2>
              <div className="mt-5 grid grid-cols-2 gap-2 rounded-2xl border border-[#e8dcc5] bg-white/75 p-3 text-sm">
                <span className="text-[#817766]">Table</span><span className="text-right font-semibold text-[#A84D5F]">{memberProfile.tableName}</span>
                <span className="border-t border-[#eee5d5] pt-2 text-[#817766]">Seat</span><span className="border-t border-[#eee5d5] pt-2 text-right font-semibold text-[#A84D5F]">{memberProfile.chairLabel}</span>
                <span className="border-t border-[#eee5d5] pt-2 text-[#817766]">Phone</span><span className="border-t border-[#eee5d5] pt-2 text-right font-semibold text-[#A84D5F]">{memberProfile.phone ? <a href={`tel:+91${memberProfile.phone}`} className="hover:underline">+91 {memberProfile.phone}</a> : "Not provided"}</span>
              </div>
              <Link href={`/players/${encodeURIComponent(memberProfile.userId)}`} className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#A84D5F] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#9A4052] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c99a4c]">
                View full profile
              </Link>
              {canEditTables && (
                <div className="mt-2 grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setUnbookSeatTarget({ bookingId: memberProfile.bookingId, chairId: memberProfile.chairId, chairLabel: memberProfile.chairLabel, fullName: memberProfile.fullName });
                      setMemberProfile(null);
                    }}
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[#c73543]/35 bg-[#fff1f2] px-4 py-2.5 text-sm font-bold text-[#a52f3c] transition hover:bg-[#ffe4e6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c73543]"
                  >
                    Unbook this seat
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCancelBookingTarget({ id: memberProfile.bookingId, fullName: memberProfile.fullName });
                      setMemberProfile(null);
                    }}
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[#c73543]/35 bg-white px-4 py-2.5 text-sm font-bold text-[#a52f3c] transition hover:bg-[#fff1f2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c73543]"
                  >
                    Cancel whole booking
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

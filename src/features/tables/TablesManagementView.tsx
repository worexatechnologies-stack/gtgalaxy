"use client";

import * as React from "react";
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
} from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useAuthStore } from "@/store";
import { cn } from "@/utils";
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
  fullName: string;
  tableId: string;
  chairs: string[];
  checkInStatus: "PENDING" | "CHECKED_IN" | "CHECKED_OUT";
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
  const canManage =
    isSuperAdmin || user?.role === "RECEPTIONIST";

  const [tables, setTables] = React.useState<ClubTableRow[]>([]);
  const [floorMap, setFloorMap] = React.useState<Record<string, FloorTable>>({});
  const [occupantsByChair, setOccupantsByChair] = React.useState<
    Record<string, { fullName: string; checkedIn: boolean }>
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
  const [show3D, setShow3D] = React.useState(false);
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
    const [tablesRes, floorRes, bookingsRes] = await Promise.all([
      fetch("/api/club-tables", { cache: "no-store" }),
      fetch("/api/bookings/floor-plan", { cache: "no-store" }),
      fetch("/api/reception/bookings", { cache: "no-store" }),
    ]);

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
      };
      const nextMap: Record<string, FloorTable> = {};
      for (const t of [
        ...(floorData.vipTables ?? []),
        ...(floorData.normalTables ?? []),
      ]) {
        nextMap[t.id] = t;
      }
      setFloorMap(nextMap);
    }

    if (bookingsRes.ok) {
      const bookingsData = (await bookingsRes.json()) as {
        bookings?: ReceptionBookingSummary[];
      };
      const nextOccupants: Record<
        string,
        { fullName: string; checkedIn: boolean }
      > = {};
      for (const b of bookingsData.bookings ?? []) {
        if (b.checkInStatus === "CHECKED_OUT") continue;
        for (const chairLabel of b.chairs ?? []) {
          nextOccupants[chairLabel] = {
            fullName: b.fullName,
            checkedIn: b.checkInStatus === "CHECKED_IN",
          };
        }
      }
      setOccupantsByChair(nextOccupants);
    }
  }, []);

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
    if (!isSuperAdmin || !editor) return;
    setSavingTable(true);
    try {
      const isCreate = editor.mode === "create";
      const url = isCreate ? "/api/club-tables" : `/api/club-tables/${editor.table.id}`;
      const response = await fetch(url, {
        method: isCreate ? "POST" : "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(tableForm),
      });
      const result = await response.json() as { error?: string; table?: { number: string } };
      if (!response.ok) throw new Error(result.error || "Could not save table settings.");
      setTableEditor(null);
      await load();
      toast.success(isCreate ? `Added ${result.table?.number ?? "table"}.` : "Table settings saved.");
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
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not delete this table.");
      const deletedName = deleteTable.name;
      setDeleteTable(null);
      await load();
      toast.success(`${deletedName} deleted.`);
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
            {isSuperAdmin && <Button variant="primary" size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={openCreateTable}>Add table</Button>}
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
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E8D5CF] bg-[#FFFCF8] px-4 py-2.5 text-xs text-[#806C6D]">
        <span className="font-semibold text-[#49363A]">Seat Key:</span>
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-[#B76E79] bg-white" />
            <span>Open</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-[#92505B] bg-[#B76E79]" />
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
                  "flex flex-col justify-between overflow-hidden border-[#E8D5CF] bg-[#FFFCF8] transition",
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
                                ? "bg-[#92505B]"
                                : "bg-[#B76E79]"
                            )}
                          >
                            {table.number}
                          </span>
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#806C6D]">
                            {table.zone === "VIP" ? "VIP Zone" : "Normal Zone"}
                          </span>
                        </div>
                        <h3 className="mt-2 text-lg font-semibold text-[#49363A]">
                          {table.name}
                        </h3>
                      </div>

                      <StatusBadge
                        label={table.active ? "Active" : "Inactive"}
                        variant={table.active ? "success" : "neutral"}
                      />
                    </div>

                    {/* Occupancy Metrics */}
                    <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-3 text-center text-xs tabular-nums">
                      <div>
                        <p className="text-[11px] text-[#806C6D]">Total</p>
                        <p className="mt-0.5 font-mono text-sm font-semibold text-[#49363A]">
                          {table.seats}
                        </p>
                      </div>
                      <div className="border-x border-[#E8D5CF]">
                        <p className="text-[11px] text-[#806C6D]">Booked</p>
                        <p className="mt-0.5 font-mono text-sm font-semibold text-[#92505B]">
                          {table.occupiedSeats}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#806C6D]">Open</p>
                        <p className="mt-0.5 font-mono text-sm font-semibold text-[#92505B]">
                          {table.openSeats}
                        </p>
                      </div>
                    </div>

                    {/* 7 Chair Dots */}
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
                              setShow3D(false);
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
                                ? "border-[#92505B] bg-[#B76E79] text-white"
                                : "border-[#B76E79] bg-white text-[#92505B] hover:bg-[#F5EBDD]"
                            )}
                          >
                            C{chair.chairNumber}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Footer Actions */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-[#E8D5CF] pt-3.5">
                    <Button
                      variant="primary"
                      size="sm"
                      className="flex-1"
                      leftIcon={<Eye className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setShow3D(false);
                        setPreviewTable(table);
                      }}
                    >
                      View Seats
                    </Button>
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
                    {isSuperAdmin && <>
                      <Button variant="outline" size="sm" disabled={Boolean(togglingId || savingTable || deletingTable)} leftIcon={<Pencil className="h-3.5 w-3.5" />} onClick={() => openEditTable(table)}>Edit</Button>
                      <Button variant="danger" size="sm" disabled={Boolean(togglingId || savingTable || deletingTable || tables.length <= 1)} leftIcon={<Trash2 className="h-3.5 w-3.5" />} title={tables.length <= 1 ? "Keep at least one table configured" : undefined} onClick={() => setDeleteTable(table)}>Delete</Button>
                    </>}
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
            className="fixed inset-0 bg-[#49363A]/45 backdrop-blur-[2px]"
            onClick={() => setPreviewTable(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E8D5CF] bg-[#FFFCF8] p-5 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-semibold text-[#49363A]">
                    {previewTable.name}
                  </h3>
                  <StatusBadge
                    label={previewTable.active ? "Active" : "Inactive"}
                    variant={previewTable.active ? "success" : "neutral"}
                  />
                </div>
                <p className="mt-0.5 text-xs text-[#806C6D]">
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
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D9A0A8] bg-[#FFF8F0] px-2.5 py-1.5 text-xs font-semibold text-[#92505B] hover:bg-[#F5EBDD] cursor-pointer"
                  >
                    <Box className="h-3.5 w-3.5" />
                    {show3D ? "Seat Map" : "View in 3D"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewTable(null)}
                  aria-label="Close table layout"
                  className="rounded-lg p-1.5 text-[#806C6D] hover:bg-[#F5EBDD] hover:text-[#49363A] cursor-pointer"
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
            <div className="mt-4 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#92505B]">
                Current Chair Status
              </p>
              {previewBookedLabels.length === 0 ? (
                <p className="mt-2 text-xs text-[#806C6D]">
                  All {previewTable.seats} chairs are currently open.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-[#E8D5CF]">
                  {previewBookedLabels.map((label) => {
                    const occupant = occupantsByChair[label];
                    return (
                      <li
                        key={label}
                        className="flex items-center justify-between gap-2 py-2 text-xs"
                      >
                        <span className="font-semibold text-[#49363A]">
                          {formatChairReadable(label)}{" "}
                          <span className="font-mono text-[11px] text-[#806C6D]">
                            ({label})
                          </span>
                        </span>
                        <span className="flex items-center gap-2">
                          <span className="text-[#49363A]">
                            {occupant?.fullName ?? "Booked Guest"}
                          </span>
                          <StatusBadge
                            label={
                              occupant?.checkedIn ? "Checked In" : "Booked"
                            }
                            variant={occupant?.checkedIn ? "success" : "gold"}
                          />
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
        open={Boolean(tableEditor)}
        onClose={() => { if (!savingTable) setTableEditor(null); }}
        title={tableEditor?.mode === "create" ? "Add table" : "Edit table settings"}
        description="Set the table details and seat capacity. Each table supports 2–12 seats."
        closeOnBackdropClick={!savingTable}
        footer={
          <>
            <Button variant="outline" disabled={savingTable} onClick={() => setTableEditor(null)}>Cancel</Button>
            <Button variant="primary" isLoading={savingTable} disabled={!tableForm.name.trim() || !tableForm.game.trim() || !tableForm.stakes.trim() || tableForm.seats < 2 || tableForm.seats > 12} onClick={() => void saveTable()}>{tableEditor?.mode === "create" ? "Add table" : "Save changes"}</Button>
          </>
        }
      >
        <div className="space-y-4">
          {tableEditor?.mode === "edit" && <div className="rounded-lg border border-[#E8D5CF] bg-[#F5EBDD]/60 px-3 py-2 text-xs"><span className="text-[#806C6D]">Table code: </span><span className="font-mono font-semibold text-[#49363A]">{tableEditor.table.number}</span></div>}
          <Input label="Table name" required maxLength={60} value={tableForm.name} onChange={(event) => setTableForm((form) => ({ ...form, name: event.target.value }))} placeholder="Example: VIP Table 2" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Zone" value={tableForm.zone} onChange={(event) => setTableForm((form) => ({ ...form, zone: event.target.value as "VIP" | "NORMAL" }))} options={[{ value: "NORMAL", label: "Normal" }, { value: "VIP", label: "VIP" }]} />
            <Input label="Seats" required type="number" min={2} max={12} value={String(tableForm.seats)} helperText="Between 2 and 12" onChange={(event) => setTableForm((form) => ({ ...form, seats: Number(event.target.value) }))} />
          </div>
          <Input label="Game" required maxLength={80} value={tableForm.game} onChange={(event) => setTableForm((form) => ({ ...form, game: event.target.value }))} placeholder="Example: Texas Hold’em" />
          <Input label="Stakes" required maxLength={50} value={tableForm.stakes} onChange={(event) => setTableForm((form) => ({ ...form, stakes: event.target.value }))} placeholder="Example: 1/2" />
          {tableEditor?.mode === "edit" && <p className="rounded-lg bg-[#FFF8F0] p-3 text-xs leading-relaxed text-[#806C6D]">Table name, zone, game, and stakes can be changed after current bookings are checked out. Reducing seats also requires the removed seats to be empty.</p>}
        </div>
      </Modal>
      <ConfirmDialog
        open={Boolean(deleteTable)}
        onClose={() => { if (!deletingTable) setDeleteTable(null); }}
        onConfirm={() => void confirmDeleteTable()}
        isLoading={deletingTable}
        tone="danger"
        title="Delete this table?"
        description={deleteTable ? `This permanently deletes ${deleteTable.name} (${deleteTable.number}) and its saved booking and check-in history. Everyone must be checked out first. At least one table must remain configured. This cannot be undone.` : "This permanently deletes this table and its saved history."}
        confirmLabel="Delete table"
      />
    </div>
  );
}

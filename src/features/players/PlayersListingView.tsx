"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Eye,
  FileText,
  Grid2x2,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  ConfirmDialog,
  DataTable,
  type DataTableColumn,
  Input,
  LoadingState,
  PageHeader,
  PlayerAvatar,
  Select,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import { useAuthStore, usePlayersStore } from "@/store";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import type { Player } from "@/types";
import { PaginationBar } from "./PaginationBar";

export function PlayersListingView() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const players = usePlayersStore((s) => s.players);
  const hasHydrated = usePlayersStore((s) => s.hasHydrated);
  const syncServerPlayers = usePlayersStore((s) => s.syncServerPlayers);
  const removePlayer = usePlayersStore((s) => s.removePlayer);

  const [loadingServer, setLoadingServer] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [bookingFilter, setBookingFilter] = React.useState("ALL");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);
  const [pendingDelete, setPendingDelete] = React.useState<Player | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const loadRegisteredPlayers = React.useCallback(async () => {
    try {
      const response = await fetch("/api/reception/players", {
        cache: "no-store",
      });
      if (!response.ok) return;
      const result = (await response.json()) as { players?: Player[] };
      if (Array.isArray(result.players)) {
        syncServerPlayers(result.players);
      }
    } finally {
      setLoadingServer(false);
    }
  }, [syncServerPlayers]);

  React.useEffect(() => {
    if (!user) return;
    void loadRegisteredPlayers();
  }, [loadRegisteredPlayers, user]);

  useRealtimeRefresh(
    [
      "member.deleted",
      "member.kyc.updated",
      "profile.photo.updated",
      "seat.updated",
      "booking.updated",
      "checkin.updated",
    ],
    loadRegisteredPlayers
  );

  const stats = React.useMemo(() => {
    const total = players.length;
    const booked = players.filter((p) => Boolean(p.activeBooking)).length;
    const checkedIn = players.filter((p) =>
      Boolean(p.activeBooking?.checkedInAt)
    ).length;
    return { total, booked, checkedIn };
  }, [players]);

  const filteredPlayers = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      const matchesBooking =
        bookingFilter === "ALL" ||
        (bookingFilter === "BOOKED" && Boolean(p.activeBooking)) ||
        (bookingFilter === "CHECKED_IN" &&
          Boolean(p.activeBooking?.checkedInAt)) ||
        (bookingFilter === "NO_TABLE" && !p.activeBooking);
      const matchesSearch =
        !q ||
        p.playerId.toLowerCase().includes(q) ||
        p.fullName.toLowerCase().includes(q) ||
        p.mobileNumber.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        (p.activeBooking?.tableLabel ?? "").toLowerCase().includes(q) ||
        (p.uploadedDocuments ?? []).some(
          (d) =>
            d.label.toLowerCase().includes(q) ||
            d.fileName.toLowerCase().includes(q)
        );
      return matchesBooking && matchesSearch;
    });
  }, [players, search, bookingFilter]);

  const paginatedPlayers = React.useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(filteredPlayers.length / pageSize));
    const currentPage = Math.min(page, totalPages);
    const startIndex = (currentPage - 1) * pageSize;
    return filteredPlayers.slice(startIndex, startIndex + pageSize);
  }, [filteredPlayers, page, pageSize]);

  const hasActiveFilters = search.trim() !== "" || bookingFilter !== "ALL";
  const deletePlayer = async () => {
    if (!pendingDelete || user?.role !== "SUPER_ADMIN") return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/admin/members/${pendingDelete.id}`, { method: "DELETE" });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not delete this member profile.");
      removePlayer(pendingDelete.id);
      setPendingDelete(null);
      toast.success(`${pendingDelete.fullName}’s profile was deleted.`);
      void loadRegisteredPlayers();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete this member profile.");
    } finally {
      setDeleting(false);
    }
  };

  const columns: DataTableColumn<Player>[] = [
    {
      key: "playerId",
      header: "Member ID",
      width: "98px",
      sortable: true,
      sortValue: (row) => row.playerId,
      render: (row) => (
        <span className="font-mono text-xs font-bold text-[#92505B] whitespace-nowrap">
          {row.playerId}
        </span>
      ),
    },
    {
      key: "fullName",
      header: "Member",
      sortable: true,
      sortValue: (row) => row.fullName,
      render: (row) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <PlayerAvatar
            src={row.profilePhotoUrl ?? row.document.previewDataUrl}
            name={row.fullName}
            size="sm"
            rounded="lg"
          />
          <div className="min-w-0">
            <p className="truncate font-semibold text-[#49363A]">
              {row.fullName}
            </p>
            <p className="truncate text-xs text-[#806C6D]">{row.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: "mobileNumber",
      header: "Mobile",
      width: "145px",
      sortable: true,
      sortValue: (row) => row.mobileNumber,
      render: (row) => (
        <span className="font-mono text-xs text-[#49363A] whitespace-nowrap">
          {row.mobileNumber}
        </span>
      ),
    },
    {
      key: "table",
      header: "Booked Table",
      width: "165px",
      sortable: true,
      sortValue: (row) => row.activeBooking?.tableLabel ?? "",
      render: (row) =>
        row.activeBooking ? (
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-[#49363A] whitespace-nowrap">
                {row.activeBooking.tableLabel}
              </span>
              <StatusBadge
                label={row.activeBooking.checkedInAt ? "Checked In" : "Booked"}
                variant={row.activeBooking.checkedInAt ? "success" : "gold"}
              />
            </div>
            {row.activeBooking.chairs.length > 0 && (
              <p className="truncate font-mono text-[11px] text-[#806C6D]">
                {row.activeBooking.chairs.join(", ")}
              </p>
            )}
          </div>
        ) : (
          <span className="text-xs text-[#A18B8C]">No table booked</span>
        ),
    },
    {
      key: "documents",
      header: "Documents",
      width: "155px",
      render: (row) => {
        const docs = row.uploadedDocuments ?? [];
        if (docs.length === 0) {
          return <span className="text-xs text-[#A18B8C]">None</span>;
        }
        return (
          <div className="flex flex-wrap gap-1">
            {docs.map((doc) => (
              <span
                key={doc.field}
                title={doc.fileName}
                className="inline-flex items-center gap-1 rounded-md border border-[#E8D5CF] bg-[#FFF8F0] px-2 py-0.5 text-[11px] font-medium text-[#92505B]"
              >
                <FileText className="h-3 w-3 shrink-0" />
                {doc.label}
              </span>
            ))}
          </div>
        );
      },
    },
    {
      key: "registrationDate",
      header: "Joined",
      width: "105px",
      sortable: true,
      sortValue: (row) => row.registrationDate,
      render: (row) => (
        <span className="font-mono text-xs text-[#806C6D] whitespace-nowrap">
          {row.registrationDate}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      width: user?.role === "SUPER_ADMIN" ? "190px" : "96px",
      align: "right",
      render: (row) => (
        <div className="flex justify-end gap-2">
          <Link
            href={`/players/${row.playerId}`}
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Eye className="h-3.5 w-3.5" />}
            >
              Open
            </Button>
          </Link>
          {user?.role === "SUPER_ADMIN" && (
            <Button
              variant="danger"
              size="sm"
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={(event) => {
                event.stopPropagation();
                setPendingDelete(row);
              }}
            >
              Delete
            </Button>
          )}
        </div>
      ),
    },
  ];

  if (!hasHydrated || (loadingServer && players.length === 0)) {
    return (
      <LoadingState
        title="Loading Players"
        description="Fetching registered club members..."
      />
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Players"
        description="Every registered member with their profile photo, uploaded ID documents, booked table, and food orders."
        badge={
          <StatusBadge label={`${players.length} Members`} variant="gold" />
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SummaryCard
          title="Total Members"
          value={stats.total}
          subtitle="Registered accounts"
          icon={<Users className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Table Booked"
          value={stats.booked}
          subtitle="Active seat reservations"
          icon={<Grid2x2 className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Checked In"
          value={stats.checkedIn}
          subtitle="Currently entered at door"
          icon={<CheckCircle2 className="h-4.5 w-4.5" />}
        />
      </div>

      <DataTable
        data={paginatedPlayers}
        columns={columns}
        keyExtractor={(row) => row.playerId}
        onRowClick={(row) => router.push(`/players/${row.playerId}`)}
        emptyTitle="No players match your filters"
        emptyDescription="Try clearing your search or switching the booking filter."
        emptyAction={
          hasActiveFilters ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch("");
                setBookingFilter("ALL");
                setPage(1);
              }}
            >
              Clear Filters
            </Button>
          ) : undefined
        }
        toolbar={
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              leftIcon={<Search className="h-4 w-4" />}
              placeholder="Search name, mobile, email, table, or document..."
              containerClassName="w-full sm:max-w-sm"
            />

            <div className="flex items-center gap-2">
              <Select
                aria-label="Filter by booking status"
                value={bookingFilter}
                onChange={(e) => {
                  setBookingFilter(e.target.value);
                  setPage(1);
                }}
                containerClassName="w-44"
                options={[
                  { value: "ALL", label: "All Members" },
                  { value: "BOOKED", label: "Table Booked" },
                  { value: "CHECKED_IN", label: "Checked In" },
                  { value: "NO_TABLE", label: "No Table Yet" },
                ]}
              />

              {hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setBookingFilter("ALL");
                    setPage(1);
                  }}
                >
                  Reset
                </Button>
              )}
            </div>
          </div>
        }
        footer={
          <PaginationBar
            embedded
            totalItems={filteredPlayers.length}
            page={page}
            pageSize={pageSize}
            pageSizeOptions={[10, 25, 50]}
            itemLabel="members"
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        }
      />
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => { if (!deleting) setPendingDelete(null); }}
        onConfirm={() => void deletePlayer()}
        isLoading={deleting}
        tone="danger"
        title="Delete this member profile?"
        description={pendingDelete ? `This permanently deletes ${pendingDelete.fullName}’s profile, uploaded KYC documents, and stored booking and food-order history. Active bookings or open food orders must be cleared first. This cannot be undone.` : "This permanently deletes the member profile and associated records."}
        confirmLabel="Delete profile"
      />
    </div>
  );
}

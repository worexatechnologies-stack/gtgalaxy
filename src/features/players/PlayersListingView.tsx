"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Edit3,
  Eye,
  FileText,
  Grid2x2,
  Search,
  Trash2,
  UserPlus,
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
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  SummaryCard,
  ViewProfilePhotoButton,
} from "@/components/ui";
import { useAuthStore, usePlayersStore } from "@/store";
import { useMarkSidebarViewed } from "@/hooks/useMarkSidebarViewed";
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
  useMarkSidebarViewed("players", !loadingServer && hasHydrated);
  const [search, setSearch] = React.useState("");
  const [bookingFilter, setBookingFilter] = React.useState("ALL");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);
  const [pendingDelete, setPendingDelete] = React.useState<Player | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [addMemberOpen, setAddMemberOpen] = React.useState(false);
  const [creatingMember, setCreatingMember] = React.useState(false);
  const [newMemberName, setNewMemberName] = React.useState("");
  const [newMemberPhone, setNewMemberPhone] = React.useState("");
  const [newMemberEmail, setNewMemberEmail] = React.useState("");
  const [editingMember, setEditingMember] = React.useState<Player | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editCode, setEditCode] = React.useState("");
  const [editPhone, setEditPhone] = React.useState("");
  const [editEmail, setEditEmail] = React.useState("");
  const [editKyc, setEditKyc] = React.useState<"KYC_REQUIRED" | "PENDING_REVIEW" | "APPROVED" | "REJECTED">("PENDING_REVIEW");
  const [savingEdit, setSavingEdit] = React.useState(false);

  const openEditMember = (member: Player) => {
    setEditingMember(member);
    setEditName(member.fullName);
    setEditCode(member.playerId);
    setEditPhone(member.mobileNumber.replace(/\D/g, "").slice(-10));
    setEditEmail(member.email);
    setEditKyc(
      member.kycStatus === "VERIFIED"
        ? "APPROVED"
        : member.kycStatus === "REJECTED"
          ? "REJECTED"
          : "PENDING_REVIEW"
    );
  };

  const saveMemberEdit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingMember || user?.role !== "SUPER_ADMIN") return;
    setSavingEdit(true);
    try {
      const response = await fetch(`/api/admin/members/${editingMember.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fullName: editName.trim(),
          employeeId: editCode.trim(),
          phone: editPhone.trim(),
          email: editEmail.trim(),
          kycStatus: editKyc,
        }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!response.ok) {
        throw new Error(result.message || result.error || "Could not update member profile.");
      }
      toast.success(`Updated ${editName.trim()}'s profile.`);
      setEditingMember(null);
      await loadRegisteredPlayers();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update member profile.");
    } finally {
      setSavingEdit(false);
    }
  };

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
      "member.created",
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

  const createMember = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (user?.role !== "SUPER_ADMIN") return;
    setCreatingMember(true);
    try {
      const response = await fetch("/api/reception/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fullName: newMemberName,
          mobileNumber: newMemberPhone,
          email: newMemberEmail,
        }),
      });
      const result = await response.json() as {
        error?: string;
        player?: { fullName?: string; employeeId?: string | null };
        loginAvailable?: boolean;
      };
      if (!response.ok) throw new Error(result.error || "Could not add this member.");
      const memberName = result.player?.fullName ?? newMemberName.trim();
      toast.success(
        result.loginAvailable
          ? `${memberName} added. They can sign in using the contact provided.`
          : `${memberName} added. Add a phone number or email before they can sign in.`
      );
      setNewMemberName("");
      setNewMemberPhone("");
      setNewMemberEmail("");
      setAddMemberOpen(false);
      setPage(1);
      await loadRegisteredPlayers();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not add this member.");
    } finally {
      setCreatingMember(false);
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
        <span className="font-mono text-xs font-bold text-[#A84D5F] whitespace-nowrap">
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
          <ViewProfilePhotoButton
            src={row.profilePhotoUrl}
            name={row.fullName}
            size="sm"
            rounded="lg"
          />
          <div className="min-w-0">
            <p className="truncate font-semibold text-[#111827]">
              {row.fullName}
            </p>
            <p className="truncate text-xs text-[#4B5563]">{row.email}</p>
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
        <span className="font-mono text-xs text-[#111827] whitespace-nowrap">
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
              <span className="text-xs font-semibold text-[#111827] whitespace-nowrap">
                {row.activeBooking.tableLabel}
              </span>
              <StatusBadge
                label={row.activeBooking.checkedInAt ? "Checked In" : "Booked"}
                variant={row.activeBooking.checkedInAt ? "success" : "gold"}
              />
            </div>
            {row.activeBooking.chairs.length > 0 && (
              <p className="truncate font-mono text-[11px] text-[#4B5563]">
                {row.activeBooking.chairs.join(", ")}
              </p>
            )}
          </div>
        ) : (
          <span className="text-xs text-[#6B7280]">No table booked</span>
        ),
    },
    {
      key: "documents",
      header: "Documents",
      width: "155px",
      render: (row) => {
        const docs = row.uploadedDocuments ?? [];
        if (docs.length === 0) {
          return <span className="text-xs text-[#6B7280]">None</span>;
        }
        return (
          <div className="flex flex-wrap gap-1">
            {docs.map((doc) => (
              <span
                key={doc.field}
                title={doc.fileName}
                className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#A84D5F]"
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
        <span className="font-mono text-xs text-[#4B5563] whitespace-nowrap">
          {row.registrationDate}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      width: user?.role === "SUPER_ADMIN" ? "230px" : "96px",
      align: "right",
      render: (row) => (
        <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
          <Link href={`/players/${row.playerId}`}>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Eye className="h-3.5 w-3.5" />}
            >
              Open
            </Button>
          </Link>
          {user?.role === "SUPER_ADMIN" && (
            <>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                onClick={() => openEditMember(row)}
              >
                Edit
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Delete ${row.fullName}`}
                leftIcon={<Trash2 className="h-3.5 w-3.5 text-[#A84D5F]" />}
                onClick={() => setPendingDelete(row)}
              />
            </>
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
        actions={
          user?.role === "SUPER_ADMIN" ? (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<UserPlus className="h-3.5 w-3.5" />}
              onClick={() => setAddMemberOpen(true)}
            >
              Add Member
            </Button>
          ) : undefined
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
      <Modal
        open={addMemberOpen}
        onClose={() => { if (!creatingMember) setAddMemberOpen(false); }}
        title="Add a member"
        description="Create a member profile without uploading identity documents. KYC is still required before the member can use self-service table booking."
        size="md"
        closeOnBackdropClick={!creatingMember}
        footer={
          <>
            <Button variant="outline" disabled={creatingMember} onClick={() => setAddMemberOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="admin-add-member-form" variant="primary" isLoading={creatingMember}>
              Add member
            </Button>
          </>
        }
      >
        <form id="admin-add-member-form" onSubmit={(event) => void createMember(event)} className="space-y-4">
          <Input
            label="Full name"
            value={newMemberName}
            onChange={(event) => setNewMemberName(event.target.value)}
            placeholder="Member’s name"
            minLength={2}
            maxLength={100}
            required
          />
          <Input
            label="Mobile number (optional)"
            type="tel"
            value={newMemberPhone}
            onChange={(event) => setNewMemberPhone(event.target.value)}
            placeholder="10-digit mobile number"
          />
          <Input
            label="Email (optional)"
            type="email"
            value={newMemberEmail}
            onChange={(event) => setNewMemberEmail(event.target.value)}
            placeholder="member@example.com"
          />
          <p className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-3 text-xs leading-relaxed text-[#4B5563]">
            Phone lets them sign in with OTP; email lets them use Google sign-in. A profile without either contact can still be managed and booked by staff, but cannot sign in yet.
          </p>
        </form>
      </Modal>
      <Modal
        open={Boolean(editingMember)}
        onClose={() => { if (!savingEdit) setEditingMember(null); }}
        title="Edit member profile"
        description="Update player name, Player ID, contact info, or KYC verification status."
        size="md"
        closeOnBackdropClick={!savingEdit}
        footer={
          <>
            <Button variant="outline" disabled={savingEdit} onClick={() => setEditingMember(null)}>
              Cancel
            </Button>
            <Button type="submit" form="admin-edit-member-form" variant="primary" isLoading={savingEdit}>
              Save changes
            </Button>
          </>
        }
      >
        <form id="admin-edit-member-form" onSubmit={(event) => void saveMemberEdit(event)} className="space-y-4">
          <Input
            label="Full name"
            value={editName}
            onChange={(event) => setEditName(event.target.value)}
            minLength={2}
            maxLength={100}
            required
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Player ID"
              value={editCode}
              onChange={(event) => setEditCode(event.target.value)}
              maxLength={32}
            />
            <Select
              label="KYC Status"
              value={editKyc}
              onChange={(event) => setEditKyc(event.target.value as "KYC_REQUIRED" | "PENDING_REVIEW" | "APPROVED" | "REJECTED")}
              options={[
                { value: "KYC_REQUIRED", label: "KYC Required" },
                { value: "PENDING_REVIEW", label: "Pending Review" },
                { value: "APPROVED", label: "Approved" },
                { value: "REJECTED", label: "Rejected" },
              ]}
            />
          </div>
          <Input
            label="Mobile number"
            type="tel"
            value={editPhone}
            onChange={(event) => setEditPhone(event.target.value)}
            placeholder="10-digit mobile number"
          />
          <Input
            label="Email"
            type="email"
            value={editEmail}
            onChange={(event) => setEditEmail(event.target.value)}
            placeholder="member@example.com"
          />
        </form>
      </Modal>
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => { if (!deleting) setPendingDelete(null); }}
        onConfirm={() => void deletePlayer()}
        isLoading={deleting}
        tone="danger"
        title="Delete this member profile?"
        description={pendingDelete ? `This permanently deletes ${pendingDelete.fullName}’s profile, uploaded KYC documents, table bookings, and all food-order history. Open orders will also be removed from the kitchen queue. This cannot be undone.` : "This permanently deletes the member profile and associated records."}
        confirmLabel="Delete profile"
      />
    </div>
  );
}

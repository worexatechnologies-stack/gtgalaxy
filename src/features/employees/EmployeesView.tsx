"use client";

import * as React from "react";
import {
  ChefHat,
  Coins,
  Edit3,
  Footprints,
  KeyRound,
  RefreshCw,
  Search,
  ShieldCheck,
  Spade,
  Trophy,
  Trash2,
  UserCheck,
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
  PageHeader,
  Select,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import { getPlayerInitials } from "@/features/players/constants";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useAuthStore } from "@/store";
import {
  EmployeeFormModal,
  type StaffAccountRecord,
} from "./EmployeeFormModal";

const STAFF_ROLE_LABELS: Record<
  StaffAccountRecord["role"],
  { label: string; variant: "gold" | "success" | "neutral" | "info" }
> = {
  SUPER_ADMIN: { label: "Super Admin", variant: "gold" },
  MANAGER: { label: "Manager", variant: "gold" },
  RECEPTIONIST: { label: "Reception", variant: "success" },
  KITCHEN_STAFF: { label: "Kitchen Staff", variant: "neutral" },
  CASHIER: { label: "Cashier", variant: "success" },
  DEALER: { label: "Dealer", variant: "gold" },
  GAME_RUNNER: { label: "Game Runner (GR)", variant: "info" },
  LEADERBOARD: { label: "Leaderboard", variant: "info" },
  BOUNCER: { label: "Bouncer", variant: "neutral" },
};

export function EmployeesView() {
  const user = useAuthStore((s) => s.user);
  const hydrated = useAuthStore((s) => s.hasHydrated);
  const isSuperAdmin = user?.role === "SUPER_ADMIN";

  const [staff, setStaff] = React.useState<StaffAccountRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState<
    | "ALL"
    | "RECEPTIONIST"
    | "KITCHEN_STAFF"
    | "CASHIER"
    | "DEALER"
    | "GAME_RUNNER"
    | "MANAGER"
    | "LEADERBOARD"
    | "BOUNCER"
    | "SUPER_ADMIN"
  >("ALL");

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingStaff, setEditingStaff] =
    React.useState<StaffAccountRecord | null>(null);
  const [deleteTarget, setDeleteTarget] =
    React.useState<StaffAccountRecord | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const loadStaff = React.useCallback(async () => {
    const response = await fetch("/api/admin/staff", { cache: "no-store" });
    const result = (await response.json()) as {
      staff?: StaffAccountRecord[];
      error?: string;
    };
    if (!response.ok) {
      throw new Error(result.error || "Could not load staff accounts.");
    }
    setStaff(result.staff ?? []);
  }, []);

  useRealtimeRefresh("staff.updated", loadStaff);

  React.useEffect(() => {
    if (!hydrated || !isSuperAdmin) return;
    let active = true;
    void Promise.resolve()
      .then(loadStaff)
      .catch((error: unknown) => {
        console.error("Failed to load staff accounts.", error);
        if (active) {
          toast.error(
            error instanceof Error
              ? error.message
              : "Could not load staff accounts."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hydrated, isSuperAdmin, loadStaff]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadStaff();
      toast.success("Staff accounts refreshed.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not refresh staff."
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/admin/staff/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || "Could not delete staff account.");
      }
      await loadStaff();
      toast.success(`Removed login for ${deleteTarget.email}.`);
      setDeleteTarget(null);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not delete account."
      );
    } finally {
      setDeleting(false);
    }
  };

  const stats = React.useMemo(() => {
    const reception = staff.filter((s) => s.role === "RECEPTIONIST").length;
    const kitchen = staff.filter((s) => s.role === "KITCHEN_STAFF").length;
    const cashier = staff.filter((s) => s.role === "CASHIER").length;
    const dealer = staff.filter((s) => s.role === "DEALER").length;
    const gameRunner = staff.filter((s) => s.role === "GAME_RUNNER").length;
    const manager = staff.filter((s) => s.role === "MANAGER").length;
    const leaderboard = staff.filter((s) => s.role === "LEADERBOARD").length;
    const bouncer = staff.filter((s) => s.role === "BOUNCER").length;
    return {
      total: staff.length,
      reception,
      kitchen,
      cashier,
      dealer,
      gameRunner,
      manager,
      leaderboard,
      bouncer,
    };
  }, [staff]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter((s) => {
      const matchesRole = roleFilter === "ALL" || s.role === roleFilter;
      const matchesSearch =
        !q ||
        s.fullName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.employeeId.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q);
      return matchesRole && matchesSearch;
    });
  }, [staff, search, roleFilter]);

  const columns: DataTableColumn<StaffAccountRecord>[] = [
    {
      key: "fullName",
      header: "Staff Member",
      sortable: true,
      sortValue: (r) => r.fullName,
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#F0B8C2] bg-[#C9687A] text-xs font-semibold text-white">
            {getPlayerInitials(r.fullName)}
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[#111827]">
              {r.fullName}
            </p>
            <p className="truncate font-mono text-[11px] text-[#4B5563]">
              {r.employeeId || "STAFF"}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "email",
      header: "Login Email",
      sortable: true,
      sortValue: (r) => r.email,
      render: (r) => (
        <span className="font-mono text-xs font-medium text-[#111827]">
          {r.email}
        </span>
      ),
    },
    {
      key: "role",
      header: "Role",
      sortable: true,
      sortValue: (r) => r.role,
      render: (r) => {
        const meta = STAFF_ROLE_LABELS[r.role];
        return <StatusBadge label={meta.label} variant={meta.variant} />;
      },
    },
    {
      key: "shift",
      header: "Shift & Phone",
      render: (r) => (
        <div className="text-xs text-[#4B5563]">
          <p>{r.shift || "—"}</p>
          {r.phone && <p className="font-mono text-[11px]">+91 {r.phone}</p>}
        </div>
      ),
    },
    {
      key: "createdAt",
      header: "Created",
      sortable: true,
      sortValue: (r) => r.createdAt,
      render: (r) => (
        <span className="font-mono text-xs text-[#4B5563]">
          {new Date(r.createdAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) =>
        r.role === "SUPER_ADMIN" ? (
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Edit3 className="h-3.5 w-3.5" />}
              onClick={() => {
                setEditingStaff(r);
                setFormOpen(true);
              }}
            >
              Edit / Password
            </Button>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-2 py-1 text-[10px] font-medium text-[#4B5563]">
              <ShieldCheck className="h-3 w-3 text-[#C9687A]" />
              Protected
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Edit3 className="h-3.5 w-3.5" />}
              onClick={() => {
                setEditingStaff(r);
                setFormOpen(true);
              }}
            >
              Edit / Password
            </Button>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Trash2 className="h-3.5 w-3.5 text-[#A84D5F]" />}
              onClick={() => setDeleteTarget(r)}
            >
              Delete
            </Button>
          </div>
        ),
    },
  ];

  if (!hydrated || !isSuperAdmin) return null;

  if (loading) {
    return (
      <LoadingState
        title="Loading Staff Accounts"
        description="Fetching Reception, Kitchen, Cashier, Dealer, Game Runner (GR), and Leaderboard logins from PostgreSQL..."
      />
    );
  }

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title="Staff Accounts"
        description="Create, update, reset passwords, and remove login emails for Reception, Kitchen, Cashier, Dealer, Game Runner (GR), and Leaderboard accounts."
        badge={
          <StatusBadge
            label={`${stats.reception + stats.kitchen + stats.cashier + stats.dealer + stats.gameRunner + stats.manager + stats.leaderboard + stats.bouncer} Managed Logins`}
            variant="gold"
          />
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              isLoading={refreshing}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void handleRefresh()}
            >
              Refresh
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<UserPlus className="h-4 w-4" />}
              onClick={() => {
                setEditingStaff(null);
                setFormOpen(true);
              }}
            >
              Create Staff Login
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7">
        <SummaryCard
          title="Total Staff Logins"
          value={stats.total}
          subtitle="All staff accounts"
          icon={<Users className="h-4 w-4" />}
        />
        <SummaryCard
          title="Reception"
          value={stats.reception}
          subtitle="Check-in & tokens"
          icon={<UserCheck className="h-4 w-4" />}
          accent="gold"
        />
        <SummaryCard
          title="Kitchen"
          value={stats.kitchen}
          subtitle="Orders & free menu"
          icon={<ChefHat className="h-4 w-4" />}
          accent="gold"
        />
        <SummaryCard
          title="Cashier"
          value={stats.cashier}
          subtitle="Chips & reconcile"
          icon={<Coins className="h-4 w-4" />}
          accent="gold"
        />
        <SummaryCard
          title="Dealer"
          value={stats.dealer}
          subtitle="Table chip play"
          icon={<Spade className="h-4 w-4" />}
          accent="gold"
        />
        <SummaryCard
          title="Game Runner (GR)"
          value={stats.gameRunner}
          subtitle="Floor chip moves"
          icon={<Footprints className="h-4 w-4" />}
          accent="gold"
        />
        <SummaryCard
          title="Leaderboard"
          value={stats.leaderboard}
          subtitle="Read-only rankings"
          icon={<Trophy className="h-4 w-4" />}
          accent="gold"
        />
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        keyExtractor={(r) => r.id}
        emptyTitle="No staff accounts yet"
        emptyDescription="Click 'Create Staff Login' to add an email and password."
        toolbar={
          <div className="flex w-full flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
              placeholder="Search name, email, or phone..."
              containerClassName="w-full lg:max-w-sm"
            />
            <Select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(e) =>
                setRoleFilter(
                  e.target.value as
                    | "ALL"
                    | "RECEPTIONIST"
                    | "KITCHEN_STAFF"
                    | "CASHIER"
                    | "DEALER"
                    | "GAME_RUNNER"
                    | "LEADERBOARD"
                    | "BOUNCER"
                    | "SUPER_ADMIN"
                )
              }
              containerClassName="w-48"
              options={[
                { value: "ALL", label: "All Roles" },
                { value: "RECEPTIONIST", label: "Reception" },
                { value: "KITCHEN_STAFF", label: "Kitchen Staff" },
                { value: "CASHIER", label: "Cashier" },
                { value: "DEALER", label: "Dealer" },
                { value: "GAME_RUNNER", label: "Game Runner (GR)" },
                { value: "MANAGER", label: "Manager (Supervisor)" },
                { value: "BOUNCER", label: "Bouncer (Door Security)" },
                { value: "LEADERBOARD", label: "Leaderboard" },
                { value: "SUPER_ADMIN", label: "Super Admin" },
              ]}
            />
          </div>
        }
      />

      <div className="flex items-start gap-2.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 text-xs text-[#4B5563]">
        <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[#C9687A]" />
        <p>
          Accounts created here can immediately sign in at{" "}
          <span className="font-mono font-semibold text-[#111827]">/login</span>{" "}
          using the email and password you set.
        </p>
      </div>

      <EmployeeFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingStaff(null);
        }}
        editingEmployee={editingStaff}
        onSaved={() => void loadStaff()}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={() => void handleDelete()}
        tone="danger"
        title={`Delete ${deleteTarget?.fullName ?? "staff account"}?`}
        description={`Removing ${deleteTarget?.email ?? "this login"} will immediately block sign-in for that account. Past guest check-ins and bookings are preserved.`}
        confirmLabel={deleting ? "Deleting…" : "Delete Account"}
      />
    </div>
  );
}

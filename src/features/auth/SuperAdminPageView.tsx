"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Coffee,
  Coins,
  Grid2x2,
  RefreshCw,
  Spade,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button, SummaryCard } from "@/components/ui";
import { useAuthStore } from "@/store";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { AttendanceLeaderboard } from "@/features/attendance/AttendanceLeaderboard";

interface AdminOverview {
  members: number;
  openOrders: number;
}

interface ReceptionStats {
  totalBookings: number;
  checkedIn: number;
  withFoodOrders: number;
}

export function SuperAdminPageView() {
  const user = useAuthStore((state) => state.user);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);

  const [members, setMembers] = React.useState(0);
  const [openOrders, setOpenOrders] = React.useState(0);
  const [bookings, setBookings] = React.useState(0);
  const [checkedIn, setCheckedIn] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  const loadStats = React.useCallback(async () => {
    const [overviewRes, receptionRes] = await Promise.all([
      fetch("/api/admin/overview", { cache: "no-store" }),
      fetch("/api/reception/bookings", { cache: "no-store" }),
    ]);
    if (overviewRes.ok) {
      const overview = (await overviewRes.json()) as AdminOverview;
      setMembers(overview.members ?? 0);
      setOpenOrders(overview.openOrders ?? 0);
    }
    if (receptionRes.ok) {
      const rec = (await receptionRes.json()) as { stats?: ReceptionStats };
      setBookings(rec.stats?.totalBookings ?? 0);
      setCheckedIn(rec.stats?.checkedIn ?? 0);
    }
  }, []);

  useRealtimeRefresh(
    [
      "member.kyc.updated",
      "booking.updated",
      "checkin.updated",
      "orders.updated",
    ],
    loadStats
  );

  React.useEffect(() => {
    if (!hasHydrated || user?.role !== "SUPER_ADMIN") return;
    let active = true;
    void Promise.resolve()
      .then(loadStats)
      .catch(() => {
        if (active) toast.error("Summary could not be loaded.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hasHydrated, loadStats, user?.role]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadStats();
      toast.success("Overview refreshed.");
    } catch {
      toast.error("Could not refresh overview.");
    } finally {
      setRefreshing(false);
    }
  };

  const shortcuts = [
    {
      href: "/reception",
      title: "Reception Check-In",
      description:
        "Inspect guest photos, uploaded ID documents, booked tables, and food orders.",
      icon: UserCheck,
    },
    {
      href: "/players",
      title: "Players Directory",
      description:
        "View every registered member, their documents, booked table, and food history.",
      icon: Users,
    },
    {
      href: "/tables",
      title: "Tables & Seats",
      description: "Manage VIP Table 1 and Table 1–5 live occupancy.",
      icon: Grid2x2,
    },
    {
      href: "/kitchen",
      title: "Kitchen Dashboard",
      description:
        "Track complimentary food & drink orders and upload dish photos.",
      icon: Coffee,
    },
    {
      href: "/dealer",
      title: "Dealer Token Management",
      description:
        "Monitor checked-in player token balances, table totals, and game movements.",
      icon: Spade,
    },
    {
      href: "/cashier",
      title: "Cashier Token Monitoring",
      description:
        "Review daily token summary, player allocations, and payment reconciliation.",
      icon: Coins,
    },
  ];

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 pb-8">
      <div className="flex flex-col gap-3 border-b border-[#E5E7EB] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#111827] sm:text-2xl">
            Club Overview
          </h1>
          <p className="mt-1 text-sm text-[#4B5563]">
            One clean hub for guest check-in, members, tables, and complimentary food.
          </p>
        </div>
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

      <section
        aria-label="Club summary metrics"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <SummaryCard
          title="Members"
          value={members}
          subtitle="Registered guests"
          icon={<Users className="h-4 w-4" />}
          loading={loading}
        />
        <SummaryCard
          title="Active Bookings"
          value={bookings}
          subtitle="Booked tables"
          icon={<Grid2x2 className="h-4 w-4" />}
          accent="gold"
          loading={loading}
        />
        <SummaryCard
          title="Checked In"
          value={checkedIn}
          subtitle="Guests entered"
          icon={<CheckCircle2 className="h-4 w-4" />}
          loading={loading}
        />
        <SummaryCard
          title="Open Food Orders"
          value={openOrders}
          subtitle="Active kitchen tickets"
          icon={<Coffee className="h-4 w-4" />}
          accent="gold"
          loading={loading}
        />
      </section>

      <AttendanceLeaderboard compact />

      <section className="grid gap-4 sm:grid-cols-2">
        {shortcuts.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group flex items-start justify-between gap-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_6px_22px_-10px_rgba(15,23,42,0.12)] transition hover:-translate-y-0.5 hover:border-[#C9687A]"
            >
              <div className="flex items-start gap-3.5">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#FDF2F4] text-[#A84D5F] transition group-hover:bg-[#C9687A] group-hover:text-white">
                  <Icon className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-[#111827]">
                    {item.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#4B5563]">
                    {item.description}
                  </p>
                </div>
              </div>
              <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[#C9687A] transition-transform group-hover:translate-x-0.5" />
            </Link>
          );
        })}
      </section>
    </main>
  );
}

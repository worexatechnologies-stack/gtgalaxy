"use client";

import * as React from "react";
import Link from "next/link";
import {
  Bell,
  Check,
  CheckCheck,
  ExternalLink,
  RotateCcw,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  LoadingState,
  PageHeader,
  Select,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import { useNotificationsStore } from "@/store";
import type { NotificationCategory, NotificationEventType } from "@/types";
import { cn } from "@/utils";

const EVENT_TYPE_OPTIONS: { value: "ALL" | NotificationEventType; label: string }[] =
  [
    { value: "ALL", label: "All Event Types" },
    { value: "PLAYER_REGISTERED", label: "Player Registered" },
    { value: "KYC_APPROVED", label: "KYC Approved" },
    { value: "PLAYER_ENTERED", label: "Player Entered" },
    { value: "PLAYER_WAITING_SEATING", label: "Waiting for Seating" },
    { value: "SEAT_ASSIGNED", label: "Seat Assigned" },
    { value: "CHIP_REQUEST_RECEIVED", label: "Chip Request Received" },
    { value: "CHIP_REQUEST_APPROVED", label: "Chip Request Approved" },
    { value: "SETTLEMENT_SUBMITTED", label: "Settlement Submitted" },
    { value: "SETTLEMENT_APPROVED", label: "Settlement Approved" },
    { value: "PAYMENT_READY", label: "Payment Ready" },
    { value: "PAYMENT_COLLECTED", label: "Payment Collected" },
  ];

const CATEGORY_OPTIONS: ("ALL" | NotificationCategory)[] = [
  "ALL",
  "Players & KYC",
  "Entry & Lounge",
  "Tables & Seats",
  "Chips & Cashier",
  "Settlements",
];

export function NotificationsView() {
  const notifications = useNotificationsStore((s) => s.notifications);
  const hasHydrated = useNotificationsStore((s) => s.hasHydrated);
  const markAsRead = useNotificationsStore((s) => s.markAsRead);
  const markAllAsRead = useNotificationsStore((s) => s.markAllAsRead);
  const resetDemoNotifications = useNotificationsStore(
    (s) => s.resetDemoNotifications
  );

  const [readFilter, setReadFilter] = React.useState<"ALL" | "UNREAD" | "READ">(
    "ALL"
  );
  const [categoryFilter, setCategoryFilter] = React.useState<
    "ALL" | NotificationCategory
  >("ALL");
  const [eventFilter, setEventFilter] = React.useState<
    "ALL" | NotificationEventType
  >("ALL");
  const [search, setSearch] = React.useState("");

  const unreadCount = notifications.filter((n) => n.unread).length;

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return notifications.filter((n) => {
      const matchesRead =
        readFilter === "ALL" ||
        (readFilter === "UNREAD" ? n.unread : !n.unread);
      const matchesCategory =
        categoryFilter === "ALL" || n.category === categoryFilter;
      const matchesEvent =
        eventFilter === "ALL" || n.eventType === eventFilter;
      const matchesSearch =
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.message.toLowerCase().includes(q) ||
        (n.actorName ?? "").toLowerCase().includes(q);
      return matchesRead && matchesCategory && matchesEvent && matchesSearch;
    });
  }, [notifications, readFilter, categoryFilter, eventFilter, search]);

  if (!hasHydrated) {
    return (
      <LoadingState
        title="Loading Notification Center"
        description="Synchronizing live club event stream..."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notification Center"
        description="Real-time operational feed across Player Registration, KYC, Club Entry, Lounge, Seating, Chips, Cashier, and Settlements."
        breadcrumbs={[
          { label: "Administration" },
          { label: "Notifications" },
        ]}
        badge={
          <StatusBadge
            label={`${unreadCount} Unread`}
            variant={unreadCount > 0 ? "gold" : "success"}
          />
        }
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={() => {
                resetDemoNotifications();
                toast.info("Demo notifications restored.");
              }}
            >
              Reset Demo
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={unreadCount === 0}
              leftIcon={<CheckCheck className="h-4 w-4" />}
              onClick={() => {
                markAllAsRead();
                toast.success("All notifications marked as read.");
              }}
            >
              Mark All as Read
            </Button>
          </>
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          title="Total Notifications"
          value={notifications.length}
          subtitle="Club activity events logged"
          icon={<Bell className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Unread Alerts"
          value={unreadCount}
          subtitle="Requiring acknowledgement"
          icon={<Bell className="h-4.5 w-4.5" />}
          accent="gold"
        />
        <SummaryCard
          title="Chips & Cashier"
          value={
            notifications.filter((n) => n.category === "Chips & Cashier").length
          }
          subtitle="Requests & payment approvals"
          icon={<Check className="h-4.5 w-4.5" />}
        />
        <SummaryCard
          title="Settlements"
          value={
            notifications.filter((n) => n.category === "Settlements").length
          }
          subtitle="Submissions, payouts & collections"
          icon={<CheckCheck className="h-4.5 w-4.5" />}
          accent="gold"
        />
      </div>

      {/* Category Pills & Filters */}
      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORY_OPTIONS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  categoryFilter === cat
                    ? "border-[#A84D5F] bg-[#A84D5F] text-white"
                    : "border-[#F6D8DD] bg-[#FEF2F2] text-[#4B5563] hover:bg-[#FDF2F4]"
                )}
              >
                {cat === "ALL" ? "All Categories" : cat}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
              placeholder="Search notifications by message, player, or staff..."
              containerClassName="w-full sm:max-w-sm"
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <Select
                aria-label="Filter by read status"
                value={readFilter}
                onChange={(e) =>
                  setReadFilter(e.target.value as "ALL" | "UNREAD" | "READ")
                }
                containerClassName="w-36"
                options={[
                  { value: "ALL", label: "All Status" },
                  { value: "UNREAD", label: "Unread Only" },
                  { value: "READ", label: "Read Only" },
                ]}
              />

              <Select
                aria-label="Filter by event type"
                value={eventFilter}
                onChange={(e) =>
                  setEventFilter(
                    e.target.value as "ALL" | NotificationEventType
                  )
                }
                containerClassName="w-52"
                options={EVENT_TYPE_OPTIONS}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Notification Feed */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-5 w-5 text-[#A84D5F]" />}
          title="No notifications match your filters"
          description="Clear filters or interact with club modules to generate live notifications."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setReadFilter("ALL");
                setCategoryFilter("ALL");
                setEventFilter("ALL");
                setSearch("");
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : (
        <Card>
          <ul className="divide-y divide-[#FDF2F4]">
            {filtered.map((item) => (
              <li
                key={item.id}
                className={cn(
                  "flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between transition-colors",
                  item.unread ? "bg-[#F8FAFC]/50" : "bg-[#FEF2F2] hover:bg-[#FDF2F4]/60"
                )}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {item.unread && (
                      <span className="h-2 w-2 rounded-full bg-[#C9687A] shrink-0" />
                    )}
                    <p className="text-sm font-semibold text-[#111827]">
                      {item.title}
                    </p>
                    <StatusBadge
                      label={item.category}
                      variant={item.unread ? "gold" : "neutral"}
                      dot={false}
                    />
                  </div>
                  <p className="text-xs text-[#4B5563]">{item.message}</p>
                  <p className="text-[11px] text-[#6B7280]">
                    <span className="font-mono">{item.timestamp}</span>
                    {item.actorName ? ` · Actor: ${item.actorName}` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {item.unread && (
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Check className="h-3.5 w-3.5" />}
                      onClick={() => markAsRead(item.id)}
                    >
                      Mark Read
                    </Button>
                  )}
                  <Link href={item.href} onClick={() => markAsRead(item.id)}>
                    <Button
                      variant="ghost"
                      size="sm"
                      rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                    >
                      Open
                    </Button>
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

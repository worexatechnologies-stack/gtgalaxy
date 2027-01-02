"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Coffee,
  Download,
  Edit3,
  Eye,
  FileText,
  Grid2x2,
  LayoutGrid,
  MapPin,
  Phone,
  ShieldCheck,
  Spade,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  LoadingState,
  Modal,
  PageHeader,
  PlayerAvatar,
  Select,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { readUrlParam, setUrlParams } from "@/hooks/useUrlQueryState";
import { useAuthStore, usePlayersStore } from "@/store";
import { formatChairReadable } from "@/features/tables/BookedSeatMap";
import { ORDER_STATUS_LABELS, ORDER_STATUS_VARIANTS } from "@/features/orders/types";
import { PlayerFullHistoryPanel } from "./PlayerFullHistoryPanel";
import type { Player, UploadedMemberDocument } from "@/types";
import { cn } from "@/utils";

type ProfileTabId = "overview" | "documents" | "activity";

type AttendanceVisit = {
  id: string;
  table: string;
  seats: string[];
  checkedInAt: string;
  checkedOutAt: string | null;
  checkedInBy: string | null;
  checkedOutBy: string | null;
  status: "PLAYING" | "ON_BREAK" | "CHECKED_OUT" | "NOT_CHECKED_IN";
  playingSeconds: number;
  breaks: Array<{
    id: string;
    startedAt: string;
    endedAt: string | null;
    startedBy: string;
    endedBy: string | null;
  }>;
};

const PROFILE_TABS: {
  id: ProfileTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "documents", label: "Documents", icon: FileText },
  { id: "activity", label: "Activity & Food", icon: Coffee },
];

export function PlayerProfileView({ playerId }: { playerId: string }) {
  const user = useAuthStore((s) => s.user);
  const canViewDocuments = user?.role === "SUPER_ADMIN";
  const visibleTabs = React.useMemo(
    () =>
      canViewDocuments
        ? PROFILE_TABS
        : PROFILE_TABS.filter((t) => t.id !== "documents"),
    [canViewDocuments]
  );
  const players = usePlayersStore((s) => s.players);
  const hasHydrated = usePlayersStore((s) => s.hasHydrated);
  const syncServerPlayers = usePlayersStore((s) => s.syncServerPlayers);

  const [activeTab, setActiveTab] = React.useState<ProfileTabId>("overview");
  const [docPreview, setDocPreview] =
    React.useState<UploadedMemberDocument | null>(null);
  const [attendanceVisits, setAttendanceVisits] = React.useState<AttendanceVisit[]>([]);
  const [attendanceError, setAttendanceError] = React.useState("");
  const [attendanceLoading, setAttendanceLoading] = React.useState(true);
  const [attendanceTick, setAttendanceTick] = React.useState(0);
  const [editOpen, setEditOpen] = React.useState(false);
  const [editName, setEditName] = React.useState("");
  const [editCode, setEditCode] = React.useState("");
  const [editPhone, setEditPhone] = React.useState("");
  const [editEmail, setEditEmail] = React.useState("");
  const [editKyc, setEditKyc] = React.useState<"KYC_REQUIRED" | "PENDING_REVIEW" | "APPROVED" | "REJECTED">("PENDING_REVIEW");
  const [savingEdit, setSavingEdit] = React.useState(false);

  React.useEffect(() => {
    const allowed = visibleTabs.map((t) => t.id);
    const syncFromUrl = () => {
      setActiveTab(readUrlParam("tab", allowed, "overview"));
    };
    void Promise.resolve().then(syncFromUrl);
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, [visibleTabs]);

  const changeTab = React.useCallback((next: ProfileTabId) => {
    setActiveTab(next);
    setUrlParams({ tab: next === "overview" ? null : next });
  }, []);

  const loadServerPlayers = React.useCallback(async () => {
    try {
      const response = await fetch("/api/reception/players", {
        cache: "no-store",
      });
      if (!response.ok) return;
      const result = (await response.json()) as { players?: Player[] };
      if (Array.isArray(result.players)) {
        syncServerPlayers(result.players);
      }
    } catch {
      // Keep locally cached member details on transient error
    }
  }, [syncServerPlayers]);

  React.useEffect(() => {
    if (!user) return;
    void loadServerPlayers();
  }, [loadServerPlayers, user]);

  useRealtimeRefresh(
    [
      "member.kyc.updated",
      "profile.photo.updated",
      "seat.updated",
      "booking.updated",
      "checkin.updated",
      "orders.updated",
    ],
    loadServerPlayers
  );

  const player = React.useMemo(
    () =>
      players.find(
        (p) =>
          p.playerId.toLowerCase() === playerId.toLowerCase() ||
          p.id === playerId
      ),
    [players, playerId]
  );

  const canViewAttendance = user?.role === "SUPER_ADMIN" || (user?.role as string | undefined) === "ADMIN";
  const attendanceMemberId = player?.id;
  const loadAttendance = React.useCallback(async () => {
    if (!canViewAttendance || !attendanceMemberId) return;
    try {
      const response = await fetch(`/api/reception/players/${attendanceMemberId}/attendance`, {
        cache: "no-store",
      });
      const payload = (await response.json()) as { visits?: AttendanceVisit[]; error?: string };
      if (!response.ok) throw new Error(payload.error || "Attendance history could not be loaded.");
      setAttendanceVisits(payload.visits ?? []);
      setAttendanceTick(0);
      setAttendanceError("");
    } catch (error) {
      setAttendanceError(error instanceof Error ? error.message : "Attendance history could not be loaded.");
    } finally {
      setAttendanceLoading(false);
    }
  }, [attendanceMemberId, canViewAttendance]);

  React.useEffect(() => {
    const timer = window.setTimeout(() => void loadAttendance(), 0);
    return () => window.clearTimeout(timer);
  }, [loadAttendance]);

  useRealtimeRefresh("attendance.updated", loadAttendance);

  React.useEffect(() => {
    if (!canViewAttendance || !attendanceMemberId) return;
    const timer = window.setInterval(() => setAttendanceTick((tick) => tick + 1), 1000);
    return () => window.clearInterval(timer);
  }, [attendanceMemberId, canViewAttendance]);

  if (!hasHydrated) {
    return (
      <LoadingState
        title="Loading Member Profile"
        description="Fetching photo, documents, table booking, and food orders..."
      />
    );
  }

  if (!player) {
    // Allow Cashier / GR / Manager to inspect full chip, timing, balance & remark history directly by UUID
    const canViewHistory =
      user?.role === "CASHIER" ||
      user?.role === "GAME_RUNNER" ||
      user?.role === "MANAGER" ||
      user?.role === "SUPER_ADMIN";
    if (canViewHistory && /^[0-9a-f-]{36}$/i.test(playerId)) {
      return (
        <div className="space-y-5 pb-8">
          <PageHeader
            title="Player Full History"
            description="Complete profile, check-in vs seat-in timings, round-by-round buy-ins, off loading, bonuses & remarks."
            actions={
              <Link href="/cashier/amount">
                <Button variant="outline" size="sm" leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
                  Back
                </Button>
              </Link>
            }
          />
          <PlayerFullHistoryPanel userId={playerId} />
        </div>
      );
    }
    return (
      <div className="space-y-4">
        <PageHeader title="Member Not Found" />
        <EmptyState
          title="This member could not be found"
          description="Return to the Players list to pick a registered member."
          action={
            <Link href="/players">
              <Button variant="primary" size="sm">
                Back to Players
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const docs = player.uploadedDocuments ?? [];
  const foodOrders = player.foodOrders ?? [];
  const booking = player.activeBooking ?? null;
  const panNumber =
    player.document.documentNumber &&
    player.document.documentNumber !== "ON-FILE"
      ? player.document.documentNumber
      : "";

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title={player.fullName}
        description={`Member ${player.playerId} · Joined ${player.registrationDate}`}
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              label={player.kycStatus === "VERIFIED" ? "Verified" : "Pending"}
              variant={player.kycStatus === "VERIFIED" ? "success" : "gold"}
            />
            {booking && (
              <StatusBadge
                label={booking.checkedInAt ? "Checked In" : "Table Booked"}
                variant={booking.checkedInAt ? "success" : "gold"}
              />
            )}
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {user?.role === "SUPER_ADMIN" && (
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                onClick={() => {
                  setEditName(player.fullName);
                  setEditCode(player.playerId);
                  setEditPhone(player.mobileNumber.replace(/\D/g, "").slice(-10));
                  setEditEmail(player.email);
                  setEditKyc(
                    player.kycStatus === "VERIFIED"
                      ? "APPROVED"
                      : player.kycStatus === "REJECTED"
                        ? "REJECTED"
                        : "PENDING_REVIEW"
                  );
                  setEditOpen(true);
                }}
              >
                Edit Profile
              </Button>
            )}
            <Link href="/players">
              <Button
                variant="outline"
                size="sm"
                leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
              >
                All Players
              </Button>
            </Link>
          </div>
        }
      />

      {/* 3 Clean Real Tabs */}
      <div className="overflow-x-auto border-b border-[#E5E7EB]">
        <div
          role="tablist"
          aria-label="Member profile sections"
          className="flex min-w-max items-center gap-1"
        >
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const badgeCount =
              tab.id === "documents"
                ? docs.length
                : tab.id === "activity"
                  ? foodOrders.length
                  : null;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => changeTab(tab.id)}
                className={cn(
                  "inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer",
                  isActive
                    ? "border-[#C9687A] font-semibold text-[#A84D5F]"
                    : "border-transparent text-[#4B5563] hover:border-[#F0B8C2] hover:text-[#111827]"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4",
                    isActive ? "text-[#C9687A]" : "text-[#6B7280]"
                  )}
                />
                <span>{tab.label}</span>
                {badgeCount !== null && (
                  <span className="rounded-full bg-[#FDF2F4] px-2 py-0.5 font-mono text-[10px] font-bold text-[#A84D5F]">
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-5">
          <div
            className={cn(
              "grid grid-cols-1 gap-3",
              canViewDocuments ? "sm:grid-cols-3" : "sm:grid-cols-2"
            )}
          >
            {canViewDocuments && (
              <SummaryCard
                title="Uploaded Documents"
                value={docs.length}
                subtitle={
                  docs.map((d) => d.label).join(", ") || "None on file"
                }
                icon={<FileText className="h-4 w-4" />}
              />
            )}
            <SummaryCard
              title="Booked Table"
              value={booking ? booking.tableLabel : "None"}
              subtitle={
                booking
                  ? booking.chairs.join(", ") || `${booking.zone} Zone`
                  : "No active seat reservation"
              }
              icon={<Grid2x2 className="h-4 w-4" />}
              accent="gold"
            />
            <SummaryCard
              title="Food Orders"
              value={foodOrders.length}
              subtitle="Complimentary orders"
              icon={<Coffee className="h-4 w-4" />}
            />
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Full Guest Identity Card */}
            <Card className="lg:col-span-7">
              <CardHeader>
                <div className="flex items-center gap-4">
                  <PlayerAvatar
                    src={player.profilePhotoUrl ?? player.document.previewDataUrl}
                    name={player.fullName}
                    size="xl"
                    rounded="xl"
                  />
                  <div className="min-w-0">
                    <CardTitle className="truncate">{player.fullName}</CardTitle>
                    <CardDescription>
                      Member ID: {player.playerId} · Joined{" "}
                      {player.registrationDate}
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                <div>
                  <p className="flex items-center gap-1.5 text-xs text-[#4B5563]">
                    <Phone className="h-3.5 w-3.5 text-[#C9687A]" /> Mobile
                  </p>
                  <p className="mt-1 font-mono font-medium text-[#111827]">
                    {player.mobileNumber || "Not provided"}
                  </p>
                </div>
                {canViewDocuments && panNumber && (
                  <div>
                    <p className="flex items-center gap-1.5 text-xs text-[#4B5563]">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#A84D5F]" /> PAN
                    </p>
                    <p className="mt-1 font-mono font-semibold text-[#111827]">
                      {panNumber}
                    </p>
                  </div>
                )}
                {player.address && (
                  <div className={canViewDocuments && panNumber ? "" : "sm:col-span-2"}>
                    <p className="flex items-center gap-1.5 text-xs text-[#4B5563]">
                      <MapPin className="h-3.5 w-3.5 text-[#C9687A]" /> Address
                    </p>
                    <p className="mt-1 font-medium text-[#111827]">
                      {player.address}
                    </p>
                  </div>
                )}

                {/* Quick Document Chips — Super Admin only */}
                {canViewDocuments && (
                  <div className="sm:col-span-2 space-y-2 border-t border-[#E5E7EB] pt-4">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#A84D5F]">
                        Uploaded Documents ({docs.length})
                      </p>
                      {docs.length > 0 && (
                        <button
                          type="button"
                          onClick={() => changeTab("documents")}
                          className="text-xs font-semibold text-[#A84D5F] hover:underline cursor-pointer"
                        >
                          View all →
                        </button>
                      )}
                    </div>
                    {docs.length === 0 ? (
                      <p className="text-xs text-[#4B5563]">
                        No documents uploaded yet.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {docs.map((doc) => (
                          <button
                            key={doc.field}
                            type="button"
                            onClick={() => setDocPreview(doc)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#F0B8C2] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#A84D5F] transition hover:bg-[#FDF2F4] cursor-pointer"
                          >
                            <FileText className="h-3.5 w-3.5 shrink-0" />
                            <span className="font-semibold">{doc.label}</span>
                            <span className="max-w-[140px] truncate text-[#4B5563]">
                              · {doc.fileName}
                            </span>
                            <Eye className="h-3.5 w-3.5 shrink-0 text-[#C9687A]" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Current Booking Card */}
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Spade className="h-4 w-4 text-[#C9687A]" />
                  Current Table Booking
                </CardTitle>
                <CardDescription>
                  Live seat assignment and check-in status
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {booking ? (
                  <>
                    <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 font-semibold text-[#111827]">
                          <span className="rounded bg-[#C9687A] px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                            {booking.zone}
                          </span>
                          {booking.tableLabel}
                        </span>
                        <StatusBadge
                          label={booking.checkedInAt ? "Checked In" : "Booked"}
                          variant={booking.checkedInAt ? "success" : "gold"}
                        />
                      </div>
                      {booking.chairs.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {booking.chairs.map((seat) => (
                            <span
                              key={seat}
                              className="rounded-md border border-[#F0B8C2] bg-[#FDF2F4] px-2.5 py-0.5 text-xs font-semibold text-[#A84D5F]"
                            >
                              {formatChairReadable(seat)}{" "}
                              <span className="font-mono text-[10px] opacity-80">
                                ({seat})
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="flex items-center gap-1.5 text-xs text-[#4B5563]">
                        <Calendar className="h-3.5 w-3.5" />
                        Booked{" "}
                        {new Date(booking.createdAt).toLocaleString([], {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </p>
                      {booking.checkedInAt && (
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-[#A84D5F]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Checked in{" "}
                          {new Date(booking.checkedInAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-[#4B5563]">
                    This member has not booked a table yet.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: DOCUMENTS — Super Admin only */}
      {canViewDocuments && activeTab === "documents" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Uploaded ID Documents ({docs.length})
            </CardTitle>
            <CardDescription>
              All identity files submitted by {player.fullName}, including file
              names and inline preview.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {docs.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] px-4 py-10 text-center text-sm text-[#4B5563]">
                No identity documents have been uploaded yet.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {docs.map((doc) => (
                  <article
                    key={doc.field}
                    className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] bg-white px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#111827]">
                          {doc.label}
                        </p>
                        <p className="truncate text-xs text-[#4B5563]">
                          {doc.fileName} ·{" "}
                          {Math.max(1, Math.round(doc.size / 1024))} KB
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<Eye className="h-3.5 w-3.5" />}
                          onClick={() => setDocPreview(doc)}
                        >
                          Preview
                        </Button>
                        <a
                          href={doc.url.replace("?inline=1", "")}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#F0B8C2] bg-white px-2.5 text-xs font-medium text-[#A84D5F] hover:bg-[#FDF2F4]"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>
                    {doc.mimeType.startsWith("image/") ? (
                      <button
                        type="button"
                        onClick={() => setDocPreview(doc)}
                        className="block w-full bg-[#FDF2F4]/50 p-3 cursor-pointer"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={doc.url}
                          alt={doc.label}
                          className="mx-auto max-h-56 rounded-lg border border-[#E5E7EB] bg-white object-contain"
                        />
                      </button>
                    ) : (
                      <div className="flex h-36 items-center justify-center gap-2 text-xs text-[#4B5563]">
                        <FileText className="h-5 w-5 text-[#C9687A]" />
                        <span>PDF Document — click Preview to inspect</span>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 3: ACTIVITY & FOOD */}
      {activeTab === "activity" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Food &amp; Drink Orders ({foodOrders.length})
              </CardTitle>
              <CardDescription>
                Complimentary orders requested by this member
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {foodOrders.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-[#4B5563]">
                  No food or drink orders yet.
                </p>
              ) : (
                foodOrders.map((order) => (
                  <article
                    key={order.id}
                    className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#111827]">
                          {order.ticketNumber ? `#${order.ticketNumber} · ` : ""}
                          {order.tableLabel}
                          {order.seatLabel ? ` (${order.seatLabel})` : ""}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#4B5563]">
                          {new Date(order.createdAt).toLocaleString([], {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-full bg-[#FDF2F4] px-2 py-0.5 text-[10px] font-semibold text-[#A84D5F]">
                          Free
                        </span>
                        <StatusBadge
                          label={ORDER_STATUS_LABELS[order.status]}
                          variant={ORDER_STATUS_VARIANTS[order.status]}
                        />
                      </div>
                    </div>
                    <ul className="mt-2.5 space-y-1 border-t border-[#E5E7EB] pt-2">
                      {order.items.map((item, idx) => (
                        <li
                          key={item.id ?? `${order.id}-${idx}`}
                          className="flex items-center gap-2 text-[#111827]"
                        >
                          <span className="rounded bg-[#FDF2F4] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#A84D5F]">
                            {item.quantity}×
                          </span>
                          <span>{item.item_name}</span>
                        </li>
                      ))}
                    </ul>
                    {order.note && (
                      <p className="mt-2 text-[11px] text-[#A84D5F]">
                        Note: {order.note}
                      </p>
                    )}
                  </article>
                ))
              )}
            </CardContent>
          </Card>

          {canViewAttendance && <Card>
            <CardHeader>
              <CardTitle className="text-base">Attendance History ({attendanceVisits.length})</CardTitle>
              <CardDescription>
                Check-in, breaks, checkout, and net playing time for every saved visit
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5" data-tick={attendanceTick}>
              {attendanceLoading && attendanceVisits.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-[#4B5563]">Loading full attendance history…</p>
              ) : attendanceError ? (
                <p className="rounded-xl border border-[#F6D8DD] bg-[#FFF4EF] px-4 py-4 text-xs text-[#A84D5F]">{attendanceError}</p>
              ) : attendanceVisits.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-[#4B5563]">
                  No door check-ins recorded yet.
                </p>
              ) : (
                attendanceVisits.map((visit) => {
                  const liveSeconds = visit.playingSeconds + (visit.status === "PLAYING" ? attendanceTick : 0);
                  const durationText = [Math.floor(liveSeconds / 3600), Math.floor((liveSeconds % 3600) / 60), liveSeconds % 60].map((value) => String(value).padStart(2, "0")).join(":");
                  const formatTime = (value: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium" }).format(new Date(value));
                  return (
                  <div
                    key={visit.id}
                    className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-[#111827]">{visit.table}{visit.seats.length ? ` · ${visit.seats.join(", ")}` : ""}</p>
                        <p className="mt-1 font-mono text-[#4B5563]">Check in: {formatTime(visit.checkedInAt)}{visit.checkedInBy ? ` · ${visit.checkedInBy}` : ""}</p>
                        <p className="mt-0.5 font-mono text-[#4B5563]">Check out: {visit.checkedOutAt ? `${formatTime(visit.checkedOutAt)}${visit.checkedOutBy ? ` · ${visit.checkedOutBy}` : ""}` : "Still checked in"}</p>
                      </div>
                      <div className="text-right">
                        <StatusBadge label={visit.status === "PLAYING" ? "Playing" : visit.status === "ON_BREAK" ? "On Break" : "Checked Out"} variant={visit.status === "PLAYING" ? "success" : visit.status === "ON_BREAK" ? "gold" : "neutral"} />
                        <p className="mt-1 font-mono font-bold tabular-nums text-[#A84D5F]">{durationText} played</p>
                      </div>
                    </div>
                    {visit.breaks.length > 0 && <div className="mt-3 space-y-1 border-t border-[#E5E7EB] pt-2">
                      <p className="font-semibold text-[#A84D5F]">Breaks ({visit.breaks.length})</p>
                      {visit.breaks.map((pause) => <p key={pause.id} className="font-mono text-[#4B5563]">{formatTime(pause.startedAt)} – {pause.endedAt ? formatTime(pause.endedAt) : "On break"}{pause.startedBy ? ` · started by ${pause.startedBy}` : ""}{pause.endedBy ? ` · ended by ${pause.endedBy}` : ""}</p>)}
                    </div>}
                  </div>
                );})
              )}
            </CardContent>
          </Card>}
 </div>
      )}

      {/* Complete GR ↔ Cashier Chip, Timing, Balance, Bonus & Remark History */}
      <PlayerFullHistoryPanel userId={player.id} />

      <Modal
        open={editOpen}
        onClose={() => { if (!savingEdit) setEditOpen(false); }}
        title="Edit Member Profile"
        description="Super Admin edit access for member name, Player ID, contact details, and KYC status."
        size="md"
        closeOnBackdropClick={!savingEdit}
        footer={
          <>
            <Button variant="outline" disabled={savingEdit} onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="profile-edit-member-form"
              variant="primary"
              isLoading={savingEdit}
            >
              Save Changes
            </Button>
          </>
        }
      >
        <form
          id="profile-edit-member-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setSavingEdit(true);
            try {
              const res = await fetch(`/api/admin/members/${player.id}`, {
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
              const payload = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
              if (!res.ok) throw new Error(payload.message || payload.error || "Could not update member.");
              const listRes = await fetch("/api/reception/players", { cache: "no-store" });
              if (listRes.ok) {
                const listData = (await listRes.json()) as { players?: Player[] };
                if (Array.isArray(listData.players)) syncServerPlayers(listData.players);
              }
              toast.success("Member profile updated.");
              setEditOpen(false);
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Could not update member.");
            } finally {
              setSavingEdit(false);
            }
          }}
          className="space-y-4"
        >
          <Input label="Full Name" value={editName} onChange={(e) => setEditName(e.target.value)} required minLength={2} maxLength={100} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Player ID" value={editCode} onChange={(e) => setEditCode(e.target.value)} maxLength={32} />
            <Select
              label="KYC Status"
              value={editKyc}
              onChange={(e) => setEditKyc(e.target.value as "KYC_REQUIRED" | "PENDING_REVIEW" | "APPROVED" | "REJECTED")}
              options={[
                { value: "KYC_REQUIRED", label: "KYC Required" },
                { value: "PENDING_REVIEW", label: "Pending Review" },
                { value: "APPROVED", label: "Approved" },
                { value: "REJECTED", label: "Rejected" },
              ]}
            />
          </div>
          <Input label="Mobile Number" type="tel" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} placeholder="10-digit number" />
          <Input label="Email" type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} placeholder="member@example.com" />
        </form>
      </Modal>

      {/* Document Inline Preview Modal — Super Admin only */}
      {canViewDocuments && docPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${docPreview.label} preview`}
        >
          <div
            className="fixed inset-0 bg-[#111827]/60 backdrop-blur-xs"
            onClick={() => setDocPreview(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-2xl overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F8FAFC] px-5 py-3.5">
              <div className="min-w-0">
                <h3 className="truncate text-base font-semibold text-[#111827]">
                  {docPreview.label} — {player.fullName}
                </h3>
                <p className="truncate text-xs text-[#4B5563]">
                  {docPreview.fileName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDocPreview(null)}
                aria-label="Close preview"
                className="rounded-lg p-1.5 text-[#4B5563] hover:bg-[#FDF2F4] hover:text-[#111827] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto bg-[#FDF2F4]/50 p-4">
              {docPreview.mimeType.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={docPreview.url}
                  alt={docPreview.label}
                  className="mx-auto max-h-[68vh] rounded-xl border border-[#E5E7EB] bg-white object-contain"
                />
              ) : docPreview.mimeType === "application/pdf" ? (
                <iframe
                  title={docPreview.label}
                  src={docPreview.url}
                  className="h-[68vh] w-full rounded-xl border border-[#E5E7EB] bg-white"
                />
              ) : (
                <p className="py-10 text-center text-sm text-[#4B5563]">
                  Preview unavailable for this file type.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

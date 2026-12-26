"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Coffee,
  Download,
  Eye,
  FileText,
  Grid2x2,
  LayoutGrid,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Spade,
  X,
} from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  LoadingState,
  PageHeader,
  PlayerAvatar,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { readUrlParam, setUrlParams } from "@/hooks/useUrlQueryState";
import { useAuthStore, usePlayersStore } from "@/store";
import { formatChairReadable } from "@/features/tables/BookedSeatMap";
import { ORDER_STATUS_LABELS, ORDER_STATUS_VARIANTS } from "@/features/orders/types";
import type { Player, UploadedMemberDocument } from "@/types";
import { cn } from "@/utils";

type ProfileTabId = "overview" | "documents" | "activity";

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

  if (!hasHydrated) {
    return (
      <LoadingState
        title="Loading Member Profile"
        description="Fetching photo, documents, table booking, and food orders..."
      />
    );
  }

  if (!player) {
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
          <Link href="/players">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
            >
              All Players
            </Button>
          </Link>
        }
      />

      {/* 3 Clean Real Tabs */}
      <div className="overflow-x-auto border-b border-[#E8D5CF]">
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
                    ? "border-[#B76E79] font-semibold text-[#92505B]"
                    : "border-transparent text-[#806C6D] hover:border-[#D9A0A8] hover:text-[#49363A]"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4",
                    isActive ? "text-[#B76E79]" : "text-[#A18B8C]"
                  )}
                />
                <span>{tab.label}</span>
                {badgeCount !== null && (
                  <span className="rounded-full bg-[#F5EBDD] px-2 py-0.5 font-mono text-[10px] font-bold text-[#92505B]">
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
                  <p className="flex items-center gap-1.5 text-xs text-[#806C6D]">
                    <Phone className="h-3.5 w-3.5 text-[#B76E79]" /> Mobile
                  </p>
                  <p className="mt-1 font-mono font-medium text-[#49363A]">
                    {player.mobileNumber || "Not provided"}
                  </p>
                </div>
                <div>
                  <p className="flex items-center gap-1.5 text-xs text-[#806C6D]">
                    <Mail className="h-3.5 w-3.5 text-[#B76E79]" /> Email
                  </p>
                  <p className="mt-1 truncate font-medium text-[#49363A]">
                    {player.email || "Not provided"}
                  </p>
                </div>
                {canViewDocuments && panNumber && (
                  <div>
                    <p className="flex items-center gap-1.5 text-xs text-[#806C6D]">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#92505B]" /> PAN
                    </p>
                    <p className="mt-1 font-mono font-semibold text-[#49363A]">
                      {panNumber}
                    </p>
                  </div>
                )}
                {player.address && (
                  <div className={canViewDocuments && panNumber ? "" : "sm:col-span-2"}>
                    <p className="flex items-center gap-1.5 text-xs text-[#806C6D]">
                      <MapPin className="h-3.5 w-3.5 text-[#B76E79]" /> Address
                    </p>
                    <p className="mt-1 font-medium text-[#49363A]">
                      {player.address}
                    </p>
                  </div>
                )}

                {/* Quick Document Chips — Super Admin only */}
                {canViewDocuments && (
                  <div className="sm:col-span-2 space-y-2 border-t border-[#E8D5CF] pt-4">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#92505B]">
                        Uploaded Documents ({docs.length})
                      </p>
                      {docs.length > 0 && (
                        <button
                          type="button"
                          onClick={() => changeTab("documents")}
                          className="text-xs font-semibold text-[#92505B] hover:underline cursor-pointer"
                        >
                          View all →
                        </button>
                      )}
                    </div>
                    {docs.length === 0 ? (
                      <p className="text-xs text-[#806C6D]">
                        No documents uploaded yet.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {docs.map((doc) => (
                          <button
                            key={doc.field}
                            type="button"
                            onClick={() => setDocPreview(doc)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D9A0A8] bg-[#FFF8F0] px-3 py-1.5 text-xs font-medium text-[#92505B] transition hover:bg-[#F5EBDD] cursor-pointer"
                          >
                            <FileText className="h-3.5 w-3.5 shrink-0" />
                            <span className="font-semibold">{doc.label}</span>
                            <span className="max-w-[140px] truncate text-[#806C6D]">
                              · {doc.fileName}
                            </span>
                            <Eye className="h-3.5 w-3.5 shrink-0 text-[#B76E79]" />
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
                  <Spade className="h-4 w-4 text-[#B76E79]" />
                  Current Table Booking
                </CardTitle>
                <CardDescription>
                  Live seat assignment and check-in status
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {booking ? (
                  <>
                    <div className="rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 font-semibold text-[#49363A]">
                          <span className="rounded bg-[#B76E79] px-2 py-0.5 text-[10px] font-bold uppercase text-white">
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
                              className="rounded-md border border-[#D9A0A8] bg-[#F5EBDD] px-2.5 py-0.5 text-xs font-semibold text-[#92505B]"
                            >
                              {formatChairReadable(seat)}{" "}
                              <span className="font-mono text-[10px] opacity-80">
                                ({seat})
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="flex items-center gap-1.5 text-xs text-[#806C6D]">
                        <Calendar className="h-3.5 w-3.5" />
                        Booked{" "}
                        {new Date(booking.createdAt).toLocaleString([], {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </p>
                      {booking.checkedInAt && (
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-[#92505B]">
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
                  <p className="rounded-xl border border-dashed border-[#E8D5CF] bg-[#FFF8F0] px-4 py-8 text-center text-xs text-[#806C6D]">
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
              <p className="rounded-xl border border-dashed border-[#E8D5CF] bg-[#FFF8F0] px-4 py-10 text-center text-sm text-[#806C6D]">
                No identity documents have been uploaded yet.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {docs.map((doc) => (
                  <article
                    key={doc.field}
                    className="overflow-hidden rounded-xl border border-[#E8D5CF] bg-[#FFF8F0]"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[#E8D5CF] bg-[#FFFCF8] px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#49363A]">
                          {doc.label}
                        </p>
                        <p className="truncate text-xs text-[#806C6D]">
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
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#D9A0A8] bg-[#FFFCF8] px-2.5 text-xs font-medium text-[#92505B] hover:bg-[#F5EBDD]"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>
                    {doc.mimeType.startsWith("image/") ? (
                      <button
                        type="button"
                        onClick={() => setDocPreview(doc)}
                        className="block w-full bg-[#F5EBDD]/50 p-3 cursor-pointer"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={doc.url}
                          alt={doc.label}
                          className="mx-auto max-h-56 rounded-lg border border-[#E8D5CF] bg-white object-contain"
                        />
                      </button>
                    ) : (
                      <div className="flex h-36 items-center justify-center gap-2 text-xs text-[#806C6D]">
                        <FileText className="h-5 w-5 text-[#B76E79]" />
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
                <p className="rounded-xl border border-dashed border-[#E8D5CF] bg-[#FFF8F0] px-4 py-8 text-center text-xs text-[#806C6D]">
                  No food or drink orders yet.
                </p>
              ) : (
                foodOrders.map((order) => (
                  <article
                    key={order.id}
                    className="rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-3.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#49363A]">
                          {order.ticketNumber ? `#${order.ticketNumber} · ` : ""}
                          {order.tableLabel}
                          {order.seatLabel ? ` (${order.seatLabel})` : ""}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#806C6D]">
                          {new Date(order.createdAt).toLocaleString([], {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-full bg-[#F5EBDD] px-2 py-0.5 text-[10px] font-semibold text-[#92505B]">
                          Free
                        </span>
                        <StatusBadge
                          label={ORDER_STATUS_LABELS[order.status]}
                          variant={ORDER_STATUS_VARIANTS[order.status]}
                        />
                      </div>
                    </div>
                    <ul className="mt-2.5 space-y-1 border-t border-[#E8D5CF] pt-2">
                      {order.items.map((item, idx) => (
                        <li
                          key={item.id ?? `${order.id}-${idx}`}
                          className="flex items-center gap-2 text-[#49363A]"
                        >
                          <span className="rounded bg-[#F5EBDD] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#92505B]">
                            {item.quantity}×
                          </span>
                          <span>{item.item_name}</span>
                        </li>
                      ))}
                    </ul>
                    {order.note && (
                      <p className="mt-2 text-[11px] text-[#92505B]">
                        Note: {order.note}
                      </p>
                    )}
                  </article>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Recorded Check-Ins ({player.clubVisits.length})
              </CardTitle>
              <CardDescription>
                Door check-in timestamps recorded by Reception
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {player.clubVisits.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#E8D5CF] bg-[#FFF8F0] px-4 py-8 text-center text-xs text-[#806C6D]">
                  No door check-ins recorded yet.
                </p>
              ) : (
                player.clubVisits.map((visit) => (
                  <div
                    key={visit.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] px-4 py-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#49363A]">
                        {visit.entryType}
                      </p>
                      <p className="mt-0.5 font-mono text-[#806C6D]">
                        In: {visit.checkInAt}
                        {visit.checkOutAt ? ` · Out: ${visit.checkOutAt}` : ""}
                      </p>
                    </div>
                    <StatusBadge
                      label={
                        visit.status === "Completed" ? "Checked Out" : "Checked In"
                      }
                      variant={
                        visit.status === "Completed" ? "neutral" : "success"
                      }
                    />
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Document Inline Preview Modal — Super Admin only */}
      {canViewDocuments && docPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${docPreview.label} preview`}
        >
          <div
            className="fixed inset-0 bg-[#49363A]/60 backdrop-blur-xs"
            onClick={() => setDocPreview(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-2xl overflow-hidden rounded-2xl border border-[#E8D5CF] bg-[#FFFCF8] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E8D5CF] bg-[#FFF8F0] px-5 py-3.5">
              <div className="min-w-0">
                <h3 className="truncate text-base font-semibold text-[#49363A]">
                  {docPreview.label} — {player.fullName}
                </h3>
                <p className="truncate text-xs text-[#806C6D]">
                  {docPreview.fileName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDocPreview(null)}
                aria-label="Close preview"
                className="rounded-lg p-1.5 text-[#806C6D] hover:bg-[#F5EBDD] hover:text-[#49363A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto bg-[#F5EBDD]/50 p-4">
              {docPreview.mimeType.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={docPreview.url}
                  alt={docPreview.label}
                  className="mx-auto max-h-[68vh] rounded-xl border border-[#E8D5CF] bg-white object-contain"
                />
              ) : docPreview.mimeType === "application/pdf" ? (
                <iframe
                  title={docPreview.label}
                  src={docPreview.url}
                  className="h-[68vh] w-full rounded-xl border border-[#E8D5CF] bg-white"
                />
              ) : (
                <p className="py-10 text-center text-sm text-[#806C6D]">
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

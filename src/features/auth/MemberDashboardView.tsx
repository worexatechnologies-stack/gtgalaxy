"use client";

import * as React from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  Coffee,
  Home,
  LogOut,
  Mail,
  MapPin,
  Phone,
  QrCode,
  ScanLine,
  ShieldCheck,
  Spade,
  UserRound,
  Utensils,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button, ClubLogo, LoadingState } from "@/components/ui";
import { MemberFoodQrPanel } from "@/features/orders/MemberFoodQrPanel";
import { MemberTokensSection } from "@/features/tokens/MemberTokensSection";
import { MenuQrCodeModal } from "@/features/orders/MenuQrCodeModal";
import { MenuQrScannerModal } from "@/features/orders/MenuQrScannerModal";
import {
  MemberTableRequest,
  type ClubTableSummary,
  type TableRequestSummary,
} from "@/features/tables/MemberTableRequest";
import type { MemberKycApplication } from "@/types";
import { useAuthStore, useBrandingStore, useSettingsStore } from "@/store";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { readUrlParam, setUrlParams } from "@/hooks/useUrlQueryState";
import { ProfilePhotoCapture } from "./ProfilePhotoCapture";

type MemberView = "home" | "tables" | "food";
const MEMBER_VIEWS: readonly MemberView[] = ["home", "tables", "food"];

type HomeBookingPreview = {
  id: string;
  zone: "VIP" | "NORMAL";
  tableLabel: string;
  chairs: string[];
  checkedInAt: string | null;
};

export function MemberDashboardView() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const club = useSettingsStore((state) => state.settings.clubProfile);
  const clubName = useBrandingStore((state) => state.clubName);

  const [application, setApplication] =
    React.useState<MemberKycApplication | null>(null);
  const [profilePhotoUrl, setProfilePhotoUrl] = React.useState<string | null>(
    null
  );
  const [pendingPhotoFile, setPendingPhotoFile] = React.useState<
    File | undefined
  >(undefined);
  const [savingPhoto, setSavingPhoto] = React.useState(false);

  const [isLoading, setIsLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");
  const [activeView, setActiveView] = React.useState<MemberView>("home");
  const [profileOpen, setProfileOpen] = React.useState(false);
  const [qrModalOpen, setQrModalOpen] = React.useState(false);
  const [scannerOpen, setScannerOpen] = React.useState(false);

  const [clubTables, setClubTables] = React.useState<ClubTableSummary[]>([]);
  const [activeRequest, setActiveRequest] =
    React.useState<TableRequestSummary | null>(null);
  const [activeBookingPreview, setActiveBookingPreview] =
    React.useState<HomeBookingPreview | null>(null);
  const hasActiveBooking = Boolean(activeBookingPreview || activeRequest);

  const navigateView = React.useCallback((next: MemberView) => {
    if (next === "food" && !hasActiveBooking) {
      toast.info("Book a table first to order food & drinks.");
      setActiveView("tables");
      setUrlParams({ view: "tables" }, "push");
      return;
    }
    setActiveView(next);
    setUrlParams(
      {
        view: next === "home" ? null : next,
        ...(next !== "tables" ? { zone: null, step: null } : {}),
      },
      "push"
    );
  }, [hasActiveBooking]);

  React.useEffect(() => {
    const syncFromUrl = () => {
      setActiveView(readUrlParam("view", MEMBER_VIEWS, "home"));
    };
    void Promise.resolve().then(syncFromUrl);
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  const loadBookingPreview = React.useCallback(async () => {
    try {
      const response = await fetch("/api/bookings/floor-plan", {
        cache: "no-store",
      });
      if (!response.ok) return;
      const result = (await response.json()) as {
        vipTables?: Array<{
          id: string;
          number: string;
          name: string;
          game: string;
          stakes: string;
          seats: number;
          active: boolean;
          chairs: Array<{ status: string }>;
        }>;
        normalTables?: Array<{
          id: string;
          number: string;
          name: string;
          game: string;
          stakes: string;
          seats: number;
          active: boolean;
          chairs: Array<{ status: string }>;
        }>;
        myBookings?: HomeBookingPreview[];
      };

      const first = result.myBookings?.[0] ?? null;
      setActiveBookingPreview(first);

      const all = [...(result.vipTables ?? []), ...(result.normalTables ?? [])];
      if (all.length) {
        setClubTables(
          all.map((t) => ({
            id: t.id,
            number: t.number,
            name: t.name,
            game: t.game,
            stakes: t.stakes,
            seats: t.seats,
            openSeats: t.chairs.filter((c) => c.status === "AVAILABLE").length,
            image: "",
            active: t.active,
          }))
        );
      }
      if (first) {
        setActiveRequest({
          id: first.id,
          table_id: first.id,
          table_label: first.tableLabel,
          status: "APPROVED",
        });
      } else {
        setActiveRequest(null);
      }
    } catch {
      // Non-blocking preview fetch
    }
  }, []);

  useRealtimeRefresh(["seat.updated", "booking.updated"], loadBookingPreview);

  const handleTableDataChange = React.useCallback(
    (
      tables: ClubTableSummary[],
      request: TableRequestSummary | null,
      preview?: HomeBookingPreview | null
    ) => {
      setClubTables(tables);
      setActiveRequest(request);
      if (preview !== undefined) {
        setActiveBookingPreview(preview);
      }
    },
    []
  );

  React.useEffect(() => {
    if (!user || user.role !== "PLAYER") return;
    let active = true;
    const loadProfile = async () => {
      try {
        const response = await fetch("/api/member/kyc", { cache: "no-store" });
        const result = (await response.json()) as {
          application?: MemberKycApplication | null;
          profilePhotoUrl?: string | null;
          error?: string;
        };
        if (!response.ok) {
          throw new Error(result.error || "Could not load member profile.");
        }
        if (!active) return;
        if (!result.application || result.application.status !== "APPROVED") {
          router.replace("/member-kyc");
          return;
        }
        setApplication(result.application);
        setProfilePhotoUrl(
          result.profilePhotoUrl ?? result.application.profilePhotoUrl ?? null
        );
        void loadBookingPreview();
      } catch (error) {
        console.error(
          "Could not load the approved member dashboard profile.",
          error
        );
        if (active) {
          setLoadError(
            "Your member details could not be loaded. Please try again."
          );
          toast.error("Could not load your member profile.");
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void Promise.resolve().then(loadProfile);
    return () => {
      active = false;
    };
  }, [loadBookingPreview, router, user]);

  const handleLogout = async () => {
    const result = await logout();
    if (!result.success) {
      toast.error(result.error ?? "Sign out failed.");
      return;
    }
    router.replace("/member-login");
  };

  const handleSaveProfilePhoto = async () => {
    if (!pendingPhotoFile) return;
    setSavingPhoto(true);
    try {
      const formData = new FormData();
      formData.set("photo", pendingPhotoFile);
      const response = await fetch("/api/member/profile-photo", {
        method: "POST",
        body: formData,
      });
      const result = (await response.json()) as {
        profilePhotoUrl?: string;
        error?: string;
      };
      if (!response.ok || !result.profilePhotoUrl) {
        throw new Error(result.error || "Could not save profile photo.");
      }
      setProfilePhotoUrl(result.profilePhotoUrl);
      setPendingPhotoFile(undefined);
      toast.success("Profile photo updated for door check-in.");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not upload profile photo."
      );
    } finally {
      setSavingPhoto(false);
    }
  };

  if (!user || user.role !== "PLAYER") return null;

  if (isLoading) {
    return (
      <div className="flex min-h-screen w-full items-start justify-center bg-white px-4 py-8 sm:px-6">
        <div className="w-full max-w-6xl">
          <LoadingState
            title="Loading your dashboard"
            description="Loading live tables and food ordering..."
            className="w-full"
          />
        </div>
      </div>
    );
  }

  if (loadError || !application) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white p-4">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-6 text-center shadow-[0_6px_24px_-6px_rgba(15,23,42,0.10)]">
          <p className="text-sm text-[#4B5563]">
            {loadError || "Your approved member profile could not be found."}
          </p>
          <Button
            variant="primary"
            onClick={() => router.replace("/member-kyc")}
          >
            Return to verification
          </Button>
        </div>
      </div>
    );
  }

  const firstName = application.fullName.split(/\s+/)[0] || "Player";
  const maskedPan = application.panNumber
    ? `••••••${application.panNumber.slice(-4)}`
    : "Not provided";
  const bookedTableLabel = activeRequest
    ? activeRequest.table_label.split(" (")[0]
    : "";

  const openTablesCount = clubTables.reduce(
    (sum, t) => sum + (t.openSeats ?? 0),
    0
  );
  const totalSeatsCount = clubTables.reduce((sum, t) => sum + t.seats, 0);
  const effectiveView: MemberView =
    activeView === "food" && !hasActiveBooking ? "home" : activeView;

  return (
    <div className="relative flex min-h-screen flex-col bg-white text-[#111827]">
      {/* Compact Clean Top Bar (Desktop + Mobile friendly) */}
      <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-2 px-3 sm:h-16 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3.5">
            <button
              type="button"
              onClick={() => navigateView("home")}
              className="flex min-w-0 items-center gap-2 text-left transition hover:opacity-85 cursor-pointer"
            >
              <span className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#F0B8C2] bg-[#C9687A] text-white sm:h-9 sm:w-9">
                <ClubLogo
                  iconClassName="h-4 w-4 fill-current sm:h-5 sm:w-5"
                  alt={clubName}
                />
              </span>
              <span className="truncate font-serif text-sm font-semibold tracking-wide text-[#A84D5F] sm:text-base">
                {clubName.toUpperCase()}
              </span>
            </button>

            <span className="hidden h-5 w-px bg-[#E5E7EB] md:block" />

            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="hidden min-w-0 items-center gap-2 rounded-full py-1 pr-2.5 text-left transition hover:bg-[#FDF2F4]/70 md:flex cursor-pointer"
            >
              {profilePhotoUrl ? (
                <Image
                  src={profilePhotoUrl}
                  alt={application.fullName}
                  width={32}
                  height={32}
                  unoptimized
                  className="h-8 w-8 shrink-0 rounded-full border border-[#F0B8C2] object-cover"
                />
              ) : (
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#C9687A] text-xs font-bold text-white">
                  {user.avatarInitials}
                </span>
              )}
              <span className="truncate text-sm text-[#111827]">
                Hi, <strong className="font-semibold">{firstName}</strong>
              </span>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              aria-label="Scan Food Menu QR"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-2.5 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#C9687A] hover:text-white sm:h-9 sm:px-3.5 cursor-pointer"
            >
              <ScanLine className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Scan Menu</span>
            </button>
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              aria-label="Profile & Photo"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 text-xs font-medium text-[#111827] transition hover:border-[#C9687A] hover:text-[#A84D5F] sm:h-9 sm:px-3.5 cursor-pointer"
            >
              {profilePhotoUrl ? (
                <Image
                  src={profilePhotoUrl}
                  alt={application.fullName}
                  width={20}
                  height={20}
                  unoptimized
                  className="h-5 w-5 rounded-full object-cover md:hidden"
                />
              ) : (
                <UserRound className="h-3.5 w-3.5 text-[#C9687A]" />
              )}
              <span className="hidden sm:inline">Profile</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#F0B8C2] bg-white px-3 text-xs font-semibold text-[#A84D5F] transition hover:bg-[#FDF2F4] sm:h-9 sm:px-4 sm:text-sm cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5 text-[#C9687A]" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-3 pt-4 pb-24 sm:px-6 sm:pt-6 md:pb-8">
        {effectiveView === "home" ? (
          <section
            aria-labelledby="experience-heading"
            className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-4 sm:gap-5"
          >
            {/* Simple Greeting */}
            <div className="flex flex-col gap-1 text-center sm:pb-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#A84D5F]">
                Welcome, {firstName}
              </p>
              <span className="mx-auto inline-flex items-center gap-1 rounded-full border border-[#F6D8DD] bg-[#FDF2F4] px-3 py-0.5 text-[11px] font-semibold text-[#A84D5F]">
                <MapPin className="h-3 w-3" />
                {club.address || "Gandhi Bazaar"}
              </span>
              <h1
                id="experience-heading"
                className="font-serif text-2xl font-semibold tracking-tight text-[#111827] sm:text-3xl"
              >
                {hasActiveBooking
                  ? "What would you like to do?"
                  : "Book Your Table"}
              </h1>
              <p className="text-xs text-[#4B5563] sm:text-sm">
                {hasActiveBooking
                  ? "View your booked seat or order food & drinks directly to your table."
                  : "Pick your seat in VIP or Normal zone to get started. Food ordering unlocks after booking."}
              </p>
            </div>

            {/* Active Seat Status Card (shown immediately if booked) */}
            {activeBookingPreview && (
              <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#F0B8C2] bg-white p-4 shadow-[0_6px_20px_-8px_rgba(15,23,42,0.12)] sm:flex-row sm:items-center sm:px-5">
                <div className="flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#FDF2F4] text-[#A84D5F]">
                    <CheckCircle2 className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#111827]">
                        {activeBookingPreview.tableLabel}
                      </span>
                      <span className="rounded-full bg-[#FDF2F4] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#A84D5F]">
                        {activeBookingPreview.zone}
                      </span>
                      <span className="rounded-full bg-[#FDF2F4] px-2 py-0.5 text-[10px] font-semibold text-[#A84D5F]">
                        {activeBookingPreview.checkedInAt
                          ? "Checked In"
                          : "Seat Confirmed"}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-[#4B5563]">Seats:</span>
                      {activeBookingPreview.chairs.map((seat) => (
                        <span
                          key={seat}
                          className="rounded-md bg-[#C9687A] px-2 py-0.5 font-mono text-[11px] font-semibold text-white"
                        >
                          {seat}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1 rounded-full sm:flex-initial"
                    onClick={() => navigateView("tables")}
                  >
                    Manage Seat
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    className="flex-1 rounded-full sm:flex-initial"
                    leftIcon={<Utensils className="h-3.5 w-3.5" />}
                    onClick={() => navigateView("food")}
                  >
                    Order Food
                  </Button>
                </div>
              </div>
            )}

            {/* Experience Cards — Only Book a Table before booking; Food unlocks after booking */}
            <div
              className={
                hasActiveBooking
                  ? "grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-5"
                  : "mx-auto grid w-full max-w-lg grid-cols-1 gap-3.5"
              }
            >
              {/* Card 1: Book a Table */}
              <button
                type="button"
                onClick={() => navigateView("tables")}
                className="group flex flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white text-left shadow-[0_8px_24px_-10px_rgba(15,23,42,0.14)] transition hover:-translate-y-0.5 hover:border-[#C9687A] hover:shadow-[0_14px_30px_-10px_rgba(15,23,42,0.20)] cursor-pointer"
              >
                <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#C9687A] px-4 py-3 text-white sm:px-5 sm:py-3.5">
                  <div className="flex items-center gap-2.5">
                    <Spade className="h-4 w-4 shrink-0" />
                    <h2 className="font-serif text-lg font-medium sm:text-xl">
                      Book a Table
                    </h2>
                  </div>
                  <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold">
                    {totalSeatsCount > 0
                      ? `${openTablesCount}/${totalSeatsCount} open`
                      : "VIP & Normal"}
                  </span>
                </div>

                <div className="flex flex-1 flex-col items-center gap-3.5 p-4 text-center sm:p-5">
                  <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-[#F6D8DD] bg-[#1C211D] shadow-xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/gt-galaxy-hall.jpg"
                      alt="GT Galaxy poker room with green tables and executive chairs"
                      className="h-full w-full object-cover object-[50%_62%] transition duration-500 group-hover:scale-105"
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#111827]/55 via-transparent to-transparent" />
                    <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#F6D8DD]/80 bg-white/92 px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#111827] shadow-2xs backdrop-blur-xs">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#C9687A]" />
                      GT Galaxy Floor
                    </span>
                  </div>

                  <div className="flex w-full flex-col items-center justify-between gap-2.5">
                    <p className="text-xs text-[#4B5563] sm:text-sm">
                      Pick VIP or Normal zone chairs in 3D or quick tap.
                    </p>
                    <span className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#C9687A] px-5 py-2.5 text-xs font-semibold text-white transition group-hover:bg-[#A84D5F] sm:w-auto sm:px-7 sm:text-sm">
                      <span>
                        {activeBookingPreview ? "View My Seat" : "Choose Seat"}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 sm:h-4 sm:w-4" />
                    </span>
                  </div>
                </div>
              </button>

              {/* Card 2: Food & Drinks — shown only after booking a table */}
              {hasActiveBooking && (
                <button
                  type="button"
                  onClick={() => navigateView("food")}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white text-left shadow-[0_8px_24px_-10px_rgba(15,23,42,0.14)] transition hover:-translate-y-0.5 hover:border-[#C9687A] hover:shadow-[0_14px_30px_-10px_rgba(15,23,42,0.20)] cursor-pointer"
                >
                  <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#C9687A] px-4 py-3 text-white sm:px-5 sm:py-3.5">
                    <div className="flex items-center gap-2.5">
                      <Utensils className="h-4 w-4 shrink-0" />
                      <h2 className="font-serif text-lg font-medium sm:text-xl">
                        Food &amp; Drinks
                      </h2>
                    </div>
                    <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold">
                      Table Delivery
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col items-center gap-3.5 p-4 text-center sm:p-5">
                    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-[#F6D8DD] bg-[#1C211D] shadow-xs">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/images/gt-galaxy-food.jpg"
                        alt="GT Galaxy sizzling food platter with fries and dips"
                        className="h-full w-full object-cover object-center transition duration-500 group-hover:scale-105"
                      />
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#111827]/55 via-transparent to-transparent" />
                      <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#F6D8DD]/80 bg-white/92 px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#111827] shadow-2xs backdrop-blur-xs">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#C9687A]" />
                        Complimentary
                      </span>
                    </div>

                    <div className="flex w-full flex-col items-center justify-between gap-2.5">
                      <p className="text-xs text-[#4B5563] sm:text-sm">
                        Open or scan the Menu QR to order free food &amp; drinks to your seat.
                      </p>
                      <span className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#C9687A] px-5 py-2.5 text-xs font-semibold text-white transition group-hover:bg-[#A84D5F] sm:w-auto sm:px-7 sm:text-sm">
                        <span>Menu QR &amp; Scan</span>
                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 sm:h-4 sm:w-4" />
                      </span>
                    </div>
                  </div>
                </button>
              )}
            </div>

            {/* My Tokens Balance & History */}
            <MemberTokensSection />

            {/* Food Menu QR Code & Live Scanner Bar */}
            <div className="mx-auto flex w-full max-w-4xl flex-col items-stretch justify-between gap-3 rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-4 sm:flex-row sm:items-center sm:px-5">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#F0B8C2] bg-white text-[#C9687A] shadow-2xs">
                  <QrCode className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#111827]">
                    Food Menu QR &amp; Scanner
                  </p>
                  <p className="text-xs text-[#4B5563]">
                    Generate a menu QR code or scan to open the menu items list &amp; order free.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 rounded-full sm:flex-initial"
                  leftIcon={<QrCode className="h-3.5 w-3.5" />}
                  onClick={() => setQrModalOpen(true)}
                >
                  Menu QR
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  className="flex-1 rounded-full sm:flex-initial"
                  leftIcon={<ScanLine className="h-3.5 w-3.5" />}
                  onClick={() => setScannerOpen(true)}
                >
                  Scan QR
                </Button>
              </div>
            </div>
          </section>
        ) : (
          <div className="space-y-4">
            {/* Clean Desktop / Tablet Sub-Navigation */}
            <div className="hidden flex-wrap items-center justify-between gap-2 md:flex">
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
                  onClick={() => navigateView("home")}
                >
                  Home
                </Button>

                <div
                  role="tablist"
                  aria-label="Member actions"
                  className="inline-flex gap-1 rounded-full border border-[#E5E7EB] bg-white p-1 shadow-2xs"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveView === "tables"}
                    onClick={() => navigateView("tables")}
                    className={`inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 text-xs font-semibold transition cursor-pointer sm:text-sm ${
                      effectiveView === "tables"
                        ? "bg-[#C9687A] text-white shadow-xs"
                        : "text-[#4B5563] hover:bg-[#FDF2F4] hover:text-[#111827]"
                    }`}
                  >
                    <Spade
                      className={`h-3.5 w-3.5 shrink-0 ${
                        effectiveView === "tables" ? "text-white" : "text-[#C9687A]"
                      }`}
                    />
                    <span>Book a Table</span>
                  </button>

                  {hasActiveBooking && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={effectiveView === "food"}
                      onClick={() => navigateView("food")}
                      className={`inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 text-xs font-semibold transition cursor-pointer sm:text-sm ${
                        effectiveView === "food"
                          ? "bg-[#C9687A] text-white shadow-xs"
                          : "text-[#4B5563] hover:bg-[#FDF2F4] hover:text-[#111827]"
                      }`}
                    >
                      <Coffee
                        className={`h-3.5 w-3.5 shrink-0 ${
                          effectiveView === "food" ? "text-white" : "text-[#C9687A]"
                        }`}
                      />
                      <span>Food &amp; Drinks</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {effectiveView === "tables" ? (
              <MemberTableRequest
                onDataChange={handleTableDataChange}
                onOrderFood={() => navigateView("food")}
              />
            ) : (
              <MemberFoodQrPanel
                bookedTableLabel={bookedTableLabel}
                bookedSeatsLabel={activeBookingPreview?.chairs.join(", ") ?? ""}
                onOpenScanner={() => setScannerOpen(true)}
              />
            )}
          </div>
        )}
      </main>

      {/* Mobile Bottom App Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E5E7EB] bg-white/95 px-2 py-1.5 backdrop-blur-md md:hidden"
      >
        <div
          className={`mx-auto grid max-w-md gap-1 ${
            hasActiveBooking ? "grid-cols-4" : "grid-cols-3"
          }`}
        >
          {[
            {
              id: "home",
              label: "Home",
              icon: Home,
              active: !profileOpen && effectiveView === "home",
              onClick: () => {
                setProfileOpen(false);
                navigateView("home");
              },
            },
            {
              id: "tables",
              label: "Table",
              icon: Spade,
              active: !profileOpen && effectiveView === "tables",
              onClick: () => {
                setProfileOpen(false);
                navigateView("tables");
              },
            },
            ...(hasActiveBooking
              ? [
                  {
                    id: "food",
                    label: "Food",
                    icon: Utensils,
                    active: !profileOpen && effectiveView === "food",
                    onClick: () => {
                      setProfileOpen(false);
                      navigateView("food");
                    },
                  },
                ]
              : []),
            {
              id: "profile",
              label: "Profile",
              icon: UserRound,
              active: profileOpen,
              onClick: () => setProfileOpen(true),
            },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={tab.onClick}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                  tab.active
                    ? "bg-[#FDF2F4] text-[#A84D5F]"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${
                    tab.active ? "text-[#C9687A]" : "text-[#6B7280]"
                  }`}
                />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Profile, Photo Capture & Club Info Modal */}
      {profileOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Member profile and club information"
        >
          <div
            className="fixed inset-0 bg-[#111827]/40 backdrop-blur-[2px]"
            onClick={() => setProfileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-lg overflow-hidden rounded-t-2xl border border-[#E5E7EB] bg-white shadow-[0_18px_42px_-12px_rgba(15,23,42,0.22)] sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F8FAFC] px-5 py-4">
              <div className="flex items-center gap-3">
                {profilePhotoUrl ? (
                  <Image
                    src={profilePhotoUrl}
                    alt={application.fullName}
                    width={40}
                    height={40}
                    unoptimized
                    className="h-10 w-10 rounded-xl border border-[#F0B8C2] object-cover"
                  />
                ) : (
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#C9687A] text-sm font-bold text-white">
                    {user.avatarInitials}
                  </span>
                )}
                <div>
                  <h2 className="text-base font-semibold text-[#111827]">
                    {application.fullName}
                  </h2>
                  <p className="text-xs font-medium text-[#A84D5F]">
                    Verified Club Member
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                aria-label="Close profile"
                className="rounded-lg p-1.5 text-[#6B7280] hover:bg-[#FDF2F4] hover:text-[#111827] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5">
              <ProfilePhotoCapture
                compact
                title="Update Check-In Profile Photo"
                selectedFile={pendingPhotoFile}
                existingPhotoUrl={profilePhotoUrl}
                onSelect={setPendingPhotoFile}
              />
              {pendingPhotoFile && (
                <Button
                  variant="primary"
                  size="sm"
                  className="w-full"
                  isLoading={savingPhoto}
                  onClick={() => void handleSaveProfilePhoto()}
                >
                  Save Profile Photo
                </Button>
              )}

              <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                  My Profile
                </p>
                <div className="mt-1 divide-y divide-[#E5E7EB]">
                  <DetailRow
                    icon={<Phone className="h-4 w-4" />}
                    label="Mobile"
                    value={`+91 ${application.mobileNumber}`}
                  />
                  <DetailRow
                    icon={<Mail className="h-4 w-4" />}
                    label="Email"
                    value={application.email}
                  />
                  <DetailRow
                    icon={<ShieldCheck className="h-4 w-4" />}
                    label="PAN (masked)"
                    value={maskedPan}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A84D5F]">
                  Club Information
                </p>
                <div className="mt-1 divide-y divide-[#E5E7EB]">
                  <DetailRow
                    icon={<MapPin className="h-4 w-4" />}
                    label="Address"
                    value={club.address}
                  />
                  <DetailRow
                    icon={<Clock3 className="h-4 w-4" />}
                    label="Hours"
                    value={club.operatingHours}
                  />
                  {club.contactPhone && (
                    <DetailRow
                      icon={<Phone className="h-4 w-4" />}
                      label="Contact"
                      value={club.contactPhone}
                    />
                  )}
                  {club.supportEmail && (
                    <DetailRow
                      icon={<Mail className="h-4 w-4" />}
                      label="Support"
                      value={club.supportEmail}
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <MenuQrCodeModal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        defaultTableLabel={bookedTableLabel}
        defaultSeatLabel={activeBookingPreview?.chairs.join(", ") ?? ""}
      />

      <MenuQrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
      />
    </div>
  );
}

function DetailRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-3 py-2.5">
      <span className="mt-0.5 text-[#A84D5F]">{icon}</span>
      <div className="min-w-0">
        <p className="text-[11px] text-[#4B5563]">{label}</p>
        <p className="mt-0.5 break-words text-sm font-medium text-[#111827]">
          {value || "Not provided"}
        </p>
      </div>
    </div>
  );
}

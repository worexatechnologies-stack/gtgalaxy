"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  Clock,
  Coffee,
  LogIn,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Button, Card, CardContent, ClubLogo, StatusBadge } from "@/components/ui";
import { getDefaultRouteForRole } from "@/lib/roles";
import { useAuthStore, useBrandingStore, useSettingsStore } from "@/store";

type PublicTable = {
  id: string;
  number: string;
  name: string;
  game: string;
  stakes: string;
  seats: number;
  openSeats: number;
  image: string;
};

export function ClubLandingView() {
  const user = useAuthStore((s) => s.user);
  const settings = useSettingsStore((s) => s.settings);
  const clubName = useBrandingStore((s) => s.clubName);
  const [tables, setTables] = React.useState<PublicTable[]>([]);
  const [menuCount, setMenuCount] = React.useState(0);

  React.useEffect(() => {
    let active = true;
    void fetch("/api/public/overview", { cache: "no-store" })
      .then(
        (res) =>
          res.json() as Promise<{ tables?: PublicTable[]; menuCount?: number }>
      )
      .then((data) => {
        if (!active) return;
        setTables(data.tables ?? []);
        setMenuCount(data.menuCount ?? 0);
      })
      .catch(() => {
        // Ignore network errors on public preview
      });
    return () => {
      active = false;
    };
  }, []);

  const totalOpenSeats = tables.reduce((sum, t) => sum + t.openSeats, 0);

  const memberPortalHref =
    user?.role === "PLAYER"
      ? user.memberKycStatus === "APPROVED"
        ? "/member-dashboard"
        : "/member-kyc"
      : user
        ? getDefaultRouteForRole(user.role)
        : "/member-login";

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#111827]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#F0B8C2] bg-[#C9687A] text-white shadow-xs">
              <ClubLogo
                iconClassName="h-4.5 w-4.5 fill-current"
                alt={clubName}
              />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#111827]">
                {clubName}
              </p>
              <p className="truncate text-[11px] font-medium text-[#A84D5F]">
                Live Poker &amp; Hospitality
              </p>
            </div>
          </Link>

          <nav
            aria-label="Public navigation"
            className="hidden items-center gap-6 text-sm font-medium text-[#4B5563] md:flex"
          >
            <a href="#tables" className="transition hover:text-[#A84D5F]">
              Live Tables
            </a>
            <a href="#experience" className="transition hover:text-[#A84D5F]">
              How It Works
            </a>
            <a href="#club-info" className="transition hover:text-[#A84D5F]">
              Visit Us
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <Link href="/login?tab=staff">
              <Button variant="outline" size="md">
                Staff Sign In
              </Button>
            </Link>
            <Link href={memberPortalHref}>
              <Button
                variant="primary"
                size="md"
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                {user
                  ? user.role === "PLAYER" && user.memberKycStatus !== "APPROVED"
                    ? "Complete KYC"
                    : "My Dashboard"
                  : "Member Sign In"}
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="border-b border-[#E5E7EB] bg-white">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:items-center lg:py-16">
            <div className="space-y-6 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge label="Members-Only Poker Room" variant="gold" />
                <span className="text-xs font-medium text-[#4B5563]">
                  {settings.clubProfile.operatingHours}
                </span>
              </div>

              <h1 className="text-3xl font-bold tracking-tight text-[#111827] sm:text-5xl sm:leading-[1.12]">
                Book your poker seat. Order straight to your table.
              </h1>

              <p className="max-w-xl text-sm leading-relaxed text-[#4B5563] sm:text-base">
                Sign in with your mobile number to view active{" "}
                <strong className="font-semibold text-[#111827]">
                  {clubName}
                </strong>{" "}
                tables, reserve your seat, and order food and drinks without
                leaving your hand.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <Link href={memberPortalHref}>
                  <Button
                    variant="primary"
                    size="lg"
                    className="h-11 rounded-xl px-6 text-sm"
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                  >
                    {user ? "Open My Dashboard" : "Book a Table"}
                  </Button>
                </Link>
                <a href="#tables">
                  <Button variant="outline" size="lg" className="h-11 rounded-xl">
                    View Active Tables
                  </Button>
                </a>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-2 text-xs sm:max-w-md">
                <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3">
                  <p className="text-[#4B5563]">Active Tables</p>
                  <p className="mt-1 font-mono text-lg font-bold text-[#111827]">
                    {tables.length || "6"}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3">
                  <p className="text-[#4B5563]">Open Seats</p>
                  <p className="mt-1 font-mono text-lg font-bold text-[#A84D5F]">
                    {tables.length ? totalOpenSeats : "—"}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3">
                  <p className="text-[#4B5563]">Menu Items</p>
                  <p className="mt-1 font-mono text-lg font-bold text-[#A84D5F]">
                    {menuCount || "8+"}
                  </p>
                </div>
              </div>
            </div>

            {/* Luxury Cream & Champagne Live Floor Card */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-[#F6D8DD] bg-gradient-to-br from-[#FFFCF8] via-[#F8FAFC] to-[#FDF2F4] p-6 text-[#111827] shadow-[0_14px_34px_-10px_rgba(15,23,42,0.16)]">
                <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-[#A84D5F]">
                      Live Floor Status
                    </p>
                    <p className="mt-0.5 text-lg font-semibold text-[#111827]">
                      {clubName}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-2.5 py-1 text-xs font-semibold text-[#A84D5F]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#C9687A]" />
                    Open
                  </span>
                </div>

                <div className="mt-4 space-y-2.5">
                  {tables.slice(0, 4).map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2.5 shadow-2xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#111827]">
                          Table {t.number} · {t.name}
                        </p>
                        <p className="text-xs text-[#4B5563]">
                          {t.game} · {t.stakes}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-md border border-[#F0B8C2] bg-[#FDF2F4] px-2 py-1 font-mono text-xs font-semibold text-[#A84D5F]">
                        {t.openSeats} open
                      </span>
                    </div>
                  ))}
                  {tables.length === 0 && (
                    <p className="rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-4 text-center text-xs text-[#4B5563]">
                      Sign in with your mobile number to browse and book live
                      tables.
                    </p>
                  )}
                </div>

                <Link href={memberPortalHref} className="mt-5 block">
                  <Button
                    variant="primary"
                    size="lg"
                    className="w-full rounded-xl"
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                  >
                    {user ? "Go to Member Portal" : "Sign In with Mobile OTP"}
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Active Tables */}
        <section id="tables" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#A84D5F]">
                Poker Room
              </p>
              <h2 className="mt-1 text-2xl font-semibold text-[#111827]">
                Active Club Tables
              </h2>
            </div>
            <Link href={memberPortalHref}>
              <Button variant="primary" size="sm">
                Book a Seat
              </Button>
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {tables.map((table) => (
              <article
                key={table.id}
                className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-[0_6px_24px_-6px_rgba(15,23,42,0.10)] transition hover:shadow-[0_12px_30px_-8px_rgba(15,23,42,0.18)]"
              >
                <div className="relative aspect-[2/1] bg-[#FDF2F4]">
                  <Image
                    src={
                      table.id.toLowerCase().includes("vip") ||
                      table.name.toLowerCase().includes("vip")
                        ? "/images/gt-galaxy-vip.jpg"
                        : "/images/gt-galaxy-hall.jpg"
                    }
                    alt={`${table.name} poker table`}
                    fill
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    className="object-cover"
                  />
                  <span className="absolute left-3 top-3 rounded-full border border-[#F6D8DD] bg-white/95 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#A84D5F]">
                    Table {table.number}
                  </span>
                  <span className="absolute right-3 top-3 rounded-full border border-[#F0B8C2] bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#A84D5F]">
                    {table.openSeats} / {table.seats} open
                  </span>
                </div>
                <div className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-[#111827]">
                        {table.name}
                      </h3>
                      <p className="mt-1 text-xs text-[#4B5563]">
                        {table.game} · {table.stakes}
                      </p>
                    </div>
                    <StatusBadge label="Active" variant="success" />
                  </div>
                  <Link href={memberPortalHref} className="block">
                    <Button variant="primary" size="sm" className="w-full">
                      Book this table
                    </Button>
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Simple 3-Step Experience */}
        <section
          id="experience"
          className="border-y border-[#E5E7EB] bg-white"
        >
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
            <h2 className="text-2xl font-semibold text-[#111827]">
              Simple club experience
            </h2>
            <div className="mt-6 grid gap-4 md:grid-cols-3">
              <Card>
                <CardContent className="p-5">
                  <span className="grid h-10 w-10 place-items-center rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]">
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4 text-base font-semibold text-[#111827]">
                    1. Quick OTP &amp; Verification
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#4B5563]">
                    Sign in with your mobile number and complete one-time ID
                    verification for members-only floor access.
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-5">
                  <span className="grid h-10 w-10 place-items-center rounded-xl border border-[#F6D8DD] bg-[#FDF2F4] text-[#A84D5F]">
                    <Users className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4 text-base font-semibold text-[#111827]">
                    2. Book Your Table
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#4B5563]">
                    See live stakes and open seats across VIP and Normal zones
                    and pick your exact chairs in 3D.
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-5">
                  <span className="grid h-10 w-10 place-items-center rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] text-[#C9687A]">
                    <Coffee className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4 text-base font-semibold text-[#111827]">
                    3. Order Food &amp; Drinks
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#4B5563]">
                    Order snacks, meals, and chilled drinks directly to your
                    booked chairs and track live delivery status.
                  </p>
                </CardContent>
              </Card>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer id="club-info" className="border-t border-[#E5E7EB] bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-8 text-xs text-[#4B5563] sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <p className="font-semibold text-[#111827]">
              {clubName}
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-[#C9687A]" />
                {settings.clubProfile.address}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[#C9687A]" />
                {settings.clubProfile.operatingHours}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-[#C9687A]" />
                {settings.clubProfile.contactPhone}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-[#C9687A]" />
                {settings.clubProfile.supportEmail}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <Link href={memberPortalHref}>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<LogIn className="h-3.5 w-3.5" />}
              >
                Member Sign In
              </Button>
            </Link>
            <Link
              href="/login?tab=staff"
              className="rounded-lg px-2.5 py-1.5 text-xs text-[#4B5563] transition hover:bg-[#F6D8DD]/45 hover:text-[#A84D5F]"
            >
              Staff Login
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

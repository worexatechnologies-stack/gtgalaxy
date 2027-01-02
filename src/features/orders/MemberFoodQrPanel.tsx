"use client";

import * as React from "react";
import Link from "next/link";
import { Lock, QrCode, ScanLine, ShieldCheck } from "lucide-react";
import { Button, Card, CardContent } from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { readScannedMenuVersion } from "./menuQr";

interface MemberFoodQrPanelProps {
  bookedTableLabel?: string;
  bookedSeatsLabel?: string;
  isCheckedIn?: boolean;
  onOpenScanner: () => void;
}

/**
 * Member-side Food & Drinks entry panel:
 * - NEVER displays the menu list or self-generates Kitchen's QR code.
 * - Scanner is shown strictly AFTER Reception check-in.
 * - Unlocks a direct button to open the live menu ONLY after scanning the latest Kitchen QR.
 */
export function MemberFoodQrPanel({
  bookedTableLabel = "",
  bookedSeatsLabel = "",
  isCheckedIn = false,
  onOpenScanner,
}: MemberFoodQrPanelProps) {
  const [liveVersion, setLiveVersion] = React.useState("");
  const [scannedVersion, setScannedVersion] = React.useState("");

  const syncVersion = React.useCallback(async () => {
    setScannedVersion(readScannedMenuVersion());
    try {
      const res = await fetch("/api/public/menu", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { menuVersion?: string };
      if (data.menuVersion) setLiveVersion(data.menuVersion);
    } catch {
      // Keep last known version
    }
  }, []);

  React.useEffect(() => {
    void syncVersion();
  }, [syncVersion]);

  useRealtimeRefresh(["menu.updated", "checkin.updated"], syncVersion);

  const isUnlockedForCurrentMenu =
    isCheckedIn && Boolean(liveVersion) && scannedVersion === liveVersion;

  const menuHref = React.useMemo(() => {
    const qs = new URLSearchParams();
    if (bookedTableLabel) qs.set("table", bookedTableLabel);
    if (bookedSeatsLabel) qs.set("seat", bookedSeatsLabel);
    if (liveVersion) qs.set("v", liveVersion);
    return `/menu?${qs.toString()}`;
  }, [bookedSeatsLabel, bookedTableLabel, liveVersion]);

  return (
    <section
      aria-label="Scan Kitchen Menu QR"
      className="mx-auto w-full max-w-2xl"
    >
      <Card className="overflow-hidden border-[#E5E7EB] bg-white shadow-[0_10px_28px_-12px_rgba(15,23,42,0.14)]">
        <div className="flex items-center justify-between gap-3 border-b border-[#E5E7EB] bg-[#C9687A] px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/15">
              {isCheckedIn ? (
                <ScanLine className="h-5 w-5" />
              ) : (
                <Lock className="h-5 w-5" />
              )}
            </span>
            <div>
              <h2 className="font-serif text-lg font-semibold leading-tight">
                Kitchen Food &amp; Drinks
              </h2>
              <p className="text-xs text-white/85">
                {isCheckedIn
                  ? "Scan the live QR code from Kitchen to view the menu"
                  : "Unlocks after Reception check-in"}
              </p>
            </div>
          </div>
        </div>

        <CardContent className="space-y-4 p-6 text-center">
          {!isCheckedIn ? (
            <div className="space-y-2 py-4">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]">
                <Lock className="h-7 w-7" />
              </span>
              <h3 className="text-base font-bold text-[#111827]">
                Check In at Reception First
              </h3>
              <p className="mx-auto max-w-sm text-xs leading-relaxed text-[#4B5563]">
                The QR scanner and complimentary food &amp; drinks menu are hidden until Reception checks you in.
              </p>
            </div>
          ) : (
            <div className="space-y-4 py-2">
              <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl border border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]">
                {isUnlockedForCurrentMenu ? (
                  <ShieldCheck className="h-8 w-8 text-emerald-600" />
                ) : (
                  <QrCode className="h-8 w-8" />
                )}
              </span>

              <div className="space-y-1">
                <h3 className="text-base font-bold text-[#111827]">
                  {isUnlockedForCurrentMenu
                    ? "Menu Unlocked for Current QR"
                    : scannedVersion && liveVersion && scannedVersion !== liveVersion
                      ? "Menu Updated — Scan the New QR"
                      : "Scan the Kitchen QR to View Menu"}
                </h3>
                <p className="mx-auto max-w-md text-xs leading-relaxed text-[#4B5563]">
                  {isUnlockedForCurrentMenu
                    ? "You scanned the latest Kitchen menu QR. Open the live menu to browse and place your complimentary order."
                    : "For security and freshness, the menu list stays hidden until you scan the latest QR code displayed by Kitchen."}
                </p>
              </div>

              <div className="mx-auto flex max-w-sm flex-col gap-2.5">
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full"
                  leftIcon={<ScanLine className="h-4 w-4" />}
                  onClick={onOpenScanner}
                >
                  {isUnlockedForCurrentMenu ? "Scan New QR Code" : "Open QR Scanner"}
                </Button>

                {isUnlockedForCurrentMenu && (
                  <Link
                    href={menuHref}
                    className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-[#C9687A] bg-[#FDF2F4] text-sm font-semibold text-[#A84D5F] transition hover:bg-[#C9687A] hover:text-white"
                  >
                    View Live Menu →
                  </Link>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

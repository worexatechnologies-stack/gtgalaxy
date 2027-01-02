"use client";

import * as React from "react";
import Link from "next/link";
import QRCode from "qrcode";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Printer,
  QrCode,
  Utensils,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useBrandingStore } from "@/store";
import { buildMenuQrUrl } from "./menuQr";

interface MenuQrCodeModalProps {
  open: boolean;
  onClose: () => void;
  defaultTableLabel?: string;
  defaultSeatLabel?: string;
  tableOptions?: string[];
  allowTablePicker?: boolean;
  title?: string;
  menuVersion?: string;
  menuUpdatedAt?: string | null;
  itemCount?: number;
}

export function MenuQrCodeModal({
  open,
  onClose,
  defaultTableLabel = "",
  defaultSeatLabel = "",
  tableOptions = [],
  allowTablePicker = false,
  title = "Food & Drinks Menu QR",
  menuVersion: propMenuVersion,
  menuUpdatedAt: propMenuUpdatedAt,
  itemCount: propItemCount,
}: MenuQrCodeModalProps) {
  const clubName = useBrandingStore((state) => state.clubName) || "GT Galaxy";
  const [selectedTable, setSelectedTable] = React.useState<string>(defaultTableLabel);
  const [includeSeat, setIncludeSeat] = React.useState<boolean>(
    Boolean(defaultTableLabel && defaultSeatLabel)
  );
  const [qrDataUrl, setQrDataUrl] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [liveMeta, setLiveMeta] = React.useState<{
    menuVersion: string;
    menuUpdatedAt: string | null;
    itemCount: number;
    qrOrigin: string;
  } | null>(null);
  const [justUpdated, setJustUpdated] = React.useState(false);
  const prevVersionRef = React.useRef<string>("");

  const activeVersion = liveMeta?.menuVersion || propMenuVersion || "";
  const activeUpdatedAt = liveMeta?.menuUpdatedAt ?? propMenuUpdatedAt ?? null;
  const activeItemCount = liveMeta?.itemCount ?? propItemCount;

  const extractOrigin = (rawUrl?: string | null): string => {
    if (!rawUrl) return "";
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.origin;
      }
      return "";
    } catch {
      return "";
    }
  };

  const fetchLiveMenuMeta = React.useCallback(async (silent = false) => {
    try {
      const endpoint = allowTablePicker ? "/api/menu-snapshots" : "/api/public/menu";
      const res = await fetch(endpoint, { cache: "no-store" });
      if (!res.ok) {
        // Fall back to public menu if snapshot endpoint is restricted
        const pubRes = await fetch("/api/public/menu", { cache: "no-store" });
        if (!pubRes.ok) return;
        const pubData = (await pubRes.json()) as {
          menu?: unknown[];
          menuVersion?: string;
          menuUpdatedAt?: string | null;
          itemCount?: number;
          menuQrUrl?: string;
        };
        if (!pubData.menuVersion) return;
        setLiveMeta({
          menuVersion: pubData.menuVersion,
          menuUpdatedAt: pubData.menuUpdatedAt ?? null,
          itemCount:
            typeof pubData.itemCount === "number"
              ? pubData.itemCount
              : pubData.menu?.length ?? 0,
          qrOrigin: extractOrigin(pubData.menuQrUrl),
        });
        prevVersionRef.current = pubData.menuVersion;
        return;
      }
      if (allowTablePicker) {
        const snapData = (await res.json()) as {
          currentVersion?: string;
          currentQrUrl?: string;
          snapshots?: Array<{ version: string; itemCount: number; createdAt: string; qrUrl?: string; isLatest: boolean }>;
        };
        const latest =
          snapData.snapshots?.find((s) => s.isLatest) ?? snapData.snapshots?.[0];
        const nextVersion = snapData.currentVersion || latest?.version;
        if (!nextVersion) return;
        setLiveMeta({
          menuVersion: nextVersion,
          menuUpdatedAt: latest?.createdAt ?? null,
          itemCount: latest?.itemCount ?? propItemCount ?? 0,
          qrOrigin: extractOrigin(snapData.currentQrUrl || latest?.qrUrl),
        });
        if (!silent && prevVersionRef.current && prevVersionRef.current !== nextVersion) {
          setJustUpdated(true);
          window.setTimeout(() => setJustUpdated(false), 2600);
        }
        prevVersionRef.current = nextVersion;
        return;
      }
      const data = (await res.json()) as {
        menu?: unknown[];
        menuVersion?: string;
        menuUpdatedAt?: string | null;
        itemCount?: number;
        menuQrUrl?: string;
      };
      if (!data.menuVersion) return;
      setLiveMeta({
        menuVersion: data.menuVersion,
        menuUpdatedAt: data.menuUpdatedAt ?? null,
        itemCount:
          typeof data.itemCount === "number"
            ? data.itemCount
            : data.menu?.length ?? 0,
        qrOrigin: extractOrigin(data.menuQrUrl),
      });
      if (!silent && prevVersionRef.current && prevVersionRef.current !== data.menuVersion) {
        setJustUpdated(true);
        window.setTimeout(() => setJustUpdated(false), 2600);
      }
      prevVersionRef.current = data.menuVersion;
    } catch {
      // Keep last known QR version cleanly
    }
  }, [allowTablePicker, propItemCount]);

  React.useEffect(() => {
    if (!open) return;
    setSelectedTable(defaultTableLabel);
    setIncludeSeat(Boolean(defaultTableLabel && defaultSeatLabel));
    setCopied(false);
    void fetchLiveMenuMeta(true);
  }, [open, defaultTableLabel, defaultSeatLabel, fetchLiveMenuMeta]);

  React.useEffect(() => {
    if (!open || !propMenuVersion) return;
    setLiveMeta((current) => ({
      menuVersion: propMenuVersion,
      menuUpdatedAt: propMenuUpdatedAt ?? current?.menuUpdatedAt ?? null,
      itemCount:
        typeof propItemCount === "number"
          ? propItemCount
          : current?.itemCount ?? 0,
      qrOrigin: current?.qrOrigin ?? "",
    }));
    if (prevVersionRef.current && prevVersionRef.current !== propMenuVersion) {
      setJustUpdated(true);
      window.setTimeout(() => setJustUpdated(false), 2600);
    }
    prevVersionRef.current = propMenuVersion;
  }, [open, propMenuVersion, propMenuUpdatedAt, propItemCount]);

  useRealtimeRefresh(
    ["menu.updated"],
    React.useCallback(() => {
      if (open) void fetchLiveMenuMeta(false);
    }, [open, fetchLiveMenuMeta])
  );

  const activeSeat =
    includeSeat && selectedTable && selectedTable === defaultTableLabel
      ? defaultSeatLabel
      : "";

  const menuUrl = React.useMemo(() => {
    const baseOrigin =
      liveMeta?.qrOrigin || (typeof window !== "undefined" ? window.location.origin : "");
    if (!baseOrigin) return "/menu";
    return buildMenuQrUrl(baseOrigin, selectedTable, activeSeat, activeVersion);
  }, [liveMeta?.qrOrigin, selectedTable, activeSeat, activeVersion]);

  const relativeMenuHref = React.useMemo(() => {
    const qs = new URLSearchParams();
    if (selectedTable) qs.set("table", selectedTable);
    if (activeSeat) qs.set("seat", activeSeat);
    if (activeVersion) qs.set("v", activeVersion);
    const query = qs.toString();
    return query ? `/menu?${query}` : "/menu";
  }, [selectedTable, activeSeat, activeVersion]);

  React.useEffect(() => {
    if (!open) return;
    let active = true;
    QRCode.toDataURL(menuUrl, {
      width: 520,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#000000",
        light: "#FFFFFF",
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch((error) => {
        console.error("Failed to generate menu QR code.", error);
        if (active) toast.error("Could not generate QR code.");
      });
    return () => {
      active = false;
    };
  }, [open, menuUrl]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const relativeMenuHref = React.useMemo(() => {
    const qs = new URLSearchParams();
    if (selectedTable) qs.set("table", selectedTable);
    if (activeSeat) qs.set("seat", activeSeat);
    if (activeVersion) qs.set("v", activeVersion);
    const query = qs.toString();
    return query ? `/menu?${query}` : "/menu";
  }, [selectedTable, activeSeat, activeVersion]);

  if (!open) return null;

  const buildPrintableCardDataUrl = async (): Promise<string> => {
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 940;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable.");

    // Pure white card background with subtle emerald border
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = "#C9687A";
    ctx.lineWidth = 10;
    ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

    // Top emerald header band
    ctx.fillStyle = "#C9687A";
    ctx.fillRect(24, 24, canvas.width - 48, 138);

    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "center";
    ctx.font = "bold 40px Georgia, serif";
    ctx.fillText(clubName.toUpperCase(), canvas.width / 2, 86);
    ctx.font = "600 21px ui-sans-serif, system-ui, sans-serif";
    ctx.fillStyle = "#F6D8DD";
    ctx.fillText("COMPLIMENTARY FOOD & DRINKS", canvas.width / 2, 128);

    // QR image — prefer exact DB-stored PNG for general menu so it always matches PUBLIC_QR_BASE_URL
    const qrSrc =
      (!selectedTable && activeVersion ? `/api/public/menu-qr/${activeVersion}` : qrDataUrl) ??
      (await QRCode.toDataURL(menuUrl, {
        width: 520,
        margin: 2,
        color: { dark: "#000000", light: "#FFFFFF" },
      }));

    await new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 110, 210, 500, 500);
        resolve();
      };
      img.onerror = () => reject(new Error("Could not render QR image."));
      img.src = qrSrc;
    });

    // Subtle divider
    ctx.strokeStyle = "#E5E7EB";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(96, 742);
    ctx.lineTo(canvas.width - 96, 742);
    ctx.stroke();

    // Footer text
    ctx.fillStyle = "#111827";
    ctx.font = "bold 30px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText("Scan to View Menu & Order", canvas.width / 2, 796);

    ctx.fillStyle = "#A84D5F";
    ctx.font = "600 22px ui-monospace, SFMono-Regular, monospace";
    const badgeText = selectedTable
      ? activeSeat
        ? `${selectedTable} · ${activeSeat}`
        : selectedTable
      : "All Tables & Lounge";
    ctx.fillText(badgeText, canvas.width / 2, 842);

    ctx.fillStyle = "#6B7280";
    ctx.font = "500 18px ui-sans-serif, system-ui, sans-serif";
    const metaParts = ["Free food & drinks delivered fresh to your seat"];
    if (activeVersion) {
      metaParts.push(
        `v.${activeVersion}${typeof activeItemCount === "number" ? ` · ${activeItemCount} items` : ""}`
      );
    }
    ctx.fillText(metaParts[0], canvas.width / 2, 876);
    if (metaParts[1]) {
      ctx.fillStyle = "#A84D5F";
      ctx.font = "600 14px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText(metaParts[1], canvas.width / 2, 902);
    }

    return canvas.toDataURL("image/png");
  };

  const handleDownload = async () => {
    try {
      const cardUrl = await buildPrintableCardDataUrl();
      const link = document.createElement("a");
      const slug = selectedTable
        ? selectedTable.toLowerCase().replace(/[^a-z0-9]+/g, "-")
        : "menu";
      link.download = `gt-galaxy-food-qr-${slug}.png`;
      link.href = cardUrl;
      link.click();
      toast.success("Menu QR code card downloaded.");
    } catch (error) {
      console.error("Failed to download QR card.", error);
      toast.error("Could not download QR card.");
    }
  };

  const handlePrint = async () => {
    try {
      const cardUrl = await buildPrintableCardDataUrl();
      const win = window.open("", "_blank", "width=600,height=780");
      if (!win) {
        toast.error("Allow pop-ups to print the QR stand.");
        return;
      }
      const safeTitle = clubName.replace(/[&<>"']/g, (ch) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch] ?? ch)
      );
      win.document.write(
        `<!doctype html><html><head><title>${safeTitle} Food Menu QR</title><style>body{margin:0;display:flex;justify-content:center;align-items:center;min-height:100vh;background:#fff}img{max-width:420px;width:90%;height:auto}</style></head><body><img src="${cardUrl}" onload="window.print()" /></body></html>`
      );
      win.document.close();
    } catch {
      toast.error("Could not open print preview.");
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(menuUrl);
      setCopied(true);
      toast.success("Menu QR link copied.");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Could not copy link.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-[#111827]/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-[0_24px_56px_-16px_rgba(15,23,42,0.28)]">
        <div className="flex shrink-0 items-center justify-between border-b border-[#E5E7EB] bg-[#C9687A] px-5 py-3.5 text-white">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/15">
              <QrCode className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold leading-tight">{title}</h2>
              <p className="text-[11px] text-white/85">
                {activeVersion ? `Live DB QR · v.${activeVersion}` : "Scan to browse & order free food & drinks"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR dialog"
            className="rounded-lg p-1.5 text-white/80 transition hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4 sm:p-5">
          {/* Table selector for Staff OR quick toggle for booked Member */}
          {allowTablePicker && tableOptions.length > 0 ? (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#111827]">
                Tag QR Code to Table (optional)
              </label>
              <select
                value={selectedTable}
                onChange={(e) => setSelectedTable(e.target.value)}
                className="h-9.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-sm text-[#111827] outline-none focus:border-[#C9687A] focus:bg-white focus:ring-2 focus:ring-[#C9687A]/15"
              >
                <option value="">General Menu (All Tables &amp; Lounge)</option>
                {tableOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          ) : defaultTableLabel ? (
            <div className="flex items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedTable(defaultTableLabel);
                  setIncludeSeat(Boolean(defaultSeatLabel));
                }}
                className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  selectedTable === defaultTableLabel
                    ? "bg-[#C9687A] text-white shadow-2xs"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                My Seat ({defaultTableLabel})
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedTable("");
                  setIncludeSeat(false);
                }}
                className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  !selectedTable
                    ? "bg-[#C9687A] text-white shadow-2xs"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                General Menu
              </button>
            </div>
          ) : null}

          {/* QR Display Card */}
          <div className="flex flex-col items-center rounded-2xl border border-[#F6D8DD] bg-[#F8FAFC] p-4 text-center">
            <div className="flex h-48 w-48 items-center justify-center rounded-2xl border border-[#E5E7EB] bg-white p-2.5 shadow-sm sm:h-52 sm:w-52">
              {(!selectedTable && activeVersion && !liveMeta?.qrOrigin) || qrDataUrl || (activeVersion && !selectedTable) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={
                    !selectedTable && activeVersion
                      ? `/api/public/menu-qr/${activeVersion}`
                      : qrDataUrl || `/api/public/menu-qr/${activeVersion}`
                  }
                  alt={`${clubName} food menu QR code`}
                  className="h-full w-full object-contain"
                />
              ) : (
                <div className="h-40 w-40 animate-pulse rounded-xl bg-[#FDF2F4]" />
              )}
            </div>

            <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-3 py-1 text-[11px] font-semibold text-[#A84D5F]">
              <Utensils className="h-3 w-3" />
              <span>
                {selectedTable
                  ? activeSeat
                    ? `${selectedTable} · ${activeSeat}`
                    : selectedTable
                  : "All Tables & Lounge"}
              </span>
            </div>

            {activeVersion && (
              <p
                className={`mt-2 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                  justUpdated
                    ? "border-[#C9687A] bg-[#C9687A] text-white"
                    : "border-[#E5E7EB] bg-white text-[#4B5563]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    justUpdated ? "bg-white animate-ping" : "bg-[#C9687A]"
                  }`}
                />
                <span>
                  {justUpdated ? "QR Regenerated · " : "Auto-Synced · "}v.
                  {activeVersion}
                  {typeof activeItemCount === "number"
                    ? ` · ${activeItemCount} items`
                    : ""}
                </span>
              </p>
            )}

            {activeUpdatedAt && (
              <p className="mt-1 text-[10px] text-[#6B7280]">
                Menu updated{" "}
                {new Date(activeUpdatedAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            )}

            {allowTablePicker && (
              <p className="mt-2 max-w-[260px] break-all font-mono text-[10px] text-[#6B7280]">
                {menuUrl}
              </p>
            )}
          </div>
        </div>

        {/* Sticky Always-Visible Footer Actions */}
        <div className="shrink-0 border-t border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 sm:px-5">
          {allowTablePicker ? (
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Download className="h-3.5 w-3.5" />}
                onClick={() => void handleDownload()}
              >
                Download PNG
              </Button>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Printer className="h-3.5 w-3.5" />}
                onClick={() => void handlePrint()}
              >
                Print QR
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={
                  copied ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )
                }
                onClick={() => void handleCopy()}
              >
                {copied ? "Copied!" : "Copy Link"}
              </Button>
              <Link
                href={relativeMenuHref}
                onClick={onClose}
                className="inline-flex h-8.5 items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-[#111827] transition hover:border-[#C9687A] hover:bg-[#FDF2F4] hover:text-[#A84D5F]"
              >
                <ExternalLink className="h-3.5 w-3.5 text-[#C9687A]" />
                <span>Open Menu</span>
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Download className="h-3.5 w-3.5" />}
                onClick={() => void handleDownload()}
              >
                Save
              </Button>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Printer className="h-3.5 w-3.5" />}
                onClick={() => void handlePrint()}
              >
                Print
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={
                  copied ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )
                }
                onClick={() => void handleCopy()}
              >
                {copied ? "Copied!" : "Copy"}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

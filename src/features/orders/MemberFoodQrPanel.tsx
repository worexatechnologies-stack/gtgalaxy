"use client";

import * as React from "react";
import QRCode from "qrcode";
import {
  Check,
  Copy,
  Download,
  Printer,
  QrCode,
  ScanLine,
  Utensils,
} from "lucide-react";
import { toast } from "sonner";
import { Button, Card, CardContent } from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useBrandingStore } from "@/store";
import { buildMenuQrUrl } from "./menuQr";

interface MemberFoodQrPanelProps {
  bookedTableLabel?: string;
  bookedSeatsLabel?: string;
  onOpenScanner: () => void;
}

export function MemberFoodQrPanel({
  bookedTableLabel = "",
  bookedSeatsLabel = "",
  onOpenScanner,
}: MemberFoodQrPanelProps) {
  const clubName = useBrandingStore((state) => state.clubName) || "GT Galaxy";
  const [selectedTable, setSelectedTable] = React.useState(bookedTableLabel);
  const [includeSeat, setIncludeSeat] = React.useState(
    Boolean(bookedTableLabel && bookedSeatsLabel)
  );
  const [qrDataUrl, setQrDataUrl] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [menuMeta, setMenuMeta] = React.useState<{
    menuVersion: string;
    menuUpdatedAt: string | null;
    itemCount: number;
  } | null>(null);
  const [justUpdated, setJustUpdated] = React.useState(false);
  const prevVersionRef = React.useRef<string>("");

  const loadMenuVersion = React.useCallback(async (silent = false) => {
    try {
      const res = await fetch("/api/public/menu", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        menu?: unknown[];
        menuVersion?: string;
        menuUpdatedAt?: string | null;
        itemCount?: number;
      };
      if (!data.menuVersion) return;
      setMenuMeta({
        menuVersion: data.menuVersion,
        menuUpdatedAt: data.menuUpdatedAt ?? null,
        itemCount:
          typeof data.itemCount === "number"
            ? data.itemCount
            : data.menu?.length ?? 0,
      });
      if (!silent && prevVersionRef.current && prevVersionRef.current !== data.menuVersion) {
        setJustUpdated(true);
        toast.info("Menu updated — QR code regenerated automatically.");
        window.setTimeout(() => setJustUpdated(false), 2600);
      }
      prevVersionRef.current = data.menuVersion;
    } catch {
      // Keep last known QR cleanly
    }
  }, []);

  React.useEffect(() => {
    void loadMenuVersion(true);
  }, [loadMenuVersion]);

  useRealtimeRefresh(
    ["menu.updated"],
    React.useCallback(() => {
      void loadMenuVersion(false);
    }, [loadMenuVersion])
  );

  React.useEffect(() => {
    setSelectedTable(bookedTableLabel);
    setIncludeSeat(Boolean(bookedTableLabel && bookedSeatsLabel));
  }, [bookedTableLabel, bookedSeatsLabel]);

  const activeSeat =
    includeSeat && selectedTable && selectedTable === bookedTableLabel
      ? bookedSeatsLabel
      : "";

  const menuUrl = React.useMemo(() => {
    if (typeof window === "undefined") return "/menu";
    return buildMenuQrUrl(
      window.location.origin,
      selectedTable,
      activeSeat,
      menuMeta?.menuVersion
    );
  }, [selectedTable, activeSeat, menuMeta?.menuVersion]);

  React.useEffect(() => {
    let active = true;
    QRCode.toDataURL(menuUrl, {
      width: 560,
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
        console.error("Failed to generate inline menu QR code.", error);
        if (active) toast.error("Could not generate QR code.");
      });
    return () => {
      active = false;
    };
  }, [menuUrl]);

  const buildPrintableCardDataUrl = async (): Promise<string> => {
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 940;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable.");

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = "#C9687A";
    ctx.lineWidth = 10;
    ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

    ctx.fillStyle = "#C9687A";
    ctx.fillRect(24, 24, canvas.width - 48, 138);

    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "center";
    ctx.font = "bold 40px Georgia, serif";
    ctx.fillText(clubName.toUpperCase(), canvas.width / 2, 86);
    ctx.font = "600 21px ui-sans-serif, system-ui, sans-serif";
    ctx.fillStyle = "#F6D8DD";
    ctx.fillText("COMPLIMENTARY FOOD & DRINKS", canvas.width / 2, 128);

    const qrSrc =
      qrDataUrl ??
      (await QRCode.toDataURL(menuUrl, {
        width: 560,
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

    ctx.strokeStyle = "#E5E7EB";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(96, 742);
    ctx.lineTo(canvas.width - 96, 742);
    ctx.stroke();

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
    ctx.fillText(
      "Free food & drinks delivered fresh to your seat",
      canvas.width / 2,
      876
    );
    if (menuMeta?.menuVersion) {
      ctx.fillStyle = "#A84D5F";
      ctx.font = "600 14px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText(
        `v.${menuMeta.menuVersion} · ${menuMeta.itemCount} items`,
        canvas.width / 2,
        902
      );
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
      toast.success("Menu QR code downloaded.");
    } catch {
      toast.error("Could not download QR card.");
    }
  };

  const handlePrint = async () => {
    try {
      const cardUrl = await buildPrintableCardDataUrl();
      const win = window.open("", "_blank", "width=600,height=780");
      if (!win) {
        toast.error("Allow pop-ups to print the QR code.");
        return;
      }
      const safeTitle = clubName.replace(
        /[&<>"']/g,
        (ch) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          })[ch] ?? ch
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
    <section
      aria-label="Food Menu QR code and scanner"
      className="mx-auto w-full max-w-3xl"
    >
      <Card className="overflow-hidden border-[#E5E7EB] bg-white shadow-[0_10px_28px_-12px_rgba(15,23,42,0.14)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#C9687A] px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/15">
              <QrCode className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-serif text-lg font-semibold leading-tight">
                Food &amp; Drinks Menu QR
              </h2>
              <p className="text-xs text-white/80">
                Scan the QR code to view menu items &amp; order free
              </p>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            className="border-white/30 bg-white text-[#A84D5F] hover:bg-[#FDF2F4]"
            leftIcon={<ScanLine className="h-3.5 w-3.5" />}
            onClick={onOpenScanner}
          >
            Scan QR
          </Button>
        </div>

        <CardContent className="p-5 sm:p-7">
          <div className="grid items-center gap-6 md:grid-cols-[auto_1fr]">
            {/* Inline Scannable QR Code */}
            <div className="flex flex-col items-center gap-3">
              <div className="flex h-60 w-60 items-center justify-center rounded-2xl border-2 border-[#F6D8DD] bg-white p-3 shadow-sm">
                {qrDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={qrDataUrl}
                    alt={`${clubName} food menu QR code`}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="h-48 w-48 animate-pulse rounded-xl bg-[#FDF2F4]" />
                )}
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-3 py-1 text-[11px] font-semibold text-[#A84D5F]">
                <Utensils className="h-3 w-3" />
                {selectedTable
                  ? activeSeat
                    ? `${selectedTable} · ${activeSeat}`
                    : selectedTable
                  : "All Tables & Lounge"}
              </span>

              {menuMeta?.menuVersion && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                    justUpdated
                      ? "border-[#C9687A] bg-[#C9687A] text-white"
                      : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563]"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      justUpdated ? "bg-white animate-ping" : "bg-[#C9687A]"
                    }`}
                  />
                  {justUpdated ? "Updated · " : "Live · "}v.
                  {menuMeta.menuVersion} · {menuMeta.itemCount} items
                </span>
              )}
            </div>

            {/* Instructions + Scanner & QR Actions */}
            <div className="space-y-4">
              <div>
                <p className="text-sm font-semibold text-[#111827]">
                  Scan to open the menu &amp; place your order
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#4B5563]">
                  The full food &amp; drinks list opens inside the QR menu page.
                  Every order goes live to the Kitchen &amp; Super Admin
                  dashboards automatically.
                </p>
              </div>

              {bookedTableLabel && (
                <div className="inline-flex w-full items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-1 sm:w-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTable(bookedTableLabel);
                      setIncludeSeat(Boolean(bookedSeatsLabel));
                    }}
                    className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer sm:flex-initial ${
                      selectedTable === bookedTableLabel
                        ? "bg-[#C9687A] text-white shadow-2xs"
                        : "text-[#4B5563] hover:text-[#111827]"
                    }`}
                  >
                    My Seat ({bookedTableLabel})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTable("");
                      setIncludeSeat(false);
                    }}
                    className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer sm:flex-initial ${
                      !selectedTable
                        ? "bg-[#C9687A] text-white shadow-2xs"
                        : "text-[#4B5563] hover:text-[#111827]"
                    }`}
                  >
                    General Menu
                  </button>
                </div>
              )}

              <Button
                variant="primary"
                size="lg"
                className="w-full"
                leftIcon={<ScanLine className="h-4 w-4" />}
                onClick={onOpenScanner}
              >
                Open QR Scanner
              </Button>

              <div className="grid grid-cols-3 gap-2">
                <Button
                  variant="outline"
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
                  variant="outline"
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
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

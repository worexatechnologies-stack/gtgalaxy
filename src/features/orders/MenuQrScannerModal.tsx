"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import jsQR from "jsqr";
import {
  Camera,
  CameraOff,
  ImageUp,
  ScanLine,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import {
  extractVersionFromMenuPath,
  parseScannedMenuQr,
  saveScannedMenuVersion,
} from "./menuQr";

interface MenuQrScannerModalProps {
  open: boolean;
  onClose: () => void;
}

type BarcodeDetectorLike = {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
};

export function MenuQrScannerModal({ open, onClose }: MenuQrScannerModalProps) {
  const router = useRouter();
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const handledRef = React.useRef(false);

  const [cameraStatus, setCameraStatus] = React.useState<
    "starting" | "active" | "error"
  >("starting");
  const [errorMessage, setErrorMessage] = React.useState<string>("");
  const [decodingImage, setDecodingImage] = React.useState(false);
  const [retryKey, setRetryKey] = React.useState(0);
  const [manualInput, setManualInput] = React.useState("");

  const stopCamera = React.useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleDecodedValue = React.useCallback(
    (rawValue: string) => {
      if (handledRef.current) return;
      const target = parseScannedMenuQr(rawValue, window.location.origin);
      if (!target) {
        toast.error("This QR code is not a GT Galaxy Food Menu QR.");
        return;
      }
      handledRef.current = true;
      stopCamera();
      const scannedVersion = extractVersionFromMenuPath(target);
      if (scannedVersion) {
        saveScannedMenuVersion(scannedVersion);
      }
      try {
        navigator.vibrate?.(60);
      } catch {
        // Vibration API optional
      }
      toast.success("Menu QR scanned! Opening live kitchen menu...");
      onClose();
      router.push(target);
    },
    [onClose, router, stopCamera]
  );

  React.useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }

    handledRef.current = false;
    setCameraStatus("starting");
    setErrorMessage("");

    if (!window.isSecureContext) {
      setCameraStatus("error");
      setErrorMessage(
        "Mobile cameras require HTTPS (https://). On plain HTTP links, browsers block live camera scanning. Open this site over HTTPS — or tap Upload QR Image below."
      );
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus("error");
      setErrorMessage(
        "Camera scanning is not supported on this browser. Upload a QR screenshot below to scan the menu."
      );
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let lastScanMs = 0;

    const DetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;
    const detector = DetectorCtor
      ? new DetectorCtor({ formats: ["qr_code"] })
      : null;

    const scanLoop = async (timestamp: number) => {
      if (cancelled || handledRef.current) return;
      rafId = requestAnimationFrame((ts) => {
        void scanLoop(ts);
      });

      if (timestamp - lastScanMs < 140) return;
      lastScanMs = timestamp;

      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth) return;

      if (detector) {
        try {
          const hits = await detector.detect(video);
          const raw = hits[0]?.rawValue;
          if (raw) {
            handleDecodedValue(raw);
            return;
          }
        } catch {
          // Fall through to jsQR below
        }
      }

      const canvas = canvasRef.current;
      if (!canvas) return;
      const scale = Math.min(1, 640 / video.videoWidth);
      const w = Math.max(1, Math.floor(video.videoWidth * scale));
      const h = Math.max(1, Math.floor(video.videoHeight * scale));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);
      const decoded = jsQR(imgData.data, w, h, {
        inversionAttempts: "attemptBoth",
      });
      if (decoded?.data) {
        handleDecodedValue(decoded.data);
      }
    };

    void navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      })
      .then(async (stream) => {
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.setAttribute("playsinline", "true");
          video.setAttribute("muted", "true");
          video.muted = true;
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }
        if (!cancelled) {
          setCameraStatus("active");
          rafId = requestAnimationFrame((ts) => {
            void scanLoop(ts);
          });
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const name = error instanceof Error ? error.name : "";
        setCameraStatus("error");
        setErrorMessage(
          name === "NotAllowedError" || name === "PermissionDeniedError"
            ? "Camera access was blocked. Allow camera permission and try again, or upload a QR image below."
            : "No camera detected on this device. Upload a QR screenshot below to scan the menu."
        );
      });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      stopCamera();
    };
  }, [open, retryKey, handleDecodedValue, stopCamera]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const handleUploadImage = async (file: File | null) => {
    if (!file) return;
    setDecodingImage(true);
    try {
      let source: CanvasImageSource;
      let srcWidth = 0;
      let srcHeight = 0;
      let objectUrl: string | null = null;
      if (typeof createImageBitmap === "function") {
        try {
          const bitmap = await createImageBitmap(file);
          source = bitmap;
          srcWidth = bitmap.width;
          srcHeight = bitmap.height;
        } catch {
          objectUrl = URL.createObjectURL(file);
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error("Could not load image."));
            el.src = objectUrl!;
          });
          source = img;
          srcWidth = img.naturalWidth || img.width;
          srcHeight = img.naturalHeight || img.height;
        }
      } else {
        objectUrl = URL.createObjectURL(file);
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error("Could not load image."));
          el.src = objectUrl!;
        });
        source = img;
        srcWidth = img.naturalWidth || img.width;
        srcHeight = img.naturalHeight || img.height;
      }

      try {
        const canvas = document.createElement("canvas");
        const maxDim = 960;
        const scale = Math.min(1, maxDim / Math.max(srcWidth, srcHeight, 1));
        canvas.width = Math.max(1, Math.floor(srcWidth * scale));
        canvas.height = Math.max(1, Math.floor(srcHeight * scale));
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) throw new Error("Canvas unavailable.");
        ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imgData.data, canvas.width, canvas.height, {
          inversionAttempts: "attemptBoth",
        });
        if (!decoded?.data) {
          toast.error("No readable QR code found in that image.");
          return;
        }
        handleDecodedValue(decoded.data);
      } finally {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        if ("close" in source && typeof source.close === "function") {
          source.close();
        }
      }
    } catch {
      toast.error("Could not read that image. Try another PNG or JPG.");
    } finally {
      setDecodingImage(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Scan Food Menu QR"
    >
      <div
        className="fixed inset-0 bg-[#111827]/60 backdrop-blur-[2px]"
        onClick={() => {
          stopCamera();
          onClose();
        }}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-[0_24px_56px_-16px_rgba(15,23,42,0.34)]">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#C9687A] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/15">
              <ScanLine className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold leading-tight">
                Scan Menu QR Code
              </h2>
              <p className="text-[11px] text-white/80">
                Point your camera at a GT Galaxy food menu QR
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close scanner"
            className="rounded-lg p-1.5 text-white/80 transition hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Camera Viewfinder */}
          <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-[#F6D8DD] bg-[#111827]">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`h-full w-full object-cover ${
                cameraStatus === "active" ? "opacity-100" : "opacity-0"
              }`}
            />
            <canvas ref={canvasRef} className="hidden" />

            {cameraStatus === "active" && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="relative h-56 w-56 rounded-2xl">
                  <span className="absolute left-0 top-0 h-8 w-8 rounded-tl-xl border-l-4 border-t-4 border-emerald-400" />
                  <span className="absolute right-0 top-0 h-8 w-8 rounded-tr-xl border-r-4 border-t-4 border-emerald-400" />
                  <span className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-xl border-b-4 border-l-4 border-emerald-400" />
                  <span className="absolute bottom-0 right-0 h-8 w-8 rounded-br-xl border-b-4 border-r-4 border-emerald-400" />
                  <span className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 animate-pulse bg-emerald-400/90 shadow-[0_0_12px_rgba(52,211,153,0.9)]" />
                </div>
                <span className="absolute bottom-3 rounded-full bg-[#111827]/75 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-xs">
                  Scanning for GT Galaxy Menu QR…
                </span>
              </div>
            )}

            {cameraStatus === "starting" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-[#F8FAFC] text-[#111827]">
                <Camera className="h-8 w-8 animate-pulse text-[#C9687A]" />
                <p className="text-xs font-semibold">Starting camera…</p>
              </div>
            )}

            {cameraStatus === "error" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#F8FAFC] px-6 text-center text-[#111827]">
                <span className="grid h-12 w-12 place-items-center rounded-2xl border border-[#E5E7EB] bg-white text-[#4B5563]">
                  <CameraOff className="h-6 w-6" />
                </span>
                <p className="text-xs font-medium leading-relaxed text-[#4B5563]">
                  {errorMessage}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setRetryKey((prev) => prev + 1)}
                >
                  Try Camera Again
                </Button>
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              e.target.value = "";
              void handleUploadImage(file);
            }}
          />

          {/* Actions */}
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            isLoading={decodingImage}
            leftIcon={<ImageUp className="h-3.5 w-3.5" />}
            onClick={() => fileInputRef.current?.click()}
          >
            Upload QR Image
          </Button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const raw = manualInput.trim();
              if (!raw) return;
              const maybeUrl = /^[a-zA-Z0-9_-]{6,32}$/.test(raw)
                ? `${window.location.origin}/menu?v=${raw}`
                : raw;
              handleDecodedValue(maybeUrl);
            }}
            className="flex gap-2 border-t border-[#E5E7EB] pt-3"
          >
            <input
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="Or paste QR link / version code..."
              className="h-9 min-w-0 flex-1 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 font-mono text-xs outline-none focus:border-[#C9687A] focus:bg-white"
            />
            <Button type="submit" variant="primary" size="sm">
              Open
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}

"use client";

import * as React from "react";
import {
  Camera,
  Check,
  ImagePlus,
  RefreshCw,
  Upload,
  VideoOff,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button, ViewProfilePhotoButton } from "@/components/ui";

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export async function compressProfileImage(file: File): Promise<File> {
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 1024 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      image.close();
      return file;
    }
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.86)
    );
    if (!blob) return file;
    const baseName = file.name.replace(/\.[^.]+$/, "") || "profile-photo";
    return new File([blob], `${baseName}.webp`, {
      type: "image/webp",
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}

interface ProfilePhotoCaptureProps {
  selectedFile?: File;
  existingPhotoUrl?: string | null;
  onSelect: (file: File | undefined) => void;
  title?: string;
  compact?: boolean;
}

export function ProfilePhotoCapture({
  selectedFile,
  existingPhotoUrl,
  onSelect,
  title = "Profile photo (for door check-in)",
  compact = false,
}: ProfilePhotoCaptureProps) {
  const fileInputId = React.useId();
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);

  const [cameraOpen, setCameraOpen] = React.useState(false);
  const [cameraError, setCameraError] = React.useState("");
  const [startingCamera, setStartingCamera] = React.useState(false);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!selectedFile) return;
    let active = true;
    const reader = new FileReader();
    reader.onload = () => {
      if (active && typeof reader.result === "string") {
        setPreviewUrl(reader.result);
      }
    };
    reader.readAsDataURL(selectedFile);
    return () => {
      active = false;
    };
  }, [selectedFile]);

  const stopCamera = React.useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  }, []);

  React.useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const startCamera = async () => {
    setCameraError("");
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      const msg =
        "Camera access is not supported in this browser or requires HTTPS. Upload a photo instead.";
      setCameraError(msg);
      toast.error(msg);
      return;
    }

    setStartingCamera(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 720 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
      });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      let message =
        "Could not access your camera. Please upload a photo from your device.";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        message =
          "Camera permission was denied. Allow camera access in your browser or upload a photo.";
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        message =
          "No camera was detected on this device. Upload a photo instead.";
      } else if (name === "NotReadableError") {
        message =
          "Your camera is already in use by another app. Close it or upload a photo.";
      }
      setCameraError(message);
      toast.error(message);
    } finally {
      setStartingCamera(false);
    }
  };

  const captureSnapshot = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      toast.error("Camera is still warming up. Try again in a moment.");
      return;
    }
    const canvas = document.createElement("canvas");
    const size = Math.min(video.videoWidth, video.videoHeight, 960);
    const sx = Math.max(0, Math.floor((video.videoWidth - size) / 2));
    const sy = Math.max(0, Math.floor((video.videoHeight - size) / 2));
    canvas.width = 640;
    canvas.height = 640;
    const context = canvas.getContext("2d");
    if (!context) {
      toast.error("Could not capture camera image.");
      return;
    }
    context.drawImage(video, sx, sy, size, size, 0, 0, 640, 640);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.88)
    );
    if (!blob) {
      toast.error("Could not encode captured photo.");
      return;
    }
    const file = new File([blob], `camera-profile-${Date.now()}.webp`, {
      type: "image/webp",
      lastModified: Date.now(),
    });
    onSelect(file);
    stopCamera();
    toast.success("Profile photo captured.");
  };

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      const msg = "Please choose a JPG, PNG, or WebP image.";
      setCameraError(msg);
      toast.error(msg);
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      const msg = "Photo must be smaller than 5 MB.";
      setCameraError(msg);
      toast.error(msg);
      return;
    }

    setCameraError("");
    stopCamera();
    const optimized = await compressProfileImage(file);
    onSelect(optimized);
    toast.success("Profile photo ready.");
  };

  const displaySrc = (selectedFile ? previewUrl : null) || existingPhotoUrl || null;

  return (
    <div className="space-y-3 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-[#49363A]">{title}</p>
          <p className="mt-0.5 text-[11px] text-[#806C6D]">
            Upload JPG/PNG/WebP (max 5 MB) or take a live camera photo for
            reception verification.
          </p>
        </div>
        {selectedFile && (
          <button
            type="button"
            onClick={() => onSelect(undefined)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#A94452] hover:bg-[#FDF2F3] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>

      {cameraError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-[#E8C6BE] bg-[#FDF2F3] px-3 py-2 text-xs text-[#92505B]"
        >
          <VideoOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{cameraError}</span>
        </div>
      )}

      {cameraOpen ? (
        <div className="space-y-3">
          <div className="relative mx-auto aspect-square w-full max-w-[260px] overflow-hidden rounded-2xl border-2 border-[#B76E79] bg-[#49363A]">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full scale-x-[-1] object-cover"
            />
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<Check className="h-4 w-4" />}
              onClick={() => void captureSnapshot()}
            >
              Capture Photo
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<X className="h-4 w-4" />}
              onClick={stopCamera}
            >
              Cancel Camera
            </Button>
          </div>
        </div>
      ) : (
        <div
          className={`flex flex-col gap-4 ${
            compact ? "sm:flex-row sm:items-center" : "sm:flex-row sm:items-center"
          }`}
        >
          {displaySrc ? (
            <ViewProfilePhotoButton
              src={displaySrc}
              name="Member profile preview"
              size="xl"
              rounded="xl"
              className="h-20 w-20 rounded-2xl"
            />
          ) : (
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#E8D5CF] bg-[#FFFCF8] shadow-2xs">
              <ImagePlus className="h-7 w-7 text-[#A18B8C]" />
            </div>
          )}

          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <label
              htmlFor={fileInputId}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#D9A0A8] bg-[#FFFCF8] px-3.5 text-xs font-semibold text-[#92505B] shadow-2xs transition hover:bg-[#F5EBDD]"
            >
              <Upload className="h-3.5 w-3.5 text-[#B76E79]" />
              <span>{displaySrc ? "Upload Different Photo" : "Upload Photo"}</span>
              <input
                id={fileInputId}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={handleFileChange}
              />
            </label>

            <Button
              type="button"
              variant="primary"
              size="sm"
              isLoading={startingCamera}
              leftIcon={
                displaySrc ? (
                  <RefreshCw className="h-3.5 w-3.5" />
                ) : (
                  <Camera className="h-3.5 w-3.5" />
                )
              }
              onClick={() => void startCamera()}
            >
              {displaySrc ? "Retake via Camera" : "Use Live Camera"}
            </Button>

            {selectedFile && (
              <span className="text-[11px] font-medium text-[#92505B]">
                Ready ({Math.max(1, Math.round(selectedFile.size / 1024))} KB)
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

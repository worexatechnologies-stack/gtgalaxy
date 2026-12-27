"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { Eye, ImageOff, X } from "lucide-react";
import { PlayerAvatar } from "./PlayerAvatar";
import type { PlayerAvatarProps } from "./PlayerAvatar";
import { cn } from "@/utils";

export type ViewProfilePhotoButtonProps = Pick<
  PlayerAvatarProps,
  "src" | "name" | "size" | "rounded" | "className"
>;

export function ViewProfilePhotoButton({
  src,
  name,
  size = "md",
  rounded = "xl",
  className,
}: ViewProfilePhotoButtonProps) {
  const [open, setOpen] = React.useState(false);
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const closeButtonRef = React.useRef<HTMLButtonElement>(null);
  const cleanSrc = src?.trim() || null;
  const hasPhoto = Boolean(cleanSrc) && failedSrc !== cleanSrc;

  React.useEffect(() => {
    if (!open) return;

    const trigger = triggerRef.current;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", closeOnEscape);
    closeButtonRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
      if (trigger?.isConnected) trigger.focus();
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        title="View profile photo"
        aria-label={`View ${name}'s profile photo`}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
        onKeyDown={(event) => event.stopPropagation()}
        className="group/profile relative inline-flex shrink-0 cursor-zoom-in rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9C68B] focus-visible:ring-offset-2"
      >
        <PlayerAvatar
          src={cleanSrc}
          name={name}
          size={size}
          rounded={rounded}
          className={cn("transition duration-150 group-hover/profile:ring-2 group-hover/profile:ring-[#D9C68B]", className)}
        />
        <span className="absolute -bottom-0.5 -right-0.5 grid h-4 w-4 place-items-center rounded-full border-2 border-white bg-[#254E3C] text-white shadow-sm" aria-hidden="true">
          <Eye className="h-2 w-2" />
        </span>
      </button>

      {open && typeof document !== "undefined" && createPortal((
        <div
          className="fixed inset-0 z-[140] flex items-center justify-center bg-[#15241f]/75 p-3 backdrop-blur-sm sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`${name} profile photo`}
          onKeyDown={(event) => {
            if (event.key === "Tab") {
              event.preventDefault();
              closeButtonRef.current?.focus();
            }
          }}
          onClick={() => setOpen(false)}
        >
          <section
            className="relative flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#D9C68B] bg-[#FFFCF8] shadow-[0_28px_90px_-25px_rgba(11,27,21,0.7)]"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="flex items-center justify-between gap-3 border-b border-[#E8D5CF] bg-[#FFF8F0] px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#A98342]">Member photo</p>
                <h2 className="truncate text-base font-bold text-[#254E3C]">{name}</h2>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                aria-label="Close profile photo"
                onClick={() => setOpen(false)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#E8D5CF] bg-white text-[#806C6D] transition hover:bg-[#F5EBDD] hover:text-[#49363A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B76E79]"
              >
                <X className="h-4 w-4" />
              </button>
            </header>
            <div className="relative flex min-h-64 flex-1 items-center justify-center bg-[#183B32] p-3 sm:min-h-[420px] sm:p-5">
              {hasPhoto && cleanSrc ? (
                <div className="relative h-[min(72vh,760px)] w-full">
                  <Image
                    src={cleanSrc}
                    alt={`${name} profile photo`}
                    fill
                    unoptimized
                    sizes="(max-width: 640px) 94vw, 880px"
                    onError={() => cleanSrc && setFailedSrc(cleanSrc)}
                    className="object-contain"
                  />
                </div>
              ) : (
                <div className="flex min-h-56 flex-col items-center justify-center gap-3 px-6 text-center text-white sm:min-h-[380px]">
                  <span className="grid h-16 w-16 place-items-center rounded-full border border-white/20 bg-white/10">
                    <ImageOff className="h-7 w-7" />
                  </span>
                  <div>
                    <p className="font-semibold">No profile photo uploaded</p>
                    <p className="mt-1 text-xs text-white/70">This member has no profile image to preview.</p>
                  </div>
                </div>
              )}
            </div>
            <footer className="border-t border-[#E8D5CF] bg-[#FFF8F0] px-4 py-2.5 text-center text-[11px] text-[#806C6D] sm:px-5">
              Profile photo · Use Escape or click outside to close
            </footer>
          </section>
        </div>
      ), document.body)}
    </>
  );
}

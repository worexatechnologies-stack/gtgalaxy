"use client";

import * as React from "react";
import Image from "next/image";
import { cn } from "@/utils";

export interface PlayerAvatarProps {
  src?: string | null;
  name: string;
  size?: "sm" | "md" | "lg" | "xl";
  rounded?: "lg" | "xl" | "full";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PlayerAvatarProps["size"]>, string> = {
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-xs",
  lg: "h-11 w-11 text-sm",
  xl: "h-14 w-14 text-base",
};

const ROUNDED_CLASSES: Record<
  NonNullable<PlayerAvatarProps["rounded"]>,
  string
> = {
  lg: "rounded-lg",
  xl: "rounded-xl",
  full: "rounded-full",
};

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "M";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function PlayerAvatar({
  src,
  name,
  size = "md",
  rounded = "xl",
  className,
}: PlayerAvatarProps) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const cleanSrc = src?.trim() || null;
  const showImage = Boolean(cleanSrc) && failedSrc !== cleanSrc;

  if (showImage && cleanSrc) {
    return (
      <Image
        src={cleanSrc}
        alt={name}
        width={56}
        height={56}
        unoptimized
        sizes="56px"
        onError={() => setFailedSrc(cleanSrc)}
        className={cn(
          "shrink-0 border border-[#E8D5CF] object-cover shadow-2xs",
          SIZE_CLASSES[size],
          ROUNDED_CLASSES[rounded],
          className
        )}
      />
    );
  }

  return (
    <span
      aria-label={name}
      className={cn(
        "flex shrink-0 items-center justify-center bg-[#B76E79] font-semibold text-white",
        SIZE_CLASSES[size],
        ROUNDED_CLASSES[rounded],
        className
      )}
    >
      {getInitials(name)}
    </span>
  );
}

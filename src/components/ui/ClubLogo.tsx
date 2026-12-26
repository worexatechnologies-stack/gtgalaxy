"use client";

import * as React from "react";
import { Spade } from "lucide-react";
import { useBrandingStore } from "@/store/useBrandingStore";
import { cn } from "@/utils";

const DEFAULT_CLUB_LOGO_SRC = "/images/gt-galaxy-logo.jpg";

export interface ClubLogoProps {
  className?: string;
  iconClassName?: string;
  alt?: string;
  fallback?: React.ReactNode;
}

export function ClubLogo({
  className,
  iconClassName = "h-4.5 w-4.5",
  alt,
  fallback,
}: ClubLogoProps) {
  const logoUrl = useBrandingStore((s) => s.logoUrl);
  const clubName = useBrandingStore((s) => s.clubName);
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);

  const preferredSrc = logoUrl ?? DEFAULT_CLUB_LOGO_SRC;
  const activeSrc =
    failedSrc === preferredSrc
      ? preferredSrc !== DEFAULT_CLUB_LOGO_SRC && failedSrc !== DEFAULT_CLUB_LOGO_SRC
        ? DEFAULT_CLUB_LOGO_SRC
        : null
      : preferredSrc;

  if (activeSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={activeSrc}
        alt={alt ?? clubName}
        onError={() => setFailedSrc(activeSrc)}
        className={cn("h-full w-full object-cover", className)}
      />
    );
  }

  return <>{fallback ?? <Spade className={iconClassName} />}</>;
}

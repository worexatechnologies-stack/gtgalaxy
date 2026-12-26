"use client";

import * as React from "react";
import { Coffee, Utensils } from "lucide-react";
import { cn } from "@/utils";

interface FoodThumbnailProps {
  src?: string | null;
  name: string;
  category: "FOOD" | "DRINK";
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<FoodThumbnailProps["size"]>, string> = {
  sm: "h-10 w-10 rounded-lg",
  md: "h-12 w-12 rounded-xl",
  lg: "h-16 w-16 rounded-xl",
};

const ICON_CLASSES: Record<NonNullable<FoodThumbnailProps["size"]>, string> = {
  sm: "h-4 w-4",
  md: "h-5 w-5",
  lg: "h-6 w-6",
};

export function FoodThumbnail({
  src,
  name,
  category,
  size = "md",
  className,
}: FoodThumbnailProps) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const cleanSrc = src?.trim() || null;
  const showImage = Boolean(cleanSrc) && failedSrc !== cleanSrc;

  if (showImage && cleanSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={cleanSrc}
        alt={name}
        onError={() => setFailedSrc(cleanSrc)}
        className={cn(
          "shrink-0 border border-[#E8D5CF] object-cover shadow-2xs",
          SIZE_CLASSES[size],
          className
        )}
      />
    );
  }

  return (
    <span
      aria-label={name}
      className={cn(
        "flex shrink-0 items-center justify-center border border-[#E8D5CF]",
        category === "FOOD"
          ? "bg-[#F5EBDD] text-[#92505B]"
          : "bg-[#FFF8F0] text-[#B76E79]",
        SIZE_CLASSES[size],
        className
      )}
    >
      {category === "FOOD" ? (
        <Utensils className={ICON_CLASSES[size]} />
      ) : (
        <Coffee className={ICON_CLASSES[size]} />
      )}
    </span>
  );
}

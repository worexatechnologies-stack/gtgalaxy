"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/utils";

export type ButtonVariant =
  | "primary"
  | "gold"
  | "secondary"
  | "outline"
  | "ghost"
  | "danger";

export type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-[#B76E79] text-white hover:bg-[#92505B] active:bg-[#7A3F49] border border-[#B76E79] shadow-[0_6px_18px_-6px_rgba(146,80,91,0.28)]",
  gold:
    "bg-[#B76E79] text-white hover:bg-[#92505B] active:bg-[#7A3F49] border border-[#B76E79] font-semibold shadow-[0_6px_18px_-6px_rgba(146,80,91,0.28)]",
  secondary:
    "bg-[#F5EBDD] text-[#92505B] hover:bg-[#E8C6BE]/55 active:bg-[#E8C6BE]/75 border border-[#E8C6BE]",
  outline:
    "bg-[#FFF8F0] text-[#92505B] hover:bg-[#F5EBDD] hover:text-[#49363A] border border-[#D9A0A8] shadow-2xs",
  ghost:
    "bg-transparent text-[#806C6D] hover:bg-[#F5EBDD] hover:text-[#49363A] border border-transparent",
  danger:
    "bg-[#A94452] text-white hover:bg-[#8E3542] active:bg-[#752935] border border-[#A94452] shadow-xs",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs rounded-lg gap-1.5",
  md: "h-9 px-4 text-sm rounded-lg gap-2",
  lg: "h-10.5 px-5 text-sm rounded-lg gap-2",
  icon: "h-9 w-9 p-0 rounded-lg justify-center",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "primary",
      size = "md",
      isLoading = false,
      disabled,
      leftIcon,
      rightIcon,
      children,
      type = "button",
      ...props
    },
    ref
  ) => {
    const isDisabled = disabled || isLoading;

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        className={cn(
      "inline-flex items-center justify-center font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B76E79]/45 focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFF8F0] disabled:pointer-events-none disabled:opacity-50 cursor-pointer select-none whitespace-nowrap",
          variantClasses[variant],
          sizeClasses[size],
          className
        )}
        {...props}
      >
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
        ) : (
          leftIcon && <span className="shrink-0">{leftIcon}</span>
        )}
        {children}
        {!isLoading && rightIcon && (
          <span className="shrink-0">{rightIcon}</span>
        )}
      </button>
    );
  }
);

Button.displayName = "Button";

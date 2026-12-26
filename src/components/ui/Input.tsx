"use client";

import * as React from "react";
import { cn } from "@/utils";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  rightElement?: React.ReactNode;
  containerClassName?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      containerClassName,
      label,
      helperText,
      error,
      leftIcon,
      rightElement,
      id,
      required,
      ...props
    },
    ref
  ) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;

    return (
      <div className={cn("flex flex-col gap-1.5", containerClassName)}>
        {label && (
          <label
            htmlFor={inputId}
            className="text-xs font-medium text-[#49363A] flex items-center gap-1"
          >
            <span>{label}</span>
            {required && <span className="text-[#A94452]">*</span>}
          </label>
        )}

        <div className="relative flex items-center">
          {leftIcon && (
            <span className="pointer-events-none absolute left-3 flex items-center text-[#A18B8C]">
              {leftIcon}
            </span>
          )}

          <input
            ref={ref}
            id={inputId}
            required={required}
            aria-invalid={Boolean(error)}
            className={cn(
              "h-9.5 w-full rounded-lg border bg-[#FFF8F0] px-3 text-sm text-[#49363A] placeholder:text-[#A18B8C] transition-colors duration-150 focus:bg-[#FFFFFF] focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-[#F5EBDD] disabled:text-[#806C6D]",
              error
                ? "border-[#A94452] focus:border-[#A94452] focus:ring-[#A94452]/15"
                : "border-[#E8D5CF] hover:border-[#D9A0A8] focus:border-[#B76E79] focus:ring-[#B76E79]/20",
              leftIcon && "pl-9",
              rightElement && "pr-9",
              className
            )}
            {...props}
          />

          {rightElement && (
            <span className="absolute right-2.5 flex items-center text-[#A18B8C]">
              {rightElement}
            </span>
          )}
        </div>

        {error ? (
          <p className="text-xs text-[#A94452]">{error}</p>
        ) : (
          helperText && <p className="text-xs text-[#806C6D]">{helperText}</p>
        )}
      </div>
    );
  }
);

Input.displayName = "Input";

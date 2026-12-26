"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/utils";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: SelectOption[];
  placeholder?: string;
  helperText?: string;
  error?: string;
  containerClassName?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      className,
      containerClassName,
      label,
      options,
      placeholder,
      helperText,
      error,
      id,
      required,
      ...props
    },
    ref
  ) => {
    const generatedId = React.useId();
    const selectId = id ?? generatedId;

    return (
      <div className={cn("flex flex-col gap-1.5", containerClassName)}>
        {label && (
          <label
            htmlFor={selectId}
            className="text-xs font-medium text-[#49363A] flex items-center gap-1"
          >
            <span>{label}</span>
            {required && <span className="text-[#A94452]">*</span>}
          </label>
        )}

        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            required={required}
            aria-invalid={Boolean(error)}
            className={cn(
              "h-9.5 w-full appearance-none rounded-lg border bg-[#FFF8F0] pl-3 pr-9 text-sm text-[#49363A] transition-colors duration-150 focus:bg-[#FFFFFF] focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-[#F5EBDD] disabled:text-[#806C6D] cursor-pointer",
              error
                ? "border-[#A94452] focus:border-[#A94452] focus:ring-[#A94452]/15"
                : "border-[#E8D5CF] hover:border-[#D9A0A8] focus:border-[#B76E79] focus:ring-[#B76E79]/20",
              className
            )}
            {...props}
          >
            {placeholder && (
              <option value="" disabled>
                {placeholder}
              </option>
            )}
            {options.map((opt) => (
              <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                {opt.label}
              </option>
            ))}
          </select>

          <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A18B8C]" />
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

Select.displayName = "Select";

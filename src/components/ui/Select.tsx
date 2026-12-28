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
            className="text-xs font-medium text-[#111827] flex items-center gap-1"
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
              "h-9.5 w-full appearance-none rounded-lg border bg-[#F8FAFC] pl-3 pr-9 text-sm text-[#111827] transition-colors duration-150 focus:bg-[#FFFFFF] focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-[#FDF2F4] disabled:text-[#4B5563] cursor-pointer",
              error
                ? "border-[#A94452] focus:border-[#A94452] focus:ring-[#A94452]/15"
                : "border-[#E5E7EB] hover:border-[#F0B8C2] focus:border-[#C9687A] focus:ring-[#C9687A]/20",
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

          <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
        </div>

        {error ? (
          <p className="text-xs text-[#A94452]">{error}</p>
        ) : (
          helperText && <p className="text-xs text-[#4B5563]">{helperText}</p>
        )}
      </div>
    );
  }
);

Select.displayName = "Select";

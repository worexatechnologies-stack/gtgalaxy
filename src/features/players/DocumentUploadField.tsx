"use client";

import * as React from "react";
import { FileCheck2, FileImage, Trash2, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/utils";

export interface UploadedDocumentValue {
  fileName: string;
  fileSize: string;
  fileType: string;
  previewDataUrl?: string;
}

export interface DocumentUploadFieldProps {
  value: UploadedDocumentValue | null;
  onChange: (value: UploadedDocumentValue | null) => void;
  error?: string;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentUploadField({
  value,
  onChange,
  error,
}: DocumentUploadFieldProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = React.useState(false);

  const processFile = (file: File) => {
    const base: UploadedDocumentValue = {
      fileName: file.name,
      fileSize: formatFileSize(file.size),
      fileType: file.type || "application/octet-stream",
    };

    if (file.type.startsWith("image/") && file.size <= 2 * 1024 * 1024) {
      const reader = new FileReader();
      reader.onload = () => {
        onChange({
          ...base,
          previewDataUrl:
            typeof reader.result === "string" ? reader.result : undefined,
        });
      };
      reader.readAsDataURL(file);
      return;
    }

    onChange(base);
  };

  const handleAttachSample = () => {
    onChange({
      fileName: "demo_government_id_scan.png",
      fileSize: "1.15 MB",
      fileType: "image/png",
    });
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-medium text-[#49363A]">
          Identity Document Upload <span className="text-[#B76E79]">*</span>
        </label>
        {!value && (
          <button
            type="button"
            onClick={handleAttachSample}
            className="text-[11px] font-medium text-[#92505B] hover:text-[#49363A] hover:underline cursor-pointer"
          >
            Attach Demo ID Scan
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*,.pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) processFile(file);
          e.target.value = "";
        }}
      />

      {value ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E8C6BE] bg-[#F5EBDD]/60 p-3">
          <div className="flex items-center gap-3 min-w-0">
            {value.previewDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={value.previewDataUrl}
                alt={value.fileName}
                className="h-11 w-14 rounded-lg border border-[#E8C6BE] object-cover shrink-0 bg-[#FDF2F3]"
              />
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] text-[#92505B]">
                <FileCheck2 className="h-5 w-5" />
              </div>
            )}

            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[#49363A]">
                {value.fileName}
              </p>
              <p className="text-[11px] text-[#806C6D]">
                {value.fileSize} · Local preview only (no server upload)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => inputRef.current?.click()}
            >
              Replace
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Remove uploaded document"
              onClick={() => onChange(null)}
              className="text-[#B76E79] hover:bg-[#FDF2F3] hover:text-[#92505B]"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) processFile(file);
          }}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={cn(
            "flex flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors cursor-pointer",
            isDragging
              ? "border-[#B76E79] bg-[#F5EBDD]"
              : error
                ? "border-[#D9A0A8] bg-[#FDF2F3]/40"
                : "border-[#D9A0A8] bg-[#F5EBDD]/50 hover:border-[#B76E79] hover:bg-[#F5EBDD]"
          )}
        >
          <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg border border-[#E8C6BE] bg-[#FDF2F3] text-[#92505B]">
            {isDragging ? (
              <FileImage className="h-4 w-4" />
            ) : (
              <UploadCloud className="h-4 w-4" />
            )}
          </div>
          <p className="text-xs font-medium text-[#49363A]">
            Click to choose file or drag & drop
          </p>
          <p className="mt-0.5 text-[11px] text-[#806C6D]">
            PNG, JPG, or PDF · Stored locally for demo preview
          </p>
        </div>
      )}

      {error && <p className="text-xs text-[#B76E79]">{error}</p>}
    </div>
  );
}

"use client";

import * as React from "react";
import { Expand, FileText, ShieldCheck } from "lucide-react";
import { Button, Modal, StatusBadge } from "@/components/ui";
import { DOCUMENT_TYPE_LABELS } from "@/features/players/constants";
import type { Player } from "@/types";

export interface DocumentPreviewCardProps {
  player: Player;
}

export function DocumentPreviewCard({ player }: DocumentPreviewCardProps) {
  const [zoomOpen, setZoomOpen] = React.useState(false);
  const { document: doc } = player;

  const renderDocumentVisual = (large = false) => {
    if (doc.previewDataUrl) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={doc.previewDataUrl}
          alt={`${player.fullName} identity document`}
          className={
            large
              ? "max-h-[70vh] w-full rounded-lg border border-[#E5E7EB] object-contain bg-[#F8FAFC]"
              : "h-56 w-full rounded-lg border border-[#E5E7EB] object-contain bg-[#F8FAFC]"
          }
        />
      );
    }

    return (
      <div
        className={
          large
            ? "rounded-xl border border-[#F6D8DD] bg-[#FDF2F4]/70 p-6 sm:p-8"
            : "rounded-xl border border-[#F6D8DD] bg-[#FDF2F4]/60 p-5"
        }
      >
        <div className="mx-auto max-w-md rounded-xl border border-[#A84D5F]/20 bg-[#FEF2F2] p-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#A84D5F] text-[#F0B8C2]">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#A84D5F]">
                  {DOCUMENT_TYPE_LABELS[doc.documentType]}
                </p>
                <p className="text-[10px] text-[#6B7280]">
                  Demo Identity Document Specimen
                </p>
              </div>
            </div>
            <StatusBadge label="On File" variant="gold" dot={false} />
          </div>

          <div className="mt-4 grid grid-cols-3 gap-4 items-center">
            <div className="col-span-1 flex h-24 flex-col items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FDF2F4] text-[#4B5563]">
              <FileText className="h-6 w-6 text-[#A84D5F]" />
              <span className="mt-1 text-[10px] font-medium uppercase">
                ID Photo
              </span>
            </div>

            <div className="col-span-2 space-y-2 text-xs">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-[#6B7280]">
                  Holder Name
                </p>
                <p className="font-semibold text-[#111827]">
                  {player.fullName}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-[#6B7280]">
                    Document No.
                  </p>
                  <p className="font-mono font-semibold text-[#111827]">
                    {doc.documentNumber}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-[#6B7280]">
                    Date of Birth
                  </p>
                  <p className="font-mono text-[#111827]">
                    {player.dateOfBirth}
                  </p>
                </div>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-[#6B7280]">
                  Expiry Date
                </p>
                <p className="font-mono text-[#111827]">
                  {doc.expiryDate ?? "Not specified"}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[#FDF2F4] pt-2.5 text-[10px] font-mono text-[#6B7280]">
            <span>{doc.fileName}</span>
            <span>{doc.fileSize}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {renderDocumentVisual(false)}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#4B5563]">
        <span>
          File:{" "}
          <strong className="font-medium text-[#111827]">{doc.fileName}</strong>{" "}
          ({doc.fileSize}) · Uploaded {doc.uploadedAt}
        </span>

        <Button
          type="button"
          variant="outline"
          size="sm"
          leftIcon={<Expand className="h-3.5 w-3.5" />}
          onClick={() => setZoomOpen(true)}
        >
          Inspect Full View
        </Button>
      </div>

      <Modal
        open={zoomOpen}
        onClose={() => setZoomOpen(false)}
        title={`Document Inspection · ${player.fullName}`}
        description={`${DOCUMENT_TYPE_LABELS[doc.documentType]} · ${doc.documentNumber}`}
        size="lg"
        footer={
          <Button variant="primary" onClick={() => setZoomOpen(false)}>
            Close Inspection
          </Button>
        }
      >
        {renderDocumentVisual(true)}
      </Modal>
    </div>
  );
}

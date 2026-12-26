import type { LoungeStatus, StatusVariant } from "@/types";

export const LOUNGE_STATUS_META: Record<
  LoungeStatus,
  { label: string; variant: StatusVariant }
> = {
  WAITING: { label: "Waiting for Seat", variant: "gold" },
  SEATED: { label: "Seated", variant: "success" },
  CHECKED_OUT: { label: "Checked Out", variant: "neutral" },
};

export function formatWaitingDuration(
  entryTimestampIso: string,
  nowMs: number
): string {
  const startMs = new Date(entryTimestampIso).getTime();
  if (Number.isNaN(startMs)) return "0m";
  const diffMins = Math.max(0, Math.floor((nowMs - startMs) / 60_000));
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m`;
  const hours = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

export function getWaitMinutes(
  entryTimestampIso: string,
  nowMs: number
): number {
  const startMs = new Date(entryTimestampIso).getTime();
  if (Number.isNaN(startMs)) return 0;
  return Math.max(0, Math.floor((nowMs - startMs) / 60_000));
}

export function getCurrentDateTimeLocalValue(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

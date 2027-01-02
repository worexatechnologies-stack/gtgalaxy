import type { AttendanceInterval } from "./attendance";

export const MIN_CALL_TIME_MINUTES = 1;
export const MAX_CALL_TIME_MINUTES = 1440; // 24 hours
export const CALL_TIME_DONE_ACTOR = "System (Auto · Call Time Done)";

export type PausedReason = "CALL_TIME_DONE" | "OUT_OF_CHIPS" | "MANUAL_BREAK" | null;

export function formatCallTimeLabel(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return "";
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

export function pausedReasonFromBreak(
  openBreak: { startedByName?: string | null } | null | undefined
): PausedReason {
  if (!openBreak) return null;
  const actor = (openBreak.startedByName ?? "").toLowerCase();
  if (actor.includes("call time done")) return "CALL_TIME_DONE";
  if (actor.includes("0 chips")) return "OUT_OF_CHIPS";
  return "MANUAL_BREAK";
}

/**
 * Parses call time from `callTimeMinutes`, `plannedMinutes`, or `plannedHours`.
 * Returns:
 *   - `undefined` when no field was supplied at all
 *   - `number` (integer 1..1440) when supplied and valid
 *   - `null` when explicitly cleared (0 / null / "")
 * Throws Error message string via caller if invalid.
 */
export function parseCallTimeInput(body?: {
  callTimeMinutes?: number | string | null;
  plannedMinutes?: number | string | null;
  plannedHours?: number | string | null;
}): { value: number | null | undefined; error?: string } {
  const rawMin =
    body?.callTimeMinutes !== undefined
      ? body.callTimeMinutes
      : body?.plannedMinutes;

  if (rawMin !== undefined) {
    if (rawMin === null || rawMin === "" || Number(rawMin) === 0) {
      return { value: null };
    }
    const mins = Number(rawMin);
    if (
      !Number.isFinite(mins) ||
      !Number.isInteger(mins) ||
      mins < MIN_CALL_TIME_MINUTES ||
      mins > MAX_CALL_TIME_MINUTES
    ) {
      return {
        value: undefined,
        error: `Call Time must be a whole number between ${MIN_CALL_TIME_MINUTES} minute and ${MAX_CALL_TIME_MINUTES} minutes (24 hours).`,
      };
    }
    return { value: mins };
  }

  if (body?.plannedHours !== undefined) {
    if (
      body.plannedHours === null ||
      body.plannedHours === "" ||
      Number(body.plannedHours) === 0
    ) {
      return { value: null };
    }
    const hrs = Number(body.plannedHours);
    const mins = Math.round(hrs * 60);
    if (
      !Number.isFinite(hrs) ||
      mins < MIN_CALL_TIME_MINUTES ||
      mins > MAX_CALL_TIME_MINUTES
    ) {
      return {
        value: undefined,
        error: "Call Time hours must be between 1 minute and 24 hours.",
      };
    }
    return { value: mins };
  }

  return { value: undefined };
}

/**
 * Computes the exact timestamp when active playing time reached `plannedMinutes * 60`.
 * Returns `null` if the timer is not started, has no call time, is already paused,
 * or has not yet reached the call time limit.
 */
export function exactCallTimeDoneAt(
  seatInAt: Date | null,
  breaks: AttendanceInterval[],
  plannedMinutes: number | null | undefined,
  now = new Date()
): Date | null {
  if (!seatInAt || !plannedMinutes || plannedMinutes <= 0) return null;
  if (breaks.some((b) => b.endedAt === null)) return null;

  const limitMs = plannedMinutes * 60 * 1000;
  const startMs = seatInAt.getTime();
  const nowMs = now.getTime();
  if (nowMs <= startMs) return null;

  const intervals = breaks
    .map((b) => {
      const s = Math.max(b.startedAt.getTime(), startMs);
      const e = Math.min((b.endedAt ?? now).getTime(), nowMs);
      return e > s ? { s, e } : null;
    })
    .filter((x): x is { s: number; e: number } => x !== null)
    .sort((a, b) => a.s - b.s);

  // Merge overlapping break intervals
  const merged: Array<{ s: number; e: number }> = [];
  for (const iv of intervals) {
    const last = merged[merged.length - 1];
    if (last && iv.s <= last.e) {
      last.e = Math.max(last.e, iv.e);
    } else {
      merged.push({ ...iv });
    }
  }

  let cursor = startMs;
  let remaining = limitMs;
  for (const iv of merged) {
    if (iv.s > cursor) {
      const playSpan = iv.s - cursor;
      if (playSpan >= remaining) {
        return new Date(Math.min(cursor + remaining, nowMs));
      }
      remaining -= playSpan;
    }
    cursor = Math.max(cursor, iv.e);
  }

  if (nowMs - cursor >= remaining) {
    return new Date(Math.min(cursor + remaining, nowMs));
  }
  return null;
}

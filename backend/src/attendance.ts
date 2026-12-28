export type AttendanceInterval = {
  startedAt: Date;
  endedAt: Date | null;
};

export type AttendanceBounds = {
  start: Date;
  end: Date;
};

export type MonthBounds = AttendanceBounds & {
  monthKey: string;
  currentMonthKey: string;
  label: string;
  isCurrentMonth: boolean;
  isFutureMonth: boolean;
};

export type WeekBounds = AttendanceBounds & {
  weekStartKey: string;
  weekEndKey: string;
  currentWeekStartKey: string;
  label: string;
  isCurrentWeek: boolean;
  isFutureWeek: boolean;
};

export type AttendanceState =
  | "NOT_CHECKED_IN"
  | "PLAYING"
  | "ON_BREAK"
  | "CHECKED_OUT";

const INDIA_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MONTH_KEY_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DATE_KEY_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const SHORT_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export function indiaDayBounds(reference = new Date()): AttendanceBounds {
  const india = new Date(reference.getTime() + INDIA_OFFSET_MS);
  const start =
    Date.UTC(
      india.getUTCFullYear(),
      india.getUTCMonth(),
      india.getUTCDate()
    ) - INDIA_OFFSET_MS;
  return { start: new Date(start), end: new Date(start + DAY_MS) };
}

export function indiaCurrentMonthKey(reference = new Date()): string {
  const india = new Date(reference.getTime() + INDIA_OFFSET_MS);
  const year = india.getUTCFullYear();
  const month = String(india.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function parseMonthKey(
  raw?: string | null,
  reference = new Date()
): string | null {
  const current = indiaCurrentMonthKey(reference);
  if (!raw || !raw.trim()) return current;
  const trimmed = raw.trim();
  const match = MONTH_KEY_PATTERN.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  if (year < 2000 || year > 2100) return null;
  return trimmed;
}

export function formatMonthLabel(monthKey: string): string {
  const match = MONTH_KEY_PATTERN.exec(monthKey);
  if (!match) return monthKey;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  return `${MONTH_NAMES[monthIndex] ?? match[2]} ${year}`;
}

/**
 * Exact IST (Asia/Kolkata, UTC+05:30) month window:
 * [00:00:00 IST on 1st of month, 00:00:00 IST on 1st of next month).
 */
export function indiaMonthBounds(
  monthKey: string,
  reference = new Date()
): MonthBounds {
  const match = MONTH_KEY_PATTERN.exec(monthKey);
  if (!match) {
    throw new Error(`Invalid month key: ${monthKey}. Expected YYYY-MM.`);
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const startMs = Date.UTC(year, monthIndex, 1) - INDIA_OFFSET_MS;
  const endMs = Date.UTC(year, monthIndex + 1, 1) - INDIA_OFFSET_MS;
  const currentMonthKey = indiaCurrentMonthKey(reference);

  return {
    monthKey,
    currentMonthKey,
    start: new Date(startMs),
    end: new Date(endMs),
    label: formatMonthLabel(monthKey),
    isCurrentMonth: monthKey === currentMonthKey,
    isFutureMonth: monthKey > currentMonthKey,
  };
}

function clampSessionWindow(
  checkInAt: Date | null,
  checkOutAt: Date | null,
  now: Date,
  bounds?: AttendanceBounds
): { start: number; finish: number } | null {
  if (!checkInAt) return null;
  const start = Math.max(
    checkInAt.getTime(),
    bounds?.start.getTime() ?? -Infinity
  );
  const finish = Math.min(
    checkOutAt?.getTime() ?? now.getTime(),
    bounds?.end.getTime() ?? now.getTime(),
    now.getTime()
  );
  if (finish <= start) return null;
  return { start, finish };
}

function clampedBreakMs(
  start: number,
  finish: number,
  breaks: AttendanceInterval[],
  now: Date
): number {
  if (!breaks.length || finish <= start) return 0;

  const intervals = breaks
    .map((pause) => {
      const pauseStart = Math.max(pause.startedAt.getTime(), start);
      const pauseEnd = Math.min(
        pause.endedAt?.getTime() ?? now.getTime(),
        finish
      );
      return pauseEnd > pauseStart ? { s: pauseStart, e: pauseEnd } : null;
    })
    .filter((item): item is { s: number; e: number } => item !== null)
    .sort((a, b) => a.s - b.s);

  if (!intervals.length) return 0;

  // Merge any overlapping break intervals so break time is never double-subtracted.
  let total = 0;
  let curStart = intervals[0].s;
  let curEnd = intervals[0].e;
  for (let i = 1; i < intervals.length; i += 1) {
    const next = intervals[i];
    if (next.s <= curEnd) {
      curEnd = Math.max(curEnd, next.e);
    } else {
      total += curEnd - curStart;
      curStart = next.s;
      curEnd = next.e;
    }
  }
  total += curEnd - curStart;
  return total;
}

export function breakSeconds(
  checkInAt: Date | null,
  checkOutAt: Date | null,
  breaks: AttendanceInterval[],
  now = new Date(),
  bounds?: AttendanceBounds
): number {
  const window = clampSessionWindow(checkInAt, checkOutAt, now, bounds);
  if (!window) return 0;
  return Math.max(
    0,
    Math.floor(clampedBreakMs(window.start, window.finish, breaks, now) / 1000)
  );
}

export function playingSeconds(
  checkInAt: Date | null,
  checkOutAt: Date | null,
  breaks: AttendanceInterval[],
  now = new Date(),
  bounds?: AttendanceBounds
): number {
  const window = clampSessionWindow(checkInAt, checkOutAt, now, bounds);
  if (!window) return 0;
  const pauseMs = clampedBreakMs(window.start, window.finish, breaks, now);
  return Math.max(0, Math.floor((window.finish - window.start - pauseMs) / 1000));
}

export function splitSessionByDay(
  checkInAt: Date | null,
  checkOutAt: Date | null,
  breaks: AttendanceInterval[],
  now = new Date(),
  bounds?: AttendanceBounds
): Array<{ date: string; playingSeconds: number; breakSeconds: number }> {
  const window = clampSessionWindow(checkInAt, checkOutAt, now, bounds);
  if (!window) return [];

  const slices: Array<{
    date: string;
    playingSeconds: number;
    breakSeconds: number;
  }> = [];

  let cursor = window.start;
  while (cursor < window.finish) {
    const day = indiaDayBounds(new Date(cursor));
    const sliceEnd = Math.min(day.end.getTime(), window.finish);
    const sliceBounds = { start: new Date(cursor), end: new Date(sliceEnd) };
    const india = new Date(day.start.getTime() + INDIA_OFFSET_MS);
    const dateKey = `${india.getUTCFullYear()}-${String(india.getUTCMonth() + 1).padStart(2, "0")}-${String(india.getUTCDate()).padStart(2, "0")}`;

    slices.push({
      date: dateKey,
      playingSeconds: playingSeconds(checkInAt, checkOutAt, breaks, now, sliceBounds),
      breakSeconds: breakSeconds(checkInAt, checkOutAt, breaks, now, sliceBounds),
    });
    cursor = sliceEnd;
  }

  return slices;
}

export function spansMultipleMonths(
  checkInAt: Date | null,
  checkOutAt: Date | null,
  now = new Date()
): boolean {
  if (!checkInAt) return false;
  const end = checkOutAt ?? now;
  return indiaCurrentMonthKey(checkInAt) !== indiaCurrentMonthKey(end);
}

function formatUtcDateKey(utcMs: number): string {
  const d = new Date(utcMs);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function formatShortUtcDate(utcMs: number, includeYear: boolean): string {
  const d = new Date(utcMs);
  const day = d.getUTCDate();
  const month = SHORT_MONTH_NAMES[d.getUTCMonth()] ?? "";
  return includeYear ? `${day} ${month} ${d.getUTCFullYear()}` : `${day} ${month}`;
}

export function indiaWeekStartKey(reference = new Date()): string {
  const india = new Date(reference.getTime() + INDIA_OFFSET_MS);
  const daysSinceMonday = (india.getUTCDay() + 6) % 7;
  const mondayUtc = Date.UTC(
    india.getUTCFullYear(),
    india.getUTCMonth(),
    india.getUTCDate() - daysSinceMonday
  );
  return formatUtcDateKey(mondayUtc);
}

export function parseWeekKey(
  raw?: string | null,
  reference = new Date()
): string | null {
  const current = indiaWeekStartKey(reference);
  if (!raw || !raw.trim()) return current;
  const trimmed = raw.trim();
  const match = DATE_KEY_PATTERN.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100) return null;
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }
  const daysSinceMonday = (candidate.getUTCDay() + 6) % 7;
  const mondayUtc = Date.UTC(year, month - 1, day - daysSinceMonday);
  return formatUtcDateKey(mondayUtc);
}

/**
 * Exact IST (Asia/Kolkata, UTC+05:30) ISO week window:
 * [Monday 00:00:00 IST, next Monday 00:00:00 IST).
 */
export function indiaWeekBounds(
  weekKey: string,
  reference = new Date()
): WeekBounds {
  const normalized = parseWeekKey(weekKey, reference);
  if (!normalized) {
    throw new Error(`Invalid week key: ${weekKey}. Expected YYYY-MM-DD.`);
  }
  const [year, month, day] = normalized.split("-").map(Number);
  const startUtc = Date.UTC(year, month - 1, day);
  const sundayUtc = startUtc + 6 * DAY_MS;
  const endUtc = startUtc + 7 * DAY_MS;

  const currentWeekStartKey = indiaWeekStartKey(reference);
  const sameYear =
    new Date(startUtc).getUTCFullYear() === new Date(sundayUtc).getUTCFullYear();
  const label = `${formatShortUtcDate(startUtc, !sameYear)} – ${formatShortUtcDate(sundayUtc, true)}`;

  return {
    weekStartKey: normalized,
    weekEndKey: formatUtcDateKey(sundayUtc),
    currentWeekStartKey,
    start: new Date(startUtc - INDIA_OFFSET_MS),
    end: new Date(endUtc - INDIA_OFFSET_MS),
    label,
    isCurrentWeek: normalized === currentWeekStartKey,
    isFutureWeek: normalized > currentWeekStartKey,
  };
}

export function spansMultipleWeeks(
  checkInAt: Date | null,
  checkOutAt: Date | null,
  now = new Date()
): boolean {
  if (!checkInAt) return false;
  const end = checkOutAt ?? now;
  return indiaWeekStartKey(checkInAt) !== indiaWeekStartKey(end);
}

export function attendanceStatus(
  checkedInAt: Date | null,
  checkedOutAt: Date | null,
  breaks: AttendanceInterval[]
): AttendanceState {
  if (!checkedInAt) return "NOT_CHECKED_IN";
  if (checkedOutAt) return "CHECKED_OUT";
  return breaks.some((pause) => pause.endedAt === null) ? "ON_BREAK" : "PLAYING";
}

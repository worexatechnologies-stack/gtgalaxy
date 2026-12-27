type AttendanceInterval = {
  startedAt: Date;
  endedAt: Date | null;
};

const INDIA_OFFSET_MS = 330 * 60 * 1000;

export function indiaDayBounds(reference = new Date()) {
  const india = new Date(reference.getTime() + INDIA_OFFSET_MS);
  const start = Date.UTC(
    india.getUTCFullYear(),
    india.getUTCMonth(),
    india.getUTCDate()
  ) - INDIA_OFFSET_MS;
  return { start: new Date(start), end: new Date(start + 24 * 60 * 60 * 1000) };
}

export function playingSeconds(
  checkInAt: Date | null,
  checkOutAt: Date | null,
  breaks: AttendanceInterval[],
  now = new Date(),
  bounds?: { start: Date; end: Date }
) {
  if (!checkInAt) return 0;
  const start = Math.max(checkInAt.getTime(), bounds?.start.getTime() ?? -Infinity);
  const finish = Math.min(
    checkOutAt?.getTime() ?? now.getTime(),
    bounds?.end.getTime() ?? now.getTime(),
    now.getTime()
  );
  if (finish <= start) return 0;

  const breakMs = breaks.reduce((total, pause) => {
    const pauseStart = Math.max(pause.startedAt.getTime(), start);
    const pauseEnd = Math.min(
      pause.endedAt?.getTime() ?? now.getTime(),
      finish
    );
    return total + Math.max(0, pauseEnd - pauseStart);
  }, 0);

  return Math.max(0, Math.floor((finish - start - breakMs) / 1000));
}

export function attendanceStatus(
  checkedInAt: Date | null,
  checkedOutAt: Date | null,
  breaks: AttendanceInterval[]
): "NOT_CHECKED_IN" | "PLAYING" | "ON_BREAK" | "CHECKED_OUT" {
  if (!checkedInAt) return "NOT_CHECKED_IN";
  if (checkedOutAt) return "CHECKED_OUT";
  return breaks.some((pause) => pause.endedAt === null) ? "ON_BREAK" : "PLAYING";
}

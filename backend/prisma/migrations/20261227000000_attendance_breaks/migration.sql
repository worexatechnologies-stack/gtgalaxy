CREATE TABLE "AttendanceBreak" (
    "id" UUID NOT NULL,
    "seatBookingId" UUID,
    "tableRequestId" UUID,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "startedById" UUID,
    "startedByName" TEXT NOT NULL,
    "endedById" UUID,
    "endedByName" TEXT,

    CONSTRAINT "AttendanceBreak_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AttendanceBreak_exactly_one_booking_check"
      CHECK (("seatBookingId" IS NOT NULL)::integer + ("tableRequestId" IS NOT NULL)::integer = 1),
    CONSTRAINT "AttendanceBreak_seatBookingId_fkey"
      FOREIGN KEY ("seatBookingId") REFERENCES "SeatBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AttendanceBreak_tableRequestId_fkey"
      FOREIGN KEY ("tableRequestId") REFERENCES "TableRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AttendanceBreak_startedById_fkey"
      FOREIGN KEY ("startedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AttendanceBreak_endedById_fkey"
      FOREIGN KEY ("endedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "AttendanceBreak_seatBookingId_startedAt_idx"
  ON "AttendanceBreak"("seatBookingId", "startedAt");
CREATE INDEX "AttendanceBreak_tableRequestId_startedAt_idx"
  ON "AttendanceBreak"("tableRequestId", "startedAt");
CREATE INDEX "AttendanceBreak_startedAt_idx"
  ON "AttendanceBreak"("startedAt");

CREATE UNIQUE INDEX "AttendanceBreak_open_seatBookingId_key"
  ON "AttendanceBreak"("seatBookingId")
  WHERE "seatBookingId" IS NOT NULL AND "endedAt" IS NULL;
CREATE UNIQUE INDEX "AttendanceBreak_open_tableRequestId_key"
  ON "AttendanceBreak"("tableRequestId")
  WHERE "tableRequestId" IS NOT NULL AND "endedAt" IS NULL;

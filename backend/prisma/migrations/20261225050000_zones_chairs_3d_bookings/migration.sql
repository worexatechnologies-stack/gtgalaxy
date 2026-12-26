-- Create ZoneType enum
CREATE TYPE "ZoneType" AS ENUM ('VIP', 'NORMAL');

-- Add zone column to ClubTable
ALTER TABLE "ClubTable" ADD COLUMN IF NOT EXISTS "zone" "ZoneType" NOT NULL DEFAULT 'NORMAL';

-- Create TableChair
CREATE TABLE IF NOT EXISTS "TableChair" (
    "id" TEXT NOT NULL,
    "tableId" TEXT NOT NULL,
    "chairNumber" INTEGER NOT NULL,
    "label" TEXT NOT NULL,

    CONSTRAINT "TableChair_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TableChair_tableId_chairNumber_key" ON "TableChair"("tableId", "chairNumber");
CREATE INDEX IF NOT EXISTS "TableChair_tableId_idx" ON "TableChair"("tableId");
ALTER TABLE "TableChair" ADD CONSTRAINT "TableChair_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "ClubTable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Create SeatBooking
CREATE TABLE IF NOT EXISTS "SeatBooking" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "zone" "ZoneType" NOT NULL,
    "tableId" TEXT NOT NULL,
    "tableLabel" TEXT NOT NULL,
    "orderId" UUID,
    "totalFoodAmount" INTEGER NOT NULL DEFAULT 0,
    "status" "TableRequestStatus" NOT NULL DEFAULT 'APPROVED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkedInAt" TIMESTAMP(3),
    "checkedInBy" UUID,

    CONSTRAINT "SeatBooking_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SeatBooking_userId_createdAt_idx" ON "SeatBooking"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "SeatBooking_tableId_status_idx" ON "SeatBooking"("tableId", "status");
CREATE INDEX IF NOT EXISTS "SeatBooking_checkedInAt_idx" ON "SeatBooking"("checkedInAt");
ALTER TABLE "SeatBooking" ADD CONSTRAINT "SeatBooking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SeatBooking" ADD CONSTRAINT "SeatBooking_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "ClubTable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SeatBooking" ADD CONSTRAINT "SeatBooking_checkedInBy_fkey" FOREIGN KEY ("checkedInBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Create SeatBookingChair (activeKey enforces zero double-booking at DB level)
CREATE TABLE IF NOT EXISTS "SeatBookingChair" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "chairId" TEXT NOT NULL,
    "chairLabel" TEXT NOT NULL,
    "activeKey" TEXT,

    CONSTRAINT "SeatBookingChair_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "SeatBookingChair_activeKey_key" ON "SeatBookingChair"("activeKey");
CREATE INDEX IF NOT EXISTS "SeatBookingChair_bookingId_idx" ON "SeatBookingChair"("bookingId");
CREATE INDEX IF NOT EXISTS "SeatBookingChair_chairId_idx" ON "SeatBookingChair"("chairId");
ALTER TABLE "SeatBookingChair" ADD CONSTRAINT "SeatBookingChair_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "SeatBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SeatBookingChair" ADD CONSTRAINT "SeatBookingChair_chairId_fkey" FOREIGN KEY ("chairId") REFERENCES "TableChair"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

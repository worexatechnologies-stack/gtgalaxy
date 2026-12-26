-- Add check-out tracking fields so Reception can release checked-in tables and preserve visit history.
ALTER TABLE "SeatBooking"
  ADD COLUMN IF NOT EXISTS "checkedOutAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "checkedOutBy" UUID;

ALTER TABLE "TableRequest"
  ADD COLUMN IF NOT EXISTS "checkedOutAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "checkedOutBy" UUID;

CREATE INDEX IF NOT EXISTS "SeatBooking_checkedOutAt_idx" ON "SeatBooking"("checkedOutAt");
CREATE INDEX IF NOT EXISTS "TableRequest_checkedOutAt_idx" ON "TableRequest"("checkedOutAt");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'SeatBooking_checkedOutBy_fkey'
  ) THEN
    ALTER TABLE "SeatBooking"
      ADD CONSTRAINT "SeatBooking_checkedOutBy_fkey"
      FOREIGN KEY ("checkedOutBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'TableRequest_checkedOutBy_fkey'
  ) THEN
    ALTER TABLE "TableRequest"
      ADD CONSTRAINT "TableRequest_checkedOutBy_fkey"
      FOREIGN KEY ("checkedOutBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Add FIFO table waiting list (Queue #1, #2, #3...) with automatic promotion on seat release.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'WaitlistStatus') THEN
    CREATE TYPE "WaitlistStatus" AS ENUM ('WAITING', 'PROMOTED', 'CANCELLED');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "TableWaitlistEntry" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "tableId" TEXT NOT NULL,
  "zone" "ZoneType" NOT NULL,
  "tableLabel" TEXT NOT NULL,
  "status" "WaitlistStatus" NOT NULL DEFAULT 'WAITING',
  "promotedBookingId" UUID,
  "promotedChairLabel" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "promotedAt" TIMESTAMP(3),
  "cancelledAt" TIMESTAMP(3),
  CONSTRAINT "TableWaitlistEntry_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "TableWaitlistEntry_tableId_status_createdAt_idx"
  ON "TableWaitlistEntry"("tableId", "status", "createdAt");

CREATE INDEX IF NOT EXISTS "TableWaitlistEntry_userId_status_idx"
  ON "TableWaitlistEntry"("userId", "status");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'TableWaitlistEntry_userId_fkey'
  ) THEN
    ALTER TABLE "TableWaitlistEntry"
      ADD CONSTRAINT "TableWaitlistEntry_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'TableWaitlistEntry_tableId_fkey'
  ) THEN
    ALTER TABLE "TableWaitlistEntry"
      ADD CONSTRAINT "TableWaitlistEntry_tableId_fkey"
      FOREIGN KEY ("tableId") REFERENCES "ClubTable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

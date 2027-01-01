ALTER TABLE "TableWaitlistEntry" ADD COLUMN IF NOT EXISTS "chairId" TEXT;
ALTER TABLE "TableWaitlistEntry" ADD COLUMN IF NOT EXISTS "chairLabel" TEXT;

CREATE INDEX IF NOT EXISTS "TableWaitlistEntry_tableId_chairId_status_createdAt_idx"
  ON "TableWaitlistEntry"("tableId", "chairId", "status", "createdAt");

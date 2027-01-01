ALTER TABLE "NotificationRead" ADD COLUMN IF NOT EXISTS "dismissedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "NotificationRead_userId_dismissedAt_idx" ON "NotificationRead"("userId", "dismissedAt");

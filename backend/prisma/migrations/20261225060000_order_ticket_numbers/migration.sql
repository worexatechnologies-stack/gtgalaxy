-- Add human-friendly ticket numbers (starting at 1001) and lifecycle timestamps
CREATE SEQUENCE IF NOT EXISTS "MemberOrder_ticketNumber_seq" START 1001;

ALTER TABLE "MemberOrder"
  ADD COLUMN IF NOT EXISTS "ticketNumber" INTEGER NOT NULL DEFAULT nextval('"MemberOrder_ticketNumber_seq"'),
  ADD COLUMN IF NOT EXISTS "preparingAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "servedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "completedAt" TIMESTAMP(3);

ALTER SEQUENCE "MemberOrder_ticketNumber_seq" OWNED BY "MemberOrder"."ticketNumber";

CREATE UNIQUE INDEX IF NOT EXISTS "MemberOrder_ticketNumber_key" ON "MemberOrder"("ticketNumber");
CREATE INDEX IF NOT EXISTS "MemberOrder_createdAt_idx" ON "MemberOrder"("createdAt");

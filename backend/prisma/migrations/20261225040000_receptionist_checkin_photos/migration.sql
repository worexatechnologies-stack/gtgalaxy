-- Recreate UserRole enum replacing FLOOR_MANAGER with RECEPTIONIST
CREATE TYPE "UserRole_new" AS ENUM ('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'CASHIER', 'DEALER', 'RECEPTIONIST', 'CHIP_RUNNER', 'KITCHEN_STAFF', 'PLAYER');
ALTER TABLE "User" ALTER COLUMN "role" TYPE "UserRole_new" USING (
  CASE
    WHEN "role"::text = 'FLOOR_MANAGER' THEN 'RECEPTIONIST'
    ELSE "role"::text
  END::"UserRole_new"
);
ALTER TYPE "UserRole" RENAME TO "UserRole_old";
ALTER TYPE "UserRole_new" RENAME TO "UserRole";
DROP TYPE "UserRole_old";

-- Add profilePhotoUrl to User
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "profilePhotoUrl" TEXT;

-- Add check-in tracking to TableRequest
ALTER TABLE "TableRequest" ADD COLUMN IF NOT EXISTS "checkedInAt" TIMESTAMP(3);
ALTER TABLE "TableRequest" ADD COLUMN IF NOT EXISTS "checkedInBy" UUID;
CREATE INDEX IF NOT EXISTS "TableRequest_checkedInAt_idx" ON "TableRequest"("checkedInAt");
ALTER TABLE "TableRequest" ADD CONSTRAINT "TableRequest_checkedInBy_fkey" FOREIGN KEY ("checkedInBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Create CheckInAuditLog table
CREATE TABLE IF NOT EXISTS "CheckInAuditLog" (
    "id" UUID NOT NULL,
    "tableRequestId" UUID,
    "memberId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "actorName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "details" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CheckInAuditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "CheckInAuditLog_createdAt_idx" ON "CheckInAuditLog"("createdAt");
CREATE INDEX IF NOT EXISTS "CheckInAuditLog_memberId_createdAt_idx" ON "CheckInAuditLog"("memberId", "createdAt");

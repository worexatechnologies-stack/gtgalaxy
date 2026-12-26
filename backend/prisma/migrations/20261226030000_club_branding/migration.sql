-- Store club logo and branding metadata centrally so all dashboards and devices stay in sync.
CREATE TABLE IF NOT EXISTS "ClubBranding" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "clubName" TEXT NOT NULL DEFAULT 'Poker Club',
  "logoData" BYTEA,
  "logoMimeType" TEXT,
  "logoUpdatedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  CONSTRAINT "ClubBranding_pkey" PRIMARY KEY ("id")
);

INSERT INTO "ClubBranding" ("id", "clubName", "updatedAt")
VALUES ('default', 'Poker Club', CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

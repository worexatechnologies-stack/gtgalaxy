-- Rename default club display name from "Poker Club" to "GT Galaxy".
ALTER TABLE "ClubBranding"
  ALTER COLUMN "clubName" SET DEFAULT 'GT Galaxy';

UPDATE "ClubBranding"
SET "clubName" = 'GT Galaxy', "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'default' AND "clubName" = 'Poker Club';

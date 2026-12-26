-- Add food photo storage on MenuItem and set all menu items complimentary (price = 0)
ALTER TABLE "MenuItem"
  ADD COLUMN IF NOT EXISTS "imageUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "imageData" BYTEA,
  ADD COLUMN IF NOT EXISTS "imageMimeType" TEXT;

ALTER TABLE "MenuItem"
  ALTER COLUMN "price" SET DEFAULT 0;

UPDATE "MenuItem" SET "price" = 0;
UPDATE "SeatBooking" SET "totalFoodAmount" = 0;

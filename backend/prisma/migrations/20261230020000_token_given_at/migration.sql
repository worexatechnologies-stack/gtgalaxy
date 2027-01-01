-- Record the exact date & time when the Game Runner (GR) gave chips/amount to the player.
-- Safe additive nullable column: existing allocations remain untouched and fall back to createdAt.
ALTER TABLE "TokenAllocation"
  ADD COLUMN IF NOT EXISTS "givenAt" TIMESTAMP(3);

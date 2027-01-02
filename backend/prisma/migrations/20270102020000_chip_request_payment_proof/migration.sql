ALTER TABLE "ChipRequest"
  ADD COLUMN IF NOT EXISTS "paymentProofData" BYTEA,
  ADD COLUMN IF NOT EXISTS "paymentProofMimeType" TEXT,
  ADD COLUMN IF NOT EXISTS "paymentProofFileName" TEXT,
  ADD COLUMN IF NOT EXISTS "paymentProofSize" INTEGER;

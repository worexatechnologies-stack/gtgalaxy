-- AlterTable ChipIssue: dealer physical receipt confirmation
ALTER TABLE "ChipIssue"
  ADD COLUMN "dealerConfirmedAt" TIMESTAMP(3),
  ADD COLUMN "dealerConfirmedById" UUID,
  ADD COLUMN "dealerConfirmedByName" TEXT,
  ADD COLUMN "dealerReceivedItems" JSONB,
  ADD COLUMN "dealerConfirmNote" TEXT,
  ADD COLUMN "dealerReceiptMismatch" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable ChipReturnRequest: unified issued/transfer/expected comparison snapshot
ALTER TABLE "ChipReturnRequest"
  ADD COLUMN "transferredInInr" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "transferredOutInr" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "expectedReturnInr" INTEGER NOT NULL DEFAULT 0;

-- AddForeignKey
ALTER TABLE "ChipIssue"
  ADD CONSTRAINT "ChipIssue_dealerConfirmedById_fkey"
  FOREIGN KEY ("dealerConfirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "ChipIssue_dealerConfirmedAt_idx" ON "ChipIssue"("dealerConfirmedAt");

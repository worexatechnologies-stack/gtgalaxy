-- CreateEnum
CREATE TYPE "ChipReturnSettlement" AS ENUM ('KEEP_BALANCE', 'CASH_PAYOUT');

-- CreateEnum
CREATE TYPE "PlayerBalanceTxType" AS ENUM ('LEFTOVER_CREDIT', 'REVERSAL');

-- CreateEnum
CREATE TYPE "PlayerBonusType" AS ENUM ('LOYALTY', 'REFERRAL', 'PROMO', 'MANUAL');

-- AlterTable
ALTER TABLE "SeatBooking" ADD COLUMN "seatInAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "ChipRequest"
  ADD COLUMN "roundNumber" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "cashierAcceptedAt" TIMESTAMP(3),
  ADD COLUMN "isWithdrawal" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "withdrawalRemark" TEXT;

-- AlterTable
ALTER TABLE "ChipIssue"
  ADD COLUMN "handedToGrByName" TEXT,
  ADD COLUMN "grCollectedById" UUID,
  ADD COLUMN "grCollectedByName" TEXT,
  ADD COLUMN "grHandedAt" TIMESTAMP(3),
  ADD COLUMN "grHandoverNote" TEXT;

-- AlterTable
ALTER TABLE "ChipReturnRequest"
  ADD COLUMN "submittedByRole" TEXT NOT NULL DEFAULT 'GAME_RUNNER',
  ADD COLUMN "settlementChoice" "ChipReturnSettlement",
  ADD COLUMN "payoutCompletedAt" TIMESTAMP(3),
  ADD COLUMN "payoutCompletedById" UUID,
  ADD COLUMN "payoutCompletedByName" TEXT,
  ADD COLUMN "payoutReference" TEXT;

-- CreateTable
CREATE TABLE "PlayerBalanceAccount" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "balanceInr" INTEGER NOT NULL DEFAULT 0,
    "totalCreditedInr" INTEGER NOT NULL DEFAULT 0,
    "totalDebitedInr" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlayerBalanceAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlayerBalanceTransaction" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" "PlayerBalanceTxType" NOT NULL,
    "amountInr" INTEGER NOT NULL,
    "balanceAfterInr" INTEGER NOT NULL,
    "chipReturnId" UUID,
    "seatBookingId" UUID,
    "note" TEXT,
    "actorId" UUID,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlayerBalanceTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlayerBonus" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "seatBookingId" UUID,
    "amountInr" INTEGER NOT NULL,
    "bonusType" "PlayerBonusType" NOT NULL DEFAULT 'MANUAL',
    "reason" TEXT NOT NULL,
    "tableLabel" TEXT,
    "issuedById" UUID,
    "issuedByName" TEXT NOT NULL,
    "issuedByRole" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlayerBonus_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SeatBooking_seatInAt_idx" ON "SeatBooking"("seatInAt");

-- CreateIndex
CREATE INDEX "ChipRequest_isWithdrawal_createdAt_idx" ON "ChipRequest"("isWithdrawal", "createdAt");

-- CreateIndex
CREATE INDEX "ChipIssue_grHandedAt_idx" ON "ChipIssue"("grHandedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PlayerBalanceAccount_userId_key" ON "PlayerBalanceAccount"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "PlayerBalanceTransaction_chipReturnId_key" ON "PlayerBalanceTransaction"("chipReturnId");

-- CreateIndex
CREATE INDEX "PlayerBalanceTransaction_userId_createdAt_idx" ON "PlayerBalanceTransaction"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "PlayerBalanceTransaction_createdAt_idx" ON "PlayerBalanceTransaction"("createdAt");

-- CreateIndex
CREATE INDEX "PlayerBonus_userId_createdAt_idx" ON "PlayerBonus"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "PlayerBonus_createdAt_idx" ON "PlayerBonus"("createdAt");

-- AddForeignKey
ALTER TABLE "ChipIssue" ADD CONSTRAINT "ChipIssue_grCollectedById_fkey" FOREIGN KEY ("grCollectedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerBalanceAccount" ADD CONSTRAINT "PlayerBalanceAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerBalanceTransaction" ADD CONSTRAINT "PlayerBalanceTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerBalanceTransaction" ADD CONSTRAINT "PlayerBalanceTransaction_chipReturnId_fkey" FOREIGN KEY ("chipReturnId") REFERENCES "ChipReturnRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerBalanceTransaction" ADD CONSTRAINT "PlayerBalanceTransaction_seatBookingId_fkey" FOREIGN KEY ("seatBookingId") REFERENCES "SeatBooking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerBalanceTransaction" ADD CONSTRAINT "PlayerBalanceTransaction_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerBonus" ADD CONSTRAINT "PlayerBonus_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerBonus" ADD CONSTRAINT "PlayerBonus_seatBookingId_fkey" FOREIGN KEY ("seatBookingId") REFERENCES "SeatBooking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerBonus" ADD CONSTRAINT "PlayerBonus_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill roundNumber per booking sequentially & cashierAcceptedAt from verifiedAt
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY "seatBookingId" ORDER BY "createdAt" ASC) AS rn
  FROM "ChipRequest"
)
UPDATE "ChipRequest" r
SET "roundNumber" = ranked.rn,
    "cashierAcceptedAt" = COALESCE(r."cashierAcceptedAt", r."verifiedAt")
FROM ranked
WHERE r.id = ranked.id;

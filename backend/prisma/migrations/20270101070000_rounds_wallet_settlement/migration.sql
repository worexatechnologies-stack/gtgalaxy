-- Extend existing enums additively
ALTER TYPE "FinancialLedgerType" ADD VALUE IF NOT EXISTS 'PLAYER_DEPOSIT';
ALTER TYPE "FinancialLedgerType" ADD VALUE IF NOT EXISTS 'TOKEN_ISSUE';
ALTER TYPE "FinancialLedgerType" ADD VALUE IF NOT EXISTS 'TOKEN_RETURN';
ALTER TYPE "FinancialLedgerType" ADD VALUE IF NOT EXISTS 'GAME_WIN';
ALTER TYPE "FinancialLedgerType" ADD VALUE IF NOT EXISTS 'GAME_LOSS';
ALTER TYPE "FinancialLedgerType" ADD VALUE IF NOT EXISTS 'APPROVED_ADJUSTMENT';
ALTER TYPE "FinancialLedgerType" ADD VALUE IF NOT EXISTS 'PROFIT_WITHDRAWAL';
ALTER TYPE "FinancialLedgerType" ADD VALUE IF NOT EXISTS 'FULL_BALANCE_WITHDRAWAL';
ALTER TYPE "FinancialLedgerType" ADD VALUE IF NOT EXISTS 'CASH_PAYOUT';
ALTER TYPE "FinancialLedgerType" ADD VALUE IF NOT EXISTS 'WALLET_PAYOUT';
ALTER TYPE "FinancialLedgerType" ADD VALUE IF NOT EXISTS 'WALLET_CREDIT';
ALTER TYPE "FinancialLedgerType" ADD VALUE IF NOT EXISTS 'REVERSAL';

ALTER TYPE "WithdrawalCategory" ADD VALUE IF NOT EXISTS 'PROFIT_ONLY';
ALTER TYPE "WithdrawalCategory" ADD VALUE IF NOT EXISTS 'FULL_BALANCE';

ALTER TYPE "WithdrawalStatus" ADD VALUE IF NOT EXISTS 'PAID_CASH';
ALTER TYPE "WithdrawalStatus" ADD VALUE IF NOT EXISTS 'WALLET_CREDITED';
ALTER TYPE "WithdrawalStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';

ALTER TYPE "WithdrawalMethod" ADD VALUE IF NOT EXISTS 'WALLET';

DO $$ BEGIN
  CREATE TYPE "PlayerRoundOutcome" AS ENUM ('WIN', 'LOSS', 'DRAW');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "PlayerRoundStatus" AS ENUM ('VERIFIED', 'ADJUSTED', 'VOIDED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "WalletTxType" AS ENUM ('WALLET_CREDIT', 'WALLET_DEBIT', 'REVERSAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Extend WithdrawalSettlement with mutually exclusive Cash vs Wallet payout tracking
ALTER TABLE "WithdrawalSettlement"
  ADD COLUMN IF NOT EXISTS "cashReceivedFromGrInr" INTEGER,
  ADD COLUMN IF NOT EXISTS "cashPaidToPlayerInr" INTEGER,
  ADD COLUMN IF NOT EXISTS "walletCreditedInr" INTEGER,
  ADD COLUMN IF NOT EXISTS "walletTxId" TEXT,
  ADD COLUMN IF NOT EXISTS "remainingBalanceAfterInr" INTEGER,
  ADD COLUMN IF NOT EXISTS "returnedChipBreakdown" JSONB,
  ADD COLUMN IF NOT EXISTS "sessionClosedAt" TIMESTAMP(3);

-- Player-wise immutable game round WIN / LOSS / DRAW table
CREATE TABLE IF NOT EXISTS "PlayerGameRound" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "roundCode" TEXT NOT NULL,
  "seatBookingId" UUID NOT NULL,
  "playerId" UUID NOT NULL,
  "tableId" TEXT NOT NULL,
  "tableLabel" TEXT NOT NULL,
  "grId" UUID NOT NULL,
  "grName" TEXT NOT NULL,
  "dealerId" UUID,
  "dealerName" TEXT,
  "roundNumber" INTEGER NOT NULL,
  "outcome" "PlayerRoundOutcome" NOT NULL,
  "winTokens" INTEGER NOT NULL DEFAULT 0,
  "lossTokens" INTEGER NOT NULL DEFAULT 0,
  "winAmountInr" INTEGER NOT NULL DEFAULT 0,
  "lossAmountInr" INTEGER NOT NULL DEFAULT 0,
  "netTokens" INTEGER NOT NULL,
  "netAmountInr" INTEGER NOT NULL,
  "status" "PlayerRoundStatus" NOT NULL DEFAULT 'VERIFIED',
  "adjustmentOfId" UUID,
  "reason" TEXT,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PlayerGameRound_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PlayerGameRound_roundCode_key" UNIQUE ("roundCode"),
  CONSTRAINT "PlayerGameRound_seatBookingId_fkey" FOREIGN KEY ("seatBookingId") REFERENCES "SeatBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PlayerGameRound_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PlayerGameRound_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "ClubTable"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PlayerGameRound_grId_fkey" FOREIGN KEY ("grId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PlayerGameRound_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "PlayerGameRound_playerId_createdAt_idx" ON "PlayerGameRound"("playerId", "createdAt");
CREATE INDEX IF NOT EXISTS "PlayerGameRound_seatBookingId_roundNumber_idx" ON "PlayerGameRound"("seatBookingId", "roundNumber");
CREATE INDEX IF NOT EXISTS "PlayerGameRound_grId_createdAt_idx" ON "PlayerGameRound"("grId", "createdAt");
CREATE INDEX IF NOT EXISTS "PlayerGameRound_status_createdAt_idx" ON "PlayerGameRound"("status", "createdAt");

-- Separate Player Wallet balance (independent of game token settlement balance!)
CREATE TABLE IF NOT EXISTS "PlayerWalletAccount" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "balanceInr" INTEGER NOT NULL DEFAULT 0,
  "totalCreditedInr" INTEGER NOT NULL DEFAULT 0,
  "totalDebitedInr" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PlayerWalletAccount_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PlayerWalletAccount_userId_key" UNIQUE ("userId"),
  CONSTRAINT "PlayerWalletAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "PlayerWalletTransaction" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "txCode" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "userId" UUID NOT NULL,
  "settlementId" UUID,
  "type" "WalletTxType" NOT NULL,
  "amountInr" INTEGER NOT NULL,
  "balanceAfterInr" INTEGER NOT NULL,
  "note" TEXT,
  "actorId" UUID,
  "actorName" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PlayerWalletTransaction_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PlayerWalletTransaction_txCode_key" UNIQUE ("txCode"),
  CONSTRAINT "PlayerWalletTransaction_idempotencyKey_key" UNIQUE ("idempotencyKey"),
  CONSTRAINT "PlayerWalletTransaction_settlementId_key" UNIQUE ("settlementId"),
  CONSTRAINT "PlayerWalletTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "PlayerWalletTransaction_userId_createdAt_idx" ON "PlayerWalletTransaction"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "PlayerWalletTransaction_createdAt_idx" ON "PlayerWalletTransaction"("createdAt");

-- Add WITHDRAWAL_DEBIT to PlayerBalanceTxType
ALTER TYPE "PlayerBalanceTxType" ADD VALUE IF NOT EXISTS 'WITHDRAWAL_DEBIT';

-- New enums for centralized financial accounting ledger, GR-verified game sessions, and withdrawal settlements
DO $$ BEGIN
  CREATE TYPE "FinancialLedgerType" AS ENUM (
    'DEPOSIT_PENDING',
    'DEPOSIT_VERIFIED',
    'DEPOSIT_REJECTED',
    'DEPOSIT_CANCELLED',
    'BALANCE_BUYIN_DEBIT',
    'BALANCE_BUYIN_REVERSAL',
    'CHIP_ISSUED',
    'CHIP_HANDED_TO_PLAYER',
    'CHIP_RETURN_REQUESTED',
    'CHIP_RETURN_VERIFIED',
    'CHIP_RETURN_DISCREPANCY',
    'GAME_RESULT_VERIFIED',
    'GAME_RESULT_SUPERSEDED',
    'WITHDRAWAL_REQUESTED',
    'WITHDRAWAL_APPROVED',
    'WITHDRAWAL_PAID',
    'WITHDRAWAL_FAILED',
    'WITHDRAWAL_REJECTED',
    'BONUS_CREDITED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "FinancialLedgerStatus" AS ENUM (
    'PENDING',
    'VERIFIED',
    'ISSUED',
    'COMPLETED',
    'FAILED',
    'REJECTED',
    'CANCELLED',
    'HOLD',
    'SUPERSEDED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "GameSessionResultType" AS ENUM (
    'PROFIT',
    'LOSS',
    'NO_PROFIT_NO_LOSS'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "GameSessionResultStatus" AS ENUM (
    'VERIFIED',
    'SUPERSEDED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "WithdrawalCategory" AS ENUM (
    'REMAINING_BALANCE',
    'VERIFIED_WINNINGS'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "WithdrawalStatus" AS ENUM (
    'PENDING',
    'APPROVED',
    'PAID',
    'FAILED',
    'REJECTED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "WithdrawalMethod" AS ENUM (
    'CASH',
    'UPI',
    'BANK_TRANSFER'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- GR-verified game session opening & closing token results
CREATE TABLE IF NOT EXISTS "GameSessionResult" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "sessionCode" TEXT NOT NULL,
  "seatBookingId" UUID NOT NULL,
  "playerId" UUID NOT NULL,
  "tableId" TEXT NOT NULL,
  "tableLabel" TEXT NOT NULL,
  "grId" UUID NOT NULL,
  "grName" TEXT NOT NULL,
  "dealerId" UUID,
  "dealerName" TEXT,
  "openingTokens" INTEGER NOT NULL,
  "closingTokens" INTEGER NOT NULL,
  "netTokens" INTEGER NOT NULL,
  "netResultInr" INTEGER NOT NULL,
  "resultType" "GameSessionResultType" NOT NULL,
  "status" "GameSessionResultStatus" NOT NULL DEFAULT 'VERIFIED',
  "supersededById" UUID,
  "note" TEXT,
  "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GameSessionResult_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GameSessionResult_sessionCode_key" UNIQUE ("sessionCode"),
  CONSTRAINT "GameSessionResult_seatBookingId_fkey" FOREIGN KEY ("seatBookingId") REFERENCES "SeatBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "GameSessionResult_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "GameSessionResult_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "ClubTable"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "GameSessionResult_grId_fkey" FOREIGN KEY ("grId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "GameSessionResult_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "GameSessionResult_playerId_verifiedAt_idx" ON "GameSessionResult"("playerId", "verifiedAt");
CREATE INDEX IF NOT EXISTS "GameSessionResult_seatBookingId_status_idx" ON "GameSessionResult"("seatBookingId", "status");
CREATE INDEX IF NOT EXISTS "GameSessionResult_grId_verifiedAt_idx" ON "GameSessionResult"("grId", "verifiedAt");
CREATE INDEX IF NOT EXISTS "GameSessionResult_status_verifiedAt_idx" ON "GameSessionResult"("status", "verifiedAt");

-- Separate withdrawal settlement tracking (Pending -> Approved -> Paid / Failed / Rejected)
CREATE TABLE IF NOT EXISTS "WithdrawalSettlement" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "settlementCode" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "userId" UUID NOT NULL,
  "seatBookingId" UUID,
  "chipReturnId" UUID,
  "grId" UUID,
  "grName" TEXT,
  "cashierId" UUID,
  "cashierName" TEXT,
  "category" "WithdrawalCategory" NOT NULL,
  "paymentMethod" "WithdrawalMethod" NOT NULL,
  "tokenQty" INTEGER NOT NULL,
  "amountInr" INTEGER NOT NULL,
  "balanceDeducted" BOOLEAN NOT NULL DEFAULT false,
  "status" "WithdrawalStatus" NOT NULL DEFAULT 'PENDING',
  "paymentReference" TEXT,
  "failureReason" TEXT,
  "note" TEXT,
  "approvedAt" TIMESTAMP(3),
  "approvedById" UUID,
  "approvedByName" TEXT,
  "paidAt" TIMESTAMP(3),
  "failedAt" TIMESTAMP(3),
  "rejectedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WithdrawalSettlement_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WithdrawalSettlement_settlementCode_key" UNIQUE ("settlementCode"),
  CONSTRAINT "WithdrawalSettlement_idempotencyKey_key" UNIQUE ("idempotencyKey"),
  CONSTRAINT "WithdrawalSettlement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "WithdrawalSettlement_seatBookingId_fkey" FOREIGN KEY ("seatBookingId") REFERENCES "SeatBooking"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "WithdrawalSettlement_chipReturnId_fkey" FOREIGN KEY ("chipReturnId") REFERENCES "ChipReturnRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "WithdrawalSettlement_grId_fkey" FOREIGN KEY ("grId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "WithdrawalSettlement_cashierId_fkey" FOREIGN KEY ("cashierId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "WithdrawalSettlement_userId_status_createdAt_idx" ON "WithdrawalSettlement"("userId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "WithdrawalSettlement_status_createdAt_idx" ON "WithdrawalSettlement"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "WithdrawalSettlement_category_createdAt_idx" ON "WithdrawalSettlement"("category", "createdAt");

-- Centralized immutable player-wise financial accounting ledger
CREATE TABLE IF NOT EXISTS "FinancialLedgerEntry" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "transactionCode" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "playerId" UUID NOT NULL,
  "grId" UUID,
  "grName" TEXT,
  "dealerId" UUID,
  "dealerName" TEXT,
  "cashierId" UUID,
  "cashierName" TEXT,
  "seatBookingId" UUID,
  "referenceType" TEXT NOT NULL,
  "referenceId" TEXT,
  "referenceCode" TEXT,
  "type" "FinancialLedgerType" NOT NULL,
  "amountInr" INTEGER NOT NULL,
  "tokenQty" INTEGER NOT NULL DEFAULT 0,
  "denominationBreakdown" JSONB,
  "paymentMethod" TEXT,
  "paymentReference" TEXT,
  "status" "FinancialLedgerStatus" NOT NULL,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinancialLedgerEntry_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FinancialLedgerEntry_transactionCode_key" UNIQUE ("transactionCode"),
  CONSTRAINT "FinancialLedgerEntry_idempotencyKey_key" UNIQUE ("idempotencyKey"),
  CONSTRAINT "FinancialLedgerEntry_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "FinancialLedgerEntry_grId_fkey" FOREIGN KEY ("grId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "FinancialLedgerEntry_cashierId_fkey" FOREIGN KEY ("cashierId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "FinancialLedgerEntry_seatBookingId_fkey" FOREIGN KEY ("seatBookingId") REFERENCES "SeatBooking"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "FinancialLedgerEntry_playerId_createdAt_idx" ON "FinancialLedgerEntry"("playerId", "createdAt");
CREATE INDEX IF NOT EXISTS "FinancialLedgerEntry_grId_createdAt_idx" ON "FinancialLedgerEntry"("grId", "createdAt");
CREATE INDEX IF NOT EXISTS "FinancialLedgerEntry_cashierId_createdAt_idx" ON "FinancialLedgerEntry"("cashierId", "createdAt");
CREATE INDEX IF NOT EXISTS "FinancialLedgerEntry_type_createdAt_idx" ON "FinancialLedgerEntry"("type", "createdAt");
CREATE INDEX IF NOT EXISTS "FinancialLedgerEntry_status_createdAt_idx" ON "FinancialLedgerEntry"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "FinancialLedgerEntry_createdAt_idx" ON "FinancialLedgerEntry"("createdAt");

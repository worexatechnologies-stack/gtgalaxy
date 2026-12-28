-- CreateEnum
CREATE TYPE "TokenTransactionType" AS ENUM ('ALLOCATION', 'MOVE_TO_TABLE', 'CHIPS_RECEIVED', 'CHIPS_RETURNED', 'CHIPS_USED', 'TRANSFER_OUT', 'TRANSFER_IN', 'REVERSAL');

-- CreateEnum
CREATE TYPE "TableTokenSessionStatus" AS ENUM ('ACTIVE', 'CLOSED');

-- CreateTable
CREATE TABLE "PlayerTokenBalance" (
    "userId" UUID NOT NULL,
    "totalAllocated" INTEGER NOT NULL DEFAULT 0,
    "availableTokens" INTEGER NOT NULL DEFAULT 0,
    "tokensAtTable" INTEGER NOT NULL DEFAULT 0,
    "tokensUsed" INTEGER NOT NULL DEFAULT 0,
    "tokensReturned" INTEGER NOT NULL DEFAULT 0,
    "totalAmountInr" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlayerTokenBalance_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "PlayerTokenBalance_non_negative" CHECK (
        "totalAllocated" >= 0 AND
        "availableTokens" >= 0 AND
        "tokensAtTable" >= 0 AND
        "tokensUsed" >= 0 AND
        "tokensReturned" >= 0 AND
        "totalAmountInr" >= 0
    )
);

-- CreateTable
CREATE TABLE "TokenAllocation" (
    "id" UUID NOT NULL,
    "seatBookingId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tableId" TEXT NOT NULL,
    "tableLabel" TEXT NOT NULL,
    "receptionistId" UUID NOT NULL,
    "dealerId" UUID,
    "amountInr" INTEGER NOT NULL,
    "conversionRateInr" INTEGER NOT NULL DEFAULT 100,
    "tokensAllocated" INTEGER NOT NULL,
    "paymentReference" TEXT,
    "reconciledAt" TIMESTAMP(3),
    "reconciledById" UUID,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TokenAllocation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TokenAllocation_positive" CHECK ("amountInr" > 0 AND "tokensAllocated" > 0 AND "conversionRateInr" > 0)
);

-- CreateTable
CREATE TABLE "TableTokenSession" (
    "id" UUID NOT NULL,
    "tableId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "seatBookingId" UUID NOT NULL,
    "dealerId" UUID,
    "tokensAtTable" INTEGER NOT NULL DEFAULT 0,
    "status" "TableTokenSessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "TableTokenSession_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TableTokenSession_non_negative" CHECK ("tokensAtTable" >= 0)
);

-- CreateTable
CREATE TABLE "TokenTransaction" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "seatBookingId" UUID,
    "allocationId" UUID,
    "tableId" TEXT,
    "tableLabel" TEXT,
    "receptionistId" UUID,
    "dealerId" UUID,
    "cashierId" UUID,
    "counterpartyUserId" UUID,
    "reversalOfId" UUID,
    "type" "TokenTransactionType" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "amountInr" INTEGER NOT NULL DEFAULT 0,
    "source" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TokenTransaction_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TokenTransaction_positive_qty" CHECK ("quantity" > 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "TokenAllocation_seatBookingId_key" ON "TokenAllocation"("seatBookingId");
CREATE INDEX "TokenAllocation_userId_createdAt_idx" ON "TokenAllocation"("userId", "createdAt");
CREATE INDEX "TokenAllocation_createdAt_idx" ON "TokenAllocation"("createdAt");
CREATE INDEX "TokenAllocation_tableId_idx" ON "TokenAllocation"("tableId");
CREATE INDEX "TokenAllocation_reconciledAt_idx" ON "TokenAllocation"("reconciledAt");

-- CreateIndex
CREATE UNIQUE INDEX "TableTokenSession_seatBookingId_key" ON "TableTokenSession"("seatBookingId");
CREATE INDEX "TableTokenSession_tableId_status_idx" ON "TableTokenSession"("tableId", "status");
CREATE INDEX "TableTokenSession_userId_status_idx" ON "TableTokenSession"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TokenTransaction_reversalOfId_key" ON "TokenTransaction"("reversalOfId");
CREATE INDEX "TokenTransaction_userId_createdAt_idx" ON "TokenTransaction"("userId", "createdAt");
CREATE INDEX "TokenTransaction_tableId_createdAt_idx" ON "TokenTransaction"("tableId", "createdAt");
CREATE INDEX "TokenTransaction_allocationId_idx" ON "TokenTransaction"("allocationId");
CREATE INDEX "TokenTransaction_type_createdAt_idx" ON "TokenTransaction"("type", "createdAt");
CREATE INDEX "TokenTransaction_createdAt_idx" ON "TokenTransaction"("createdAt");

-- AddForeignKey
ALTER TABLE "PlayerTokenBalance" ADD CONSTRAINT "PlayerTokenBalance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TokenAllocation" ADD CONSTRAINT "TokenAllocation_seatBookingId_fkey" FOREIGN KEY ("seatBookingId") REFERENCES "SeatBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TokenAllocation" ADD CONSTRAINT "TokenAllocation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TokenAllocation" ADD CONSTRAINT "TokenAllocation_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "ClubTable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TokenAllocation" ADD CONSTRAINT "TokenAllocation_receptionistId_fkey" FOREIGN KEY ("receptionistId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TokenAllocation" ADD CONSTRAINT "TokenAllocation_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TokenAllocation" ADD CONSTRAINT "TokenAllocation_reconciledById_fkey" FOREIGN KEY ("reconciledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TableTokenSession" ADD CONSTRAINT "TableTokenSession_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "ClubTable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TableTokenSession" ADD CONSTRAINT "TableTokenSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TableTokenSession" ADD CONSTRAINT "TableTokenSession_seatBookingId_fkey" FOREIGN KEY ("seatBookingId") REFERENCES "SeatBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TableTokenSession" ADD CONSTRAINT "TableTokenSession_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TokenTransaction" ADD CONSTRAINT "TokenTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TokenTransaction" ADD CONSTRAINT "TokenTransaction_seatBookingId_fkey" FOREIGN KEY ("seatBookingId") REFERENCES "SeatBooking"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TokenTransaction" ADD CONSTRAINT "TokenTransaction_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "TokenAllocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TokenTransaction" ADD CONSTRAINT "TokenTransaction_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "ClubTable"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TokenTransaction" ADD CONSTRAINT "TokenTransaction_receptionistId_fkey" FOREIGN KEY ("receptionistId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TokenTransaction" ADD CONSTRAINT "TokenTransaction_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TokenTransaction" ADD CONSTRAINT "TokenTransaction_cashierId_fkey" FOREIGN KEY ("cashierId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TokenTransaction" ADD CONSTRAINT "TokenTransaction_counterpartyUserId_fkey" FOREIGN KEY ("counterpartyUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TokenTransaction" ADD CONSTRAINT "TokenTransaction_reversalOfId_fkey" FOREIGN KEY ("reversalOfId") REFERENCES "TokenTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

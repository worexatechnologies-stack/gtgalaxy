-- CreateEnum
CREATE TYPE "ChipReturnStatus" AS ENUM ('PENDING_COUNT', 'DISCREPANCY_HOLD', 'CLOSED', 'REJECTED');

-- CreateTable
CREATE TABLE "ChipIssue" (
    "id" UUID NOT NULL,
    "issueCode" TEXT NOT NULL,
    "chipRequestId" UUID NOT NULL,
    "seatBookingId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tableId" TEXT NOT NULL,
    "tableLabel" TEXT NOT NULL,
    "seatLabels" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "items" JSONB NOT NULL,
    "totalChipValueInr" INTEGER NOT NULL,
    "totalChipCount" INTEGER NOT NULL,
    "physicalCountConfirmed" BOOLEAN NOT NULL DEFAULT true,
    "issuedById" UUID NOT NULL,
    "issuedByName" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChipIssue_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ChipIssue_totalChipValueInr_pos" CHECK ("totalChipValueInr" > 0),
    CONSTRAINT "ChipIssue_totalChipCount_pos" CHECK ("totalChipCount" > 0)
);

-- CreateTable
CREATE TABLE "ChipReturnRequest" (
    "id" UUID NOT NULL,
    "returnCode" TEXT NOT NULL,
    "seatBookingId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tableId" TEXT NOT NULL,
    "tableLabel" TEXT NOT NULL,
    "seatLabels" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "dealerId" UUID NOT NULL,
    "dealerName" TEXT NOT NULL,
    "dealerItems" JSONB NOT NULL,
    "dealerTotalInr" INTEGER NOT NULL,
    "dealerTotalCount" INTEGER NOT NULL,
    "dealerNote" TEXT,
    "issuedTotalInr" INTEGER NOT NULL DEFAULT 0,
    "countedItems" JSONB,
    "countedTotalInr" INTEGER,
    "countedTotalCount" INTEGER,
    "discrepancyInr" INTEGER,
    "hasDenomMismatch" BOOLEAN NOT NULL DEFAULT false,
    "discrepancyNote" TEXT,
    "eligibleAmountInr" INTEGER NOT NULL DEFAULT 0,
    "cashRedemptionAuthorized" BOOLEAN NOT NULL DEFAULT false,
    "status" "ChipReturnStatus" NOT NULL DEFAULT 'PENDING_COUNT',
    "reconciledById" UUID,
    "reconciledByName" TEXT,
    "reconciledAt" TIMESTAMP(3),
    "supervisorApprovedById" UUID,
    "supervisorApprovedByName" TEXT,
    "supervisorApprovedAt" TIMESTAMP(3),
    "supervisorNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChipReturnRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ChipReturnRequest_dealerTotalInr_pos" CHECK ("dealerTotalInr" > 0),
    CONSTRAINT "ChipReturnRequest_dealerTotalCount_pos" CHECK ("dealerTotalCount" > 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "ChipIssue_issueCode_key" ON "ChipIssue"("issueCode");
CREATE UNIQUE INDEX "ChipIssue_chipRequestId_key" ON "ChipIssue"("chipRequestId");
CREATE INDEX "ChipIssue_seatBookingId_createdAt_idx" ON "ChipIssue"("seatBookingId", "createdAt");
CREATE INDEX "ChipIssue_userId_createdAt_idx" ON "ChipIssue"("userId", "createdAt");
CREATE INDEX "ChipIssue_createdAt_idx" ON "ChipIssue"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ChipReturnRequest_returnCode_key" ON "ChipReturnRequest"("returnCode");
CREATE INDEX "ChipReturnRequest_seatBookingId_createdAt_idx" ON "ChipReturnRequest"("seatBookingId", "createdAt");
CREATE INDEX "ChipReturnRequest_userId_createdAt_idx" ON "ChipReturnRequest"("userId", "createdAt");
CREATE INDEX "ChipReturnRequest_status_createdAt_idx" ON "ChipReturnRequest"("status", "createdAt");
CREATE INDEX "ChipReturnRequest_createdAt_idx" ON "ChipReturnRequest"("createdAt");

-- AddForeignKey
ALTER TABLE "ChipIssue" ADD CONSTRAINT "ChipIssue_chipRequestId_fkey" FOREIGN KEY ("chipRequestId") REFERENCES "ChipRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChipIssue" ADD CONSTRAINT "ChipIssue_seatBookingId_fkey" FOREIGN KEY ("seatBookingId") REFERENCES "SeatBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChipIssue" ADD CONSTRAINT "ChipIssue_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChipIssue" ADD CONSTRAINT "ChipIssue_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "ClubTable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChipIssue" ADD CONSTRAINT "ChipIssue_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChipReturnRequest" ADD CONSTRAINT "ChipReturnRequest_seatBookingId_fkey" FOREIGN KEY ("seatBookingId") REFERENCES "SeatBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChipReturnRequest" ADD CONSTRAINT "ChipReturnRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChipReturnRequest" ADD CONSTRAINT "ChipReturnRequest_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "ClubTable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChipReturnRequest" ADD CONSTRAINT "ChipReturnRequest_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChipReturnRequest" ADD CONSTRAINT "ChipReturnRequest_reconciledById_fkey" FOREIGN KEY ("reconciledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ChipReturnRequest" ADD CONSTRAINT "ChipReturnRequest_supervisorApprovedById_fkey" FOREIGN KEY ("supervisorApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

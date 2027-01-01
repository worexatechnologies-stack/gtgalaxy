-- CreateEnum
CREATE TYPE "ChipPaymentMethod" AS ENUM ('CASH', 'UPI');

-- CreateEnum
CREATE TYPE "ChipRequestStatus" AS ENUM ('PENDING', 'PAYMENT_VERIFIED', 'PAYMENT_REJECTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "ChipRequest" (
    "id" UUID NOT NULL,
    "requestCode" TEXT NOT NULL,
    "seatBookingId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tableId" TEXT NOT NULL,
    "tableLabel" TEXT NOT NULL,
    "seatLabels" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isExtraRequest" BOOLEAN NOT NULL DEFAULT false,
    "requestedAmountInr" INTEGER NOT NULL,
    "items" JSONB NOT NULL,
    "totalChipValueInr" INTEGER NOT NULL,
    "totalChipCount" INTEGER NOT NULL,
    "paymentMethod" "ChipPaymentMethod" NOT NULL,
    "paymentReference" TEXT,
    "givenAt" TIMESTAMP(3),
    "note" TEXT,
    "status" "ChipRequestStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" UUID NOT NULL,
    "requestedByName" TEXT NOT NULL,
    "verifiedById" UUID,
    "verifiedByName" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "verificationNote" TEXT,
    "cancelledById" UUID,
    "cancelledByName" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChipRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ChipRequest_requestedAmountInr_pos" CHECK ("requestedAmountInr" > 0),
    CONSTRAINT "ChipRequest_totalChipValueInr_pos" CHECK ("totalChipValueInr" > 0),
    CONSTRAINT "ChipRequest_totalChipCount_pos" CHECK ("totalChipCount" > 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "ChipRequest_requestCode_key" ON "ChipRequest"("requestCode");
CREATE INDEX "ChipRequest_seatBookingId_createdAt_idx" ON "ChipRequest"("seatBookingId", "createdAt");
CREATE INDEX "ChipRequest_userId_createdAt_idx" ON "ChipRequest"("userId", "createdAt");
CREATE INDEX "ChipRequest_status_createdAt_idx" ON "ChipRequest"("status", "createdAt");
CREATE INDEX "ChipRequest_createdAt_idx" ON "ChipRequest"("createdAt");

-- AddForeignKey
ALTER TABLE "ChipRequest" ADD CONSTRAINT "ChipRequest_seatBookingId_fkey" FOREIGN KEY ("seatBookingId") REFERENCES "SeatBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChipRequest" ADD CONSTRAINT "ChipRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChipRequest" ADD CONSTRAINT "ChipRequest_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "ClubTable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChipRequest" ADD CONSTRAINT "ChipRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChipRequest" ADD CONSTRAINT "ChipRequest_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ChipRequest" ADD CONSTRAINT "ChipRequest_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

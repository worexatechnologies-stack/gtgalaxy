CREATE TABLE IF NOT EXISTS "DealerTip" (
    "id" UUID NOT NULL,
    "tipCode" TEXT NOT NULL,
    "dealerId" UUID NOT NULL,
    "dealerCode" TEXT NOT NULL,
    "dealerName" TEXT NOT NULL,
    "playerId" UUID NOT NULL,
    "playerCode" TEXT NOT NULL,
    "playerName" TEXT NOT NULL,
    "seatBookingId" UUID,
    "tableId" TEXT,
    "tableLabel" TEXT NOT NULL,
    "seatLabel" TEXT,
    "amountChips" INTEGER NOT NULL,
    "note" TEXT,
    "dateKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DealerTip_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "DealerTip_tipCode_key" ON "DealerTip"("tipCode");
CREATE INDEX IF NOT EXISTS "DealerTip_dateKey_createdAt_idx" ON "DealerTip"("dateKey", "createdAt");
CREATE INDEX IF NOT EXISTS "DealerTip_dealerId_dateKey_idx" ON "DealerTip"("dealerId", "dateKey");
CREATE INDEX IF NOT EXISTS "DealerTip_playerId_createdAt_idx" ON "DealerTip"("playerId", "createdAt");
CREATE INDEX IF NOT EXISTS "DealerTip_tableId_createdAt_idx" ON "DealerTip"("tableId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "DealerTip" ADD CONSTRAINT "DealerTip_dealerId_fkey"
    FOREIGN KEY ("dealerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DealerTip" ADD CONSTRAINT "DealerTip_playerId_fkey"
    FOREIGN KEY ("playerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DealerTip" ADD CONSTRAINT "DealerTip_tableId_fkey"
    FOREIGN KEY ("tableId") REFERENCES "ClubTable"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

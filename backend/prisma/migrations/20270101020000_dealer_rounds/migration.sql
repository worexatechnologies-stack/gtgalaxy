CREATE TABLE IF NOT EXISTS "DealerGameRound" (
    "id" UUID NOT NULL,
    "dealerId" UUID NOT NULL,
    "dealerName" TEXT NOT NULL,
    "dealerCode" TEXT NOT NULL,
    "tableId" TEXT,
    "tableLabel" TEXT,
    "roundNumber" INTEGER NOT NULL,
    "dateKey" TEXT NOT NULL,
    "dayOfWeek" TEXT NOT NULL,
    "note" TEXT,
    "playedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isUndone" BOOLEAN NOT NULL DEFAULT false,
    "undoneAt" TIMESTAMP(3),
    "undoneByName" TEXT,

    CONSTRAINT "DealerGameRound_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "DealerGameRound_dealerId_dateKey_playedAt_idx"
  ON "DealerGameRound"("dealerId", "dateKey", "playedAt");

CREATE INDEX IF NOT EXISTS "DealerGameRound_dateKey_playedAt_idx"
  ON "DealerGameRound"("dateKey", "playedAt");

CREATE INDEX IF NOT EXISTS "DealerGameRound_playedAt_idx"
  ON "DealerGameRound"("playedAt");

DO $$ BEGIN
  ALTER TABLE "DealerGameRound"
    ADD CONSTRAINT "DealerGameRound_dealerId_fkey"
    FOREIGN KEY ("dealerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "DealerGameRound"
    ADD CONSTRAINT "DealerGameRound_tableId_fkey"
    FOREIGN KEY ("tableId") REFERENCES "ClubTable"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

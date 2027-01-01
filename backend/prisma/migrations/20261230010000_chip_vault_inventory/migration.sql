-- Physical Chip Denominations Vault Inventory (6 official denominations)
-- Enforces non-negative stock at the database level and tracks damaged/missing separately.
-- Cash redemption & refunds are disabled by default until legally approved.

CREATE TYPE "ChipVaultTxType" AS ENUM (
  'RESTOCK',
  'ISSUE_TO_PLAYER',
  'ALLOCATE_TO_DEALER',
  'RETURN_FROM_PLAYER',
  'RETURN_FROM_DEALER',
  'MARK_DAMAGED',
  'MARK_MISSING',
  'RECOVER_MISSING',
  'REQUEST_LOG'
);

CREATE TABLE "ChipInventory" (
  "denomination" INTEGER NOT NULL,
  "colorName" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "isBigCoin" BOOLEAN NOT NULL DEFAULT false,
  "availableQty" INTEGER NOT NULL DEFAULT 0,
  "issuedToPlayersQty" INTEGER NOT NULL DEFAULT 0,
  "allocatedToDealersQty" INTEGER NOT NULL DEFAULT 0,
  "returnedQty" INTEGER NOT NULL DEFAULT 0,
  "damagedQty" INTEGER NOT NULL DEFAULT 0,
  "missingQty" INTEGER NOT NULL DEFAULT 0,
  "updatedById" UUID,
  "updatedByName" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ChipInventory_pkey" PRIMARY KEY ("denomination"),
  CONSTRAINT "ChipInventory_availableQty_nonneg" CHECK ("availableQty" >= 0),
  CONSTRAINT "ChipInventory_issuedToPlayersQty_nonneg" CHECK ("issuedToPlayersQty" >= 0),
  CONSTRAINT "ChipInventory_allocatedToDealersQty_nonneg" CHECK ("allocatedToDealersQty" >= 0),
  CONSTRAINT "ChipInventory_returnedQty_nonneg" CHECK ("returnedQty" >= 0),
  CONSTRAINT "ChipInventory_damagedQty_nonneg" CHECK ("damagedQty" >= 0),
  CONSTRAINT "ChipInventory_missingQty_nonneg" CHECK ("missingQty" >= 0)
);

CREATE TABLE "ChipVaultTransaction" (
  "id" UUID NOT NULL,
  "denomination" INTEGER NOT NULL,
  "type" "ChipVaultTxType" NOT NULL,
  "quantity" INTEGER NOT NULL,
  "source" TEXT,
  "totalValueInr" INTEGER NOT NULL,
  "paymentStatus" TEXT NOT NULL DEFAULT 'NOT_APPLICABLE',
  "actorId" UUID,
  "actorName" TEXT NOT NULL,
  "actorRole" TEXT NOT NULL,
  "playerUserId" UUID,
  "playerName" TEXT,
  "dealerUserId" UUID,
  "dealerName" TEXT,
  "tableId" TEXT,
  "tableLabel" TEXT,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ChipVaultTransaction_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ChipVaultTransaction_quantity_pos" CHECK ("quantity" > 0)
);

CREATE INDEX "ChipVaultTransaction_denomination_createdAt_idx" ON "ChipVaultTransaction"("denomination", "createdAt");
CREATE INDEX "ChipVaultTransaction_type_createdAt_idx" ON "ChipVaultTransaction"("type", "createdAt");
CREATE INDEX "ChipVaultTransaction_createdAt_idx" ON "ChipVaultTransaction"("createdAt");

CREATE TABLE "ChipVaultCompliance" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "cashRedemptionEnabled" BOOLEAN NOT NULL DEFAULT false,
  "refundsEnabled" BOOLEAN NOT NULL DEFAULT false,
  "legalApprovalNote" TEXT,
  "approvedAt" TIMESTAMP(3),
  "updatedById" UUID,
  "updatedByName" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ChipVaultCompliance_pkey" PRIMARY KEY ("id")
);

-- Seed all 6 official physical chip denominations
INSERT INTO "ChipInventory" ("denomination", "colorName", "label", "isBigCoin")
VALUES
  (50, 'Black', '₹50 Chip', false),
  (100, 'White', '₹100 Chip', false),
  (500, 'Blue', '₹500 Chip', false),
  (1000, 'Green', '₹1,000 Chip', false),
  (5000, 'Pink', '₹5,000 Chip', false),
  (25000, 'Purple', '₹25,000 Big Coin', true)
ON CONFLICT ("denomination") DO NOTHING;

-- Compliance default: cash redemption & refunds strictly disabled
INSERT INTO "ChipVaultCompliance" ("id", "cashRedemptionEnabled", "refundsEnabled")
VALUES ('default', false, false)
ON CONFLICT ("id") DO NOTHING;

-- CreateTable
CREATE TABLE "MenuSnapshot" (
    "version" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "itemCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MenuSnapshot_pkey" PRIMARY KEY ("version")
);

-- CreateIndex
CREATE INDEX "MenuSnapshot_createdAt_idx" ON "MenuSnapshot"("createdAt");

CREATE TABLE "MemberKycDocument" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "field" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MemberKycDocument_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MemberKycDocument_applicationId_field_key"
ON "MemberKycDocument"("applicationId", "field");

CREATE INDEX "MemberKycDocument_applicationId_idx"
ON "MemberKycDocument"("applicationId");

ALTER TABLE "MemberKycDocument"
ADD CONSTRAINT "MemberKycDocument_applicationId_fkey"
FOREIGN KEY ("applicationId") REFERENCES "MemberKycApplication"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

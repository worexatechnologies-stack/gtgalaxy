-- Migrate legacy poker@* staff emails to @gtgalaxy.com (idempotent, conflict-safe).
UPDATE "User"
SET "email" = 'admin@gtgalaxy.com', "updatedAt" = CURRENT_TIMESTAMP
WHERE "email" = 'poker@admin.com'
  AND NOT EXISTS (SELECT 1 FROM "User" WHERE "email" = 'admin@gtgalaxy.com');

UPDATE "User"
SET "email" = 'reception@gtgalaxy.com', "updatedAt" = CURRENT_TIMESTAMP
WHERE "email" = 'poker@reception.com'
  AND NOT EXISTS (SELECT 1 FROM "User" WHERE "email" = 'reception@gtgalaxy.com');

UPDATE "User"
SET "email" = 'kitchen@gtgalaxy.com', "updatedAt" = CURRENT_TIMESTAMP
WHERE "email" = 'poker@kitchen.com'
  AND NOT EXISTS (SELECT 1 FROM "User" WHERE "email" = 'kitchen@gtgalaxy.com');

-- Per-user viewed timestamps for WhatsApp-style sidebar pending badges.
-- Never deletes or alters any underlying pending record.
CREATE TABLE IF NOT EXISTS "SidebarBadgeState" (
  "userId" UUID NOT NULL,
  "menuKey" TEXT NOT NULL,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SidebarBadgeState_pkey" PRIMARY KEY ("userId", "menuKey"),
  CONSTRAINT "SidebarBadgeState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "SidebarBadgeState_userId_idx" ON "SidebarBadgeState"("userId");

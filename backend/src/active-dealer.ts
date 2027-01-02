import type { Prisma } from "@prisma/client";
import type { PrismaService } from "./prisma.service";

export function todayIstDateKey(at = new Date()): string {
  const ist = new Date(at.getTime() + 330 * 60 * 1000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export interface ActiveTableDealer {
  dealerId: string;
  dealerName: string;
  dealerCode: string;
  lastRoundAt: Date;
}

/**
 * Resolves the latest non-undone dealer who tapped a round on a given table for an IST dateKey.
 * Falls back to null when no dealer round has been tapped on that table that day.
 */
export async function resolveActiveDealerForTable(
  db: Prisma.TransactionClient | PrismaService,
  tableId: string | null | undefined,
  dateKey = todayIstDateKey()
): Promise<ActiveTableDealer | null> {
  if (!tableId) return null;
  const row = await db.dealerGameRound.findFirst({
    where: { tableId, dateKey, isUndone: false },
    orderBy: { playedAt: "desc" },
    select: {
      dealerId: true,
      dealerName: true,
      dealerCode: true,
      playedAt: true,
    },
  });
  if (!row) return null;
  return {
    dealerId: row.dealerId,
    dealerName: row.dealerName,
    dealerCode: row.dealerCode,
    lastRoundAt: row.playedAt,
  };
}

/**
 * Returns a map of tableId -> latest active dealer sitting at that table for the given IST dateKey.
 */
export async function resolveActiveDealersMap(
  db: Prisma.TransactionClient | PrismaService,
  dateKey = todayIstDateKey()
): Promise<Map<string, ActiveTableDealer>> {
  const rows = await db.dealerGameRound.findMany({
    where: { dateKey, isUndone: false, tableId: { not: null } },
    orderBy: { playedAt: "desc" },
    select: {
      tableId: true,
      dealerId: true,
      dealerName: true,
      dealerCode: true,
      playedAt: true,
    },
    take: 500,
  });
  const map = new Map<string, ActiveTableDealer>();
  for (const row of rows) {
    if (!row.tableId || map.has(row.tableId)) continue;
    map.set(row.tableId, {
      dealerId: row.dealerId,
      dealerName: row.dealerName,
      dealerCode: row.dealerCode,
      lastRoundAt: row.playedAt,
    });
  }
  return map;
}

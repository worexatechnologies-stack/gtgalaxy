import type { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

export type WaitlistPromotionResult = {
  entryId: string;
  bookingId: string;
  memberId: string;
  memberName: string;
  tableId: string;
  tableLabel: string;
  zone: "VIP" | "NORMAL";
  chairId: string;
  chairLabel: string;
};

/**
 * Atomically promotes the next eligible waiting-list member (FIFO Queue #1)
 * into a just-released chair inside the caller's Prisma transaction.
 */
export async function promoteNextWaitlistForChair(
  tx: Prisma.TransactionClient,
  params: {
    tableId: string;
    chairId: string;
    chairLabel: string;
    zone: "VIP" | "NORMAL";
    tableLabel: string;
    actorId: string;
    actorName: string;
    now?: Date;
  }
): Promise<WaitlistPromotionResult | null> {
  const now = params.now ?? new Date();

  await tx.$queryRaw`SELECT "id" FROM "ClubTable" WHERE "id" = ${params.tableId} FOR UPDATE`;

  const table = await tx.clubTable.findUnique({
    where: { id: params.tableId },
    select: { id: true, active: true, name: true, zone: true },
  });
  if (!table?.active) return null;

  const occupied = await tx.seatBookingChair.findFirst({
    where: { activeKey: params.chairId },
    select: { id: true },
  });
  if (occupied) return null;

  const candidates = await tx.tableWaitlistEntry.findMany({
    where: {
      tableId: params.tableId,
      status: "WAITING",
      // Match players waiting specifically for this chair OR any seat on this table
      OR: [{ chairId: null }, { chairId: params.chairId }],
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: {
      user: { select: { id: true, fullName: true, role: true } },
    },
    take: 25,
  });

  for (const candidate of candidates) {
    if (candidate.user.role !== "PLAYER") {
      await tx.tableWaitlistEntry.update({
        where: { id: candidate.id },
        data: { status: "CANCELLED", cancelledAt: now },
      });
      continue;
    }

    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${candidate.userId}::uuid FOR UPDATE`;

    const existingBooking = await tx.seatBooking.findFirst({
      where: {
        userId: candidate.userId,
        checkedOutAt: null,
        chairs: { some: { activeKey: { not: null } } },
      },
      select: { id: true },
    });

    if (existingBooking) {
      await tx.tableWaitlistEntry.update({
        where: { id: candidate.id },
        data: { status: "CANCELLED", cancelledAt: now },
      });
      continue;
    }

    // Re-check waitlist entry status under row lock to avoid double promotion.
    const claimed = await tx.tableWaitlistEntry.updateMany({
      where: { id: candidate.id, status: "WAITING" },
      data: {
        status: "PROMOTED",
        promotedAt: now,
        promotedChairLabel: params.chairLabel,
      },
    });
    if (!claimed.count) continue;

    const bookingId = randomUUID();
    const resolvedTableLabel = params.tableLabel || table.name;
    const resolvedZone = params.zone || table.zone;

    await tx.seatBooking.create({
      data: {
        id: bookingId,
        userId: candidate.userId,
        zone: resolvedZone,
        tableId: params.tableId,
        tableLabel: resolvedTableLabel,
        totalFoodAmount: 0,
        status: "APPROVED",
        createdAt: now,
        chairs: {
          create: {
            id: randomUUID(),
            chairId: params.chairId,
            chairLabel: params.chairLabel,
            activeKey: params.chairId,
          },
        },
      },
    });

    await tx.tableWaitlistEntry.update({
      where: { id: candidate.id },
      data: { promotedBookingId: bookingId },
    });

    // Clear any other open waiting-list rows for this same player.
    await tx.tableWaitlistEntry.updateMany({
      where: {
        userId: candidate.userId,
        status: "WAITING",
        id: { not: candidate.id },
      },
      data: { status: "CANCELLED", cancelledAt: now },
    });

    await tx.checkInAuditLog.create({
      data: {
        tableRequestId: bookingId,
        memberId: candidate.userId,
        actorId: params.actorId,
        actorName: params.actorName,
        action: "WAITLIST_PROMOTED",
        details: candidate.chairLabel
          ? `Auto-assigned requested seat ${params.chairLabel} on ${resolvedTableLabel} from seat-specific waiting list.`
          : `Auto-assigned ${params.chairLabel} on ${resolvedTableLabel} from waiting list (Queue #1).`,
      },
    });

    return {
      entryId: candidate.id,
      bookingId,
      memberId: candidate.userId,
      memberName: candidate.user.fullName || "Club Member",
      tableId: params.tableId,
      tableLabel: resolvedTableLabel,
      zone: resolvedZone,
      chairId: params.chairId,
      chairLabel: params.chairLabel,
    };
  }

  return null;
}

export async function getWaitlistPosition(
  tx: Prisma.TransactionClient,
  entry: { id: string; tableId: string; chairId?: string | null; createdAt: Date }
): Promise<{ queuePosition: number; totalWaiting: number }> {
  const scope = entry.chairId
    ? { tableId: entry.tableId, chairId: entry.chairId, status: "WAITING" as const }
    : { tableId: entry.tableId, chairId: null, status: "WAITING" as const };
  const [aheadCount, totalWaiting] = await Promise.all([
    tx.tableWaitlistEntry.count({
      where: {
        ...scope,
        OR: [
          { createdAt: { lt: entry.createdAt } },
          { createdAt: entry.createdAt, id: { lte: entry.id } },
        ],
      },
    }),
    tx.tableWaitlistEntry.count({ where: scope }),
  ]);
  return { queuePosition: aheadCount, totalWaiting };
}

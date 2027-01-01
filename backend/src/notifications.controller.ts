import {
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "./prisma.service";
import { AuthRequest, SessionGuard } from "./security";

function scopeForUser(user: AuthRequest["user"]): Prisma.NotificationWhereInput {
  if (user.role === "PLAYER") {
    return { recipientUserId: user.id };
  }
  if (user.role === "SUPER_ADMIN") {
    return {
      OR: [
        { recipientUserId: user.id },
        { recipientRole: { in: ["SUPER_ADMIN", "KITCHEN_STAFF"] } },
      ],
    };
  }
  return {
    OR: [{ recipientUserId: user.id }, { recipientRole: user.role }],
  };
}

function visibleWhereForUser(user: AuthRequest["user"]): Prisma.NotificationWhereInput {
  return {
    AND: [
      scopeForUser(user),
      {
        NOT: {
          reads: {
            some: {
              userId: user.id,
              dismissedAt: { not: null },
            },
          },
        },
      },
    ],
  };
}

@Controller("api/notifications")
@UseGuards(SessionGuard)
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Req() request: AuthRequest) {
    // Super Admin uses live Cashier & GR dashboards directly — zero notification spam
    if (request.user.role === "SUPER_ADMIN") {
      return { notifications: [], unreadCount: 0 };
    }
    const where = visibleWhereForUser(request.user);
    const rows = await this.prisma.notification.findMany({
      where,
      include: {
        reads: {
          where: { userId: request.user.id },
          select: { userId: true, dismissedAt: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 40,
    });

    const notifications = rows.map((row) => ({
      id: row.id,
      category: row.category,
      type: row.type,
      title: row.title,
      message: row.message,
      href: row.href,
      orderId: row.orderId,
      unread: row.reads.length === 0,
      createdAt: row.createdAt.toISOString(),
    }));

    return {
      notifications,
      unreadCount: notifications.filter((item) => item.unread).length,
    };
  }

  @Post(":id/read")
  async markRead(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() request: AuthRequest
  ) {
    const visible = await this.prisma.notification.findFirst({
      where: {
        id,
        ...visibleWhereForUser(request.user),
      },
      select: { id: true },
    });
    if (!visible) {
      throw new NotFoundException("Notification not found.");
    }

    await this.prisma.notificationRead.upsert({
      where: {
        notificationId_userId: {
          notificationId: id,
          userId: request.user.id,
        },
      },
      create: {
        notificationId: id,
        userId: request.user.id,
      },
      update: {},
    });

    return { success: true };
  }

  @Post("read-all")
  async markAllRead(@Req() request: AuthRequest) {
    if (request.user.role === "SUPER_ADMIN") {
      return { success: true, markedCount: 0 };
    }
    const rows = await this.prisma.notification.findMany({
      where: visibleWhereForUser(request.user),
      select: { id: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    if (rows.length > 0) {
      await this.prisma.notificationRead.createMany({
        data: rows.map((row) => ({
          notificationId: row.id,
          userId: request.user.id,
        })),
        skipDuplicates: true,
      });
    }

    return { success: true, markedCount: rows.length };
  }

  @Delete(":id")
  async removeOne(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() request: AuthRequest
  ) {
    const row = await this.prisma.notification.findFirst({
      where: {
        id,
        ...visibleWhereForUser(request.user),
      },
      select: { id: true, recipientUserId: true },
    });
    if (!row) {
      throw new NotFoundException("Notification not found.");
    }

    // Hard-delete personal notifications; soft-dismiss shared role broadcasts per user
    if (row.recipientUserId === request.user.id) {
      await this.prisma.notification.delete({ where: { id: row.id } });
      return { success: true, mode: "deleted" as const };
    }

    const now = new Date();
    await this.prisma.notificationRead.upsert({
      where: {
        notificationId_userId: {
          notificationId: row.id,
          userId: request.user.id,
        },
      },
      create: {
        notificationId: row.id,
        userId: request.user.id,
        readAt: now,
        dismissedAt: now,
      },
      update: {
        dismissedAt: now,
      },
    });
    return { success: true, mode: "dismissed" as const };
  }

  @Delete()
  async clearAll(@Req() request: AuthRequest) {
    if (request.user.role === "SUPER_ADMIN") {
      return { success: true, clearedCount: 0 };
    }
    const rows = await this.prisma.notification.findMany({
      where: visibleWhereForUser(request.user),
      select: { id: true, recipientUserId: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    if (rows.length === 0) {
      return { success: true, clearedCount: 0 };
    }

    const personalIds = rows
      .filter((r) => r.recipientUserId === request.user.id)
      .map((r) => r.id);
    const sharedIds = rows
      .filter((r) => r.recipientUserId !== request.user.id)
      .map((r) => r.id);

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      if (personalIds.length > 0) {
        await tx.notification.deleteMany({
          where: { id: { in: personalIds }, recipientUserId: request.user.id },
        });
      }
      if (sharedIds.length > 0) {
        await tx.notificationRead.createMany({
          data: sharedIds.map((notificationId) => ({
            notificationId,
            userId: request.user.id,
            readAt: now,
            dismissedAt: now,
          })),
          skipDuplicates: true,
        });
        await tx.notificationRead.updateMany({
          where: {
            notificationId: { in: sharedIds },
            userId: request.user.id,
          },
          data: { dismissedAt: now },
        });
      }
    });

    return { success: true, clearedCount: rows.length };
  }
}

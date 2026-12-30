import {
  Controller,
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

@Controller("api/notifications")
@UseGuards(SessionGuard)
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Req() request: AuthRequest) {
    const where = scopeForUser(request.user);
    const rows = await this.prisma.notification.findMany({
      where,
      include: {
        reads: {
          where: { userId: request.user.id },
          select: { userId: true },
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
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
    @Req() request: AuthRequest
  ) {
    const where: Prisma.NotificationWhereInput = {
      id,
      ...scopeForUser(request.user),
    };
    const visible = await this.prisma.notification.findFirst({
      where,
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
    const rows = await this.prisma.notification.findMany({
      where: scopeForUser(request.user),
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
}

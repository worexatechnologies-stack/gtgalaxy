import { Injectable } from "@nestjs/common";
import type { UserRole } from "@prisma/client";
import { PrismaService } from "./prisma.service";
import { RealtimeService } from "./realtime.service";

export type NotificationInput = {
  recipientUserId?: string | null;
  recipientRole?: UserRole | null;
  category: "ORDERS" | "KITCHEN" | "SEATING" | "TOKENS" | "MENU" | "KYC";
  type: string;
  title: string;
  message: string;
  href?: string | null;
  orderId?: string | null;
};

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService
  ) {}

  async createMany(inputs: NotificationInput[]) {
    if (!inputs.length) return;
    try {
      await this.prisma.notification.createMany({
        data: inputs.map((item) => ({
          recipientUserId: item.recipientUserId ?? null,
          recipientRole: item.recipientRole ?? null,
          category: item.category,
          type: item.type,
          title: item.title.slice(0, 120),
          message: item.message.slice(0, 400),
          href: item.href ?? null,
          orderId: item.orderId ?? null,
        })),
      });
      this.realtime.publish("notifications.updated");
    } catch (error) {
      console.error("Failed to create notifications.", error);
    }
  }

  async notifyUser(
    userId: string,
    payload: Omit<NotificationInput, "recipientUserId" | "recipientRole">
  ) {
    await this.createMany([{ ...payload, recipientUserId: userId }]);
  }

  async notifyRole(
    role: UserRole,
    payload: Omit<NotificationInput, "recipientUserId" | "recipientRole">
  ) {
    await this.createMany([{ ...payload, recipientRole: role }]);
  }
}

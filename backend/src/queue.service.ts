import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { CacheService } from "./cache.service";
import { PrismaService } from "./prisma.service";
import { RealtimeService } from "./realtime.service";

export interface ImageOptimizationJob {
  userId: string;
  applicationId?: string;
  fileName: string;
  mimeType: string;
  base64Data: string;
}

export interface CheckInNotificationJob {
  tableRequestId: string;
  memberId: string;
  memberName: string;
  tableLabel: string;
  actorId: string;
  actorName: string;
  action: string;
  details?: string;
}

export interface BookingConfirmationJob {
  bookingId: string;
  memberId: string;
  memberName: string;
  zone: string;
  tableLabel: string;
  chairLabels: string[];
  foodSummary: string;
  totalFoodAmount: number;
}

const UPLOAD_ROOT = process.env.UPLOAD_DIR || join(process.cwd(), "data", "uploads");
const PROFILE_UPLOAD_DIR = join(UPLOAD_ROOT, "profiles");

function parseRedisConnection() {
  const url = process.env.REDIS_URL?.trim();
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return {
      host: parsed.hostname || "127.0.0.1",
      port: Number(parsed.port || 6379),
      ...(parsed.password ? { password: parsed.password } : {}),
      maxRetriesPerRequest: null as null,
    };
  } catch {
    return null;
  }
}

@Injectable()
export class QueueService implements OnModuleDestroy {
  private imageQueue?: Queue<ImageOptimizationJob>;
  private notificationQueue?: Queue<CheckInNotificationJob>;
  private bookingQueue?: Queue<BookingConfirmationJob>;
  private imageWorker?: Worker<ImageOptimizationJob>;
  private notificationWorker?: Worker<CheckInNotificationJob>;
  private bookingWorker?: Worker<BookingConfirmationJob>;
  private queueReady = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly realtime: RealtimeService
  ) {
    const connection = parseRedisConnection();
    if (!connection) return;
    try {
      this.imageQueue = new Queue<ImageOptimizationJob>("image-optimization", {
        connection,
        defaultJobOptions: { removeOnComplete: 50, removeOnFail: 50 },
      });
      this.notificationQueue = new Queue<CheckInNotificationJob>(
        "checkin-notifications",
        {
          connection,
          defaultJobOptions: { removeOnComplete: 100, removeOnFail: 50 },
        }
      );
      this.bookingQueue = new Queue<BookingConfirmationJob>(
        "booking-confirmations",
        {
          connection,
          defaultJobOptions: { removeOnComplete: 100, removeOnFail: 50 },
        }
      );

      this.imageWorker = new Worker<ImageOptimizationJob>(
        "image-optimization",
        async (job) => {
          await this.processImageOptimization(job.data);
        },
        { connection }
      );
      this.notificationWorker = new Worker<CheckInNotificationJob>(
        "checkin-notifications",
        async (job) => {
          await this.processCheckInNotification(job.data);
        },
        { connection }
      );
      this.bookingWorker = new Worker<BookingConfirmationJob>(
        "booking-confirmations",
        async (job) => {
          await this.processBookingConfirmation(job.data);
        },
        { connection }
      );

      this.imageWorker.on("ready", () => {
        this.queueReady = true;
      });
      this.imageWorker.on("error", () => {
        this.queueReady = false;
      });
      this.notificationWorker.on("error", () => {
        this.queueReady = false;
      });
      this.bookingWorker.on("error", () => {
        this.queueReady = false;
      });
      this.queueReady = true;
    } catch {
      this.queueReady = false;
    }
  }

  async enqueueImageOptimization(payload: ImageOptimizationJob) {
    if (this.imageQueue && this.queueReady) {
      try {
        await this.imageQueue.add("optimize-profile-photo", payload);
        return;
      } catch {
        // Fallback to direct processing
      }
    }
    await this.processImageOptimization(payload);
  }

  async enqueueCheckInNotification(payload: CheckInNotificationJob) {
    if (this.notificationQueue && this.queueReady) {
      try {
        await this.notificationQueue.add("record-checkin-audit", payload);
        return;
      } catch {
        // Fallback to direct processing
      }
    }
    await this.processCheckInNotification(payload);
  }

  async enqueueBookingConfirmation(payload: BookingConfirmationJob) {
    if (this.bookingQueue && this.queueReady) {
      try {
        await this.bookingQueue.add("send-booking-confirmation", payload);
        return;
      } catch {
        // Fallback to direct processing
      }
    }
    await this.processBookingConfirmation(payload);
  }

  private async processImageOptimization(payload: ImageOptimizationJob) {
    try {
      const inputBuffer = Buffer.from(payload.base64Data, "base64");
      const optimized = await sharp(inputBuffer)
        .rotate()
        .resize({ width: 512, height: 512, fit: "cover", withoutEnlargement: true })
        .webp({ quality: 84 })
        .toBuffer();

      await mkdir(PROFILE_UPLOAD_DIR, { recursive: true });
      const filePath = join(PROFILE_UPLOAD_DIR, `${payload.userId}.webp`);
      await writeFile(filePath, optimized);

      const photoUrl = `/api/member/profile-photo/${payload.userId}?v=${Date.now()}`;

      await this.prisma.user.update({
        where: { id: payload.userId },
        data: { profilePhotoUrl: photoUrl },
      });

      if (payload.applicationId) {
        await this.prisma.memberKycDocument.upsert({
          where: {
            applicationId_field: {
              applicationId: payload.applicationId,
              field: "photo",
            },
          },
          create: {
            applicationId: payload.applicationId,
            field: "photo",
            fileName: "profile-photo.webp",
            mimeType: "image/webp",
            size: optimized.length,
            data: optimized,
          },
          update: {
            fileName: "profile-photo.webp",
            mimeType: "image/webp",
            size: optimized.length,
            data: optimized,
            createdAt: new Date(),
          },
        });
      }

      await this.cache.del("reception:bookings");
      this.realtime.publish("profile.photo.updated");
      this.realtime.publish("booking.updated");
    } catch (error) {
      console.error("Image optimization worker failed.", error);
    }
  }

  private async processCheckInNotification(payload: CheckInNotificationJob) {
    try {
      await this.prisma.checkInAuditLog.create({
        data: {
          id: randomUUID(),
          tableRequestId: payload.tableRequestId,
          memberId: payload.memberId,
          actorId: payload.actorId,
          actorName: payload.actorName,
          action: payload.action,
          details:
            payload.details ||
            `${payload.memberName} · ${payload.tableLabel}`,
        },
      });
    } catch (error) {
      console.error("Check-in audit log worker failed.", error);
    }
  }

  private async processBookingConfirmation(payload: BookingConfirmationJob) {
    try {
      const seatsText = payload.chairLabels.join(", ");
      const foodText = payload.foodSummary
        ? ` · Food: ${payload.foodSummary} (Free)`
        : "";
      await this.prisma.checkInAuditLog.create({
        data: {
          id: randomUUID(),
          tableRequestId: payload.bookingId,
          memberId: payload.memberId,
          actorId: payload.memberId,
          actorName: payload.memberName,
          action: "BOOKING_CONFIRMED",
          details: `${payload.zone} Zone · ${payload.tableLabel} · Chairs: ${seatsText}${foodText}`,
        },
      });
    } catch (error) {
      console.error("Booking confirmation worker failed.", error);
    }
  }

  async onModuleDestroy() {
    await Promise.all([
      this.imageWorker?.close().catch(() => undefined),
      this.notificationWorker?.close().catch(() => undefined),
      this.bookingWorker?.close().catch(() => undefined),
      this.imageQueue?.close().catch(() => undefined),
      this.notificationQueue?.close().catch(() => undefined),
      this.bookingQueue?.close().catch(() => undefined),
    ]);
  }
}

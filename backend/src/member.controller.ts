import { BadRequestException, ConflictException, Controller, Get, Post, Body, Req, UseGuards, ForbiddenException, UploadedFiles, UploadedFile, UseInterceptors, NotFoundException, StreamableFile, Param, Query } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { readFile, unlink } from "node:fs/promises";
import { extname, join } from "node:path";
import { AnyFilesInterceptor, FileInterceptor } from "@nestjs/platform-express";
import { diskStorage } from "multer";
import { AuthRequest, Roles, RolesGuard, SessionGuard } from "./security";
import { CacheService } from "./cache.service";
import { NotificationsService } from "./notifications.service";
import { PrismaService } from "./prisma.service";
import { QueueService } from "./queue.service";
import { RealtimeService } from "./realtime.service";

const KYC_DOCUMENT_FIELDS = ["photo", "pan", "aadhaar", "drivingLicense", "passport"] as const;
type KycDocumentField = typeof KYC_DOCUMENT_FIELDS[number];
type KycFile = { fieldname: string; originalname: string; mimetype: string; size: number; path: string };
const KYC_UPLOAD_DIR = process.env.KYC_UPLOAD_DIR || join(process.cwd(), "data", "kyc");
const UPLOAD_ROOT = process.env.UPLOAD_DIR || join(process.cwd(), "data", "uploads");
const PROFILE_UPLOAD_DIR = join(UPLOAD_ROOT, "profiles");
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function safeOriginalName(value: string) {
  return value.replace(/[\\/\r\n\"']/g, "_").replace(/[^\x20-\x7E]/g, "_").slice(0, 180) || "document";
}

@Controller("api/member")
@UseGuards(SessionGuard, RolesGuard)
export class MemberController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly queue: QueueService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService
  ) {}

  @Get("kyc")
  @Roles("PLAYER")
  async getKyc(@Req() request: AuthRequest) {
    const [application, user] = await Promise.all([
      this.prisma.memberKycApplication.findUnique({ where: { userId: request.user.id }, include: { uploadedDocuments: { select: { field: true, fileName: true, mimeType: true, size: true } } } }),
      this.prisma.user.findUnique({ where: { id: request.user.id }, select: { profilePhotoUrl: true } }),
    ]);
    return {
      application: application ? this.serializeKyc(application, user?.profilePhotoUrl ?? undefined) : null,
      profilePhotoUrl: user?.profilePhotoUrl ?? null,
    };
  }

  @Post("kyc")
  @Roles("PLAYER")
  @UseInterceptors(AnyFilesInterceptor({
    storage: diskStorage({
      destination: (_request, _file, callback) => {
        try { mkdirSync(KYC_UPLOAD_DIR, { recursive: true }); callback(null, KYC_UPLOAD_DIR); }
        catch (error) { callback(error as Error, KYC_UPLOAD_DIR); }
      },
      filename: (_request, file, callback) => callback(null, `${randomUUID()}${extname(file.originalname).toLowerCase()}`),
    }),
    limits: { files: 5, fileSize: MAX_UPLOAD_BYTES },
    fileFilter: (_request, file, callback) => {
      const imageAllowed = ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype);
      const allowed = file.fieldname === "photo" ? imageAllowed : imageAllowed || file.mimetype === "application/pdf";
      callback(allowed ? null : new BadRequestException("Upload JPG, PNG, WEBP, or PDF files (max 5 MB). Profile photo must be JPG, PNG, or WEBP."), allowed);
    },
  }))
  async submitKyc(@Req() request: AuthRequest, @Body() body: { fullName?: string; email?: string; panNumber?: string; address?: string }, @UploadedFiles() files: KycFile[] = []) {
    try {
      const result = await this.saveKyc(request, body, files);
      await this.cache.del("reception:bookings");
      this.realtime.publish("member.kyc.updated");
      this.realtime.publish("booking.updated");
      await this.notifications.createMany([
        {
          recipientRole: "RECEPTIONIST",
          category: "KYC",
          type: "KYC_SUBMITTED",
          title: `New KYC · ${result.application.fullName}`,
          message: `${result.application.fullName} submitted KYC details for your review and approval.`,
          href: `/kyc/${request.user.id}`,
        },
        // Super Admin monitors KYC live on dashboard without notifications
      ]);
      return result;
    } finally {
      await Promise.all(files.map((file) => unlink(file.path).catch(() => undefined)));
    }
  }

  @Post("profile-photo")
  @Roles("PLAYER")
  @UseInterceptors(FileInterceptor("photo", {
    storage: diskStorage({
      destination: (_request, _file, callback) => {
        try { mkdirSync(KYC_UPLOAD_DIR, { recursive: true }); callback(null, KYC_UPLOAD_DIR); }
        catch (error) { callback(error as Error, KYC_UPLOAD_DIR); }
      },
      filename: (_request, file, callback) => callback(null, `${randomUUID()}${extname(file.originalname).toLowerCase()}`),
    }),
    limits: { files: 1, fileSize: MAX_UPLOAD_BYTES },
    fileFilter: (_request, file, callback) => {
      const imageAllowed = ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype);
      callback(imageAllowed ? null : new BadRequestException("Profile photo must be JPG, PNG, or WEBP (max 5 MB)."), imageAllowed);
    },
  }))
  async uploadProfilePhoto(@Req() request: AuthRequest, @UploadedFile() file?: KycFile) {
    if (!file) throw new BadRequestException("Select or capture a profile photo first.");
    try {
      const binaryData = await readFile(file.path);
      const photoUrl = `/api/member/profile-photo/${request.user.id}?v=${Date.now()}`;
      const existingApp = await this.prisma.memberKycApplication.findUnique({ where: { userId: request.user.id }, select: { id: true } });

      await this.prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: request.user.id }, data: { profilePhotoUrl: photoUrl } });
        if (existingApp) {
          await tx.memberKycDocument.upsert({
            where: { applicationId_field: { applicationId: existingApp.id, field: "photo" } },
            create: { applicationId: existingApp.id, field: "photo", fileName: safeOriginalName(file.originalname), mimeType: file.mimetype, size: file.size, data: binaryData },
            update: { fileName: safeOriginalName(file.originalname), mimeType: file.mimetype, size: file.size, data: binaryData, createdAt: new Date() },
          });
        }
      });

      await this.cache.del("reception:bookings");
      this.realtime.publish("profile.photo.updated");
      this.realtime.publish("booking.updated");

      void this.queue.enqueueImageOptimization({
        userId: request.user.id,
        applicationId: existingApp?.id,
        fileName: file.originalname,
        mimeType: file.mimetype,
        base64Data: binaryData.toString("base64"),
      });

      return { success: true, profilePhotoUrl: photoUrl };
    } finally {
      await unlink(file.path).catch(() => undefined);
    }
  }

  @Get("profile-photo/:userId")
  @Roles(
    "PLAYER",
    "RECEPTIONIST",
    "SUPER_ADMIN",
    "ADMIN",
    "MANAGER",
    "DEALER",
    "CHIP_RUNNER",
    "GAME_RUNNER",
    "CASHIER",
    "KITCHEN_STAFF",
    "LEADERBOARD",
    "BOUNCER"
  )
  async getProfilePhoto(@Req() request: AuthRequest, @Param("userId") userId: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
      throw new BadRequestException("Invalid user ID.");
    }
    if (request.user.role === "PLAYER" && request.user.id !== userId) {
      throw new ForbiddenException("You can only view your own profile photo.");
    }
    const diskPath = join(PROFILE_UPLOAD_DIR, `${userId}.webp`);
    try {
      const diskBytes = await readFile(diskPath);
      return new StreamableFile(diskBytes, { type: "image/webp", disposition: 'inline; filename="profile.webp"' });
    } catch {
      const application = await this.prisma.memberKycApplication.findUnique({ where: { userId }, select: { id: true } });
      const doc = application ? await this.prisma.memberKycDocument.findUnique({ where: { applicationId_field: { applicationId: application.id, field: "photo" } } }) : null;
      if (!doc) throw new NotFoundException("Profile photo not found.");
      return new StreamableFile(Buffer.from(doc.data), { type: doc.mimeType, disposition: 'inline; filename="profile"' });
    }
  }

  private async saveKyc(request: AuthRequest, body: { fullName?: string; email?: string; panNumber?: string; address?: string }, files: KycFile[]) {
    const fullName = body.fullName?.trim() ?? "";
    const email = body.email?.trim().toLowerCase() ?? "";
    const existing = await this.prisma.memberKycApplication.findUnique({ where: { userId: request.user.id }, include: { uploadedDocuments: { select: { field: true } } } });
    const panNumber = body.panNumber?.replace(/\s/g, "").toUpperCase() || existing?.panNumber || "";
    const address = body.address?.trim() ?? existing?.address ?? "";
    if (!fullName || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || address.length > 500 || (panNumber !== "" && !/^[A-Z]{5}\d{4}[A-Z]$/.test(panNumber))) throw new BadRequestException("Enter your name and valid email address. Check the PAN format if you selected a PAN card.");
    if (existing?.status === "APPROVED") throw new ConflictException("This member profile is already approved.");
    const emailOwner = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (emailOwner && emailOwner.id !== request.user.id) throw new ConflictException("This email address is already linked to another club account. Use that account's phone number or enter a different email address.");
    if (files.some((file) => !KYC_DOCUMENT_FIELDS.includes(file.fieldname as KycDocumentField))) throw new BadRequestException("Unknown KYC upload field.");
    const idDocumentFields = ["pan", "aadhaar", "drivingLicense", "passport"];
    if (![...files.map((file) => file.fieldname), ...(existing?.uploadedDocuments.map((document) => document.field) ?? [])].some((field) => idDocumentFields.includes(field))) throw new BadRequestException("Upload at least one ID document: PAN, Aadhaar, driving licence, or passport. Profile photo is optional or can be captured live.");
    const panDocumentPresent = files.some((file) => file.fieldname === "pan") || Boolean(existing?.uploadedDocuments.some((document) => document.field === "pan"));
    if (panDocumentPresent && !/^[A-Z]{5}\d{4}[A-Z]$/.test(panNumber)) throw new BadRequestException("Enter the PAN number shown on your PAN card.");

    const photoFile = files.find((file) => file.fieldname === "photo");
    const initialPhotoUrl = photoFile ? `/api/member/profile-photo/${request.user.id}?v=${Date.now()}` : undefined;
    let photoBase64: string | null = null;

    const now = new Date();
    const data = { phone: request.user.phone ?? "", fullName, email, panNumber, address, status: "PENDING_REVIEW" as const, submittedAt: now, reviewedAt: null, reviewedBy: null };
    const application = await this.prisma.$transaction(async (tx) => {
      const row = await tx.memberKycApplication.upsert({ where: { userId: request.user.id }, create: { userId: request.user.id, ...data }, update: data });
      for (const file of files) {
        const field = file.fieldname as KycDocumentField;
        const binaryData = await readFile(file.path);
        if (field === "photo") photoBase64 = binaryData.toString("base64");
        await tx.memberKycDocument.upsert({
          where: { applicationId_field: { applicationId: row.id, field } },
          create: { applicationId: row.id, field, fileName: safeOriginalName(file.originalname), mimeType: file.mimetype, size: file.size, data: binaryData },
          update: { fileName: safeOriginalName(file.originalname), mimeType: file.mimetype, size: file.size, data: binaryData, createdAt: now },
        });
      }
      await tx.user.update({
        where: { id: request.user.id },
        data: {
          fullName,
          email,
          kycStatus: "PENDING_REVIEW",
          ...(initialPhotoUrl ? { profilePhotoUrl: initialPhotoUrl } : {}),
        },
      });
      return tx.memberKycApplication.findUniqueOrThrow({ where: { id: row.id }, include: { uploadedDocuments: { select: { field: true, fileName: true, mimeType: true, size: true } } } });
    });

    if (photoFile && photoBase64) {
      void this.queue.enqueueImageOptimization({
        userId: request.user.id,
        applicationId: application.id,
        fileName: photoFile.originalname,
        mimeType: photoFile.mimetype,
        base64Data: photoBase64,
      });
    }

    return { application: this.serializeKyc(application, initialPhotoUrl) };
  }

  @Get("session-summary")
  @Roles("PLAYER")
  async getSessionSummary(@Req() request: AuthRequest) {
    await this.requireApproved(request.user.id);
    const now = new Date();

    const [activeBooking, lastCheckedOut, orders, balanceAccount, bonusAgg] = await Promise.all([
      this.prisma.seatBooking.findFirst({
        where: {
          userId: request.user.id,
          checkedOutAt: null,
          chairs: { some: { activeKey: { not: null } } },
        },
        include: {
          table: { select: { number: true, name: true, zone: true } },
          chairs: { orderBy: { chairLabel: "asc" } },
          breaks: { orderBy: { startedAt: "asc" } },
          tokenAllocation: {
            select: { amountInr: true, tokensAllocated: true, givenAt: true, createdAt: true },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.seatBooking.findFirst({
        where: {
          userId: request.user.id,
          checkedOutAt: { not: null },
        },
        include: {
          table: { select: { number: true, name: true, zone: true } },
          chairs: { orderBy: { chairLabel: "asc" } },
          breaks: { orderBy: { startedAt: "asc" } },
          tokenAllocation: {
            select: { amountInr: true, tokensAllocated: true, givenAt: true, createdAt: true },
          },
        },
        orderBy: { checkedOutAt: "desc" },
      }),
      this.prisma.memberOrder.findMany({
        where: { userId: request.user.id },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      this.prisma.playerBalanceAccount.findUnique({
        where: { userId: request.user.id },
        select: { balanceInr: true, totalCreditedInr: true },
      }),
      this.prisma.playerBonus.aggregate({
        where: { userId: request.user.id },
        _sum: { amountInr: true },
      }),
    ]);

    const computeDuration = (
      timerStartAt: Date | null,
      endAt: Date,
      breaks: { startedAt: Date; endedAt: Date | null }[]
    ) => {
      if (!timerStartAt) {
        return {
          activeSeconds: 0,
          breakSeconds: 0,
          onBreak: breaks.some((br) => !br.endedAt),
        };
      }
      const startMs = timerStartAt.getTime();
      const endMs = Math.max(startMs, endAt.getTime());
      let breakMs = 0;
      let onBreak = false;
      for (const br of breaks) {
        if (!br.endedAt) onBreak = true;
        const bStart = Math.max(startMs, br.startedAt.getTime());
        const bEnd = Math.min(endMs, (br.endedAt ?? endAt).getTime());
        if (bEnd > bStart) breakMs += bEnd - bStart;
      }
      const totalMs = endMs - startMs;
      return {
        activeSeconds: Math.max(0, Math.floor((totalMs - breakMs) / 1000)),
        breakSeconds: Math.max(0, Math.floor(breakMs / 1000)),
        onBreak,
      };
    };

    const serializeBooking = (
      b: NonNullable<typeof activeBooking>,
      endAt: Date
    ) => {
      // Timer starts strictly from seatInAt (when GR hands physical coins to member)
      const dur = computeDuration(b.seatInAt, endAt, b.breaks);
      const status = b.checkedOutAt
        ? "CHECKED_OUT"
        : b.seatInAt
          ? dur.onBreak
            ? "ON_BREAK"
            : "PLAYING"
          : b.checkedInAt
            ? "WAITING_CHIPS"
            : "BOOKED";
      return {
        bookingId: b.id,
        bookingCode: b.id.slice(0, 8).toUpperCase(),
        status,
        zone: b.zone,
        tableNumber: b.table.number,
        tableName: b.table.name,
        tableLabel: b.tableLabel,
        chairs: b.chairs.map((c) => c.chairLabel),
        bookedAt: b.createdAt.toISOString(),
        checkedInAt: b.checkedInAt?.toISOString() ?? null,
        seatInAt: b.seatInAt?.toISOString() ?? null,
        checkedOutAt: b.checkedOutAt?.toISOString() ?? null,
        onBreak: dur.onBreak,
        activeSeconds: dur.activeSeconds,
        breakSeconds: dur.breakSeconds,
        tokenAllocation: b.tokenAllocation
          ? {
              amountInr: b.tokenAllocation.amountInr,
              tokensAllocated: b.tokenAllocation.tokensAllocated,
              givenAt: (b.tokenAllocation.givenAt ?? b.tokenAllocation.createdAt).toISOString(),
              createdAt: b.tokenAllocation.createdAt.toISOString(),
            }
          : null,
      };
    };

    const activeSince = activeBooking?.createdAt.getTime() ?? null;
    const serializedOrders = orders.map((order) => {
      const rawItems = Array.isArray(order.items) ? order.items : [];
      const items = rawItems.map((it) => {
        const obj = it as { item_name?: string; quantity?: number };
        return {
          name: obj.item_name ?? "Item",
          quantity: typeof obj.quantity === "number" ? obj.quantity : 1,
        };
      });
      return {
        id: order.id,
        ticketNumber: order.ticketNumber,
        status: order.status,
        tableLabel: order.tableLabel,
        seatLabel: order.seatLabel,
        note: order.note,
        cancelReason: order.cancelReason ?? null,
        prepDurationSeconds: order.prepDurationSeconds ?? null,
        items,
        createdAt: order.createdAt.toISOString(),
        isCurrentSession: Boolean(
          activeSince !== null && order.createdAt.getTime() >= activeSince
        ),
      };
    });

    const lastSession = lastCheckedOut
      ? serializeBooking(
          lastCheckedOut,
          lastCheckedOut.checkedOutAt ?? lastCheckedOut.createdAt
        )
      : null;

    const lastSessionOrders = lastCheckedOut
      ? orders.filter(
          (o) =>
            o.createdAt.getTime() >= lastCheckedOut.createdAt.getTime() &&
            (!lastCheckedOut.checkedOutAt ||
              o.createdAt.getTime() <= lastCheckedOut.checkedOutAt.getTime() + 60_000)
        )
      : [];
    const lastSessionItemsCount = lastSessionOrders.reduce((sum, o) => {
      const list = Array.isArray(o.items) ? o.items : [];
      let orderQty = 0;
      for (const it of list) {
        orderQty += Number((it as { quantity?: number } | null)?.quantity) || 1;
      }
      return sum + orderQty;
    }, 0);

    return {
      serverNow: now.toISOString(),
      balanceInr: balanceAccount?.balanceInr ?? 0,
      totalBalanceCreditedInr: balanceAccount?.totalCreditedInr ?? 0,
      totalBonusInr: bonusAgg._sum.amountInr ?? 0,
      activeSession: activeBooking ? serializeBooking(activeBooking, now) : null,
      lastCompletedSession: lastSession
        ? {
            ...lastSession,
            ordersCount: lastSessionOrders.length,
            itemsCount: lastSessionItemsCount,
          }
        : null,
      orders: serializedOrders,
    };
  }

  @Get("orders")
  @Roles("PLAYER")
  async getOrders(@Req() request: AuthRequest) {
    await this.requireApproved(request.user.id);
    let cachedMenu = await this.cache.get<unknown[]>("menu:available:v2");
    if (!cachedMenu) {
      const menu = await this.prisma.menuItem.findMany({
        where: { isAvailable: true },
        select: {
          id: true,
          name: true,
          description: true,
          category: true,
          price: true,
          imageUrl: true,
          isAvailable: true,
          createdAt: true,
        },
        orderBy: [{ category: "asc" }, { name: "asc" }],
      });
      cachedMenu = menu.map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        category: item.category,
        price: 0,
        image_url: item.imageUrl ?? null,
        is_available: item.isAvailable,
        created_at: item.createdAt.toISOString(),
      }));
      await this.cache.set("menu:available:v2", cachedMenu, 60);
    }
    const orders = await this.prisma.memberOrder.findMany({ where: { userId: request.user.id }, orderBy: { createdAt: "desc" }, take: 20 });
    return { menu: cachedMenu, orders: orders.map((order) => this.serializeOrder(order)) };
  }

  @Post("orders")
  @Roles("PLAYER")
  async placeOrder(@Req() request: AuthRequest, @Body() body: { tableLabel?: string; seatLabel?: string; note?: string; items?: { menuItemId: string; quantity: number }[] }) {
    const approved = await this.requireApproved(request.user.id);
    const activeCheckIn = await this.prisma.seatBooking.findFirst({
      where: { userId: request.user.id, checkedInAt: { not: null }, checkedOutAt: null },
      select: { id: true },
    });
    if (!activeCheckIn) {
      throw new ForbiddenException("Check in at Reception first before scanning the menu QR or ordering food.");
    }
    const tableLabel = body.tableLabel?.trim() ?? "";
    const input = body.items ?? [];
    if (!tableLabel || tableLabel.length > 80 || !input.length || input.length > 30) throw new BadRequestException("Enter a table and add at least one menu item.");
    if (input.some((item) => !item.menuItemId || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20)) throw new BadRequestException("One or more order items are invalid.");
    const uniqueIds = [...new Set(input.map((item) => item.menuItemId))];
    const menu = await this.prisma.menuItem.findMany({ where: { id: { in: uniqueIds }, isAvailable: true } });
    if (menu.length !== uniqueIds.length) throw new ConflictException("A menu item is no longer available. Refresh and try again.");
    const byId = new Map(menu.map((item) => [item.id, item]));
    const items = input.map((item) => {
      const menuItem = byId.get(item.menuItemId)!;
      return { id: randomUUID(), menu_item_id: menuItem.id, item_name: menuItem.name, quantity: item.quantity, unit_price: 0, line_total: 0 };
    });
    const total = 0;
    const order = await this.prisma.memberOrder.create({ data: { userId: request.user.id, customerName: approved.fullName, customerPhone: request.user.phone ?? "", tableLabel, seatLabel: body.seatLabel?.trim() || null, note: body.note?.trim().slice(0, 300) || null, total, items: items as unknown as Prisma.InputJsonValue } });
    const summary = items.map((entry) => `${entry.quantity}× ${entry.item_name}`).join(", ");
    const seatSuffix = order.seatLabel ? ` · ${order.seatLabel}` : "";
    await this.notifications.createMany([
      {
        recipientRole: "KITCHEN_STAFF",
        category: "KITCHEN",
        type: "ORDER_PLACED",
        title: `New Order #${order.ticketNumber}`,
        message: `${approved.fullName} ordered ${summary} for ${tableLabel}${seatSuffix}.`,
        href: "/kitchen",
        orderId: order.id,
      },
      {
        recipientUserId: request.user.id,
        category: "ORDERS",
        type: "ORDER_PLACED",
        title: `Order Placed · #${order.ticketNumber}`,
        message: `Sent to kitchen for ${tableLabel}${seatSuffix}: ${summary}. Free delivery to your seat.`,
        href: "/menu",
        orderId: order.id,
      },
    ]);
    await this.cache.del("reception:bookings");
    this.realtime.publish("orders.updated");
    this.realtime.publish("booking.updated");
    return { success: true, id: order.id, ticketNumber: order.ticketNumber };
  }

  private async requireApproved(userId: string) {
    const application = await this.prisma.memberKycApplication.findUnique({ where: { userId } });
    if (!application || application.status !== "APPROVED") throw new ForbiddenException("KYC approval is required.");
    return application;
  }

  private serializeKyc(application: { id: string; phone: string; fullName: string; email: string; panNumber: string; address: string; uploadedDocuments: { field: string; fileName: string; mimeType: string; size: number }[]; status: string; submittedAt: Date; reviewedAt: Date | null; reviewedBy: string | null }, profilePhotoUrl?: string) {
    const documents = Object.fromEntries(application.uploadedDocuments.map((document) => [document.field, { fileName: document.fileName, mimeType: document.mimeType, size: document.size, url: `/api/member/kyc/documents/${document.field}` }]));
    const exposedPan =
      application.status === "APPROVED" && application.panNumber
        ? `••••••${application.panNumber.slice(-4)}`
        : application.panNumber;
    return { id: application.id, mobileNumber: application.phone, fullName: application.fullName, email: application.email, panNumber: exposedPan, address: application.address, documents, profilePhotoUrl, status: application.status, submittedAt: application.submittedAt.toISOString(), reviewedAt: application.reviewedAt?.toISOString() };
  }

  @Get("kyc/documents/:type")
  @Roles("PLAYER")
  async downloadOwnKycDocument(@Req() request: AuthRequest, @Param("type") type: string, @Query("inline") inline?: string) {
    if (!KYC_DOCUMENT_FIELDS.includes(type as KycDocumentField)) throw new NotFoundException("KYC document was not found.");
    const application = await this.prisma.memberKycApplication.findUnique({ where: { userId: request.user.id }, select: { id: true } });
    const document = application ? await this.prisma.memberKycDocument.findUnique({ where: { applicationId_field: { applicationId: application.id, field: type } } }) : null;
    if (!document) throw new NotFoundException("KYC document was not found.");
    const fileName = document.fileName.replace(/[\r\n\"']/g, "_").replace(/[^\x20-\x7E]/g, "_");
    return new StreamableFile(Buffer.from(document.data), { type: document.mimeType, disposition: `${inline === "1" ? "inline" : "attachment"}; filename="${fileName}"` });
  }

  private serializeOrder(order: { id: string; userId: string; customerName: string; customerPhone: string; tableLabel: string; seatLabel: string | null; note: string | null; total: number; status: string; createdAt: Date; items: Prisma.JsonValue }) {
    return { id: order.id, user_id: order.userId, customer_name: order.customerName, customer_phone: order.customerPhone, table_label: order.tableLabel, seat_label: order.seatLabel, note: order.note, total: order.total, status: order.status, created_at: order.createdAt.toISOString(), items: order.items };
  }
}

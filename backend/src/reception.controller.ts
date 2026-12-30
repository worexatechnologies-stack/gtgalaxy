import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { CacheService } from "./cache.service";
import { NotificationsService } from "./notifications.service";
import { PrismaService } from "./prisma.service";
import { QueueService } from "./queue.service";
import { RealtimeService } from "./realtime.service";
import { AuthRequest, cleanPhone, protectAttendanceMutation, Roles, RolesGuard, SessionGuard } from "./security";
import { promoteNextWaitlistForChair, type WaitlistPromotionResult } from "./waitlist";
import { indiaWeekBounds, indiaWeekStartKey, playingSeconds } from "./attendance";

const RECEPTION_CACHE_KEY = "reception:bookings";

const DOC_FIELD_LABELS: Record<string, string> = {
  pan: "PAN card",
  aadhaar: "Aadhaar card",
  drivingLicense: "Driving licence",
  passport: "Passport",
  photo: "Profile photo",
};

function mapKycDocuments(
  userId: string,
  docs: Array<{ field: string; fileName: string; mimeType: string; size: number }> = []
) {
  return docs
    .filter((d) => d.field !== "photo")
    .map((d) => ({
      field: d.field,
      label: DOC_FIELD_LABELS[d.field] ?? d.field,
      fileName: d.fileName,
      mimeType: d.mimeType,
      size: d.size,
      url: `/api/admin/kyc/${userId}/documents/${d.field}?inline=1`,
    }));
}

@Controller("api/reception")
@UseGuards(SessionGuard, RolesGuard)
export class ReceptionController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly queue: QueueService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService
  ) {}

  @Get("players")
  @Roles("RECEPTIONIST", "SUPER_ADMIN", "ADMIN")
  async listRegisteredPlayers(@Req() request: AuthRequest) {
    const canViewDocuments =
      request.user.role === "SUPER_ADMIN" || request.user.role === "ADMIN";
    const members = await this.prisma.user.findMany({
      where: { role: "PLAYER" },
      include: {
        kycApplication: {
          include: {
            uploadedDocuments: {
              select: {
                field: true,
                fileName: true,
                mimeType: true,
                size: true,
                createdAt: true,
              },
            },
          },
        },
        seatBookings: {
          orderBy: { createdAt: "desc" },
          take: 10,
          include: { chairs: { orderBy: { chairLabel: "asc" } } },
        },
        memberOrders: {
          orderBy: { createdAt: "desc" },
          take: 25,
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const players = members.map((u, idx) => {
      const app = u.kycApplication;
      const latestBooking = u.seatBookings.find((b) => !b.checkedOutAt) ?? null;
      const docs = app?.uploadedDocuments ?? [];
      const primaryDoc =
        docs.find((d) => d.field !== "photo") ?? docs[0] ?? null;

      const docTypeMap: Record<
        string,
        "NATIONAL_ID" | "DRIVERS_LICENSE" | "PASSPORT"
      > = {
        pan: "NATIONAL_ID",
        aadhaar: "NATIONAL_ID",
        drivingLicense: "DRIVERS_LICENSE",
        passport: "PASSPORT",
      };

      const kycStatus =
        u.kycStatus === "APPROVED"
          ? "VERIFIED"
          : u.kycStatus === "REJECTED"
            ? "REJECTED"
            : "PENDING";

      const playerStatus = latestBooking?.checkedInAt
        ? "SEATED"
        : latestBooking?.zone === "VIP"
          ? "VIP"
          : "ACTIVE";

      const suffix = u.phone ? u.phone.slice(-4) : String(1001 + idx);
      const regIso = (app?.submittedAt ?? u.createdAt).toISOString();

      return {
        id: u.id,
        playerId: u.employeeId || `PK-${suffix}`,
        fullName: app?.fullName || u.fullName || "Registered Member",
        mobileNumber: u.phone ? `+91 ${u.phone}` : "",
        email: app?.email || u.email || "",
        dateOfBirth: "",
        address: canViewDocuments ? app?.address || "" : "",
        profilePhotoUrl: u.profilePhotoUrl ?? null,
        kycStatus,
        playerStatus,
        registrationDate: regIso.slice(0, 10),
        loyaltyTier: "Silver" as const,
        notes: latestBooking
          ? `${latestBooking.tableLabel}${latestBooking.chairs.length ? ` (${latestBooking.chairs.map((c) => c.chairLabel).join(", ")})` : ""}`
          : undefined,
        uploadedDocuments: canViewDocuments ? mapKycDocuments(u.id, docs) : [],
        activeBooking: latestBooking
          ? {
              id: latestBooking.id,
              zone: latestBooking.zone,
              tableLabel: latestBooking.tableLabel,
              chairs: latestBooking.chairs.map((c) => c.chairLabel),
              checkedInAt: latestBooking.checkedInAt?.toISOString() ?? null,
              createdAt: latestBooking.createdAt.toISOString(),
            }
          : null,
        foodOrders: u.memberOrders.map((order) => ({
          id: order.id,
          ticketNumber: order.ticketNumber,
          tableLabel: order.tableLabel,
          seatLabel: order.seatLabel,
          status: order.status,
          note: order.note,
          createdAt: order.createdAt.toISOString(),
          items: order.items,
        })),
        document: {
          documentType: primaryDoc
            ? (docTypeMap[primaryDoc.field] ?? "NATIONAL_ID")
            : "NATIONAL_ID",
          documentNumber: canViewDocuments ? app?.panNumber || "" : "",
          fileName: canViewDocuments ? primaryDoc?.fileName || "" : "",
          fileSize:
            canViewDocuments && primaryDoc
              ? `${Math.max(1, Math.round(primaryDoc.size / 1024))} KB`
              : "—",
          fileType: primaryDoc?.mimeType || "image/jpeg",
          uploadedAt: (primaryDoc?.createdAt ?? app?.submittedAt ?? u.createdAt)
            .toISOString()
            .replace("T", " ")
            .slice(0, 16),
          previewDataUrl: u.profilePhotoUrl ?? undefined,
        },
        kycHistory: [
          {
            id: `kyc-${u.id}`,
            status: kycStatus,
            actionLabel:
              kycStatus === "VERIFIED"
                ? "Member KYC Approved"
                : kycStatus === "REJECTED"
                  ? "Member KYC Declined"
                  : "Member KYC Submitted",
            reviewerName: "Club Verification",
            reviewerRole: "Super Admin",
            timestamp: (app?.reviewedAt ?? app?.submittedAt ?? u.createdAt)
              .toISOString()
              .replace("T", " ")
              .slice(0, 16),
          },
        ],
        clubVisits: u.seatBookings
          .filter((b) => b.checkedInAt || b.checkedOutAt)
          .map((b) => ({
            id: b.id,
            checkInAt: (b.checkedInAt ?? b.createdAt)
              .toISOString()
              .replace("T", " ")
              .slice(0, 16),
            ...(b.checkedOutAt
              ? {
                  checkOutAt: b.checkedOutAt
                    .toISOString()
                    .replace("T", " ")
                    .slice(0, 16),
                }
              : {}),
            entryType: b.zone === "VIP" ? "VIP Pass" : "Member",
            deskStaff: "Reception",
            status: b.checkedOutAt ? "Completed" : "Active",
          })),
        gameSessions: [],
        chipTransactions: [],
        payments: [],
        settlementHistory: [],
      };
    });

    return { players };
  }

  @Post("players")
  @Roles("SUPER_ADMIN")
  async createRegisteredPlayer(
    @Req() request: AuthRequest,
    @Body() body: { fullName?: string; mobileNumber?: string; email?: string }
  ) {
    if (request.user.role === "SUPER_ADMIN") {
      throw new ForbiddenException("Super Admin has view-only access outside Employees.");
    }
    const fullName = typeof body?.fullName === "string" ? body.fullName.trim() : "";
    const phoneInput = typeof body?.mobileNumber === "string" ? body.mobileNumber.trim() : "";
    const emailInput = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (fullName.length < 2 || fullName.length > 100) {
      throw new BadRequestException("Enter a member name between 2 and 100 characters.");
    }
    const phone = phoneInput ? cleanPhone(phoneInput) : null;
    if (phoneInput && phone?.length !== 10) {
      throw new BadRequestException("Enter a valid 10-digit mobile number, or leave it empty.");
    }
    const email = emailInput || null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException("Enter a valid email address, or leave it empty.");
    }

    try {
      const player = await this.prisma.user.create({
        data: {
          fullName,
          phone,
          email,
          employeeId: `PK-${randomUUID().slice(0, 8).toUpperCase()}`,
          role: "PLAYER",
          kycStatus: "KYC_REQUIRED",
        },
        select: { id: true, fullName: true, phone: true, email: true, employeeId: true },
      });
      await this.cache.del(RECEPTION_CACHE_KEY, "public:overview");
      this.realtime.publish("member.created");
      this.realtime.publish("booking.updated");
      return { success: true, player, loginAvailable: Boolean(player.phone || player.email) };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("A member already uses that mobile number or email address.");
      }
      throw error;
    }
  }

  @Get("booking-members")
  @Roles("SUPER_ADMIN")
  async listMembersForStaffBooking() {
    const members = await this.prisma.user.findMany({
      where: { role: "PLAYER" },
      select: {
        id: true,
        fullName: true,
        phone: true,
        seatBookings: {
          where: {
            checkedOutAt: null,
            chairs: { some: { activeKey: { not: null } } },
          },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { tableLabel: true },
        },
        tableRequests: {
          where: {
            checkedOutAt: null,
            status: { in: ["PENDING_REVIEW", "APPROVED"] },
          },
          orderBy: { requestedAt: "desc" },
          take: 1,
          select: { tableLabel: true },
        },
      },
      orderBy: [{ fullName: "asc" }, { createdAt: "desc" }],
    });

    return {
      members: members.map((member) => ({
        id: member.id,
        fullName: member.fullName || "Club Member",
        phone: member.phone ?? "",
        activeBookingLabel:
          member.seatBookings[0]?.tableLabel ??
          member.tableRequests[0]?.tableLabel ??
          null,
      })),
    };
  }

  @Get("bookings")
  @Roles("RECEPTIONIST", "SUPER_ADMIN")
  async listBookings(@Req() request: AuthRequest) {
    const canViewDocuments =
      request.user.role === "SUPER_ADMIN" || request.user.role === "RECEPTIONIST";
    const redactForRole = <
      T extends { bookings: Array<Record<string, unknown>> },
    >(
      data: T
    ) => {
      if (canViewDocuments) return data;
      return {
        ...data,
        bookings: data.bookings.map((b) => ({
          ...b,
          panNumber: "",
          address: "",
          documents: [],
        })),
      };
    };

    const cached = await this.cache.get<{
      bookings: Array<Record<string, unknown>>;
      auditLogs: unknown[];
      stats: unknown;
    }>(RECEPTION_CACHE_KEY);
    if (cached) {
      return { ...redactForRole(cached), cached: true };
    }

    const [seatBookings, legacyRequests, recentOrders, auditLogs] =
      await Promise.all([
        this.prisma.seatBooking.findMany({
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                phone: true,
                email: true,
                profilePhotoUrl: true,
                kycStatus: true,
                kycApplication: {
                  select: {
                    panNumber: true,
                    address: true,
                    uploadedDocuments: {
                      select: {
                        field: true,
                        fileName: true,
                        mimeType: true,
                        size: true,
                      },
                    },
                  },
                },
              },
            },
            table: {
              select: {
                id: true,
                number: true,
                name: true,
                zone: true,
                game: true,
                stakes: true,
              },
            },
            chairs: { orderBy: { chairLabel: "asc" } },
            breaks: { orderBy: { startedAt: "asc" } },
            checkInActor: { select: { id: true, fullName: true } },
            checkOutActor: { select: { id: true, fullName: true } },
          },
          orderBy: [{ checkedOutAt: "asc" }, { checkedInAt: "asc" }, { createdAt: "desc" }],
          take: 100,
        }),
        this.prisma.tableRequest.findMany({
          where: { status: { in: ["PENDING_REVIEW", "APPROVED"] } },
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                phone: true,
                email: true,
                profilePhotoUrl: true,
                kycStatus: true,
                kycApplication: {
                  select: {
                    panNumber: true,
                    address: true,
                    uploadedDocuments: {
                      select: {
                        field: true,
                        fileName: true,
                        mimeType: true,
                        size: true,
                      },
                    },
                  },
                },
              },
            },
            table: {
              select: {
                id: true,
                number: true,
                name: true,
                zone: true,
                game: true,
                stakes: true,
              },
            },
            checkInActor: { select: { id: true, fullName: true } },
            checkOutActor: { select: { id: true, fullName: true } },
            breaks: { orderBy: { startedAt: "asc" } },
          },
          orderBy: [{ checkedOutAt: "asc" }, { checkedInAt: "asc" }, { requestedAt: "desc" }],
          take: 100,
        }),
        this.prisma.memberOrder.findMany({
          orderBy: { createdAt: "desc" },
          take: 500,
        }),
        this.prisma.checkInAuditLog.findMany({
          orderBy: { createdAt: "desc" },
          take: 20,
        }),
      ]);

    const now = new Date();
    const weekBounds = indiaWeekBounds(indiaWeekStartKey(now), now);
    const activeUserIds = Array.from(
      new Set([
        ...seatBookings.map((b) => b.userId),
        ...legacyRequests.map((r) => r.userId),
      ])
    );

    const [weekSeatSessions, weekLegacySessions] = activeUserIds.length
      ? await Promise.all([
          this.prisma.seatBooking.findMany({
            where: {
              userId: { in: activeUserIds },
              checkedInAt: { lt: weekBounds.end },
              checkedOutAt: { not: null, gt: weekBounds.start },
            },
            select: {
              id: true,
              userId: true,
              checkedInAt: true,
              checkedOutAt: true,
              breaks: { select: { startedAt: true, endedAt: true } },
            },
          }),
          this.prisma.tableRequest.findMany({
            where: {
              userId: { in: activeUserIds },
              checkedInAt: { lt: weekBounds.end },
              checkedOutAt: { not: null, gt: weekBounds.start },
            },
            select: {
              id: true,
              userId: true,
              checkedInAt: true,
              checkedOutAt: true,
              breaks: { select: { startedAt: true, endedAt: true } },
            },
          }),
        ])
      : [[], []];

    const completedSessionsByUser = new Map<
      string,
      Array<{ id: string; seconds: number }>
    >();
    for (const s of [...weekSeatSessions, ...weekLegacySessions]) {
      const secs = playingSeconds(
        s.checkedInAt,
        s.checkedOutAt,
        s.breaks,
        now,
        weekBounds
      );
      const list = completedSessionsByUser.get(s.userId) ?? [];
      list.push({ id: s.id, seconds: secs });
      completedSessionsByUser.set(s.userId, list);
    }

    const priorWeekSecondsFor = (userId: string, excludeId: string) =>
      (completedSessionsByUser.get(userId) ?? [])
        .filter((s) => s.id !== excludeId)
        .reduce((sum, s) => sum + s.seconds, 0);

    const ordersById = new Map(recentOrders.map((o) => [o.id, o]));
    const ordersByUser = new Map<string, typeof recentOrders>();
    for (const order of recentOrders) {
      const list = ordersByUser.get(order.userId) ?? [];
      list.push(order);
      ordersByUser.set(order.userId, list);
    }

    const mappedSeatBookings = seatBookings.map((b) => {
      const startMs = b.createdAt.getTime() - 60_000;
      const endMs = b.checkedOutAt ? b.checkedOutAt.getTime() + 60_000 : null;
      const matched = new Map<string, (typeof recentOrders)[number]>();
      const linkedOrder = b.orderId ? ordersById.get(b.orderId) : undefined;
      if (linkedOrder) {
        matched.set(linkedOrder.id, linkedOrder);
      }
      for (const order of ordersByUser.get(b.userId) ?? []) {
        const t = order.createdAt.getTime();
        if (t >= startMs && (endMs === null || t <= endMs)) {
          matched.set(order.id, order);
        }
      }
      const userOrders = Array.from(matched.values()).sort(
        (a, c) => c.createdAt.getTime() - a.createdAt.getTime()
      );
      return {
        id: b.id,
        kind: "SEAT_BOOKING" as const,
        userId: b.userId,
        fullName: b.user.fullName || "Club Member",
        phone: b.user.phone ?? "",
        email: b.user.email ?? "",
        kycStatus: b.user.kycStatus,
        panNumber: b.user.kycApplication?.panNumber || "",
        address: b.user.kycApplication?.address || "",
        documents: mapKycDocuments(
          b.userId,
          b.user.kycApplication?.uploadedDocuments ?? []
        ),
        profilePhotoUrl: b.user.profilePhotoUrl ?? null,
        zone: b.zone,
        tableId: b.tableId,
        tableNumber: b.table.number,
        tableName: b.table.name,
        game: b.table.game,
        stakes: b.table.stakes,
        tableLabel: b.tableLabel,
        chairs: b.chairs.map((c) => c.chairLabel),
        bookingStatus: b.status,
        requestedAt: b.createdAt.toISOString(),
        checkedInAt: b.checkedInAt?.toISOString() ?? null,
        checkedInByName: b.checkInActor?.fullName ?? null,
        checkedOutAt: b.checkedOutAt?.toISOString() ?? null,
        checkedOutByName: b.checkOutActor?.fullName ?? null,
        priorWeekPlayingSeconds: priorWeekSecondsFor(b.userId, b.id),
        weekStartsAt: weekBounds.start.toISOString(),
        breaks: b.breaks.map((pause) => ({
          id: pause.id,
          startedAt: pause.startedAt.toISOString(),
          endedAt: pause.endedAt?.toISOString() ?? null,
          startedByName: pause.startedByName,
          endedByName: pause.endedByName,
        })),
        checkInStatus: b.checkedOutAt
          ? ("CHECKED_OUT" as const)
          : b.checkedInAt
            ? (b.breaks.some((pause) => !pause.endedAt) ? ("ON_BREAK" as const) : ("CHECKED_IN" as const))
            : ("PENDING" as const),
        foodOrders: userOrders.map((order) => ({
          id: order.id,
          status: order.status,
          total: order.total,
          note: order.note,
          createdAt: order.createdAt.toISOString(),
          items: order.items,
        })),
      };
    });

    const mappedLegacy = legacyRequests.map((req) => {
      const startMs = req.requestedAt.getTime() - 60_000;
      const endMs = req.checkedOutAt ? req.checkedOutAt.getTime() + 60_000 : null;
      const userOrders = (ordersByUser.get(req.userId) ?? []).filter((order) => {
        const t = order.createdAt.getTime();
        return t >= startMs && (endMs === null || t <= endMs);
      });
      return {
        id: req.id,
        kind: "TABLE_REQUEST" as const,
        userId: req.userId,
        fullName: req.user.fullName || "Club Member",
        phone: req.user.phone ?? "",
        email: req.user.email ?? "",
        kycStatus: req.user.kycStatus,
        panNumber: req.user.kycApplication?.panNumber || "",
        address: req.user.kycApplication?.address || "",
        documents: mapKycDocuments(
          req.userId,
          req.user.kycApplication?.uploadedDocuments ?? []
        ),
        profilePhotoUrl: req.user.profilePhotoUrl ?? null,
        zone: req.table.zone,
        tableId: req.tableId,
        tableNumber: req.table.number,
        tableName: req.table.name,
        game: req.table.game,
        stakes: req.table.stakes,
        tableLabel: req.tableLabel,
        chairs: [] as string[],
        bookingStatus: req.status,
        requestedAt: req.requestedAt.toISOString(),
        checkedInAt: req.checkedInAt?.toISOString() ?? null,
        checkedInByName: req.checkInActor?.fullName ?? null,
        checkedOutAt: req.checkedOutAt?.toISOString() ?? null,
        checkedOutByName: req.checkOutActor?.fullName ?? null,
        priorWeekPlayingSeconds: priorWeekSecondsFor(req.userId, req.id),
        weekStartsAt: weekBounds.start.toISOString(),
        breaks: req.breaks.map((pause) => ({
          id: pause.id,
          startedAt: pause.startedAt.toISOString(),
          endedAt: pause.endedAt?.toISOString() ?? null,
          startedByName: pause.startedByName,
          endedByName: pause.endedByName,
        })),
        checkInStatus: req.checkedOutAt
          ? ("CHECKED_OUT" as const)
          : req.checkedInAt
            ? (req.breaks.some((pause) => !pause.endedAt) ? ("ON_BREAK" as const) : ("CHECKED_IN" as const))
            : ("PENDING" as const),
        foodOrders: userOrders.map((order) => ({
          id: order.id,
          status: order.status,
          total: order.total,
          note: order.note,
          createdAt: order.createdAt.toISOString(),
          items: order.items,
        })),
      };
    });

    // Hide legacy TableRequest rows when the same player already has an active SeatBooking
    const seatBookingUserIds = new Set(
      mappedSeatBookings
        .filter((b) => b.checkInStatus !== "CHECKED_OUT")
        .map((b) => b.userId)
    );
    const dedupedLegacy = mappedLegacy.filter(
      (req) =>
        req.checkInStatus === "CHECKED_OUT" || !seatBookingUserIds.has(req.userId)
    );
    const bookings = [...mappedSeatBookings, ...dedupedLegacy];
    const activeBookings = bookings.filter(
      (b) => b.checkInStatus !== "CHECKED_OUT"
    );

    const stats = {
      totalBookings: activeBookings.length,
      pendingCheckIn: activeBookings.filter(
        (b) => b.bookingStatus === "APPROVED" && b.checkInStatus === "PENDING"
      ).length,
      checkedIn: activeBookings.filter((b) =>
        b.checkInStatus === "CHECKED_IN" || b.checkInStatus === "ON_BREAK"
      ).length,
      checkedOut: bookings.filter((b) => b.checkInStatus === "CHECKED_OUT")
        .length,
      awaitingTableApproval: activeBookings.filter(
        (b) => b.bookingStatus === "PENDING_REVIEW"
      ).length,
      withFoodOrders: activeBookings.filter((b) => b.foodOrders.length > 0)
        .length,
    };

    const payload = {
      bookings,
      auditLogs: auditLogs.map((log) => ({
        id: log.id,
        action: log.action,
        actorName: log.actorName,
        details: log.details,
        createdAt: log.createdAt.toISOString(),
      })),
      stats,
    };

    await this.cache.set(RECEPTION_CACHE_KEY, payload, 30);
    return { ...redactForRole(payload), cached: false };
  }

  @Get("audit-logs")
  @Roles("RECEPTIONIST", "SUPER_ADMIN")
  async listAuditLogs(@Query("date") dateParam?: string) {
    const rawDate = (dateParam ?? "").trim();
    const where: Prisma.CheckInAuditLogWhereInput = {};
    let selectedDate: string | null = null;

    if (rawDate) {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate);
      if (!match) {
        throw new BadRequestException("Date must be formatted as YYYY-MM-DD.");
      }
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const check = new Date(Date.UTC(year, month - 1, day));
      if (
        check.getUTCFullYear() !== year ||
        check.getUTCMonth() !== month - 1 ||
        check.getUTCDate() !== day
      ) {
        throw new BadRequestException("Invalid calendar date.");
      }
      const startMs = Date.UTC(year, month - 1, day) - 330 * 60 * 1000;
      const endMs = startMs + 24 * 60 * 60 * 1000;
      where.createdAt = {
        gte: new Date(startMs),
        lt: new Date(endMs),
      };
      selectedDate = rawDate;
    }

    const [logs, recentDatesRows] = await Promise.all([
      this.prisma.checkInAuditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: selectedDate ? 500 : 250,
      }),
      this.prisma.checkInAuditLog.findMany({
        select: { createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 500,
      }),
    ]);

    const dateSet = new Set<string>();
    for (const row of recentDatesRows) {
      const ist = new Date(row.createdAt.getTime() + 330 * 60 * 1000);
      dateSet.add(
        `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`
      );
    }

    return {
      selectedDate,
      availableDates: Array.from(dateSet).sort().reverse(),
      auditLogs: logs.map((log) => ({
        id: log.id,
        action: log.action,
        actorName: log.actorName,
        details: log.details,
        createdAt: log.createdAt.toISOString(),
      })),
    };
  }

  @Post("bookings/:id/check-in")
  @Roles("RECEPTIONIST")
  async checkInBooking(
    @Param("id") id: string,
    @Req() request: AuthRequest
  ) {
    protectAttendanceMutation(request);
    const now = new Date();
    const seatBooking = await this.prisma.seatBooking.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, fullName: true } },
        chairs: true,
      },
    });

    if (seatBooking) {
      if (seatBooking.checkedOutAt) {
        throw new ConflictException(
          `This guest was already checked out at ${seatBooking.checkedOutAt.toLocaleTimeString()}.`
        );
      }
      if (seatBooking.checkedInAt) {
        throw new ConflictException(
          `This guest was already checked in at ${seatBooking.checkedInAt.toLocaleTimeString()}.`
        );
      }

      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${seatBooking.userId}::uuid FOR UPDATE`;

        const [activeSeatSession, activeLegacySession] = await Promise.all([
          tx.seatBooking.findFirst({
            where: {
              userId: seatBooking.userId,
              checkedInAt: { not: null },
              checkedOutAt: null,
              id: { not: id },
            },
            select: { id: true, tableLabel: true },
          }),
          tx.tableRequest.findFirst({
            where: {
              userId: seatBooking.userId,
              status: "APPROVED",
              checkedInAt: { not: null },
              checkedOutAt: null,
            },
            select: { id: true, tableLabel: true },
          }),
        ]);
        if (activeSeatSession || activeLegacySession) {
          throw new ConflictException(
            "This member is already checked in and playing. Check them out before starting a new session."
          );
        }

        const updated = await tx.seatBooking.updateMany({
          where: { id, checkedInAt: null, checkedOutAt: null },
          data: { checkedInAt: now, checkedInBy: request.user.id },
        });
        if (!updated.count) {
          throw new ConflictException(
            "Another receptionist already checked in this guest."
          );
        }
      });

      await this.cache.del(RECEPTION_CACHE_KEY, "floor:plan");
      this.realtime.publish("checkin.updated");
      this.realtime.publish("attendance.updated");
      this.realtime.publish("booking.updated");
      this.realtime.publish("seat.updated");

      await this.notifications.createMany([
        {
          recipientUserId: seatBooking.userId,
          category: "SEATING",
          type: "CHECKED_IN",
          title: "Checked In",
          message: `Welcome to ${seatBooking.tableLabel}! Your playing timer is now live.`,
          href: "/member-dashboard",
        },
        {
          recipientRole: "CASHIER",
          category: "SEATING",
          type: "CHECKED_IN",
          title: `Player Checked In · ${seatBooking.user.fullName || "Guest"}`,
          message: `Seated at ${seatBooking.tableLabel} (${seatBooking.chairs.map((c) => c.chairLabel).join(", ") || "assigned seat"}).`,
          href: "/cashier",
        },
        {
          recipientRole: "GAME_RUNNER",
          category: "SEATING",
          type: "CHECKED_IN",
          title: `Player Checked In · ${seatBooking.user.fullName || "Guest"}`,
          message: `Seated at ${seatBooking.tableLabel} (${seatBooking.chairs.map((c) => c.chairLabel).join(", ") || "assigned seat"}).`,
          href: "/gr",
        },
      ]);

      void this.queue.enqueueCheckInNotification({
        tableRequestId: seatBooking.id,
        memberId: seatBooking.userId,
        memberName: seatBooking.user.fullName || "Club Member",
        tableLabel: `${seatBooking.zone} · ${seatBooking.tableLabel} (${seatBooking.chairs.map((c) => c.chairLabel).join(", ")})`,
        actorId: request.user.id,
        actorName: request.user.fullName || "Receptionist",
        action: "CHECKED_IN",
      });

      return {
        success: true,
        checkedInAt: now.toISOString(),
        checkedInByName: request.user.fullName || "Receptionist",
      };
    }

    const legacy = await this.prisma.tableRequest.findUnique({
      where: { id },
      include: { user: { select: { id: true, fullName: true } } },
    });
    if (!legacy) {
      throw new NotFoundException("Booking was not found.");
    }
    if (legacy.status !== "APPROVED") {
      throw new ConflictException(
        "Approve the table booking before marking this guest as checked in."
      );
    }
    if (legacy.checkedOutAt) {
      throw new ConflictException(
        `This guest was already checked out at ${legacy.checkedOutAt.toLocaleTimeString()}.`
      );
    }
    if (legacy.checkedInAt) {
      throw new ConflictException(
        `This guest was already checked in at ${legacy.checkedInAt.toLocaleTimeString()}.`
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${legacy.userId}::uuid FOR UPDATE`;

      const [activeSeatSession, activeLegacySession] = await Promise.all([
        tx.seatBooking.findFirst({
          where: {
            userId: legacy.userId,
            checkedInAt: { not: null },
            checkedOutAt: null,
          },
          select: { id: true, tableLabel: true },
        }),
        tx.tableRequest.findFirst({
          where: {
            userId: legacy.userId,
            status: "APPROVED",
            checkedInAt: { not: null },
            checkedOutAt: null,
            id: { not: id },
          },
          select: { id: true, tableLabel: true },
        }),
      ]);
      if (activeSeatSession || activeLegacySession) {
        throw new ConflictException(
          "This member is already checked in and playing. Check them out before starting a new session."
        );
      }

      const updatedLegacy = await tx.tableRequest.updateMany({
        where: { id, status: "APPROVED", checkedInAt: null, checkedOutAt: null },
        data: { checkedInAt: now, checkedInBy: request.user.id },
      });
      if (!updatedLegacy.count) {
        throw new ConflictException(
          "Another receptionist already checked in this guest."
        );
      }
    });

    await this.cache.del(RECEPTION_CACHE_KEY);
    this.realtime.publish("checkin.updated");
    this.realtime.publish("attendance.updated");
    this.realtime.publish("booking.updated");
    this.realtime.publish("table.requests.updated");

    await this.notifications.notifyUser(legacy.userId, {
      category: "SEATING",
      type: "CHECKED_IN",
      title: "Checked In",
      message: `Welcome to ${legacy.tableLabel}! Your playing timer is now live.`,
      href: "/member-dashboard",
    });

    void this.queue.enqueueCheckInNotification({
      tableRequestId: legacy.id,
      memberId: legacy.userId,
      memberName: legacy.user.fullName || "Club Member",
      tableLabel: legacy.tableLabel,
      actorId: request.user.id,
      actorName: request.user.fullName || "Receptionist",
      action: "CHECKED_IN",
    });

    return {
      success: true,
      checkedInAt: now.toISOString(),
      checkedInByName: request.user.fullName || "Receptionist",
    };
  }

  @Post("bookings/:id/check-out")
  @Roles("RECEPTIONIST")
  async checkOutBooking(
    @Param("id") id: string,
    @Req() request: AuthRequest
  ) {
    protectAttendanceMutation(request);
    const now = new Date();

    const outcome = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "SeatBooking" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const seatBooking = await tx.seatBooking.findUnique({
        where: { id },
        include: {
          user: { select: { id: true, fullName: true } },
          chairs: { orderBy: { chairLabel: "asc" } },
        },
      });

      if (seatBooking) {
        if (seatBooking.checkedOutAt) {
          throw new ConflictException(
            `This guest was already checked out at ${seatBooking.checkedOutAt.toLocaleTimeString()}.`
          );
        }
        if (!seatBooking.checkedInAt) {
          throw new ConflictException(
            "Only checked-in guests can be checked out."
          );
        }

        const updated = await tx.seatBooking.updateMany({
          where: { id, checkedInAt: { not: null }, checkedOutAt: null },
          data: { checkedOutAt: now, checkedOutBy: request.user.id },
        });
        if (!updated.count) {
          throw new ConflictException(
            "Another receptionist already checked out this guest."
          );
        }

        await tx.attendanceBreak.updateMany({
          where: { seatBookingId: id, endedAt: null },
          data: {
            endedAt: now,
            endedById: request.user.id,
            endedByName: request.user.fullName || "Receptionist",
          },
        });

        const activeChairs = seatBooking.chairs.filter((c) => c.activeKey !== null);
        const chairsToPromote = activeChairs.length ? activeChairs : seatBooking.chairs;

        await tx.seatBookingChair.updateMany({
          where: { bookingId: id, activeKey: { not: null } },
          data: { activeKey: null },
        });

        const promoted: WaitlistPromotionResult[] = [];
        for (const chair of chairsToPromote) {
          const next = await promoteNextWaitlistForChair(tx, {
            tableId: seatBooking.tableId,
            chairId: chair.chairId,
            chairLabel: chair.chairLabel,
            zone: seatBooking.zone,
            tableLabel: seatBooking.tableLabel,
            actorId: request.user.id,
            actorName: request.user.fullName || "Receptionist",
            now,
          });
          if (next) promoted.push(next);
        }

        const chairLabels = seatBooking.chairs.map((c) => c.chairLabel);
        return {
          kind: "SEAT_BOOKING" as const,
          bookingId: seatBooking.id,
          memberId: seatBooking.userId,
          memberName: seatBooking.user.fullName || "Club Member",
          tableLabel: chairLabels.length
            ? `${seatBooking.zone} · ${seatBooking.tableLabel} (${chairLabels.join(", ")})`
            : `${seatBooking.zone} · ${seatBooking.tableLabel}`,
          chairs: chairLabels,
          promotedWaitlist: promoted,
        };
      }

      await tx.$queryRaw`SELECT "id" FROM "TableRequest" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const legacy = await tx.tableRequest.findUnique({
        where: { id },
        include: { user: { select: { id: true, fullName: true } } },
      });
      if (!legacy) {
        throw new NotFoundException("Booking was not found.");
      }
      if (legacy.checkedOutAt) {
        throw new ConflictException(
          `This guest was already checked out at ${legacy.checkedOutAt.toLocaleTimeString()}.`
        );
      }
      if (!legacy.checkedInAt) {
        throw new ConflictException(
          "Only checked-in guests can be checked out."
        );
      }

      const updatedLegacy = await tx.tableRequest.updateMany({
        where: { id, checkedInAt: { not: null }, checkedOutAt: null },
        data: { checkedOutAt: now, checkedOutBy: request.user.id },
      });
      if (!updatedLegacy.count) {
        throw new ConflictException(
          "Another receptionist already checked out this guest."
        );
      }

      await tx.attendanceBreak.updateMany({
        where: { tableRequestId: id, endedAt: null },
        data: {
          endedAt: now,
          endedById: request.user.id,
          endedByName: request.user.fullName || "Receptionist",
        },
      });

      return {
        kind: "TABLE_REQUEST" as const,
        bookingId: legacy.id,
        memberId: legacy.userId,
        memberName: legacy.user.fullName || "Club Member",
        tableLabel: legacy.tableLabel,
        chairs: [] as string[],
        promotedWaitlist: [] as WaitlistPromotionResult[],
      };
    });

    await this.cache.del(
      RECEPTION_CACHE_KEY,
      "floor:plan",
      "club:tables:staff",
      "club:tables:member",
      "public:overview"
    );
    this.realtime.publish("checkin.updated");
    this.realtime.publish("attendance.updated");
    this.realtime.publish("booking.updated");
    this.realtime.publish("seat.updated");
    this.realtime.publish("waitlist.updated");
    this.realtime.publish("table.requests.updated");
    this.realtime.publish("club.tables.updated");

    const checkoutNotifs = [
      {
        recipientUserId: outcome.memberId,
        category: "SEATING" as const,
        type: "CHECKED_OUT",
        title: "Checked Out",
        message: `Checked out of ${outcome.tableLabel}. Your playing time is saved on the Weekly Leaderboard.`,
        href: "/member-dashboard",
      },
      ...outcome.promotedWaitlist.map((p) => ({
        recipientUserId: p.memberId,
        category: "SEATING" as const,
        type: "WAITLIST_PROMOTED",
        title: "Seat Ready · Waitlist Promoted",
        message: `You moved from Queue #1 into ${p.chairLabel} at ${p.tableLabel}!`,
        href: "/member-dashboard?view=tables",
      })),
    ];
    await this.notifications.createMany(checkoutNotifs);

    void this.queue.enqueueCheckInNotification({
      tableRequestId: outcome.bookingId,
      memberId: outcome.memberId,
      memberName: outcome.memberName,
      tableLabel: outcome.tableLabel,
      actorId: request.user.id,
      actorName: request.user.fullName || "Receptionist",
      action: "CHECKED_OUT",
    });

    return {
      success: true,
      checkedOutAt: now.toISOString(),
      checkedOutByName: request.user.fullName || "Receptionist",
      releasedChairs: outcome.chairs,
      promotedWaitlist: outcome.promotedWaitlist,
    };
  }
}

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
import { nextPlayerCode } from "./player-code";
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
      const player = await this.prisma.$transaction(async (tx) => {
        const playerCode = await nextPlayerCode(tx);
        return tx.user.create({
          data: {
            fullName,
            phone,
            email,
            employeeId: playerCode,
            role: "PLAYER",
            kycStatus: "KYC_REQUIRED",
          },
          select: { id: true, fullName: true, phone: true, email: true, employeeId: true },
        });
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
  async listBookings(
    @Req() request: AuthRequest,
    @Query("tab") tabParam?: string,
    @Query("page") pageParam?: string,
    @Query("limit") limitParam?: string,
    @Query("search") searchParam?: string,
    @Query("date") dateParam?: string
  ) {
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

    const hasQueryParams = Boolean(
      (tabParam && tabParam.trim()) ||
        (pageParam && pageParam.trim()) ||
        (limitParam && limitParam.trim()) ||
        (searchParam && searchParam.trim()) ||
        (dateParam && dateParam.trim())
    );

    const rawTab = (tabParam ?? "ALL").trim().toUpperCase();
    const normalizedTab:
      | "ALL"
      | "CHECK_IN"
      | "CHECK_OUT"
      | "WITH_FOOD"
      | "CHECKED_OUT"
      | "CANCELLED"
      | "EXPIRED" =
      rawTab === "CHECK_IN" || rawTab === "PENDING_CHECKIN" || rawTab === "PENDING"
        ? "CHECK_IN"
        : rawTab === "CHECK_OUT" || rawTab === "CHECKED_IN" || rawTab === "PLAYING"
          ? "CHECK_OUT"
          : rawTab === "WITH_FOOD" || rawTab === "FOOD"
            ? "WITH_FOOD"
            : rawTab === "CHECKED_OUT"
              ? "CHECKED_OUT"
              : rawTab === "CANCELLED"
                ? "CANCELLED"
                : rawTab === "EXPIRED"
                  ? "EXPIRED"
                  : "ALL";

    const parsedPage = Number.parseInt((pageParam ?? "1").trim(), 10);
    const requestedPage = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

    const parsedLimit = Number.parseInt((limitParam ?? (hasQueryParams ? "15" : "200")).trim(), 10);
    const safeLimit = hasQueryParams
      ? Math.max(1, Math.min(100, Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 15))
      : 200;

    const search = (searchParam ?? "").trim();
    const searchLower = search.toLowerCase();

    let dateRange: { start: Date; end: Date } | null = null;
    const rawDate = (dateParam ?? "").trim();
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
      dateRange = {
        start: new Date(startMs),
        end: new Date(startMs + 24 * 60 * 60 * 1000),
      };
    }

    if (!hasQueryParams) {
      const cached = await this.cache.get<{
        bookings: Array<Record<string, unknown>>;
        auditLogs: unknown[];
        stats: unknown;
        pagination?: unknown;
      }>(RECEPTION_CACHE_KEY);
      if (cached) {
        return { ...redactForRole(cached), cached: true };
      }
    }

    // Exact global counts from PostgreSQL (fast indexed counts — never truncated)
    const [
      seatPendingCount,
      seatCheckedInCount,
      seatCheckedOutCount,
      seatCancelledCount,
      seatExpiredCount,
      seatAwaitingApprovalCount,
      legacyPendingCount,
      legacyCheckedInCount,
      legacyCheckedOutCount,
      legacyCancelledCount,
      legacyExpiredCount,
      legacyAwaitingApprovalCount,
      auditLogs,
    ] = await Promise.all([
      this.prisma.seatBooking.count({
        where: {
          checkedInAt: null,
          checkedOutAt: null,
          status: { in: ["PENDING_REVIEW", "APPROVED"] },
        },
      }),
      this.prisma.seatBooking.count({
        where: {
          checkedInAt: { not: null },
          checkedOutAt: null,
        },
      }),
      this.prisma.seatBooking.count({
        where: { checkedOutAt: { not: null } },
      }),
      this.prisma.seatBooking.count({
        where: {
          status: "REJECTED",
          checkedInAt: null,
          checkedOutBy: { not: null },
        },
      }),
      this.prisma.seatBooking.count({
        where: {
          status: "REJECTED",
          checkedInAt: null,
          checkedOutBy: null,
        },
      }),
      this.prisma.seatBooking.count({
        where: {
          status: "PENDING_REVIEW",
          checkedInAt: null,
          checkedOutAt: null,
        },
      }),
      this.prisma.tableRequest.count({
        where: {
          checkedInAt: null,
          checkedOutAt: null,
          status: { in: ["PENDING_REVIEW", "APPROVED"] },
        },
      }),
      this.prisma.tableRequest.count({
        where: {
          checkedInAt: { not: null },
          checkedOutAt: null,
          status: "APPROVED",
        },
      }),
      this.prisma.tableRequest.count({
        where: { checkedOutAt: { not: null } },
      }),
      this.prisma.tableRequest.count({
        where: {
          status: "REJECTED",
          checkedInAt: null,
          reviewedBy: { not: null },
        },
      }),
      this.prisma.tableRequest.count({
        where: {
          status: "REJECTED",
          checkedInAt: null,
          reviewedBy: null,
        },
      }),
      this.prisma.tableRequest.count({
        where: {
          status: "PENDING_REVIEW",
          checkedInAt: null,
          checkedOutAt: null,
        },
      }),
      this.prisma.checkInAuditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
    ]);

    // Tab + date + search WHERE builders for SeatBooking (primary table)
    const tabWhere: Prisma.SeatBookingWhereInput =
      normalizedTab === "CHECK_IN"
        ? {
            checkedInAt: null,
            checkedOutAt: null,
            status: { in: ["PENDING_REVIEW", "APPROVED"] },
          }
        : normalizedTab === "CHECK_OUT"
          ? {
              checkedInAt: { not: null },
              checkedOutAt: null,
            }
          : normalizedTab === "CHECKED_OUT"
            ? { checkedOutAt: { not: null } }
            : normalizedTab === "CANCELLED"
              ? {
                  status: "REJECTED",
                  checkedInAt: null,
                  checkedOutBy: { not: null },
                }
              : normalizedTab === "EXPIRED"
                ? {
                    status: "REJECTED",
                    checkedInAt: null,
                    checkedOutBy: null,
                  }
                : {
                    // ALL & WITH_FOOD scope to active bookings
                    checkedOutAt: null,
                    NOT: { status: "REJECTED", checkedInAt: null },
                  };

    const dateWhere: Prisma.SeatBookingWhereInput = dateRange
      ? normalizedTab === "CHECK_IN" ||
        normalizedTab === "CANCELLED" ||
        normalizedTab === "EXPIRED"
        ? { createdAt: { gte: dateRange.start, lt: dateRange.end } }
        : normalizedTab === "CHECK_OUT"
          ? { checkedInAt: { gte: dateRange.start, lt: dateRange.end } }
          : normalizedTab === "CHECKED_OUT"
            ? { checkedOutAt: { gte: dateRange.start, lt: dateRange.end } }
            : {
                OR: [
                  { createdAt: { gte: dateRange.start, lt: dateRange.end } },
                  { checkedInAt: { gte: dateRange.start, lt: dateRange.end } },
                  { checkedOutAt: { gte: dateRange.start, lt: dateRange.end } },
                ],
              }
      : {};

    let searchWhere: Prisma.SeatBookingWhereInput = {};
    if (search) {
      const orClauses: Prisma.SeatBookingWhereInput[] = [
        { user: { fullName: { contains: search, mode: "insensitive" } } },
        { user: { phone: { contains: search, mode: "insensitive" } } },
        { user: { email: { contains: search, mode: "insensitive" } } },
        { user: { employeeId: { contains: search, mode: "insensitive" } } },
        { tableLabel: { contains: search, mode: "insensitive" } },
        { table: { name: { contains: search, mode: "insensitive" } } },
        { table: { number: { contains: search, mode: "insensitive" } } },
        {
          chairs: {
            some: { chairLabel: { contains: search, mode: "insensitive" } },
          },
        },
      ];
      if (canViewDocuments) {
        orClauses.push({
          user: {
            kycApplication: {
              panNumber: { contains: search, mode: "insensitive" },
            },
          },
        });
      }
      if (searchLower === "vip" || searchLower === "normal") {
        orClauses.push({ zone: searchLower === "vip" ? "VIP" : "NORMAL" });
      }
      // Parameterized prefix match for short Booking IDs (#XXXXXXXX) & Player IDs (GT-NNN / PK-XXXXXX)
      const cleanedHex = searchLower.replace(/^(gt-|pk-|#)/, "").replace(/[^0-9a-f-]/g, "");
      if (cleanedHex.length >= 4) {
        const pattern = `${cleanedHex}%`;
        const matchedIds = await this.prisma.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "SeatBooking"
          WHERE CAST("id" AS text) ILIKE ${pattern}
             OR CAST("userId" AS text) ILIKE ${pattern}
          LIMIT 200
        `;
        if (matchedIds.length) {
          orClauses.push({ id: { in: matchedIds.map((r) => r.id) } });
        }
      }
      searchWhere = { OR: orClauses };
    }

    const combinedSeatWhere: Prisma.SeatBookingWhereInput = {
      AND: [tabWhere, dateWhere, searchWhere],
    };

    const seatOrderBy: Prisma.SeatBookingOrderByWithRelationInput[] =
      normalizedTab === "CHECK_IN"
        ? [{ createdAt: "asc" }]
        : normalizedTab === "CHECK_OUT"
          ? [{ checkedInAt: "desc" }]
          : normalizedTab === "CHECKED_OUT"
            ? [{ checkedOutAt: "desc" }]
            : normalizedTab === "CANCELLED" || normalizedTab === "EXPIRED"
              ? [{ createdAt: "desc" }]
              : [
                  // ALL / WITH_FOOD: prioritize awaiting check-in first, then active playing
                  { checkedInAt: { sort: "asc", nulls: "first" } },
                  { createdAt: "desc" },
                ];

    // Fetch exact matching count + safely bounded legacy count
    const legacyTabWhere: Prisma.TableRequestWhereInput =
      normalizedTab === "CHECK_IN"
        ? {
            checkedInAt: null,
            checkedOutAt: null,
            status: { in: ["PENDING_REVIEW", "APPROVED"] },
          }
        : normalizedTab === "CHECK_OUT"
          ? {
              checkedInAt: { not: null },
              checkedOutAt: null,
              status: "APPROVED",
            }
          : normalizedTab === "CHECKED_OUT"
            ? { checkedOutAt: { not: null } }
            : normalizedTab === "CANCELLED"
              ? {
                  status: "REJECTED",
                  checkedInAt: null,
                  reviewedBy: { not: null },
                }
              : normalizedTab === "EXPIRED"
                ? {
                    status: "REJECTED",
                    checkedInAt: null,
                    reviewedBy: null,
                  }
                : {
                    checkedOutAt: null,
                    status: { in: ["PENDING_REVIEW", "APPROVED"] },
                  };

    const seatInclude = {
      user: {
        select: {
          id: true,
          employeeId: true,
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
      chairs: { orderBy: { chairLabel: "asc" as const } },
      breaks: { orderBy: { startedAt: "asc" as const } },
      checkInActor: { select: { id: true, fullName: true } },
      checkOutActor: { select: { id: true, fullName: true } },
      tokenAllocation: {
        select: {
          id: true,
          amountInr: true,
          tokensAllocated: true,
          givenAt: true,
          createdAt: true,
          reconciledAt: true,
          paymentReference: true,
          receptionist: { select: { fullName: true } },
        },
      },
      chipRequests: {
        select: {
          id: true,
          requestCode: true,
          status: true,
          totalChipValueInr: true,
          chipIssue: {
            select: { id: true, issueCode: true, dealerConfirmedAt: true },
          },
        },
      },
      chipIssues: {
        select: {
          id: true,
          totalChipValueInr: true,
          dealerConfirmedAt: true,
          grHandedAt: true,
        },
      },
      chipReturns: {
        select: {
          id: true,
          status: true,
          countedTotalInr: true,
        },
      },
    };

    const needsFullFilter = normalizedTab === "WITH_FOOD";
    const [rawMatchingSeatCount, activeFoodOrders, legacyRequestsRaw] = await Promise.all([
      this.prisma.seatBooking.count({ where: combinedSeatWhere }),
      // Count active food orders across active bookings accurately
      this.prisma.memberOrder.findMany({
        select: {
          id: true,
          userId: true,
          status: true,
          total: true,
          note: true,
          createdAt: true,
          items: true,
        },
        orderBy: { createdAt: "desc" },
        take: 500,
      }),
      hasQueryParams && !needsFullFilter
        ? Promise.resolve([])
        : this.prisma.tableRequest.findMany({
            where: legacyTabWhere,
            include: {
              user: {
                select: {
                  id: true,
                  employeeId: true,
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
            orderBy: [
              { checkedOutAt: "asc" },
              { checkedInAt: "asc" },
              { requestedAt: "desc" },
            ],
            take: 100,
          }),
    ]);

    const recentOrders = activeFoodOrders;
    const ordersById = new Map(recentOrders.map((o) => [o.id, o]));
    const ordersByUser = new Map<string, typeof recentOrders>();
    for (const order of recentOrders) {
      const list = ordersByUser.get(order.userId) ?? [];
      list.push(order);
      ordersByUser.set(order.userId, list);
    }

    // Active bookings with food orders (for accurate tab badge count)
    const activeBookingUserWindow = await this.prisma.seatBooking.findMany({
      where: {
        checkedOutAt: null,
        NOT: { status: "REJECTED", checkedInAt: null },
      },
      select: { id: true, userId: true, orderId: true, createdAt: true },
    });
    const withFoodBookingIds = new Set<string>();
    for (const ab of activeBookingUserWindow) {
      const startMs = ab.createdAt.getTime() - 60_000;
      const hasLinked = Boolean(ab.orderId && ordersById.has(ab.orderId));
      const hasUserOrder = (ordersByUser.get(ab.userId) ?? []).some(
        (o) => o.createdAt.getTime() >= startMs
      );
      if (hasLinked || hasUserOrder) withFoodBookingIds.add(ab.id);
    }

    let safeTotal = rawMatchingSeatCount;
    let safeTotalPages = Math.max(1, Math.ceil(safeTotal / safeLimit));
    let safePage = Math.min(requestedPage, safeTotalPages);
    let skip = (safePage - 1) * safeLimit;

    // For WITH_FOOD, filter by matching active food booking IDs so server pagination stays exact
    const effectiveSeatWhere: Prisma.SeatBookingWhereInput =
      normalizedTab === "WITH_FOOD"
        ? {
            AND: [
              combinedSeatWhere,
              { id: { in: Array.from(withFoodBookingIds) } },
            ],
          }
        : combinedSeatWhere;

    if (normalizedTab === "WITH_FOOD") {
      safeTotal = await this.prisma.seatBooking.count({ where: effectiveSeatWhere });
      safeTotalPages = Math.max(1, Math.ceil(safeTotal / safeLimit));
      safePage = Math.min(requestedPage, safeTotalPages);
      skip = (safePage - 1) * safeLimit;
    }

    const seatBookings = await this.prisma.seatBooking.findMany({
      where: effectiveSeatWhere,
      include: seatInclude,
      orderBy: seatOrderBy,
      skip: hasQueryParams ? skip : 0,
      take: hasQueryParams ? safeLimit : 200,
    });

    // Visit counts per user (accurate across all pages!)
    const pageUserIds = Array.from(
      new Set([
        ...seatBookings.map((b) => b.userId),
        ...legacyRequestsRaw.map((r) => r.userId),
      ])
    );

    const now = new Date();
    const weekBounds = indiaWeekBounds(indiaWeekStartKey(now), now);

    const [weekSeatSessions, weekLegacySessions, visitCountsRows] =
      pageUserIds.length
        ? await Promise.all([
            this.prisma.seatBooking.findMany({
              where: {
                userId: { in: pageUserIds },
                checkedInAt: { lt: weekBounds.end },
                checkedOutAt: { not: null, gt: weekBounds.start },
              },
              select: {
                id: true,
                userId: true,
                checkedInAt: true,
                seatInAt: true,
                checkedOutAt: true,
                breaks: { select: { startedAt: true, endedAt: true } },
              },
            }),
            this.prisma.tableRequest.findMany({
              where: {
                userId: { in: pageUserIds },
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
            this.prisma.seatBooking.groupBy({
              by: ["userId"],
              where: {
                userId: { in: pageUserIds },
                checkedOutAt: { not: null },
              },
              _count: { _all: true },
            }),
          ])
        : [[], [], []];

    const totalVisitsByUser = new Map<string, number>();
    for (const row of visitCountsRows) {
      totalVisitsByUser.set(row.userId, row._count._all);
    }

    const completedSessionsByUser = new Map<
      string,
      Array<{ id: string; seconds: number }>
    >();
    for (const s of [...weekSeatSessions, ...weekLegacySessions]) {
      // Strictly start SeatBooking timer from seatInAt (when GR hands coins to member)
      const timerStart: Date | null = "seatInAt" in s ? (s.seatInAt as Date | null) : null;
      const secs = playingSeconds(
        timerStart,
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
      const isRejectedNoCheckIn = b.status === "REJECTED" && !b.checkedInAt;
      const bookingState = isRejectedNoCheckIn
        ? b.checkedOutBy
          ? ("CANCELLED" as const)
          : ("EXPIRED" as const)
        : b.checkedOutAt
          ? ("CHECKED_OUT" as const)
          : b.checkedInAt
            ? b.breaks.some((pause) => !pause.endedAt)
              ? ("ON_BREAK" as const)
              : ("PLAYING" as const)
            : b.status === "PENDING_REVIEW"
              ? ("PENDING" as const)
              : ("CONFIRMED" as const);
      const outstandingFoodOrdersCount = userOrders.filter(
        (order) => order.status !== "COMPLETED"
      ).length;
      const tokenSummary = b.tokenAllocation
        ? {
            amountInr: b.tokenAllocation.amountInr,
            tokensAllocated: b.tokenAllocation.tokensAllocated,
            givenAt: (
              b.tokenAllocation.givenAt ?? b.tokenAllocation.createdAt
            ).toISOString(),
            givenByName: b.tokenAllocation.receptionist.fullName,
            reconciledAt: b.tokenAllocation.reconciledAt?.toISOString() ?? null,
            paymentReference: b.tokenAllocation.paymentReference,
          }
        : null;
      const pendingReqCount = b.chipRequests.filter((r) => r.status === "PENDING").length;
      const unissuedVerifiedCount = b.chipRequests.filter(
        (r) => r.status === "PAYMENT_VERIFIED" && !r.chipIssue
      ).length;
      const unconfirmedIssueCount = b.chipIssues.filter((i) => !i.grHandedAt).length;
      const openReturnCount = b.chipReturns.filter((r) => r.status === "PENDING_COUNT").length;
      const discrepancyHoldCount = b.chipReturns.filter((r) => r.status === "DISCREPANCY_HOLD").length;
      const issuedInr = b.chipIssues.reduce((s, i) => s + i.totalChipValueInr, 0);
      const returnedInr = b.chipReturns
        .filter((r) => r.status === "CLOSED")
        .reduce((s, r) => s + (r.countedTotalInr ?? 0), 0);
      const physicalChipSummary =
        b.chipRequests.length || b.chipIssues.length || b.chipReturns.length
          ? {
              pendingReqCount,
              unissuedVerifiedCount,
              unconfirmedIssueCount,
              openReturnCount,
              discrepancyHoldCount,
              issuedInr,
              returnedInr,
              expectedInPlayInr: Math.max(0, issuedInr - returnedInr),
            }
          : null;
      return {
        id: b.id,
        bookingCode: b.id.slice(0, 8).toUpperCase(),
        playerCode: b.user.employeeId || `PK-${b.userId.slice(0, 6).toUpperCase()}`,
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
        bookingState,
        tokenSummary,
        physicalChipSummary,
        outstandingFoodOrdersCount,
        totalVisits: totalVisitsByUser.get(b.userId) ?? 0,
        requestedAt: b.createdAt.toISOString(),
        checkedInAt: b.checkedInAt?.toISOString() ?? null,
        seatInAt: b.seatInAt?.toISOString() ?? null,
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
            ? b.breaks.some((pause) => !pause.endedAt)
              ? ("ON_BREAK" as const)
              : ("CHECKED_IN" as const)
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

    const mappedLegacy = legacyRequestsRaw.map((req) => {
      const startMs = req.requestedAt.getTime() - 60_000;
      const endMs = req.checkedOutAt ? req.checkedOutAt.getTime() + 60_000 : null;
      const userOrders = (ordersByUser.get(req.userId) ?? []).filter((order) => {
        const t = order.createdAt.getTime();
        return t >= startMs && (endMs === null || t <= endMs);
      });
      const isRejectedLegacy = req.status === "REJECTED" && !req.checkedInAt;
      const legacyState = isRejectedLegacy
        ? req.reviewedBy
          ? ("CANCELLED" as const)
          : ("EXPIRED" as const)
        : req.checkedOutAt
          ? ("CHECKED_OUT" as const)
          : req.checkedInAt
            ? req.breaks.some((pause) => !pause.endedAt)
              ? ("ON_BREAK" as const)
              : ("PLAYING" as const)
            : req.status === "PENDING_REVIEW"
              ? ("PENDING" as const)
              : ("CONFIRMED" as const);
      return {
        id: req.id,
        bookingCode: req.id.slice(0, 8).toUpperCase(),
        playerCode: req.user.employeeId || `PK-${req.userId.slice(0, 6).toUpperCase()}`,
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
        bookingState: legacyState,
        tokenSummary: null,
        outstandingFoodOrdersCount: userOrders.filter(
          (order) => order.status !== "COMPLETED"
        ).length,
        totalVisits: totalVisitsByUser.get(req.userId) ?? 0,
        requestedAt: req.requestedAt.toISOString(),
        checkedInAt: req.checkedInAt?.toISOString() ?? null,
        seatInAt: null as string | null,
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
            ? req.breaks.some((pause) => !pause.endedAt)
              ? ("ON_BREAK" as const)
              : ("CHECKED_IN" as const)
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
        .filter(
          (b) =>
            b.bookingState !== "CHECKED_OUT" &&
            b.bookingState !== "CANCELLED" &&
            b.bookingState !== "EXPIRED"
        )
        .map((b) => b.userId)
    );
    const dedupedLegacy = mappedLegacy.filter(
      (req) =>
        req.bookingState === "CHECKED_OUT" ||
        req.bookingState === "CANCELLED" ||
        req.bookingState === "EXPIRED" ||
        !seatBookingUserIds.has(req.userId)
    );
    const bookings = [...mappedSeatBookings, ...dedupedLegacy];

    const stats = {
      totalBookings: seatPendingCount + seatCheckedInCount + legacyPendingCount + legacyCheckedInCount,
      pendingCheckIn: seatPendingCount + legacyPendingCount,
      checkedIn: seatCheckedInCount + legacyCheckedInCount,
      checkedOut: seatCheckedOutCount + legacyCheckedOutCount,
      cancelled: seatCancelledCount + legacyCancelledCount,
      expired: seatExpiredCount + legacyExpiredCount,
      awaitingTableApproval: seatAwaitingApprovalCount + legacyAwaitingApprovalCount,
      withFoodOrders: withFoodBookingIds.size,
    };

    const pagination = hasQueryParams
      ? {
          page: safePage,
          limit: safeLimit,
          total: safeTotal,
          totalPages: safeTotalPages,
          hasNext: safePage < safeTotalPages,
          hasPrev: safePage > 1,
        }
      : {
          page: 1,
          limit: bookings.length || safeLimit,
          total: bookings.length,
          totalPages: 1,
          hasNext: false,
          hasPrev: false,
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
      pagination,
    };

    if (!hasQueryParams) {
      await this.cache.set(RECEPTION_CACHE_KEY, payload, 30);
    }
    return { ...redactForRole(payload), cached: false };
  }

  @Get("audit-logs")
  @Roles("RECEPTIONIST", "SUPER_ADMIN", "MANAGER", "ADMIN")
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
  @Roles("RECEPTIONIST", "SUPER_ADMIN")
  async checkInBooking(
    @Param("id") id: string,
    @Req() request: AuthRequest
  ) {
    protectAttendanceMutation(request);
    const now = new Date();
    const seatBooking = await this.prisma.seatBooking.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, fullName: true, kycStatus: true } },
        chairs: true,
      },
    });

    if (seatBooking) {
      if (seatBooking.status === "REJECTED" && !seatBooking.checkedInAt) {
        throw new ConflictException(
          "Cancelled or expired bookings cannot be checked in."
        );
      }
      if (seatBooking.user.kycStatus !== "APPROVED") {
        throw new ConflictException(
          "KYC verification must be approved at Reception before checking this guest in."
        );
      }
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
          title: "Checked In at Reception",
          message: `Welcome to ${seatBooking.tableLabel}! Your play timer will start when GR hands you your chips.`,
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
        // Dealer workflow commented out — GR coordinates coins directly with Cashier
        {
          recipientRole: "GAME_RUNNER",
          category: "SEATING",
          type: "CHECKED_IN",
          title: `Player Checked In · ${seatBooking.user.fullName || "Guest"}`,
          message: `Seated at ${seatBooking.tableLabel} (${seatBooking.chairs.map((c) => c.chairLabel).join(", ") || "assigned seat"}). Ready for GR chip/amount request.`,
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
      include: { user: { select: { id: true, fullName: true, kycStatus: true } } },
    });
    if (!legacy) {
      throw new NotFoundException("Booking was not found.");
    }
    if (legacy.status !== "APPROVED") {
      throw new ConflictException(
        "Approve the table booking before marking this guest as checked in."
      );
    }
    if (legacy.user.kycStatus !== "APPROVED") {
      throw new ConflictException(
        "KYC verification must be approved at Reception before checking this guest in."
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
  @Roles("RECEPTIONIST", "SUPER_ADMIN")
  async checkOutBooking(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @Body() body?: { confirmed?: boolean; overrideReason?: string }
  ) {
    protectAttendanceMutation(request);
    const now = new Date();
    const overrideReason =
      typeof body?.overrideReason === "string"
        ? body.overrideReason.trim().slice(0, 280)
        : "";

    const outcome = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "SeatBooking" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const seatBooking = await tx.seatBooking.findUnique({
        where: { id },
        include: {
          user: { select: { id: true, fullName: true } },
          chairs: { orderBy: { chairLabel: "asc" } },
          tokenAllocation: {
            select: {
              id: true,
              amountInr: true,
              tokensAllocated: true,
              reconciledAt: true,
            },
          },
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

        const [openFoodCount, openPhysReqs, openPhysIssues, openPhysReturns] = await Promise.all([
          tx.memberOrder.count({
            where: {
              userId: seatBooking.userId,
              status: { in: ["NEW", "ACCEPTED", "PREPARING", "READY"] },
              createdAt: { gte: new Date(seatBooking.createdAt.getTime() - 60_000) },
            },
          }),
          tx.chipRequest.count({
            where: {
              seatBookingId: seatBooking.id,
              status: { in: ["PENDING", "PAYMENT_VERIFIED"] },
              chipIssue: null,
            },
          }),
          tx.chipIssue.count({
            where: {
              seatBookingId: seatBooking.id,
              grHandedAt: null,
            },
          }),
          tx.chipReturnRequest.count({
            where: {
              seatBookingId: seatBooking.id,
              status: { in: ["PENDING_COUNT", "DISCREPANCY_HOLD"] },
            },
          }),
        ]);
        const hasPendingReconcile = Boolean(
          seatBooking.tokenAllocation && !seatBooking.tokenAllocation.reconciledAt
        );
        const hasOpenPhysicalChips =
          openPhysReqs > 0 || openPhysIssues > 0 || openPhysReturns > 0;
        if (
          (openFoodCount > 0 || hasPendingReconcile || hasOpenPhysicalChips) &&
          overrideReason.length < 5
        ) {
          const blockers: string[] = [];
          if (openFoodCount > 0) {
            blockers.push(`${openFoodCount} open food order(s)`);
          }
          if (hasPendingReconcile) {
            blockers.push("pending legacy token reconciliation");
          }
          if (openPhysReqs > 0) {
            blockers.push(`${openPhysReqs} unissued chip request(s)`);
          }
          if (openPhysIssues > 0) {
            blockers.push(`${openPhysIssues} pending GR chip handover(s)`);
          }
          if (openPhysReturns > 0) {
            blockers.push(`${openPhysReturns} open/hold chip return(s)`);
          }
          throw new ConflictException(
            `Checkout warning: ${blockers.join(", ")}. Enter an override reason (min 5 chars) to authorize checkout.`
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

        if (overrideReason) {
          await tx.checkInAuditLog.create({
            data: {
              tableRequestId: seatBooking.id,
              memberId: seatBooking.userId,
              actorId: request.user.id,
              actorName: request.user.fullName || "Receptionist",
              action: "CHECKED_OUT_OVERRIDE",
              details: `Authorized checkout override (openFood=${openFoodCount}, pendingReconcile=${hasPendingReconcile}, openPhysReqs=${openPhysReqs}, openPhysIssues=${openPhysIssues}, openPhysReturns=${openPhysReturns}): ${overrideReason}`,
            },
          });
        }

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

  @Get("seat-map")
  @Roles("GAME_RUNNER", "DEALER", "RECEPTIONIST", "SUPER_ADMIN")
  async getLiveSeatMap() {
    const [tables, activeLinks] = await Promise.all([
      this.prisma.clubTable.findMany({
        where: { active: true },
        include: { chairs: { orderBy: { chairNumber: "asc" } } },
        orderBy: [{ zone: "asc" }, { number: "asc" }],
      }),
      this.prisma.seatBookingChair.findMany({
        where: { activeKey: { not: null } },
        select: {
          chairId: true,
          bookingId: true,
          booking: {
            select: {
              id: true,
              checkedInAt: true,
              user: {
                select: {
                  fullName: true,
                  employeeId: true,
                },
              },
            },
          },
        },
      }),
    ]);

    const occupiedMap = new Map(
      activeLinks.map((link) => [
        link.chairId,
        {
          bookingId: link.booking.id,
          playerCode: link.booking.user.employeeId || "GT",
          playerName: link.booking.user.fullName || "Player",
          checkedIn: Boolean(link.booking.checkedInAt),
        },
      ])
    );

    return {
      tables: tables.map((t) => {
        const chairs = t.chairs
          .filter((c) => c.chairNumber <= t.seats)
          .map((c) => {
            const occ = occupiedMap.get(c.id) ?? null;
            return {
              id: c.id,
              chairNumber: c.chairNumber,
              label: c.label,
              occupied: Boolean(occ),
              occupiedBy: occ,
            };
          });
        const openCount = chairs.filter((c) => !c.occupied).length;
        return {
          id: t.id,
          number: t.number,
          name: t.name,
          zone: t.zone,
          game: t.game,
          stakes: t.stakes,
          seats: t.seats,
          openCount,
          chairs,
        };
      }),
    };
  }

  @Post("bookings/:id/change-seat")
  @Roles("GAME_RUNNER", "DEALER", "SUPER_ADMIN")
  async changePlayerSeat(
    @Param("id") id: string,
    @Body()
    body: {
      tableId?: string;
      chairId?: string;
      reason?: string;
    },
    @Req() request: AuthRequest
  ) {
    protectAttendanceMutation(request);

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id
      )
    ) {
      throw new BadRequestException("Invalid booking id.");
    }

    const tableId = typeof body?.tableId === "string" ? body.tableId.trim() : "";
    const chairId = typeof body?.chairId === "string" ? body.chairId.trim() : "";
    const reason = typeof body?.reason === "string" ? body.reason.trim() : "";

    if (!tableId || !chairId) {
      throw new BadRequestException("Please select both a target table and seat.");
    }
    if (reason.length < 5) {
      throw new BadRequestException(
        "Please enter a reason for changing the seat (minimum 5 characters)."
      );
    }
    if (reason.length > 300) {
      throw new BadRequestException("Reason must be 300 characters or fewer.");
    }

    const actorName = request.user.fullName || request.user.role;
    const actorRole = request.user.role;
    const now = new Date();

    let outcome: {
      bookingId: string;
      memberId: string;
      playerCode: string;
      playerName: string;
      oldTableId: string;
      oldTableLabel: string;
      oldZone: string;
      oldSeats: string[];
      tableId: string;
      tableLabel: string;
      zone: string;
      seatLabels: string[];
    };

    try {
      outcome = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "SeatBooking" WHERE "id" = ${id}::uuid FOR UPDATE`;

        const booking = await tx.seatBooking.findUnique({
          where: { id },
          include: {
            chairs: { orderBy: { chairLabel: "asc" } },
            user: {
              select: {
                id: true,
                fullName: true,
                employeeId: true,
              },
            },
          },
        });

        if (!booking) {
          throw new NotFoundException("Player booking was not found.");
        }
        if (booking.checkedOutAt) {
          throw new ConflictException(
            "Cannot change seat for a player who is already checked out."
          );
        }
        if (!booking.checkedInAt) {
          throw new ConflictException(
            "Only checked-in players can be moved mid-game."
          );
        }

        const targetTable = await tx.clubTable.findFirst({
          where: { id: tableId, active: true },
          select: { id: true, name: true, zone: true, seats: true },
        });
        if (!targetTable) {
          throw new NotFoundException("Target table was not found or is inactive.");
        }

        const targetChair = await tx.tableChair.findFirst({
          where: { id: chairId, tableId: targetTable.id },
          select: { id: true, chairNumber: true, label: true },
        });
        if (!targetChair || targetChair.chairNumber > targetTable.seats) {
          throw new BadRequestException(
            "Selected seat does not exist or is disabled on the target table."
          );
        }

        const oldSeats = booking.chairs.map((c) => c.chairLabel);
        const alreadyOnExactChair =
          booking.tableId === targetTable.id &&
          booking.chairs.length === 1 &&
          booking.chairs[0].chairId === targetChair.id;
        if (alreadyOnExactChair) {
          throw new BadRequestException(
            "Player is already seated in that exact chair."
          );
        }

        const existingOccupant = await tx.seatBookingChair.findFirst({
          where: {
            activeKey: targetChair.id,
            bookingId: { not: id },
          },
          select: {
            id: true,
            booking: {
              select: {
                user: {
                  select: { fullName: true, employeeId: true },
                },
              },
            },
          },
        });
        if (existingOccupant) {
          const occCode = existingOccupant.booking.user.employeeId || "Player";
          const occName = existingOccupant.booking.user.fullName || "";
          throw new ConflictException(
            `Seat ${targetChair.label} on ${targetTable.name} is already occupied by ${occCode}${occName ? ` (${occName})` : ""}.`
          );
        }

        await tx.seatBookingChair.deleteMany({ where: { bookingId: id } });
        await tx.seatBookingChair.create({
          data: {
            bookingId: id,
            chairId: targetChair.id,
            chairLabel: targetChair.label,
            activeKey: targetChair.id,
          },
        });

        await tx.seatBooking.update({
          where: { id },
          data: {
            tableId: targetTable.id,
            tableLabel: targetTable.name,
            zone: targetTable.zone,
          },
        });

        await Promise.all([
          tx.tableTokenSession.updateMany({
            where: { seatBookingId: id, status: "ACTIVE" },
            data: { tableId: targetTable.id },
          }),
          tx.tokenAllocation.updateMany({
            where: { seatBookingId: id, reconciledAt: null },
            data: {
              tableId: targetTable.id,
              tableLabel: targetTable.name,
            },
          }),
          tx.chipRequest.updateMany({
            where: {
              seatBookingId: id,
              status: { in: ["PENDING", "PAYMENT_VERIFIED"] },
              chipIssue: { is: null },
            },
            data: {
              tableId: targetTable.id,
              tableLabel: targetTable.name,
              seatLabels: [targetChair.label],
            },
          }),
          tx.chipIssue.updateMany({
            where: {
              seatBookingId: id,
              grHandedAt: null,
            },
            data: {
              tableId: targetTable.id,
              tableLabel: targetTable.name,
              seatLabels: [targetChair.label],
            },
          }),
          tx.chipReturnRequest.updateMany({
            where: {
              seatBookingId: id,
              status: "PENDING_COUNT",
            },
            data: {
              tableId: targetTable.id,
              tableLabel: targetTable.name,
              seatLabels: [targetChair.label],
            },
          }),
          tx.memberOrder.updateMany({
            where: {
              userId: booking.userId,
              status: { in: ["NEW", "ACCEPTED", "PREPARING", "READY"] },
            },
            data: {
              tableLabel: targetTable.name,
              seatLabel: targetChair.label,
            },
          }),
        ]);

        const playerCode = booking.user.employeeId || "GT";
        const playerName = booking.user.fullName || "Club Member";

        await tx.checkInAuditLog.create({
          data: {
            tableRequestId: id,
            memberId: booking.userId,
            actorId: request.user.id,
            actorName,
            action: "SEAT_CHANGED",
            details: `${actorRole} (${actorName}) moved ${playerCode} (${playerName}) from ${booking.tableLabel} (${oldSeats.join(", ") || "No seat"}) to ${targetTable.name} (${targetChair.label}). Reason: ${reason}`,
          },
        });

        return {
          bookingId: id,
          memberId: booking.userId,
          playerCode,
          playerName,
          oldTableId: booking.tableId,
          oldTableLabel: booking.tableLabel,
          oldZone: booking.zone,
          oldSeats,
          tableId: targetTable.id,
          tableLabel: targetTable.name,
          zone: targetTable.zone,
          seatLabels: [targetChair.label],
        };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException(
          "Selected seat was just taken by another player. Please pick another seat."
        );
      }
      throw error;
    }

    await this.cache.del(
      RECEPTION_CACHE_KEY,
      "floor:plan",
      "club:tables:staff",
      "club:tables:member",
      "public:overview"
    );

    this.realtime.publish("booking.updated");
    this.realtime.publish("checkin.updated");
    this.realtime.publish("attendance.updated");
    this.realtime.publish("seat.updated");
    this.realtime.publish("club.tables.updated");
    this.realtime.publish("tables.updated");
    this.realtime.publish("chip-requests.updated");
    this.realtime.publish("chip-custody.updated");
    this.realtime.publish("cashier.updated");
    this.realtime.publish("accounting.updated");
    this.realtime.publish("orders.updated");
    this.realtime.publish("players.updated");

    const fromText = `${outcome.oldTableLabel}${outcome.oldSeats.length ? ` (${outcome.oldSeats.join(", ")})` : ""}`;
    const toText = `${outcome.tableLabel} (${outcome.seatLabels.join(", ")})`;

    await this.notifications.createMany([
      {
        recipientUserId: outcome.memberId,
        category: "SEATING",
        type: "SEAT_CHANGED",
        title: `Seat Changed · ${toText}`,
        message: `Moved from ${fromText} to ${toText} by ${actorName}. Reason: ${reason}`,
        href: "/member-dashboard",
      },
      {
        recipientRole: "RECEPTIONIST",
        category: "SEATING",
        type: "SEAT_CHANGED",
        title: `Seat Changed · ${outcome.playerCode} (${outcome.playerName})`,
        message: `${actorName} moved player from ${fromText} to ${toText}. Reason: ${reason}`,
        href: "/reception",
      },
      {
        recipientRole: "CASHIER",
        category: "SEATING",
        type: "SEAT_CHANGED",
        title: `Seat Changed · ${outcome.playerCode} (${outcome.playerName})`,
        message: `Now seated at ${toText} (was ${fromText}). Reason: ${reason}`,
        href: "/cashier",
      },
    ]);

    return {
      success: true,
      ...outcome,
      reason,
      changedByName: actorName,
      changedByRole: actorRole,
      changedAt: now.toISOString(),
    };
  }
}

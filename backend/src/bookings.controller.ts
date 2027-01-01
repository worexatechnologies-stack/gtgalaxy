import {
  BadRequestException,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Body,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { ensureFloorPlanSeeded } from "./floor-plan";
import { CacheService } from "./cache.service";
import { NotificationsService } from "./notifications.service";
import { PrismaService } from "./prisma.service";
import { QueueService } from "./queue.service";
import { RealtimeService } from "./realtime.service";
import { SeatHoldService } from "./seat-hold.service";
import { AuthRequest, Roles, RolesGuard, SessionGuard } from "./security";
import {
  getWaitlistPosition,
  promoteNextWaitlistForChair,
  type WaitlistPromotionResult,
} from "./waitlist";

function getSeatPrice(zone: "VIP" | "NORMAL"): number {
  const raw =
    zone === "VIP" ? process.env.VIP_SEAT_PRICE : process.env.NORMAL_SEAT_PRICE;
  const parsed = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function getMaxSeatsPerBooking(): number {
  return 1;
}

@Controller("api/bookings")
@UseGuards(SessionGuard, RolesGuard)
export class BookingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly queue: QueueService,
    private readonly realtime: RealtimeService,
    private readonly seatHolds: SeatHoldService,
    private readonly notifications: NotificationsService
  ) {}

  private async invalidateAll() {
    await this.cache.del(
      "floor:plan",
      "reception:bookings",
      "club:tables:staff",
      "club:tables:member",
      "public:overview"
    );
  }

  @Get("floor-plan")
  @Roles("PLAYER", "SUPER_ADMIN", "RECEPTIONIST")
  async getFloorPlan(@Req() request: AuthRequest) {
    await ensureFloorPlanSeeded(this.prisma);

    let cachedFloor = await this.cache.get<{
      tables: Array<{
        id: string;
        number: string;
        name: string;
        zone: "VIP" | "NORMAL";
        game: string;
        stakes: string;
        seats: number;
        active: boolean;
        chairs: Array<{
          id: string;
          chairNumber: number;
          label: string;
          bookedByUserId: string | null;
          bookedByName: string | null;
          bookedByPhotoUrl: string | null;
          bookedByPhone: string | null;
          bookedCheckedIn?: boolean;
          status: "AVAILABLE" | "BOOKED";
        }>;
      }>;
    }>("floor:plan");

    if (!cachedFloor) {
      const [tables, activeLinks] = await Promise.all([
        this.prisma.clubTable.findMany({
          where: { active: true },
          include: { chairs: { orderBy: { chairNumber: "asc" } } },
          orderBy: [{ zone: "asc" }, { number: "asc" }],
        }),
        this.prisma.seatBookingChair.findMany({
          where: { activeKey: { not: null } },
          include: { booking: { select: { userId: true, checkedInAt: true, user: { select: { fullName: true, profilePhotoUrl: true, phone: true } } } } },
        }),
      ]);

      const bookedChairMap = new Map(activeLinks.map((link) => [
        link.chairId,
        {
          userId: link.booking.userId,
          checkedIn: Boolean(link.booking.checkedInAt),
          fullName: link.booking.user.fullName,
          profilePhotoUrl: link.booking.user.profilePhotoUrl,
          phone: link.booking.user.phone,
        },
      ]));

      cachedFloor = {
        tables: tables.map((t) => ({
          id: t.id,
          number: t.number,
          name: t.name,
          zone: t.zone,
          game: t.game,
          stakes: t.stakes,
          seats: t.seats,
          active: t.active,
          chairs: t.chairs.filter((c) => c.chairNumber <= t.seats).map((c) => {
            const bookedBy = bookedChairMap.get(c.id);
            return {
              id: c.id,
              chairNumber: c.chairNumber,
              label: c.label,
              bookedByUserId: bookedBy?.userId ?? null,
              bookedByName: bookedBy?.fullName ?? null,
              bookedByPhotoUrl: bookedBy?.profilePhotoUrl ?? null,
              bookedByPhone: bookedBy?.phone ?? null,
              bookedCheckedIn: Boolean(bookedBy?.checkedIn),
              status: bookedBy ? "BOOKED" : "AVAILABLE",
            };
          }),
        })),
      };

      await this.cache.set("floor:plan", cachedFloor, 15);
    }

    const myBookings = await this.prisma.seatBooking.findMany({
      where: {
        userId: request.user.id,
        checkedOutAt: null,
        chairs: { some: { activeKey: { not: null } } },
      },
      include: {
        chairs: { orderBy: { chairLabel: "asc" } },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    });

    const allChairIds = cachedFloor.tables.flatMap((t) =>
      t.chairs.map((c) => c.id)
    );
    const [activeHolds, waitingEntries, myWaitingEntry] = await Promise.all([
      this.seatHolds.getActiveHolds(allChairIds),
      this.prisma.tableWaitlistEntry.groupBy({
        by: ["tableId", "chairId"],
        where: { status: "WAITING" },
        _count: { _all: true },
      }),
      this.prisma.tableWaitlistEntry.findFirst({
        where: { userId: request.user.id, status: "WAITING" },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
    ]);
    const waitlistCountMap = new Map<string, number>();
    const tableAnyWaitlistMap = new Map<string, number>();
    const waitlistByChairMap = new Map<string, number>();
    for (const row of waitingEntries) {
      waitlistCountMap.set(
        row.tableId,
        (waitlistCountMap.get(row.tableId) ?? 0) + row._count._all
      );
      if (row.chairId) {
        waitlistByChairMap.set(row.chairId, row._count._all);
      } else {
        tableAnyWaitlistMap.set(row.tableId, row._count._all);
      }
    }
    const myWaitlist = myWaitingEntry
      ? {
          id: myWaitingEntry.id,
          tableId: myWaitingEntry.tableId,
          chairId: myWaitingEntry.chairId ?? null,
          chairLabel: myWaitingEntry.chairLabel ?? null,
          tableLabel: myWaitingEntry.tableLabel,
          zone: myWaitingEntry.zone,
          createdAt: myWaitingEntry.createdAt.toISOString(),
          ...(await getWaitlistPosition(this.prisma, myWaitingEntry)),
        }
      : null;

    let totalSeats = 0;
    let availableSeats = 0;
    let bookedSeats = 0;
    let reservedSeats = 0;
    let unavailableSeats = 0;

    const tablesWithMine = cachedFloor.tables.map((t) => {
      const seatPrice = getSeatPrice(t.zone);
      return {
        ...t,
        seatPrice,
        waitlistCount: waitlistCountMap.get(t.id) ?? 0,
        tableWaitlistCount: tableAnyWaitlistMap.get(t.id) ?? 0,
        chairs: t.chairs.map((c) => {
          totalSeats += 1;
          const hold = activeHolds.get(c.id);
          const heldByMe = Boolean(hold && hold.userId === request.user.id);
          const heldByOther = Boolean(hold && hold.userId !== request.user.id);

          let status: "AVAILABLE" | "BOOKED" | "RESERVED" | "UNAVAILABLE";
          if (!t.active) {
            status = "UNAVAILABLE";
            unavailableSeats += 1;
          } else if (c.status === "BOOKED") {
            status = "BOOKED";
            bookedSeats += 1;
          } else if (heldByOther) {
            status = "RESERVED";
            reservedSeats += 1;
          } else {
            status = "AVAILABLE";
            availableSeats += 1;
          }

          return {
            id: c.id,
            chairNumber: c.chairNumber,
            label: c.label,
            status,
            price: seatPrice,
            waitlistCount: waitlistByChairMap.get(c.id) ?? 0,
            holdExpiresAt:
              hold && status !== "BOOKED"
                ? new Date(hold.expiresAtMs).toISOString()
                : null,
            heldByMe: heldByMe && status !== "BOOKED",
            bookedByMe: c.bookedByUserId === request.user.id,
            bookedByUserId: c.bookedByUserId,
            bookedByName: c.bookedByName,
            bookedByPhotoUrl: c.bookedByPhotoUrl,
            bookedCheckedIn: Boolean(c.bookedCheckedIn),
            bookedByPhone:
              request.user.role === "PLAYER" ? null : c.bookedByPhone,
          };
        }),
      };
    });

    return {
      venueName: "GT Galaxy · Gandhi Bazaar",
      holdTtlSeconds: this.seatHolds.getTtlSeconds(),
      maxSeatsPerBooking: getMaxSeatsPerBooking(),
      stats: {
        totalSeats,
        availableSeats,
        bookedSeats,
        reservedSeats,
        unavailableSeats,
      },
      vipTables: tablesWithMine.filter((t) => t.zone === "VIP"),
      normalTables: tablesWithMine.filter((t) => t.zone === "NORMAL"),
      menu: [],
      myWaitlist,
      myBookings: myBookings.map((b) => ({
        id: b.id,
        zone: b.zone,
        tableId: b.tableId,
        tableLabel: b.tableLabel,
        chairs: b.chairs.map((c) => c.chairLabel),
        totalFoodAmount: b.totalFoodAmount,
        checkedInAt: b.checkedInAt?.toISOString() ?? null,
        createdAt: b.createdAt.toISOString(),
      })),
    };
  }

  @Post("holds")
  @Roles("PLAYER")
  async holdSeats(
    @Req() request: AuthRequest,
    @Body() body: { chairIds?: string[] }
  ) {
    const application = await this.prisma.memberKycApplication.findUnique({
      where: { userId: request.user.id },
    });
    if (!application || application.status !== "APPROVED") {
      throw new ConflictException(
        "KYC approval is required before holding seats."
      );
    }

    const chairIds = [
      ...new Set((body.chairIds ?? []).map((c) => c.trim()).filter(Boolean)),
    ];
    if (chairIds.length === 0) {
      await this.seatHolds.releaseAllForUser(request.user.id);
      this.realtime.publish("seat.updated");
      return { holds: [], expiresAt: null };
    }

    const maxSeats = getMaxSeatsPerBooking();
    if (chairIds.length > maxSeats) {
      throw new BadRequestException("You can hold only one seat at a time.");
    }

    await ensureFloorPlanSeeded(this.prisma);

    const lockKeys = [
      `lock:user:${request.user.id}`,
      ...chairIds.sort().map((id) => `lock:chair:${id}`),
    ];
    const lockToken = await this.cache.acquireLocks(lockKeys, 8_000);
    if (!lockToken) {
      throw new ConflictException(
        "One or more seats are being updated right now. Please try again."
      );
    }

    try {
      const chairs = await this.prisma.tableChair.findMany({
        where: { id: { in: chairIds } },
        include: { table: true },
      });
      if (chairs.length !== chairIds.length) {
        throw new NotFoundException("One or more selected seats do not exist.");
      }
      if (new Set(chairs.map((c) => c.tableId)).size > 1) {
        throw new BadRequestException(
          "Please hold seats from a single table per booking."
        );
      }
      const table = chairs[0].table;
      if (!table.active) {
        throw new ConflictException("This table is currently unavailable.");
      }
      if (chairs.some((c) => c.chairNumber > table.seats)) {
        throw new ConflictException(
          "One of the selected seats is no longer within table capacity."
        );
      }

      const booked = await this.prisma.seatBookingChair.findMany({
        where: { chairId: { in: chairIds }, activeKey: { not: null } },
      });
      if (booked.length > 0) {
        const labels = booked.map((b) => b.chairLabel).join(", ");
        throw new ConflictException(`Seat ${labels} is already booked.`);
      }

      const activeHolds = await this.seatHolds.getActiveHolds(chairIds);
      const conflict = chairs.find((c) => {
        const hold = activeHolds.get(c.id);
        return hold && hold.userId !== request.user.id;
      });
      if (conflict) {
        throw new ConflictException(
          `Seat ${conflict.label} is temporarily held by another guest.`
        );
      }

      const result = await this.seatHolds.setUserHolds(
        request.user.id,
        chairIds
      );
      this.realtime.publish("seat.updated");
      return result;
    } finally {
      await this.cache.releaseLocks(lockKeys, lockToken);
    }
  }

  @Delete("holds")
  @Roles("PLAYER")
  async releaseAllHolds(@Req() request: AuthRequest) {
    const released = await this.seatHolds.releaseAllForUser(request.user.id);
    if (released.length > 0) {
      this.realtime.publish("seat.updated");
    }
    return { success: true, released };
  }

  @Delete("holds/:chairId")
  @Roles("PLAYER")
  async releaseSingleHold(
    @Param("chairId") chairId: string,
    @Req() request: AuthRequest
  ) {
    const released = await this.seatHolds.releaseHold(
      chairId.trim(),
      request.user.id
    );
    if (released) {
      this.realtime.publish("seat.updated");
    }
    return { success: true, released };
  }

  @Post("checkout")
  @Roles("PLAYER")
  async checkout(
    @Req() request: AuthRequest,
    @Body()
    body: {
      chairIds?: string[];
      foodItems?: { menuItemId: string; quantity: number }[];
      note?: string;
    }
  ) {
    const application = await this.prisma.memberKycApplication.findUnique({
      where: { userId: request.user.id },
    });
    if (!application || application.status !== "APPROVED") {
      throw new ConflictException(
        "KYC approval is required before booking seats."
      );
    }

    const chairIds = [...new Set((body.chairIds ?? []).map((c) => c.trim()).filter(Boolean))];
    const maxSeats = getMaxSeatsPerBooking();
    if (chairIds.length === 0) {
      throw new BadRequestException("Select at least one available chair.");
    }
    if (chairIds.length > maxSeats) {
      throw new BadRequestException("You can book only one seat per member.");
    }

    const foodInput = body.foodItems ?? [];
    if (foodInput.length > 0) {
      throw new BadRequestException(
        "Food pre-booking is disabled. Please scan the Menu QR code to order food & drinks."
      );
    }

    await ensureFloorPlanSeeded(this.prisma);

    const lockKeys = [
      `lock:user:${request.user.id}`,
      ...chairIds.sort().map((id) => `lock:chair:${id}`),
    ];
    const lockToken = await this.cache.acquireLocks(lockKeys, 10_000);
    if (!lockToken) {
      throw new ConflictException(
        "Booking already in progress. Please wait a moment and try again."
      );
    }

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        // Lock user row + TableChair rows so a player cannot hold two concurrent bookings
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${request.user.id}::uuid FOR UPDATE`;

        const existingUserBooking = await tx.seatBooking.findFirst({
          where: {
            userId: request.user.id,
            checkedOutAt: null,
            chairs: { some: { activeKey: { not: null } } },
          },
          include: { chairs: { orderBy: { chairLabel: "asc" } } },
        });
        if (existingUserBooking) {
          const existingSeats = existingUserBooking.chairs
            .map((c) => c.chairLabel)
            .join(", ");
          throw new ConflictException(
            `You already have an active booking (${existingUserBooking.zone} · ${existingSeats}). Release your current booking before booking again.`
          );
        }

        const existingTableRequest = await tx.tableRequest.findFirst({
          where: {
            userId: request.user.id,
            checkedOutAt: null,
            status: { in: ["PENDING_REVIEW", "APPROVED"] },
          },
        });
        if (existingTableRequest) {
          throw new ConflictException(
            `You already have an active table booking (${existingTableRequest.tableLabel}). Release it before booking another seat.`
          );
        }

        // Row-level lock on TableChair rows in PostgreSQL
        await tx.$queryRaw`SELECT id FROM "TableChair" WHERE id IN (${Prisma.join(chairIds)}) FOR UPDATE`;

        const chairs = await tx.tableChair.findMany({
          where: { id: { in: chairIds } },
          include: { table: true },
        });
        if (chairs.length !== chairIds.length) {
          throw new NotFoundException("One or more selected chairs do not exist.");
        }

        const tableIds = new Set(chairs.map((c) => c.tableId));
        if (tableIds.size > 1) {
          throw new BadRequestException(
            "Please select chairs from one table per booking."
          );
        }

        const table = chairs[0].table;
        if (!table.active) {
          throw new ConflictException("This table is currently inactive.");
        }
        if (chairs.some((c) => c.chairNumber > table.seats)) {
          throw new ConflictException("One of the selected seats is no longer within the table’s capacity. Refresh and choose an open seat.");
        }

        const activeHolds = await this.seatHolds.getActiveHolds(chairIds);
        const heldByOther = chairs.find((c) => {
          const hold = activeHolds.get(c.id);
          return hold && hold.userId !== request.user.id;
        });
        if (heldByOther) {
          throw new ConflictException(
            `Chair ${heldByOther.label} is temporarily held by another player. Please choose another seat.`
          );
        }

        const alreadyBooked = await tx.seatBookingChair.findMany({
          where: { chairId: { in: chairIds }, activeKey: { not: null } },
        });
        if (alreadyBooked.length > 0) {
          const labels = alreadyBooked.map((b) => b.chairLabel).join(", ");
          throw new ConflictException(
            `Chair ${labels} was just booked by another player.`
          );
        }

        const tableLabel = table.name;
        const booking = await tx.seatBooking.create({
          data: {
            userId: request.user.id,
            zone: table.zone,
            tableId: table.id,
            tableLabel,
            orderId: null,
            totalFoodAmount: 0,
            status: "APPROVED",
          },
        });

        await tx.seatBookingChair.createMany({
          data: chairs.map((c) => ({
            id: randomUUID(),
            bookingId: booking.id,
            chairId: c.id,
            chairLabel: c.label,
            activeKey: c.id,
          })),
        });

        await tx.tableWaitlistEntry.updateMany({
          where: { userId: request.user.id, status: "WAITING" },
          data: { status: "CANCELLED", cancelledAt: new Date() },
        });

        return {
          booking,
          table,
          chairLabels: chairs
            .sort((a, b) => a.chairNumber - b.chairNumber)
            .map((c) => c.label),
          totalFoodAmount: 0,
          foodSummary: "",
        };
      });

      await this.seatHolds.releaseChairs(chairIds);
      await this.invalidateAll();
      this.realtime.publish("seat.updated");
      this.realtime.publish("booking.updated");
      this.realtime.publish("waitlist.updated");
      this.realtime.publish("table.requests.updated");

      await this.notifications.createMany([
        {
          recipientUserId: request.user.id,
          category: "SEATING",
          type: "BOOKING_CONFIRMED",
          title: "Seat Confirmed",
          message: `Your seat ${result.chairLabels.join(", ")} at ${result.booking.tableLabel} is booked.`,
          href: "/member-dashboard?view=tables",
        },
      ]);

      void this.queue.enqueueBookingConfirmation({
        bookingId: result.booking.id,
        memberId: request.user.id,
        memberName: application.fullName,
        zone: result.table.zone,
        tableLabel: result.booking.tableLabel,
        chairLabels: result.chairLabels,
        foodSummary: result.foodSummary,
        totalFoodAmount: result.totalFoodAmount,
      });

      const seatPrice = getSeatPrice(result.table.zone);
      return {
        success: true,
        booking: {
          id: result.booking.id,
          zone: result.table.zone,
          tableLabel: result.booking.tableLabel,
          chairs: result.chairLabels,
          seatPrice,
          totalSeatAmount: seatPrice * result.chairLabels.length,
          totalFoodAmount: result.totalFoodAmount,
        },
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException(
          "One of those chairs was just booked by another player."
        );
      }
      throw error;
    } finally {
      await this.cache.releaseLocks(lockKeys, lockToken);
    }
  }

  @Post("staff")
  @Roles("SUPER_ADMIN")
  async bookForMember(
    @Req() request: AuthRequest,
    @Body() body: { memberId?: string; chairIds?: string[] }
  ) {
    if (request.user.role === "SUPER_ADMIN") {
      throw new ForbiddenException("Super Admin has view-only access outside Employees.");
    }
    const memberId = typeof body?.memberId === "string" ? body.memberId.trim() : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(memberId)) {
      throw new BadRequestException("Select a valid member.");
    }

    const requestedChairIds = Array.isArray(body?.chairIds) ? body.chairIds : [];
    if (requestedChairIds.some((chairId) => typeof chairId !== "string")) {
      throw new BadRequestException("Select valid seats.");
    }
    const chairIds = [...new Set(requestedChairIds.map((chairId) => chairId.trim()).filter(Boolean))].sort();
    const maxSeats = getMaxSeatsPerBooking();
    if (chairIds.length === 0) {
      throw new BadRequestException("Select at least one available seat.");
    }
    if (chairIds.length > maxSeats) {
      throw new BadRequestException("A member can book only one seat.");
    }

    await ensureFloorPlanSeeded(this.prisma);
    const lockKeys = [`lock:user:${memberId}`, ...chairIds.map((chairId) => `lock:chair:${chairId}`)];
    const lockToken = await this.cache.acquireLocks(lockKeys, 10_000);
    if (!lockToken) {
      throw new ConflictException("This member or one of these seats is being updated. Please refresh and try again.");
    }

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${memberId}::uuid FOR UPDATE`;
        const member = await tx.user.findUnique({
          where: { id: memberId },
          select: { id: true, role: true, fullName: true },
        });
        if (!member || member.role !== "PLAYER") {
          throw new NotFoundException("Member account was not found.");
        }

        const existingSeatBooking = await tx.seatBooking.findFirst({
          where: {
            userId: memberId,
            checkedOutAt: null,
            chairs: { some: { activeKey: { not: null } } },
          },
          select: { tableLabel: true },
        });
        if (existingSeatBooking) {
          throw new ConflictException(`${member.fullName} already has an active booking at ${existingSeatBooking.tableLabel}. Cancel it before assigning another table.`);
        }

        const existingLegacyBooking = await tx.tableRequest.findFirst({
          where: {
            userId: memberId,
            checkedOutAt: null,
            status: { in: ["PENDING_REVIEW", "APPROVED"] },
          },
          select: { tableLabel: true },
        });
        if (existingLegacyBooking) {
          throw new ConflictException(`${member.fullName} already has an active table request at ${existingLegacyBooking.tableLabel}. Cancel it before assigning another table.`);
        }

        await tx.$queryRaw`SELECT id FROM "TableChair" WHERE id IN (${Prisma.join(chairIds)}) FOR UPDATE`;
        const chairs = await tx.tableChair.findMany({
          where: { id: { in: chairIds } },
          include: { table: true },
        });
        if (chairs.length !== chairIds.length) {
          throw new NotFoundException("One or more selected seats do not exist.");
        }
        if (new Set(chairs.map((chair) => chair.tableId)).size !== 1) {
          throw new BadRequestException("Select seats from one table per booking.");
        }
        const table = chairs[0].table;
        if (!table.active) {
          throw new ConflictException("This table is inactive.");
        }
        if (chairs.some((chair) => chair.chairNumber > table.seats)) {
          throw new ConflictException("A selected seat is outside this table’s current capacity.");
        }

        const activeHolds = await this.seatHolds.getActiveHolds(chairIds);
        const heldChair = chairs.find((chair) => activeHolds.has(chair.id));
        if (heldChair) {
          throw new ConflictException(`${heldChair.label} is temporarily held. Ask the member to release it or try again after the hold expires.`);
        }
        const alreadyBooked = await tx.seatBookingChair.findMany({
          where: { chairId: { in: chairIds }, activeKey: { not: null } },
          select: { chairLabel: true },
        });
        if (alreadyBooked.length > 0) {
          throw new ConflictException(`${alreadyBooked.map((chair) => chair.chairLabel).join(", ")} is already booked.`);
        }

        const chairLabels = chairs
          .sort((left, right) => left.chairNumber - right.chairNumber)
          .map((chair) => chair.label);
        const booking = await tx.seatBooking.create({
          data: {
            userId: memberId,
            zone: table.zone,
            tableId: table.id,
            tableLabel: table.name,
            status: "APPROVED",
            chairs: {
              create: chairs.map((chair) => ({
                chairLabel: chair.label,
                chairId: chair.id,
                activeKey: chair.id,
              })),
            },
          },
        });
        await tx.tableWaitlistEntry.updateMany({
          where: { userId: memberId, status: "WAITING" },
          data: { status: "CANCELLED", cancelledAt: new Date() },
        });
        return { booking, table, chairLabels, memberName: member.fullName };
      });

      await this.invalidateAll();
      this.realtime.publish("seat.updated");
      this.realtime.publish("booking.updated");
      this.realtime.publish("waitlist.updated");
      this.realtime.publish("table.requests.updated");
      return {
        success: true,
        booking: {
          id: result.booking.id,
          memberName: result.memberName,
          tableLabel: result.table.name,
          chairs: result.chairLabels,
        },
      };
    } finally {
      await this.cache.releaseLocks(lockKeys, lockToken);
    }
  }

  @Get("waitlist")
  @Roles("SUPER_ADMIN", "RECEPTIONIST")
  async listWaitlist() {
    const entries = await this.prisma.tableWaitlistEntry.findMany({
      where: { status: "WAITING" },
      orderBy: [{ tableId: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            profilePhotoUrl: true,
            employeeId: true,
          },
        },
        table: { select: { name: true, number: true, zone: true } },
      },
    });

    const counters = new Map<string, number>();
    const totals = new Map<string, number>();
    const scopeKey = (e: { tableId: string; chairId: string | null }) =>
      `${e.tableId}::${e.chairId ?? "ANY"}`;
    for (const entry of entries) {
      const key = scopeKey(entry);
      totals.set(key, (totals.get(key) ?? 0) + 1);
    }

    return {
      entries: entries.map((entry) => {
        const key = scopeKey(entry);
        const position = (counters.get(key) ?? 0) + 1;
        counters.set(key, position);
        return {
          id: entry.id,
          tableId: entry.tableId,
          chairId: entry.chairId ?? null,
          chairLabel: entry.chairLabel ?? null,
          tableLabel: entry.table.name || entry.tableLabel,
          zone: entry.table.zone || entry.zone,
          queuePosition: position,
          totalWaiting: totals.get(key) ?? position,
          memberId: entry.userId,
          memberName: entry.user.fullName || "Club Member",
          memberPhone: entry.user.phone ?? "",
          profilePhotoUrl: entry.user.profilePhotoUrl,
          playerId: entry.user.employeeId ?? "",
          createdAt: entry.createdAt.toISOString(),
        };
      }),
    };
  }

  @Post("waitlist")
  @Roles("PLAYER")
  async joinWaitlist(
    @Req() request: AuthRequest,
    @Body() body: { tableId?: string; chairId?: string; memberId?: string }
  ) {
    const tableId = typeof body?.tableId === "string" ? body.tableId.trim() : "";
    const chairId =
      typeof body?.chairId === "string" && body.chairId.trim()
        ? body.chairId.trim()
        : null;
    if (!tableId) {
      throw new BadRequestException("Select a table to join its waiting list.");
    }

    const isStaff = request.user.role === "SUPER_ADMIN";
    const targetUserId =
      isStaff && typeof body?.memberId === "string" && body.memberId.trim()
        ? body.memberId.trim()
        : request.user.id;

    await ensureFloorPlanSeeded(this.prisma);
    const lockKeys = [`lock:user:${targetUserId}`, `lock:table:${tableId}`];
    const lockToken = await this.cache.acquireLocks(lockKeys, 10_000);
    if (!lockToken) {
      throw new ConflictException(
        "This table waiting list is being updated. Please try again."
      );
    }

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${targetUserId}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT "id" FROM "ClubTable" WHERE "id" = ${tableId} FOR UPDATE`;

        const table = await tx.clubTable.findUnique({
          where: { id: tableId },
          include: { chairs: { orderBy: { chairNumber: "asc" } } },
        });
        if (!table || !table.active) {
          throw new NotFoundException("This table is not currently available.");
        }

        const member = await tx.user.findUnique({
          where: { id: targetUserId },
          select: { id: true, role: true, fullName: true },
        });
        if (!member || member.role !== "PLAYER") {
          throw new NotFoundException("Member account was not found.");
        }

        if (!isStaff) {
          const application = await tx.memberKycApplication.findUnique({
            where: { userId: targetUserId },
            select: { status: true },
          });
          if (!application || application.status !== "APPROVED") {
            throw new ConflictException(
              "KYC approval is required before joining a waiting list."
            );
          }
        }

        const activeBooking = await tx.seatBooking.findFirst({
          where: {
            userId: targetUserId,
            checkedOutAt: null,
            chairs: { some: { activeKey: { not: null } } },
          },
          select: { tableLabel: true },
        });
        if (activeBooking) {
          throw new ConflictException(
            `You already have a booked seat at ${activeBooking.tableLabel}.`
          );
        }

        const activeLegacyRequest = await tx.tableRequest.findFirst({
          where: {
            userId: targetUserId,
            checkedOutAt: null,
            status: { in: ["PENDING_REVIEW", "APPROVED"] },
          },
          select: { tableLabel: true },
        });
        if (activeLegacyRequest) {
          throw new ConflictException(
            `You already have an active table booking (${activeLegacyRequest.tableLabel}).`
          );
        }

        const existingWait = await tx.tableWaitlistEntry.findFirst({
          where: { userId: targetUserId, status: "WAITING" },
        });
        if (existingWait) {
          if (
            existingWait.tableId === tableId &&
            (existingWait.chairId ?? null) === chairId
          ) {
            const pos = await getWaitlistPosition(tx, existingWait);
            return { entry: existingWait, ...pos, alreadyWaiting: true };
          }
          const existingDesc = existingWait.chairLabel
            ? `${existingWait.tableLabel} (${existingWait.chairLabel})`
            : existingWait.tableLabel;
          throw new ConflictException(
            `You are already in the waiting list for ${existingDesc}. Leave it first to switch queue.`
          );
        }

        let targetChairLabel: string | null = null;
        if (chairId) {
          const seat = table.chairs.find(
            (c) => c.id === chairId && c.chairNumber <= table.seats
          );
          if (!seat) {
            throw new NotFoundException(
              "Selected seat was not found on this table."
            );
          }
          const seatOccupied = await tx.seatBookingChair.findFirst({
            where: { chairId: seat.id, activeKey: { not: null } },
            select: { id: true },
          });
          if (!seatOccupied) {
            throw new ConflictException(
              `${seat.label} on ${table.name} is open right now. Book it directly.`
            );
          }
          targetChairLabel = seat.label;
        } else {
          const validChairIds = table.chairs
            .filter((c) => c.chairNumber <= table.seats)
            .map((c) => c.id);
          const occupiedCount = await tx.seatBookingChair.count({
            where: {
              chairId: { in: validChairIds },
              activeKey: { not: null },
            },
          });
          if (occupiedCount < validChairIds.length) {
            throw new ConflictException(
              `${table.name} still has open seats. Pick an available chair directly.`
            );
          }
        }

        const created = await tx.tableWaitlistEntry.create({
          data: {
            id: randomUUID(),
            userId: targetUserId,
            tableId: table.id,
            chairId,
            chairLabel: targetChairLabel,
            zone: table.zone,
            tableLabel: table.name,
            status: "WAITING",
          },
        });
        const pos = await getWaitlistPosition(tx, created);
        return { entry: created, ...pos, alreadyWaiting: false };
      });

      await this.invalidateAll();
      this.realtime.publish("waitlist.updated");
      this.realtime.publish("booking.updated");
      this.realtime.publish("seat.updated");

      return {
        success: true,
        alreadyWaiting: result.alreadyWaiting,
        entry: {
          id: result.entry.id,
          tableId: result.entry.tableId,
          chairId: result.entry.chairId ?? null,
          chairLabel: result.entry.chairLabel ?? null,
          tableLabel: result.entry.tableLabel,
          zone: result.entry.zone,
          queuePosition: result.queuePosition,
          totalWaiting: result.totalWaiting,
          createdAt: result.entry.createdAt.toISOString(),
        },
      };
    } finally {
      await this.cache.releaseLocks(lockKeys, lockToken);
    }
  }

  @Delete("waitlist/:id")
  @Roles("PLAYER", "RECEPTIONIST")
  async leaveWaitlist(@Param("id") id: string, @Req() request: AuthRequest) {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id
      )
    ) {
      throw new NotFoundException("Waiting list entry was not found.");
    }
    const isStaff =
      request.user.role === "SUPER_ADMIN" ||
      request.user.role === "RECEPTIONIST";
    const existing = await this.prisma.tableWaitlistEntry.findUnique({
      where: { id },
    });
    if (!existing || (!isStaff && existing.userId !== request.user.id)) {
      throw new NotFoundException("Waiting list entry was not found.");
    }
    if (existing.status !== "WAITING") {
      throw new ConflictException("This waiting list entry is no longer active.");
    }

    await this.prisma.tableWaitlistEntry.update({
      where: { id },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });

    await this.invalidateAll();
    this.realtime.publish("waitlist.updated");
    this.realtime.publish("booking.updated");
    this.realtime.publish("seat.updated");
    return { success: true };
  }

  @Delete(":id")
  @Roles("PLAYER")
  async cancelBooking(@Param("id") id: string, @Req() request: AuthRequest) {
    const staffCanManage = request.user.role === "SUPER_ADMIN";
    const now = new Date();
    const promoted: WaitlistPromotionResult[] = [];
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.seatBooking.findUnique({
        where: { id },
        include: { chairs: { where: { activeKey: { not: null } } } },
      });
      if (existing) {
        if (!staffCanManage && existing.userId !== request.user.id) {
          throw new NotFoundException("Booking not found.");
        }
        if (existing.checkedOutAt) {
          throw new ConflictException("This booking has already been checked out or cancelled.");
        }
        if (existing.checkedInAt && !staffCanManage) {
          throw new ConflictException("Checked-in bookings cannot be cancelled online. See Reception.");
        }
        const releasedChairs = existing.chairs.map((c) => ({
          chairId: c.chairId,
          chairLabel: c.chairLabel,
        }));
        if (existing.checkedInAt) {
          const updated = await tx.seatBooking.updateMany({
            where: { id, checkedOutAt: null },
            data: { status: "REJECTED", checkedOutAt: now, checkedOutBy: request.user.id },
          });
          if (!updated.count) throw new ConflictException("This booking has already been updated.");
          await tx.seatBookingChair.updateMany({
            where: { bookingId: id, activeKey: { not: null } },
            data: { activeKey: null },
          });
        } else {
          await tx.seatBooking.delete({ where: { id } });
        }
        for (const chair of releasedChairs) {
          const next = await promoteNextWaitlistForChair(tx, {
            tableId: existing.tableId,
            chairId: chair.chairId,
            chairLabel: chair.chairLabel,
            zone: existing.zone,
            tableLabel: existing.tableLabel,
            actorId: request.user.id,
            actorName: request.user.fullName || "Club Staff",
            now,
          });
          if (next) promoted.push(next);
        }
        return;
      }

      const legacy = await tx.tableRequest.findUnique({ where: { id } });
      if (!legacy || (!staffCanManage && legacy.userId !== request.user.id)) {
        throw new NotFoundException("Booking not found.");
      }
      if (legacy.checkedOutAt) {
        throw new ConflictException("This booking has already been checked out or cancelled.");
      }
      if (legacy.checkedInAt && !staffCanManage) {
        throw new ConflictException("Checked-in bookings cannot be cancelled online. See Reception.");
      }
      if (legacy.checkedInAt) {
        const updated = await tx.tableRequest.updateMany({
          where: { id, checkedOutAt: null },
          data: { status: "REJECTED", checkedOutAt: now, checkedOutBy: request.user.id },
        });
        if (!updated.count) throw new ConflictException("This booking has already been updated.");
      } else {
        await tx.tableRequest.delete({ where: { id } });
      }
    });
    await this.invalidateAll();
    this.realtime.publish("seat.updated");
    this.realtime.publish("booking.updated");
    this.realtime.publish("waitlist.updated");
    this.realtime.publish("table.requests.updated");
    return { success: true, promotedWaitlist: promoted };
  }

  @Delete(":id/chairs/:chairId")
  @Roles("SUPER_ADMIN")
  async unbookSeat(
    @Param("id") id: string,
    @Param("chairId") chairId: string,
    @Req() request: AuthRequest
  ) {
    if (request.user.role === "SUPER_ADMIN") {
      throw new ForbiddenException("Super Admin has view-only access outside Employees.");
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new BadRequestException("Select a valid booking.");
    }

    const lockKeys = [`lock:booking:${id}`, `lock:chair:${chairId}`];
    const lockToken = await this.cache.acquireLocks(lockKeys, 10_000);
    if (!lockToken) {
      throw new ConflictException("This booking is being updated. Refresh and try again.");
    }

    try {
      const now = new Date();
      const result = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "SeatBooking" WHERE id = ${id}::uuid FOR UPDATE`;
        const booking = await tx.seatBooking.findUnique({
          where: { id },
          select: {
            id: true,
            tableId: true,
            tableLabel: true,
            zone: true,
            checkedOutAt: true,
            user: { select: { fullName: true } },
          },
        });
        if (!booking) throw new NotFoundException("Booking was not found.");
        if (booking.checkedOutAt) throw new ConflictException("This booking is already cancelled or checked out.");

        const seat = await tx.seatBookingChair.findFirst({
          where: { bookingId: id, chairId, activeKey: { not: null } },
          select: { chairLabel: true },
        });
        if (!seat) throw new NotFoundException("This seat is not actively booked on this booking.");

        const released = await tx.seatBookingChair.deleteMany({
          where: { bookingId: id, chairId, activeKey: { not: null } },
        });
        if (!released.count) throw new ConflictException("This seat was already unbooked.");

        const remainingSeats = await tx.seatBookingChair.count({
          where: { bookingId: id, activeKey: { not: null } },
        });
        if (remainingSeats === 0) {
          await tx.seatBooking.updateMany({
            where: { id, checkedOutAt: null },
            data: { status: "REJECTED", checkedOutAt: now, checkedOutBy: request.user.id },
          });
        }

        const promoted = await promoteNextWaitlistForChair(tx, {
          tableId: booking.tableId,
          chairId,
          chairLabel: seat.chairLabel,
          zone: booking.zone,
          tableLabel: booking.tableLabel,
          actorId: request.user.id,
          actorName: request.user.fullName || "Super Admin",
          now,
        });

        return {
          memberName: booking.user.fullName || "Club Member",
          chairLabel: seat.chairLabel,
          remainingSeats,
          promotedWaitlist: promoted ? [promoted] : [],
        };
      });

      await this.invalidateAll();
      this.realtime.publish("seat.updated");
      this.realtime.publish("booking.updated");
      this.realtime.publish("waitlist.updated");
      this.realtime.publish("table.requests.updated");
      return { success: true, ...result };
    } finally {
      await this.cache.releaseLocks(lockKeys, lockToken);
    }
  }
}

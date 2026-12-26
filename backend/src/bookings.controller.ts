import {
  BadRequestException,
  ConflictException,
  Controller,
  Delete,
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
import { PrismaService } from "./prisma.service";
import { QueueService } from "./queue.service";
import { RealtimeService } from "./realtime.service";
import { AuthRequest, Roles, RolesGuard, SessionGuard } from "./security";

@Controller("api/bookings")
@UseGuards(SessionGuard, RolesGuard)
export class BookingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly queue: QueueService,
    private readonly realtime: RealtimeService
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
          include: { booking: { select: { userId: true, user: { select: { fullName: true, profilePhotoUrl: true, phone: true } } } } },
        }),
      ]);

      const bookedChairMap = new Map(activeLinks.map((link) => [
        link.chairId,
        { userId: link.booking.userId, fullName: link.booking.user.fullName, profilePhotoUrl: link.booking.user.profilePhotoUrl, phone: link.booking.user.phone },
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
              status: bookedBy ? "BOOKED" : "AVAILABLE",
            };
          }),
        })),
      };

      await this.cache.set("floor:plan", cachedFloor, 15);
    }

    let menu = await this.cache.get<unknown[]>("menu:available:v2");
    if (!menu) {
      const rows = await this.prisma.menuItem.findMany({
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
      menu = rows.map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        category: item.category,
        price: 0,
        image_url: item.imageUrl ?? null,
        is_available: item.isAvailable,
        created_at: item.createdAt.toISOString(),
      }));
      await this.cache.set("menu:available:v2", menu, 60);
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

    const tablesWithMine = cachedFloor.tables.map((t) => ({
      ...t,
      chairs: t.chairs.map((c) => ({
        id: c.id,
        chairNumber: c.chairNumber,
        label: c.label,
        status: c.status,
        bookedByMe: c.bookedByUserId === request.user.id,
        bookedByUserId: c.bookedByUserId,
        bookedByName: c.bookedByName,
        bookedByPhotoUrl: c.bookedByPhotoUrl,
        bookedByPhone:
          request.user.role === "PLAYER" && c.bookedByUserId !== request.user.id
            ? null
            : c.bookedByPhone,
      })),
    }));

    return {
      vipTables: tablesWithMine.filter((t) => t.zone === "VIP"),
      normalTables: tablesWithMine.filter((t) => t.zone === "NORMAL"),
      menu,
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
    if (chairIds.length !== 1) {
      throw new BadRequestException("Each person can book one seat at a time. Select exactly one chair.");
    }

    const foodInput = body.foodItems ?? [];
    if (
      foodInput.some(
        (item) =>
          !item.menuItemId ||
          !Number.isInteger(item.quantity) ||
          item.quantity < 1 ||
          item.quantity > 20
      )
    ) {
      throw new BadRequestException("One or more food items are invalid.");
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
        if (chairs[0].chairNumber > table.seats) {
          throw new ConflictException("This seat is no longer within the table’s capacity. Refresh and choose an open seat.");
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

        let orderId: string | null = null;
        let totalFoodAmount = 0;
        let foodSummary = "";

        if (foodInput.length > 0) {
          const uniqueMenuIds = [...new Set(foodInput.map((f) => f.menuItemId))];
          const menuRows = await tx.menuItem.findMany({
            where: { id: { in: uniqueMenuIds }, isAvailable: true },
          });
          if (menuRows.length !== uniqueMenuIds.length) {
            throw new ConflictException(
              "A selected menu item is out of stock. Refresh and try again."
            );
          }
          const menuById = new Map(menuRows.map((m) => [m.id, m]));
          const orderItems = foodInput.map((entry) => {
            const m = menuById.get(entry.menuItemId)!;
            return {
              id: randomUUID(),
              menu_item_id: m.id,
              item_name: m.name,
              quantity: entry.quantity,
              unit_price: 0,
              line_total: 0,
            };
          });
          totalFoodAmount = 0;
          foodSummary = orderItems
            .map((i) => `${i.quantity}× ${i.item_name}`)
            .join(", ");

          const createdOrder = await tx.memberOrder.create({
            data: {
              userId: request.user.id,
              customerName: application.fullName,
              customerPhone: request.user.phone ?? "",
              tableLabel: table.name,
              seatLabel: chairs
                .sort((a, b) => a.chairNumber - b.chairNumber)
                .map((c) => c.label)
                .join(", "),
              note: body.note?.trim().slice(0, 300) || null,
              total: totalFoodAmount,
              items: orderItems as unknown as Prisma.InputJsonValue,
            },
          });
          orderId = createdOrder.id;
        }

        const tableLabel = table.name;
        const booking = await tx.seatBooking.create({
          data: {
            userId: request.user.id,
            zone: table.zone,
            tableId: table.id,
            tableLabel,
            orderId,
            totalFoodAmount,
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

        return {
          booking,
          table,
          chairLabels: chairs
            .sort((a, b) => a.chairNumber - b.chairNumber)
            .map((c) => c.label),
          totalFoodAmount,
          foodSummary,
        };
      });

      await this.invalidateAll();
      this.realtime.publish("seat.updated");
      this.realtime.publish("booking.updated");
      this.realtime.publish("table.requests.updated");
      if (result.booking.orderId) {
        this.realtime.publish("orders.updated");
      }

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

      return {
        success: true,
        booking: {
          id: result.booking.id,
          zone: result.table.zone,
          tableLabel: result.booking.tableLabel,
          chairs: result.chairLabels,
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

  @Delete(":id")
  @Roles("PLAYER")
  async cancelBooking(@Param("id") id: string, @Req() request: AuthRequest) {
    const existing = await this.prisma.seatBooking.findUnique({
      where: { id },
    });
    if (!existing || existing.userId !== request.user.id) {
      throw new NotFoundException("Booking not found.");
    }
    if (existing.checkedOutAt) {
      throw new ConflictException("This booking has already been checked out.");
    }
    if (existing.checkedInAt) {
      throw new ConflictException(
        "Checked-in bookings cannot be cancelled online. See Reception."
      );
    }
    await this.prisma.seatBooking.delete({ where: { id } });
    await this.invalidateAll();
    this.realtime.publish("seat.updated");
    this.realtime.publish("booking.updated");
    this.realtime.publish("table.requests.updated");
    return { success: true };
  }
}

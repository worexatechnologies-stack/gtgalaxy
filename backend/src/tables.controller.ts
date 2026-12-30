import { BadRequestException, ConflictException, Controller, Delete, ForbiddenException, Get, NotFoundException, Post, Patch, Param, Body, Req, UseGuards } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { ensureFloorPlanSeeded } from "./floor-plan";
import { AuthRequest, Roles, RolesGuard, SessionGuard } from "./security";
import { CacheService } from "./cache.service";
import { PrismaService } from "./prisma.service";
import { QueueService } from "./queue.service";
import { RealtimeService } from "./realtime.service";

@Controller("api")
@UseGuards(SessionGuard, RolesGuard)
export class TablesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly queue: QueueService,
    private readonly realtime: RealtimeService
  ) {}

  private async invalidateTableCaches() {
    await this.cache.del("floor:plan", "club:tables:staff", "club:tables:member", "public:overview", "reception:bookings");
  }

  @Get("club-tables")
  @Roles("PLAYER", "SUPER_ADMIN", "RECEPTIONIST")
  async listTables(@Req() request: AuthRequest) {
    const isStaff = request.user.role === "SUPER_ADMIN" || request.user.role === "RECEPTIONIST";
    const cacheKey = isStaff ? "club:tables:staff" : "club:tables:member";
    const cached = await this.cache.get<{ tables: unknown[] }>(cacheKey);
    if (cached) return cached;

    await ensureFloorPlanSeeded(this.prisma);
    const [tables, chairLinks] = await Promise.all([
      this.prisma.clubTable.findMany({ orderBy: [{ zone: "asc" }, { number: "asc" }] }),
      this.prisma.seatBookingChair.findMany({
        where: { activeKey: { not: null } },
        include: { chair: { select: { tableId: true } } },
      }),
    ]);

    const occupiedMap = new Map<string, number>();
    for (const link of chairLinks) {
      occupiedMap.set(link.chair.tableId, (occupiedMap.get(link.chair.tableId) ?? 0) + 1);
    }

    const payload = {
      tables: (isStaff ? tables : tables.filter((table) => table.active)).map((table) => {
        const occupiedSeats = Math.min(table.seats, occupiedMap.get(table.id) ?? 0);
        return {
          id: table.id,
          number: table.number,
          name: table.name,
          zone: table.zone,
          game: table.game,
          stakes: table.stakes,
          seats: table.seats,
          occupiedSeats,
          openSeats: Math.max(0, table.seats - occupiedSeats),
          image: table.image,
          active: table.active,
        };
      }),
    };
    await this.cache.set(cacheKey, payload, 30);
    return payload;
  }

  @Post("club-tables")
  @Roles("SUPER_ADMIN")
  async createTable(@Body() body: { name?: string; zone?: string; game?: string; stakes?: string; seats?: number }, @Req() request: AuthRequest) {
    if (request.user.role === "SUPER_ADMIN") {
      throw new ForbiddenException("Super Admin has view-only access outside Employees.");
    }
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const game = typeof body.game === "string" ? body.game.trim() : "";
    const stakes = typeof body.stakes === "string" ? body.stakes.trim() : "";
    if (!name || name.length > 60) throw new BadRequestException("Enter a table name up to 60 characters.");
    if (!game || game.length > 80) throw new BadRequestException("Enter a game name up to 80 characters.");
    if (!stakes || stakes.length > 50) throw new BadRequestException("Enter stakes up to 50 characters.");
    if (body.zone !== "VIP" && body.zone !== "NORMAL") throw new BadRequestException("Choose VIP or Normal zone.");
    if (!Number.isInteger(body.seats) || (body.seats ?? 0) < 2 || (body.seats ?? 0) > 12) {
      throw new BadRequestException("A table must have between 2 and 12 seats.");
    }

    const zone = body.zone;
    const table = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('gtgalaxy-club-table-number'))`;
      const existing = await tx.clubTable.findMany({ where: { zone }, select: { number: true } });
      const prefix = zone === "VIP" ? "VIP-T" : "N-T";
      const nextNumber = existing.reduce((highest, row) => {
        const match = new RegExp(`^${prefix}(\\d+)$`, "i").exec(row.number);
        const value = match ? Number(match[1]) : 0;
        return value > highest ? value : highest;
      }, 0) + 1;
      const number = `${prefix}${nextNumber}`;
      const id = `${zone === "VIP" ? "vip" : "club"}-table-${randomUUID()}`;
      const image = zone === "VIP" ? "/images/tables/poker-table-03.svg" : "/images/tables/poker-table-01.svg";
      const created = await tx.clubTable.create({
        data: { id, number, name, zone, game, stakes, seats: body.seats!, image, active: true, updatedBy: request.user.id },
      });
      await tx.tableChair.createMany({
        data: Array.from({ length: created.seats }, (_, index) => {
          const chairNumber = index + 1;
          const label = `${created.number}-C${chairNumber}`;
          return { id: label, tableId: created.id, chairNumber, label };
        }),
      });
      return created;
    });

    await this.invalidateTableCaches();
    this.realtime.publish("club.tables.updated");
    this.realtime.publish("seat.updated");
    return { success: true, table };
  }

  @Patch("club-tables/:id")
  @Roles("RECEPTIONIST")
  async updateTable(
    @Param("id") id: string,
    @Body() body: { active?: boolean; name?: string; zone?: string; game?: string; stakes?: string; seats?: number },
    @Req() request: AuthRequest
  ) {
    const allowedFields = new Set(["active", "name", "zone", "game", "stakes", "seats"]);
    if (Object.keys(body).some((field) => !allowedFields.has(field))) throw new BadRequestException("This table update includes an unsupported field.");
    if (Object.keys(body).length === 0) throw new BadRequestException("Choose at least one table setting to update.");
    const includesAdminFields = body.name !== undefined || body.zone !== undefined || body.game !== undefined || body.stakes !== undefined || body.seats !== undefined;
    if (includesAdminFields && request.user.role !== "SUPER_ADMIN") throw new ForbiddenException("Only the Super Admin can edit table settings.");
    if (body.active !== undefined && typeof body.active !== "boolean") throw new BadRequestException("Choose whether this table is active.");

    const updateData: { active?: boolean; name?: string; zone?: "VIP" | "NORMAL"; game?: string; stakes?: string; seats?: number; updatedBy: string } = { updatedBy: request.user.id };
    if (body.active !== undefined) updateData.active = body.active;
    for (const [key, maxLength] of [["name", 60], ["game", 80], ["stakes", 50]] as const) {
      const value = body[key];
      if (value === undefined) continue;
      if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
        throw new BadRequestException(`Enter a valid table ${key} up to ${maxLength} characters.`);
      }
      updateData[key] = value.trim();
    }
    if (body.zone !== undefined) {
      if (body.zone !== "VIP" && body.zone !== "NORMAL") throw new BadRequestException("Choose VIP or Normal zone.");
      updateData.zone = body.zone;
    }
    if (body.seats !== undefined) {
      if (!Number.isInteger(body.seats) || body.seats < 2 || body.seats > 12) throw new BadRequestException("A table must have between 2 and 12 seats.");
      updateData.seats = body.seats;
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "ClubTable" WHERE id = ${id} FOR UPDATE`;
      const existing = await tx.clubTable.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException("Table not found.");

      const metadataChanged =
        (updateData.name !== undefined && updateData.name !== existing.name) ||
        (updateData.zone !== undefined && updateData.zone !== existing.zone) ||
        (updateData.game !== undefined && updateData.game !== existing.game) ||
        (updateData.stakes !== undefined && updateData.stakes !== existing.stakes);

      if (metadataChanged) {
        const [activeSeatBooking, activeRequest] = await Promise.all([
          tx.seatBooking.findFirst({ where: { tableId: id, checkedOutAt: null }, select: { id: true } }),
          tx.tableRequest.findFirst({ where: { tableId: id, checkedOutAt: null, status: { in: ["PENDING_REVIEW", "APPROVED"] } }, select: { id: true } }),
        ]);
        if (activeSeatBooking || activeRequest) throw new ConflictException("Check out or release active bookings before editing this table’s settings.");
      }

      if (updateData.seats !== undefined && updateData.seats < existing.seats) {
        await tx.$queryRaw`SELECT id FROM "TableChair" WHERE "tableId" = ${id} FOR UPDATE`;
        const occupiedChair = await tx.tableChair.findFirst({
          where: { tableId: id, chairNumber: { gt: updateData.seats }, bookingLinks: { some: { activeKey: { not: null } } } },
          select: { label: true },
        });
        if (occupiedChair) throw new ConflictException(`Move or check out the guest in ${occupiedChair.label} before reducing this table’s capacity.`);
      }

      const updated = await tx.clubTable.update({ where: { id }, data: updateData });
      const chairRows = Array.from({ length: updated.seats }, (_, index) => {
        const chairNumber = index + 1;
        const label = `${updated.number}-C${chairNumber}`;
        return { id: label, tableId: updated.id, chairNumber, label };
      });
      if (chairRows.length) await tx.tableChair.createMany({ data: chairRows, skipDuplicates: true });
    });

    await this.invalidateTableCaches();
    this.realtime.publish("club.tables.updated");
    this.realtime.publish("seat.updated");
    this.realtime.publish("booking.updated");
    return { success: true };
  }

  @Delete("club-tables/:id")
  @Roles("SUPER_ADMIN")
  async deleteTable(@Param("id") id: string, @Req() request: AuthRequest) {
    if (request.user.role === "SUPER_ADMIN") {
      throw new ForbiddenException("Super Admin has view-only access outside Employees.");
    }
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "ClubTable" ORDER BY id FOR UPDATE`;
      const table = await tx.clubTable.findUnique({ where: { id } });
      if (!table) throw new NotFoundException("Table not found.");
      if ((await tx.clubTable.count()) <= 1) throw new ConflictException("Keep at least one table. Pause the last table if you need it unavailable.");

      // Serialize table removal with active seat assignments so a concurrent
      // booking cannot land between the occupancy check and table deletion.
      await tx.$queryRaw`SELECT id FROM "TableChair" WHERE "tableId" = ${id} FOR UPDATE`;
      const [requests, bookings] = await Promise.all([
        tx.tableRequest.findMany({ where: { tableId: id }, select: { id: true, checkedOutAt: true, status: true } }),
        tx.seatBooking.findMany({ where: { tableId: id }, select: { id: true, checkedOutAt: true } }),
      ]);
      const relatedBookingIds = [...requests.map((row) => row.id), ...bookings.map((row) => row.id)];
      if (relatedBookingIds.length) await tx.checkInAuditLog.deleteMany({ where: { tableRequestId: { in: relatedBookingIds } } });
      await tx.tableRequest.deleteMany({ where: { tableId: id } });
      await tx.seatBooking.deleteMany({ where: { tableId: id } });
      await tx.clubTable.delete({ where: { id } });
      return {
        cancelledBookings:
          bookings.filter((booking) => booking.checkedOutAt === null).length +
          requests.filter((request) => request.checkedOutAt === null && ["PENDING_REVIEW", "APPROVED"].includes(request.status)).length,
        removedHistory: relatedBookingIds.length,
      };
    });

    await this.invalidateTableCaches();
    this.realtime.publish("club.tables.updated");
    this.realtime.publish("seat.updated");
    this.realtime.publish("booking.updated");
    this.realtime.publish("table.requests.updated");
    this.realtime.publish("checkin.updated");
    return { success: true, ...result };
  }

  @Get("table-requests")
  @Roles("PLAYER", "SUPER_ADMIN", "RECEPTIONIST")
  async listRequests(@Req() request: AuthRequest) {
    const isStaff = request.user.role === "SUPER_ADMIN" || request.user.role === "RECEPTIONIST";
    const rows = await this.prisma.tableRequest.findMany({ where: isStaff ? {} : { userId: request.user.id }, include: { user: true }, orderBy: { requestedAt: "desc" } });
    return { requests: rows.map((row) => ({ id: row.id, user_id: row.userId, table_id: row.tableId, table_label: row.tableLabel, status: row.status, requested_at: row.requestedAt.toISOString(), checked_in_at: row.checkedInAt?.toISOString() ?? null, full_name: row.user.fullName || "Club Member", phone: row.user.phone ?? "", email: row.user.email ?? "", profile_photo_url: row.user.profilePhotoUrl ?? null })) };
  }

  @Post("table-requests")
  @Roles("PLAYER")
  async requestTable(@Req() request: AuthRequest, @Body() body: { tableId?: string }) {
    const application = await this.prisma.memberKycApplication.findUnique({ where: { userId: request.user.id } });
    if (!application || application.status !== "APPROVED") throw new ConflictException("KYC approval is required before requesting a table.");
    const tableId = body.tableId?.trim();
    if (!tableId) throw new BadRequestException("Select a valid table.");
    const table = await this.prisma.clubTable.findUnique({ where: { id: tableId } });
    if (!table?.active) throw new ConflictException("This table is unavailable. Refresh and choose an active table.");
    const live = await this.prisma.tableRequest.findFirst({ where: { userId: request.user.id, checkedOutAt: null, status: { in: ["PENDING_REVIEW", "APPROVED"] } } });
    if (live) throw new ConflictException("You already have a pending or approved table request.");
    const tableLabel = `Table ${table.number} · ${table.name} (${table.game}, ${table.stakes})`;
    try {
      const created = await this.prisma.tableRequest.create({ data: { userId: request.user.id, tableId, tableLabel } });
      await this.invalidateTableCaches();
      this.realtime.publish("table.requests.updated");
      this.realtime.publish("booking.updated");
      return { request: { id: created.id, user_id: created.userId, table_id: created.tableId, table_label: created.tableLabel, status: created.status, requested_at: created.requestedAt.toISOString() } };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("You already have a pending or approved table request.");
      throw error;
    }
  }

  @Patch("table-requests/:id")
  @Roles("RECEPTIONIST")
  async reviewRequest(@Param("id") id: string, @Body() body: { status?: string }, @Req() request: AuthRequest) {
    if (!["APPROVED", "REJECTED"].includes(body.status ?? "")) throw new BadRequestException("Invalid table request review.");
    const pending = await this.prisma.tableRequest.findUnique({ where: { id }, include: { table: true, user: { select: { id: true, fullName: true } } } });
    if (!pending || pending.status !== "PENDING_REVIEW") throw new ConflictException("This request was already reviewed.");
    if (body.status === "APPROVED" && !pending.table.active) throw new ConflictException("This table is inactive. Activate it before approving the request.");
    const updated = await this.prisma.tableRequest.updateMany({ where: { id, status: "PENDING_REVIEW" }, data: { status: body.status as "APPROVED" | "REJECTED", reviewedAt: new Date(), reviewedBy: request.user.id } });
    if (!updated.count) throw new ConflictException("This request was already reviewed.");
    await this.invalidateTableCaches();
    this.realtime.publish("table.requests.updated");
    this.realtime.publish("booking.updated");
    void this.queue.enqueueCheckInNotification({
      tableRequestId: pending.id,
      memberId: pending.userId,
      memberName: pending.user.fullName || "Club Member",
      tableLabel: pending.tableLabel,
      actorId: request.user.id,
      actorName: request.user.fullName || "Staff",
      action: body.status === "APPROVED" ? "BOOKING_APPROVED" : "BOOKING_DECLINED",
    });
    return { success: true };
  }

  @Delete("table-requests/:id")
  @Roles("PLAYER")
  async cancelRequest(@Param("id") id: string, @Req() request: AuthRequest) {
    const existing = await this.prisma.tableRequest.findUnique({ where: { id } });
    if (!existing || existing.userId !== request.user.id) throw new ConflictException("Table request not found.");
    if (existing.status !== "PENDING_REVIEW") throw new ConflictException("Only pending requests can be cancelled.");
    const deleted = await this.prisma.tableRequest.deleteMany({ where: { id, userId: request.user.id, status: "PENDING_REVIEW" } });
    if (!deleted.count) throw new ConflictException("This request could not be cancelled.");
    await this.invalidateTableCaches();
    this.realtime.publish("table.requests.updated");
    this.realtime.publish("booking.updated");
    return { success: true };
  }
}

import { BadRequestException, ConflictException, Controller, Delete, Get, Post, Patch, Param, Body, Req, UseGuards } from "@nestjs/common";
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

  @Patch("club-tables/:id")
  @Roles("SUPER_ADMIN", "RECEPTIONIST")
  async updateTable(@Param("id") id: string, @Body() body: { active?: boolean }, @Req() request: AuthRequest) {
    if (typeof body.active !== "boolean") throw new BadRequestException("Choose whether this table is active.");
    const updated = await this.prisma.clubTable.updateMany({ where: { id }, data: { active: body.active, updatedBy: request.user.id } });
    if (!updated.count) throw new ConflictException("Table not found.");
    await this.invalidateTableCaches();
    this.realtime.publish("club.tables.updated");
    this.realtime.publish("seat.updated");
    this.realtime.publish("booking.updated");
    return { success: true, active: body.active };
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
  @Roles("SUPER_ADMIN", "RECEPTIONIST")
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

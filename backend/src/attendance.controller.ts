import {
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { attendanceStatus, indiaDayBounds, playingSeconds } from "./attendance";
import { CacheService } from "./cache.service";
import { PrismaService } from "./prisma.service";
import { RealtimeService } from "./realtime.service";
import {
  AuthRequest,
  protectAttendanceMutation,
  Roles,
  RolesGuard,
  SessionGuard,
} from "./security";

const RECEPTION_CACHE_KEY = "reception:bookings";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Controller("api/reception")
@UseGuards(SessionGuard, RolesGuard)
export class AttendanceController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly realtime: RealtimeService
  ) {}

  @Get("attendance/today")
  @Roles("RECEPTIONIST", "SUPER_ADMIN")
  async getTodayAttendance() {
    const now = new Date();
    const day = indiaDayBounds(now);
    const overlap = {
      checkedInAt: { not: null, lt: day.end },
      OR: [{ checkedOutAt: null }, { checkedOutAt: { gt: day.start } }],
    };
    const [bookings, requests] = await Promise.all([
      this.prisma.seatBooking.findMany({
        where: overlap,
        include: {
          user: { select: { id: true, fullName: true, profilePhotoUrl: true } },
          table: { select: { name: true, number: true } },
          chairs: { select: { chairLabel: true }, orderBy: { chairLabel: "asc" } },
          breaks: { select: { startedAt: true, endedAt: true } },
        },
      }),
      this.prisma.tableRequest.findMany({
        where: { ...overlap, status: "APPROVED" },
        include: {
          user: { select: { id: true, fullName: true, profilePhotoUrl: true } },
          table: { select: { name: true, number: true } },
          breaks: { select: { startedAt: true, endedAt: true } },
        },
      }),
    ]);

    const activeSeatUsers = new Set(
      bookings.filter((booking) => !booking.checkedOutAt).map((booking) => booking.userId)
    );
    const sessions = [
      ...bookings.map((booking) => ({
        id: booking.id,
        user: booking.user,
        tableLabel: booking.table.name || `Table ${booking.table.number}`,
        seats: booking.chairs.map((chair) => chair.chairLabel),
        checkedInAt: booking.checkedInAt,
        checkedOutAt: booking.checkedOutAt,
        breaks: booking.breaks,
      })),
      ...requests
        .filter((request) => request.checkedOutAt || !activeSeatUsers.has(request.userId))
        .map((request) => ({
        id: request.id,
        user: request.user,
        tableLabel: request.table.name || `Table ${request.table.number}`,
        seats: [] as string[],
        checkedInAt: request.checkedInAt,
        checkedOutAt: request.checkedOutAt,
        breaks: request.breaks,
        })),
    ];

    const grouped = new Map<string, (typeof sessions)[number][]>();
    for (const session of sessions) {
      const memberSessions = grouped.get(session.user.id) ?? [];
      memberSessions.push(session);
      grouped.set(session.user.id, memberSessions);
    }

    const members = Array.from(grouped.entries()).map(([memberId, visits]) => {
      const active = visits.find((visit) => !visit.checkedOutAt);
      const current = active ?? visits.reduce((latest, visit) =>
        (visit.checkedInAt?.getTime() ?? 0) > (latest.checkedInAt?.getTime() ?? 0)
          ? visit
          : latest
      );
      const breaks = visits.flatMap((visit) => visit.breaks);
      const secondsToday = visits.reduce(
        (seconds, visit) => seconds + playingSeconds(
          visit.checkedInAt,
          visit.checkedOutAt,
          visit.breaks,
          now,
          day
        ),
        0
      );
      return {
        memberId,
        name: current.user.fullName || "Club Member",
        photoUrl: current.user.profilePhotoUrl,
        tableLabel: current.tableLabel,
        seats: current.seats,
        status: attendanceStatus(current.checkedInAt, current.checkedOutAt, current.breaks),
        checkedInAt: current.checkedInAt?.toISOString() ?? null,
        checkedOutAt: current.checkedOutAt?.toISOString() ?? null,
        breaks: breaks.map((pause) => ({
          startedAt: pause.startedAt.toISOString(),
          endedAt: pause.endedAt?.toISOString() ?? null,
        })),
        secondsToday,
      };
    });

    members.sort((a, b) => b.secondsToday - a.secondsToday || a.name.localeCompare(b.name));
    return {
      serverNow: now.toISOString(),
      dayStartsAt: day.start.toISOString(),
      members,
    };
  }

  @Get("players/:id/attendance")
  @Roles("RECEPTIONIST", "SUPER_ADMIN", "ADMIN")
  async getMemberAttendance(@Param("id") memberId: string) {
    if (!UUID_PATTERN.test(memberId)) throw new NotFoundException("Member was not found.");
    const user = await this.prisma.user.findFirst({
      where: { id: memberId, role: "PLAYER" },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        employeeId: true,
        profilePhotoUrl: true,
        kycStatus: true,
        createdAt: true,
      },
    });
    if (!user) throw new NotFoundException("Member was not found.");

    const now = new Date();
    const [bookings, requests] = await Promise.all([
      this.prisma.seatBooking.findMany({
        where: { userId: memberId, checkedInAt: { not: null } },
        include: {
          table: { select: { name: true, number: true } },
          chairs: { select: { chairLabel: true }, orderBy: { chairLabel: "asc" } },
          breaks: {
            include: {
              startedBy: { select: { fullName: true } },
              endedBy: { select: { fullName: true } },
            },
            orderBy: { startedAt: "asc" },
          },
          checkInActor: { select: { fullName: true } },
          checkOutActor: { select: { fullName: true } },
        },
        orderBy: { checkedInAt: "desc" },
      }),
      this.prisma.tableRequest.findMany({
        where: { userId: memberId, checkedInAt: { not: null } },
        include: {
          table: { select: { name: true, number: true } },
          breaks: {
            include: {
              startedBy: { select: { fullName: true } },
              endedBy: { select: { fullName: true } },
            },
            orderBy: { startedAt: "asc" },
          },
          checkInActor: { select: { fullName: true } },
          checkOutActor: { select: { fullName: true } },
        },
        orderBy: { checkedInAt: "desc" },
      }),
    ]);

    const visits = [
      ...bookings.map((booking) => ({
        id: booking.id,
        table: booking.table.name || `Table ${booking.table.number}`,
        seats: booking.chairs.map((chair) => chair.chairLabel),
        checkedInAt: booking.checkedInAt!,
        checkedOutAt: booking.checkedOutAt,
        checkedInBy: booking.checkInActor?.fullName ?? null,
        checkedOutBy: booking.checkOutActor?.fullName ?? null,
        breaks: booking.breaks,
      })),
      ...requests.map((request) => ({
        id: request.id,
        table: request.table.name || `Table ${request.table.number}`,
        seats: [] as string[],
        checkedInAt: request.checkedInAt!,
        checkedOutAt: request.checkedOutAt,
        checkedInBy: request.checkInActor?.fullName ?? null,
        checkedOutBy: request.checkOutActor?.fullName ?? null,
        breaks: request.breaks,
      })),
    ].sort((a, b) => b.checkedInAt.getTime() - a.checkedInAt.getTime());

    return {
      member: {
        ...user,
        createdAt: user.createdAt.toISOString(),
      },
      serverNow: now.toISOString(),
      visits: visits.map((visit) => ({
        id: visit.id,
        table: visit.table,
        seats: visit.seats,
        checkedInAt: visit.checkedInAt.toISOString(),
        checkedOutAt: visit.checkedOutAt?.toISOString() ?? null,
        checkedInBy: visit.checkedInBy,
        checkedOutBy: visit.checkedOutBy,
        status: attendanceStatus(visit.checkedInAt, visit.checkedOutAt, visit.breaks),
        playingSeconds: playingSeconds(visit.checkedInAt, visit.checkedOutAt, visit.breaks, now),
        breaks: visit.breaks.map((pause) => ({
          id: pause.id,
          startedAt: pause.startedAt.toISOString(),
          endedAt: pause.endedAt?.toISOString() ?? null,
          startedBy: pause.startedByName,
          endedBy: pause.endedByName,
        })),
      })),
    };
  }

  @Post("bookings/:id/break/start")
  @Roles("RECEPTIONIST")
  async startBreak(@Param("id") id: string, @Req() request: AuthRequest) {
    protectAttendanceMutation(request);
    const actor = request.user;
    const now = new Date();
    const result = await this.withLockedBooking(id, async (tx, booking) => {
      if (!booking.checkedInAt || booking.checkedOutAt) {
        throw new ConflictException("Only a checked-in member can start a break.");
      }
      if (booking.breaks.some((pause) => !pause.endedAt)) {
        throw new ConflictException("This member is already on a break.");
      }
      const data = {
        id: randomUUID(),
        startedAt: now,
        startedById: actor.id,
        startedByName: actor.fullName || "Receptionist",
      };
      const pause = booking.kind === "SEAT_BOOKING"
        ? await tx.attendanceBreak.create({ data: { ...data, seatBookingId: id } })
        : await tx.attendanceBreak.create({ data: { ...data, tableRequestId: id } });
      return { pause, memberId: booking.userId };
    });
    await this.changed();
    return { success: true, startedAt: result.pause.startedAt.toISOString() };
  }

  @Post("bookings/:id/break/end")
  @Roles("RECEPTIONIST")
  async endBreak(@Param("id") id: string, @Req() request: AuthRequest) {
    protectAttendanceMutation(request);
    const now = new Date();
    const result = await this.withLockedBooking(id, async (tx, booking) => {
      if (!booking.checkedInAt || booking.checkedOutAt) {
        throw new ConflictException("Only a checked-in member can resume play.");
      }
      const open = booking.breaks.find((pause) => !pause.endedAt);
      if (!open) throw new ConflictException("This member is not on a break.");
      const updated = await tx.attendanceBreak.updateMany({
        where: { id: open.id, endedAt: null },
        data: {
          endedAt: now,
          endedById: request.user.id,
          endedByName: request.user.fullName || "Receptionist",
        },
      });
      if (!updated.count) throw new ConflictException("This break was already ended.");
      return { memberId: booking.userId };
    });
    await this.changed();
    return { success: true, resumedAt: now.toISOString(), memberId: result.memberId };
  }

  private async withLockedBooking<T>(
    id: string,
    action: (
      tx: Prisma.TransactionClient,
      booking: {
        kind: "SEAT_BOOKING" | "TABLE_REQUEST";
        userId: string;
        checkedInAt: Date | null;
        checkedOutAt: Date | null;
        breaks: { id: string; endedAt: Date | null }[];
      }
    ) => Promise<T>
  ): Promise<T> {
    if (!UUID_PATTERN.test(id)) throw new NotFoundException("Booking was not found.");
    try {
      return await this.prisma.$transaction(async (tx) => {
        const seat = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "SeatBooking" WHERE "id" = ${id}::uuid FOR UPDATE
        `;
        if (seat.length) {
          const booking = await tx.seatBooking.findUnique({
            where: { id },
            select: { userId: true, checkedInAt: true, checkedOutAt: true, breaks: { select: { id: true, endedAt: true } } },
          });
          if (!booking) throw new NotFoundException("Booking was not found.");
          return action(tx, { kind: "SEAT_BOOKING", ...booking });
        }
        const legacy = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "TableRequest" WHERE "id" = ${id}::uuid FOR UPDATE
        `;
        if (!legacy.length) throw new NotFoundException("Booking was not found.");
        const booking = await tx.tableRequest.findUnique({
          where: { id },
          select: { userId: true, checkedInAt: true, checkedOutAt: true, breaks: { select: { id: true, endedAt: true } } },
        });
        if (!booking) throw new NotFoundException("Booking was not found.");
        return action(tx, { kind: "TABLE_REQUEST", ...booking });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("This member already has an open break.");
      }
      throw error;
    }
  }

  private async changed() {
    await this.cache.del(RECEPTION_CACHE_KEY, "floor:plan", "public:overview");
    this.realtime.publish("attendance.updated");
    this.realtime.publish("checkin.updated");
    this.realtime.publish("booking.updated");
    this.realtime.publish("seat.updated");
    this.realtime.publish("table.requests.updated");
  }
}

import {
  BadRequestException,
  ConflictException,
  Controller,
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
import {
  attendanceStatus,
  breakSeconds,
  indiaDayBounds,
  indiaMonthBounds,
  indiaWeekBounds,
  parseMonthKey,
  parseWeekKey,
  playingSeconds,
  spansMultipleMonths,
  spansMultipleWeeks,
  splitSessionByDay,
} from "./attendance";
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
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type SessionEntry = {
  id: string;
  userId: string;
  tableLabel: string;
  seats: string[];
  checkedInAt: Date;
  seatInAt: Date | null;
  checkedOutAt: Date | null;
  checkedInBy: string | null;
  checkedOutBy: string | null;
  breaks: Array<{
    id: string;
    startedAt: Date;
    endedAt: Date | null;
    startedByName: string;
    endedByName: string | null;
  }>;
};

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
          chairs: {
            select: { chairLabel: true },
            orderBy: { chairLabel: "asc" },
          },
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
      bookings
        .filter((booking) => !booking.checkedOutAt)
        .map((booking) => booking.userId)
    );
    const sessions = [
      ...bookings.map((booking) => ({
        id: booking.id,
        user: booking.user,
        tableLabel: booking.table.name || `Table ${booking.table.number}`,
        seats: booking.chairs.map((chair) => chair.chairLabel),
        checkedInAt: booking.checkedInAt,
        seatInAt: booking.seatInAt,
        checkedOutAt: booking.checkedOutAt,
        breaks: booking.breaks,
      })),
      ...requests
        .filter(
          (request) => request.checkedOutAt || !activeSeatUsers.has(request.userId)
        )
        .map((request) => ({
          id: request.id,
          user: request.user,
          tableLabel: request.table.name || `Table ${request.table.number}`,
          seats: [] as string[],
          checkedInAt: request.checkedInAt,
          seatInAt: null as Date | null,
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
      const current =
        active ??
        visits.reduce((latest, visit) =>
          (visit.checkedInAt?.getTime() ?? 0) >
          (latest.checkedInAt?.getTime() ?? 0)
            ? visit
            : latest
        );
      const breaks = visits.flatMap((visit) => visit.breaks);
      // Play timer starts strictly from seatInAt (when GR hands physical coins to member)
      const secondsToday = visits.reduce(
        (seconds, visit) =>
          seconds +
          playingSeconds(
            visit.seatInAt,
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
        status: attendanceStatus(
          current.seatInAt,
          current.checkedOutAt,
          current.breaks
        ),
        checkedInAt: current.checkedInAt?.toISOString() ?? null,
        seatInAt: current.seatInAt?.toISOString() ?? null,
        checkedOutAt: current.checkedOutAt?.toISOString() ?? null,
        breaks: breaks.map((pause) => ({
          startedAt: pause.startedAt.toISOString(),
          endedAt: pause.endedAt?.toISOString() ?? null,
        })),
        secondsToday,
      };
    });

    members.sort(
      (a, b) => b.secondsToday - a.secondsToday || a.name.localeCompare(b.name)
    );
    return {
      serverNow: now.toISOString(),
      dayStartsAt: day.start.toISOString(),
      members,
    };
  }

  @Get("attendance/weekly")
  @Roles("RECEPTIONIST", "SUPER_ADMIN", "ADMIN", "LEADERBOARD")
  async getWeeklyAttendance(
    @Query("week") weekParam?: string,
    @Query("search") searchParam?: string
  ) {
    const now = new Date();
    const weekKey = parseWeekKey(weekParam, now);
    if (!weekKey) {
      throw new BadRequestException("Week must be formatted as YYYY-MM-DD.");
    }
    const week = indiaWeekBounds(weekKey, now);
    const search = (searchParam ?? "").trim().toLowerCase();

    const overlap = {
      checkedInAt: { not: null, lt: week.end },
      OR: [{ checkedOutAt: null }, { checkedOutAt: { gt: week.start } }],
    };

    const [players, bookings, requests] = await Promise.all([
      this.prisma.user.findMany({
        where: { role: "PLAYER" },
        select: {
          id: true,
          fullName: true,
          employeeId: true,
          profilePhotoUrl: true,
        },
        orderBy: { fullName: "asc" },
      }),
      week.isFutureWeek
        ? Promise.resolve([])
        : this.prisma.seatBooking.findMany({
            where: overlap,
            include: {
              table: { select: { name: true, number: true } },
              chairs: {
                select: { chairLabel: true },
                orderBy: { chairLabel: "asc" },
              },
              breaks: {
                select: {
                  id: true,
                  startedAt: true,
                  endedAt: true,
                  startedByName: true,
                  endedByName: true,
                },
                orderBy: { startedAt: "asc" },
              },
            },
          }),
      week.isFutureWeek
        ? Promise.resolve([])
        : this.prisma.tableRequest.findMany({
            where: { ...overlap, status: "APPROVED" },
            include: {
              table: { select: { name: true, number: true } },
              breaks: {
                select: {
                  id: true,
                  startedAt: true,
                  endedAt: true,
                  startedByName: true,
                  endedByName: true,
                },
                orderBy: { startedAt: "asc" },
              },
            },
          }),
    ]);

    const activeSeatUsers = new Set(
      bookings
        .filter((booking) => !booking.checkedOutAt)
        .map((booking) => booking.userId)
    );

    const sessions: SessionEntry[] = [
      ...bookings.map((booking) => ({
        id: booking.id,
        userId: booking.userId,
        tableLabel: booking.table.name || `Table ${booking.table.number}`,
        seats: booking.chairs.map((chair) => chair.chairLabel),
        checkedInAt: booking.checkedInAt!,
        seatInAt: booking.seatInAt,
        checkedOutAt: booking.checkedOutAt,
        checkedInBy: null,
        checkedOutBy: null,
        breaks: booking.breaks,
      })),
      ...requests
        .filter(
          (request) => request.checkedOutAt || !activeSeatUsers.has(request.userId)
        )
        .map((request) => ({
          id: request.id,
          userId: request.userId,
          tableLabel: request.table.name || `Table ${request.table.number}`,
          seats: [] as string[],
          checkedInAt: request.checkedInAt!,
          seatInAt: null as Date | null,
          checkedOutAt: request.checkedOutAt,
          checkedInBy: null,
          checkedOutBy: null,
          breaks: request.breaks,
        })),
    ];

    const sessionsByUser = new Map<string, SessionEntry[]>();
    for (const session of sessions) {
      const list = sessionsByUser.get(session.userId) ?? [];
      list.push(session);
      sessionsByUser.set(session.userId, list);
    }

    const members = players
      .map((player) => {
        const playerId =
          player.employeeId || `PK-${player.id.slice(0, 8).toUpperCase()}`;
        const name = player.fullName || "Club Member";
        const visits = sessionsByUser.get(player.id) ?? [];

        if (visits.length === 0) {
          return {
            memberId: player.id,
            playerId,
            name,
            photoUrl: player.profilePhotoUrl,
            tableLabel: "",
            seats: [] as string[],
            status: "NOT_CHECKED_IN" as const,
            hasActiveSession: false,
            sessionsCount: 0,
            checkedInAt: null,
            checkedOutAt: null,
            secondsInWeek: 0,
            breakSecondsInWeek: 0,
          };
        }

        const active = week.isCurrentWeek
          ? visits.find((visit) => !visit.checkedOutAt)
          : undefined;
        const latest = visits.reduce((acc, visit) =>
          visit.checkedInAt.getTime() > acc.checkedInAt.getTime() ? visit : acc
        );
        const current = active ?? latest;

        const secondsInWeek = visits.reduce(
          (sum, visit) =>
            sum +
            playingSeconds(
              visit.seatInAt,
              visit.checkedOutAt,
              visit.breaks,
              now,
              week
            ),
          0
        );
        const breakSecondsInWeek = visits.reduce(
          (sum, visit) =>
            sum +
            breakSeconds(
              visit.seatInAt,
              visit.checkedOutAt,
              visit.breaks,
              now,
              week
            ),
          0
        );

        return {
          memberId: player.id,
          playerId,
          name,
          photoUrl: player.profilePhotoUrl,
          tableLabel: current.tableLabel,
          seats: current.seats,
          status: active
            ? attendanceStatus(
                active.seatInAt,
                active.checkedOutAt,
                active.breaks
              )
            : ("CHECKED_OUT" as const),
          hasActiveSession: Boolean(active),
          hasActiveTimer: Boolean(active?.seatInAt),
          sessionsCount: visits.length,
          checkedInAt: current.checkedInAt.toISOString(),
          seatInAt: current.seatInAt?.toISOString() ?? null,
          checkedOutAt: current.checkedOutAt?.toISOString() ?? null,
          secondsInWeek,
          breakSecondsInWeek,
        };
      })
      .filter((member) => {
        if (!search) return true;
        return (
          member.name.toLowerCase().includes(search) ||
          member.playerId.toLowerCase().includes(search) ||
          member.memberId.toLowerCase().includes(search)
        );
      })
      .sort(
        (a, b) =>
          b.secondsInWeek - a.secondsInWeek || a.name.localeCompare(b.name)
      );

    return {
      weekStartKey: week.weekStartKey,
      weekEndKey: week.weekEndKey,
      weekLabel: week.label,
      currentWeekStartKey: week.currentWeekStartKey,
      isCurrentWeek: week.isCurrentWeek,
      isFutureWeek: week.isFutureWeek,
      weekStartsAt: week.start.toISOString(),
      weekEndsAt: week.end.toISOString(),
      serverNow: now.toISOString(),
      totalPlayers: members.length,
      activeNowCount: members.filter(
        (m) => m.status === "PLAYING" || m.status === "ON_BREAK"
      ).length,
      members,
    };
  }

  @Get("attendance/monthly")
  @Roles("RECEPTIONIST", "SUPER_ADMIN", "ADMIN")
  async getMonthlyAttendance(
    @Query("month") monthParam?: string,
    @Query("search") searchParam?: string
  ) {
    const now = new Date();
    const monthKey = parseMonthKey(monthParam, now);
    if (!monthKey) {
      throw new BadRequestException("Month must be formatted as YYYY-MM.");
    }
    const month = indiaMonthBounds(monthKey, now);
    const search = (searchParam ?? "").trim().toLowerCase();

    const overlap = {
      checkedInAt: { not: null, lt: month.end },
      OR: [{ checkedOutAt: null }, { checkedOutAt: { gt: month.start } }],
    };

    const [players, bookings, requests] = await Promise.all([
      this.prisma.user.findMany({
        where: { role: "PLAYER" },
        select: {
          id: true,
          fullName: true,
          employeeId: true,
          profilePhotoUrl: true,
        },
        orderBy: { fullName: "asc" },
      }),
      month.isFutureMonth
        ? Promise.resolve([])
        : this.prisma.seatBooking.findMany({
            where: overlap,
            include: {
              table: { select: { name: true, number: true } },
              chairs: {
                select: { chairLabel: true },
                orderBy: { chairLabel: "asc" },
              },
              breaks: {
                select: {
                  id: true,
                  startedAt: true,
                  endedAt: true,
                  startedByName: true,
                  endedByName: true,
                },
                orderBy: { startedAt: "asc" },
              },
            },
          }),
      month.isFutureMonth
        ? Promise.resolve([])
        : this.prisma.tableRequest.findMany({
            where: { ...overlap, status: "APPROVED" },
            include: {
              table: { select: { name: true, number: true } },
              breaks: {
                select: {
                  id: true,
                  startedAt: true,
                  endedAt: true,
                  startedByName: true,
                  endedByName: true,
                },
                orderBy: { startedAt: "asc" },
              },
            },
          }),
    ]);

    const activeSeatUsers = new Set(
      bookings
        .filter((booking) => !booking.checkedOutAt)
        .map((booking) => booking.userId)
    );

    const sessions: SessionEntry[] = [
      ...bookings.map((booking) => ({
        id: booking.id,
        userId: booking.userId,
        tableLabel: booking.table.name || `Table ${booking.table.number}`,
        seats: booking.chairs.map((chair) => chair.chairLabel),
        checkedInAt: booking.checkedInAt!,
        seatInAt: booking.seatInAt,
        checkedOutAt: booking.checkedOutAt,
        checkedInBy: null,
        checkedOutBy: null,
        breaks: booking.breaks,
      })),
      ...requests
        .filter(
          (request) => request.checkedOutAt || !activeSeatUsers.has(request.userId)
        )
        .map((request) => ({
          id: request.id,
          userId: request.userId,
          tableLabel: request.table.name || `Table ${request.table.number}`,
          seats: [] as string[],
          checkedInAt: request.checkedInAt!,
          seatInAt: null as Date | null,
          checkedOutAt: request.checkedOutAt,
          checkedInBy: null,
          checkedOutBy: null,
          breaks: request.breaks,
        })),
    ];

    const sessionsByUser = new Map<string, SessionEntry[]>();
    for (const session of sessions) {
      const list = sessionsByUser.get(session.userId) ?? [];
      list.push(session);
      sessionsByUser.set(session.userId, list);
    }

    const members = players
      .map((player) => {
        const playerId = player.employeeId || `PK-${player.id.slice(0, 8).toUpperCase()}`;
        const name = player.fullName || "Club Member";
        const visits = sessionsByUser.get(player.id) ?? [];

        if (visits.length === 0) {
          return {
            memberId: player.id,
            playerId,
            name,
            photoUrl: player.profilePhotoUrl,
            tableLabel: "",
            seats: [] as string[],
            status: "NOT_CHECKED_IN" as const,
            hasActiveSession: false,
            sessionsCount: 0,
            checkedInAt: null,
            checkedOutAt: null,
            secondsInMonth: 0,
            breakSecondsInMonth: 0,
          };
        }

        const active = month.isCurrentMonth
          ? visits.find((visit) => !visit.checkedOutAt)
          : undefined;
        const latest = visits.reduce((acc, visit) =>
          visit.checkedInAt.getTime() > acc.checkedInAt.getTime() ? visit : acc
        );
        const current = active ?? latest;

        const secondsInMonth = visits.reduce(
          (sum, visit) =>
            sum +
            playingSeconds(
              visit.seatInAt,
              visit.checkedOutAt,
              visit.breaks,
              now,
              month
            ),
          0
        );
        const breakSecondsInMonth = visits.reduce(
          (sum, visit) =>
            sum +
            breakSeconds(
              visit.seatInAt,
              visit.checkedOutAt,
              visit.breaks,
              now,
              month
            ),
          0
        );

        return {
          memberId: player.id,
          playerId,
          name,
          photoUrl: player.profilePhotoUrl,
          tableLabel: current.tableLabel,
          seats: current.seats,
          status: active
            ? attendanceStatus(
                active.seatInAt,
                active.checkedOutAt,
                active.breaks
              )
            : ("CHECKED_OUT" as const),
          hasActiveSession: Boolean(active),
          hasActiveTimer: Boolean(active?.seatInAt),
          sessionsCount: visits.length,
          checkedInAt: current.checkedInAt.toISOString(),
          seatInAt: current.seatInAt?.toISOString() ?? null,
          checkedOutAt: current.checkedOutAt?.toISOString() ?? null,
          secondsInMonth,
          breakSecondsInMonth,
        };
      })
      .filter((member) => {
        if (!search) return true;
        return (
          member.name.toLowerCase().includes(search) ||
          member.playerId.toLowerCase().includes(search) ||
          member.memberId.toLowerCase().includes(search)
        );
      })
      .sort(
        (a, b) =>
          b.secondsInMonth - a.secondsInMonth || a.name.localeCompare(b.name)
      );

    return {
      monthKey: month.monthKey,
      monthLabel: month.label,
      currentMonthKey: month.currentMonthKey,
      isCurrentMonth: month.isCurrentMonth,
      isFutureMonth: month.isFutureMonth,
      monthStartsAt: month.start.toISOString(),
      monthEndsAt: month.end.toISOString(),
      serverNow: now.toISOString(),
      totalPlayers: members.length,
      activeNowCount: members.filter(
        (m) => m.status === "PLAYING" || m.status === "ON_BREAK"
      ).length,
      members,
    };
  }

  private async loadMemberAttendance(
    memberId: string,
    monthParam?: string,
    weekParam?: string
  ) {
    if (!UUID_PATTERN.test(memberId)) {
      throw new NotFoundException("Member was not found.");
    }
    const now = new Date();
    const monthKey = parseMonthKey(monthParam, now);
    if (!monthKey) {
      throw new BadRequestException("Month must be formatted as YYYY-MM.");
    }
    const weekKey = parseWeekKey(weekParam, now);
    if (!weekKey) {
      throw new BadRequestException("Week must be formatted as YYYY-MM-DD.");
    }
    const month = indiaMonthBounds(monthKey, now);
    const week = indiaWeekBounds(weekKey, now);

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

    const [bookings, requests] = await Promise.all([
      this.prisma.seatBooking.findMany({
        where: { userId: memberId, checkedInAt: { not: null } },
        include: {
          table: { select: { name: true, number: true } },
          chairs: {
            select: { chairLabel: true },
            orderBy: { chairLabel: "asc" },
          },
          breaks: {
            orderBy: { startedAt: "asc" },
          },
          checkInActor: { select: { fullName: true } },
          checkOutActor: { select: { fullName: true } },
        },
        orderBy: { checkedInAt: "desc" },
      }),
      this.prisma.tableRequest.findMany({
        where: { userId: memberId, status: "APPROVED", checkedInAt: { not: null } },
        include: {
          table: { select: { name: true, number: true } },
          breaks: {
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
        seatInAt: booking.seatInAt,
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
        seatInAt: null as Date | null,
        checkedOutAt: request.checkedOutAt,
        checkedInBy: request.checkInActor?.fullName ?? null,
        checkedOutBy: request.checkOutActor?.fullName ?? null,
        breaks: request.breaks,
      })),
    ].sort((a, b) => b.checkedInAt.getTime() - a.checkedInAt.getTime());

    const serializeVisit = (visit: (typeof visits)[number]) => {
      const fullPlaying = playingSeconds(
        visit.seatInAt,
        visit.checkedOutAt,
        visit.breaks,
        now
      );
      const fullBreak = breakSeconds(
        visit.seatInAt,
        visit.checkedOutAt,
        visit.breaks,
        now
      );
      return {
        id: visit.id,
        table: visit.table,
        seats: visit.seats,
        checkedInAt: visit.checkedInAt.toISOString(),
        seatInAt: visit.seatInAt?.toISOString() ?? null,
        checkedOutAt: visit.checkedOutAt?.toISOString() ?? null,
        checkedInBy: visit.checkedInBy,
        checkedOutBy: visit.checkedOutBy,
        status: attendanceStatus(
          visit.seatInAt,
          visit.checkedOutAt,
          visit.breaks
        ),
        playingSeconds: fullPlaying,
        breakSeconds: fullBreak,
        spansMultipleMonths: spansMultipleMonths(
          visit.checkedInAt,
          visit.checkedOutAt,
          now
        ),
        spansMultipleWeeks: spansMultipleWeeks(
          visit.checkedInAt,
          visit.checkedOutAt,
          now
        ),
        dayBreakdown: splitSessionByDay(
          visit.checkedInAt,
          visit.checkedOutAt,
          visit.breaks,
          now
        ),
        breaks: visit.breaks.map((pause) => ({
          id: pause.id,
          startedAt: pause.startedAt.toISOString(),
          endedAt: pause.endedAt?.toISOString() ?? null,
          startedBy: pause.startedByName,
          endedBy: pause.endedByName,
        })),
      };
    };

    const monthSessions = month.isFutureMonth
      ? []
      : visits
          .filter((visit) => {
            const end = visit.checkedOutAt?.getTime() ?? now.getTime();
            return (
              visit.checkedInAt.getTime() < month.end.getTime() &&
              end > month.start.getTime()
            );
          })
          .map((visit) => {
            const base = serializeVisit(visit);
            const monthPlayingSeconds = playingSeconds(
              visit.seatInAt,
              visit.checkedOutAt,
              visit.breaks,
              now,
              month
            );
            const monthBreakSeconds = breakSeconds(
              visit.seatInAt,
              visit.checkedOutAt,
              visit.breaks,
              now,
              month
            );
            return {
              ...base,
              monthPlayingSeconds,
              monthBreakSeconds,
              monthDayBreakdown: splitSessionByDay(
                visit.checkedInAt,
                visit.checkedOutAt,
                visit.breaks,
                now,
                month
              ),
            };
          });

    const weekSessions = week.isFutureWeek
      ? []
      : visits
          .filter((visit) => {
            const end = visit.checkedOutAt?.getTime() ?? now.getTime();
            return (
              visit.checkedInAt.getTime() < week.end.getTime() &&
              end > week.start.getTime()
            );
          })
          .map((visit) => {
            const base = serializeVisit(visit);
            const weekPlayingSeconds = playingSeconds(
              visit.seatInAt,
              visit.checkedOutAt,
              visit.breaks,
              now,
              week
            );
            const weekBreakSeconds = breakSeconds(
              visit.seatInAt,
              visit.checkedOutAt,
              visit.breaks,
              now,
              week
            );
            return {
              ...base,
              weekPlayingSeconds,
              weekBreakSeconds,
              weekDayBreakdown: splitSessionByDay(
                visit.checkedInAt,
                visit.checkedOutAt,
                visit.breaks,
                now,
                week
              ),
            };
          });

    const totalWeekPlayingSeconds = weekSessions.reduce(
      (sum, session) => sum + session.weekPlayingSeconds,
      0
    );
    const totalWeekBreakSeconds = weekSessions.reduce(
      (sum, session) => sum + session.weekBreakSeconds,
      0
    );

    const totalMonthPlayingSeconds = monthSessions.reduce(
      (sum, session) => sum + session.monthPlayingSeconds,
      0
    );
    const totalMonthBreakSeconds = monthSessions.reduce(
      (sum, session) => sum + session.monthBreakSeconds,
      0
    );
    const allVisits = visits.map(serializeVisit);
    const totalAllTimePlayingSeconds = allVisits.reduce(
      (sum, visit) => sum + visit.playingSeconds,
      0
    );
    const activeVisit = allVisits.find(
      (visit) => visit.status === "PLAYING" || visit.status === "ON_BREAK"
    );

    return {
      member: {
        ...user,
        playerId: user.employeeId || `PK-${user.id.slice(0, 8).toUpperCase()}`,
        createdAt: user.createdAt.toISOString(),
      },
      serverNow: now.toISOString(),
      allTimePlayingSeconds: totalAllTimePlayingSeconds,
      activeSession: activeVisit ?? null,
      weekSummary: {
        weekStartKey: week.weekStartKey,
        weekEndKey: week.weekEndKey,
        weekLabel: week.label,
        currentWeekStartKey: week.currentWeekStartKey,
        isCurrentWeek: week.isCurrentWeek,
        weekStartsAt: week.start.toISOString(),
        weekEndsAt: week.end.toISOString(),
        totalPlayingSeconds: totalWeekPlayingSeconds,
        totalBreakSeconds: totalWeekBreakSeconds,
        totalCheckIns: weekSessions.length,
        activeSessionId: activeVisit?.id ?? null,
        sessions: weekSessions,
      },
      monthSummary: {
        monthKey: month.monthKey,
        monthLabel: month.label,
        currentMonthKey: month.currentMonthKey,
        isCurrentMonth: month.isCurrentMonth,
        monthStartsAt: month.start.toISOString(),
        monthEndsAt: month.end.toISOString(),
        totalPlayingSeconds: totalMonthPlayingSeconds,
        totalBreakSeconds: totalMonthBreakSeconds,
        totalCheckIns: monthSessions.length,
        activeSessionId: activeVisit?.id ?? null,
        sessions: monthSessions,
      },
      visits: allVisits,
    };
  }

  @Get("players/:id/attendance")
  @Roles("RECEPTIONIST", "SUPER_ADMIN", "ADMIN")
  async getMemberAttendance(
    @Param("id") memberId: string,
    @Query("month") monthParam?: string,
    @Query("week") weekParam?: string
  ) {
    return this.loadMemberAttendance(memberId, monthParam, weekParam);
  }

  @Get("players/:id/attendance/weekly")
  @Roles("RECEPTIONIST", "SUPER_ADMIN", "ADMIN")
  async getMemberWeeklyAttendance(
    @Param("id") memberId: string,
    @Query("week") weekParam?: string
  ) {
    return this.loadMemberAttendance(memberId, undefined, weekParam);
  }

  @Get("players/:id/attendance/monthly")
  @Roles("RECEPTIONIST", "SUPER_ADMIN", "ADMIN")
  async getMemberMonthlyAttendance(
    @Param("id") memberId: string,
    @Query("month") monthParam?: string
  ) {
    return this.loadMemberAttendance(memberId, monthParam, undefined);
  }

  @Post("bookings/:id/break/start")
  @Roles("RECEPTIONIST")
  async startBreak(@Param("id") id: string, @Req() request: AuthRequest) {
    protectAttendanceMutation(request);
    const actor = request.user;
    const now = new Date();
    const result = await this.withLockedBooking(id, async (tx, booking) => {
      if (!booking.checkedInAt || booking.checkedOutAt) {
        throw new ConflictException(
          "Only a checked-in member can start a break."
        );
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
      const pause =
        booking.kind === "SEAT_BOOKING"
          ? await tx.attendanceBreak.create({
              data: { ...data, seatBookingId: id },
            })
          : await tx.attendanceBreak.create({
              data: { ...data, tableRequestId: id },
            });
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
        throw new ConflictException(
          "Only a checked-in member can resume play."
        );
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
      if (!updated.count) {
        throw new ConflictException("This break was already ended.");
      }
      return { memberId: booking.userId };
    });
    await this.changed();
    return {
      success: true,
      resumedAt: now.toISOString(),
      memberId: result.memberId,
    };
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
            select: {
              userId: true,
              checkedInAt: true,
              checkedOutAt: true,
              breaks: { select: { id: true, endedAt: true } },
            },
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
          select: {
            userId: true,
            checkedInAt: true,
            checkedOutAt: true,
            breaks: { select: { id: true, endedAt: true } },
          },
        });
        if (!booking) throw new NotFoundException("Booking was not found.");
        return action(tx, { kind: "TABLE_REQUEST", ...booking });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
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

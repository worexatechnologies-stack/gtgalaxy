import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
  UseGuards,
} from "@nestjs/common";
import { PrismaService } from "./prisma.service";
import { Roles, RolesGuard, SessionGuard } from "./security";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function playerCodeOf(user: { id: string; employeeId: string | null }): string {
  return user.employeeId || `PK-${user.id.slice(0, 6).toUpperCase()}`;
}

function bookingCodeOf(id: string): string {
  return `BK-${id.slice(0, 6).toUpperCase()}`;
}

function istStartOfToday(): Date {
  const now = new Date();
  const ist = new Date(now.getTime() + 330 * 60 * 1000);
  const startUtcMs =
    Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) -
    330 * 60 * 1000;
  return new Date(startUtcMs);
}

@Controller("api/bouncer")
@UseGuards(SessionGuard, RolesGuard)
@Roles("BOUNCER", "SUPER_ADMIN", "RECEPTIONIST")
export class BouncerController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Read-only entrance security list: face photo, identity, KYC status,
   * booked seat/table, and live entry/exit timestamps.
   * Zero financial, chip, bonus, or order details are exposed.
   */
  @Get("entries")
  async listEntries(@Query("search") searchParam?: string) {
    const q = (searchParam ?? "").trim().toLowerCase();
    const todayStart = istStartOfToday();

    const players = await this.prisma.user.findMany({
      where: { role: "PLAYER" },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        fullName: true,
        phone: true,
        email: true,
        employeeId: true,
        profilePhotoUrl: true,
        kycStatus: true,
        createdAt: true,
        seatBookings: {
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            id: true,
            zone: true,
            tableLabel: true,
            status: true,
            createdAt: true,
            checkedInAt: true,
            seatInAt: true,
            checkedOutAt: true,
            table: { select: { name: true, zone: true } },
            chairs: {
              orderBy: { chairLabel: "asc" },
              select: { chairLabel: true },
            },
          },
        },
        _count: { select: { seatBookings: true } },
      },
    });

    const rows = players.map((p) => {
      const activeBooking =
        p.seatBookings.find(
          (b) => !b.checkedOutAt && b.status !== "REJECTED"
        ) ?? null;
      const latestBooking = activeBooking ?? p.seatBookings[0] ?? null;

      let entryStatus: "WAITING_CHECK_IN" | "INSIDE" | "CHECKED_OUT" | "NO_BOOKING" =
        "NO_BOOKING";
      if (activeBooking) {
        entryStatus = activeBooking.checkedInAt ? "INSIDE" : "WAITING_CHECK_IN";
      } else if (latestBooking?.checkedOutAt) {
        entryStatus = "CHECKED_OUT";
      }

      const checkedOutToday = Boolean(
        !activeBooking &&
          latestBooking?.checkedOutAt &&
          latestBooking.checkedOutAt >= todayStart
      );

      return {
        userId: p.id,
        playerCode: playerCodeOf(p),
        fullName: p.fullName,
        phone: p.phone ?? "",
        email: p.email ?? "",
        profilePhotoUrl: p.profilePhotoUrl,
        kycStatus: p.kycStatus,
        entryStatus,
        checkedOutToday,
        totalVisits: p._count.seatBookings,
        registeredAt: p.createdAt.toISOString(),
        bookingId: latestBooking?.id ?? null,
        bookingCode: latestBooking ? bookingCodeOf(latestBooking.id) : null,
        zone: latestBooking?.table?.zone ?? latestBooking?.zone ?? null,
        tableName: latestBooking?.table?.name ?? latestBooking?.tableLabel ?? null,
        chairs: latestBooking?.chairs.map((c) => c.chairLabel) ?? [],
        bookedAt: latestBooking?.createdAt.toISOString() ?? null,
        checkedInAt: latestBooking?.checkedInAt?.toISOString() ?? null,
        seatInAt: latestBooking?.seatInAt?.toISOString() ?? null,
        checkedOutAt: latestBooking?.checkedOutAt?.toISOString() ?? null,
      };
    });

    // Prioritize guests arriving at the door, then inside, then checked out, then no booking
    const rank = (s: (typeof rows)[number]["entryStatus"]) => {
      if (s === "WAITING_CHECK_IN") return 0;
      if (s === "INSIDE") return 1;
      if (s === "CHECKED_OUT") return 2;
      return 3;
    };
    rows.sort((a, b) => {
      const d = rank(a.entryStatus) - rank(b.entryStatus);
      if (d !== 0) return d;
      const tA = new Date(a.checkedInAt ?? a.bookedAt ?? a.registeredAt).getTime();
      const tB = new Date(b.checkedInAt ?? b.bookedAt ?? b.registeredAt).getTime();
      return tB - tA;
    });

    const filtered = q
      ? rows.filter((r) =>
          [
            r.fullName,
            r.playerCode,
            r.userId,
            r.phone,
            r.email,
            r.tableName ?? "",
            r.bookingCode ?? "",
            ...r.chairs,
          ].some((v) => v.toLowerCase().includes(q))
        )
      : rows;

    return {
      serverNow: new Date().toISOString(),
      summary: {
        waitingEntry: rows.filter((r) => r.entryStatus === "WAITING_CHECK_IN").length,
        insideNow: rows.filter((r) => r.entryStatus === "INSIDE").length,
        checkedOutToday: rows.filter((r) => r.checkedOutToday).length,
        approvedMembers: rows.filter((r) => r.kycStatus === "APPROVED").length,
        totalMembers: rows.length,
      },
      entries: filtered,
    };
  }

  /** Read-only security profile & entry/exit history for one player. */
  @Get("players/:id")
  async getPlayerGateProfile(@Param("id") id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new BadRequestException("Invalid player ID.");
    }
    const player = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        role: true,
        fullName: true,
        phone: true,
        email: true,
        employeeId: true,
        profilePhotoUrl: true,
        kycStatus: true,
        createdAt: true,
        kycApplication: {
          select: {
            status: true,
            submittedAt: true,
            reviewedAt: true,
          },
        },
        seatBookings: {
          orderBy: { createdAt: "desc" },
          take: 30,
          select: {
            id: true,
            zone: true,
            tableLabel: true,
            status: true,
            createdAt: true,
            checkedInAt: true,
            seatInAt: true,
            checkedOutAt: true,
            table: { select: { name: true, zone: true } },
            chairs: {
              orderBy: { chairLabel: "asc" },
              select: { chairLabel: true },
            },
          },
        },
      },
    });
    if (!player || player.role !== "PLAYER") {
      throw new NotFoundException("Player profile not found.");
    }

    return {
      player: {
        userId: player.id,
        playerCode: playerCodeOf(player),
        fullName: player.fullName,
        phone: player.phone ?? "",
        email: player.email ?? "",
        profilePhotoUrl: player.profilePhotoUrl,
        kycStatus: player.kycStatus,
        kycSubmittedAt: player.kycApplication?.submittedAt?.toISOString() ?? null,
        kycReviewedAt: player.kycApplication?.reviewedAt?.toISOString() ?? null,
        registeredAt: player.createdAt.toISOString(),
        visits: player.seatBookings.map((b) => ({
          id: b.id,
          bookingCode: bookingCodeOf(b.id),
          zone: b.table?.zone ?? b.zone,
          tableName: b.table?.name ?? b.tableLabel,
          chairs: b.chairs.map((c) => c.chairLabel),
          status: b.checkedOutAt
            ? "CHECKED_OUT"
            : b.checkedInAt
              ? "INSIDE"
              : "WAITING_CHECK_IN",
          bookedAt: b.createdAt.toISOString(),
          checkedInAt: b.checkedInAt?.toISOString() ?? null,
          seatInAt: b.seatInAt?.toISOString() ?? null,
          checkedOutAt: b.checkedOutAt?.toISOString() ?? null,
        })),
      },
    };
  }
}

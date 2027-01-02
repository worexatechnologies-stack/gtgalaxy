import {
  BadRequestException,
  Body,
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
import { randomUUID } from "node:crypto";
import { PrismaService } from "./prisma.service";
import { RealtimeService } from "./realtime.service";
import { AuthRequest, Roles, RolesGuard, SessionGuard } from "./security";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function istDateKey(date: Date): string {
  const ist = new Date(date.getTime() + 330 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
}

function istDayOfWeek(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
  }).format(date);
}

function istDateLabel(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function istTimeWithSecondsLabel(date: Date): string {
  return `${new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(date)} IST`;
}

function dealerCodeOf(user: { id: string; employeeId: string | null }): string {
  return user.employeeId || `DLR-${user.id.slice(0, 4).toUpperCase()}`;
}

function serializeRound(
  row: {
    id: string;
    dealerId: string;
    dealerName: string;
    dealerCode: string;
    tableId: string | null;
    tableLabel: string | null;
    roundNumber: number;
    dateKey: string;
    dayOfWeek: string;
    note: string | null;
    playedAt: Date;
    isUndone: boolean;
    undoneAt: Date | null;
    undoneByName: string | null;
  },
  gapFromPrevSeconds: number | null
) {
  const dateLabel = istDateLabel(row.playedAt);
  const timeWithSecLabel = istTimeWithSecondsLabel(row.playedAt);
  return {
    id: row.id,
    dealerId: row.dealerId,
    dealerName: row.dealerName,
    dealerCode: row.dealerCode,
    tableId: row.tableId,
    tableLabel: row.tableLabel,
    roundNumber: row.roundNumber,
    dateKey: row.dateKey,
    dayOfWeek: row.dayOfWeek,
    dateLabel,
    timeWithSecLabel,
    fullTimestampLabel: `${row.dayOfWeek}, ${dateLabel} · ${timeWithSecLabel}`,
    note: row.note,
    playedAt: row.playedAt.toISOString(),
    gapFromPrevSeconds,
    isUndone: row.isUndone,
    undoneAt: row.undoneAt?.toISOString() ?? null,
    undoneByName: row.undoneByName,
  };
}

@Controller("api/dealer-rounds")
@UseGuards(SessionGuard, RolesGuard)
export class DealerRoundsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService
  ) {}

  @Get()
  @Roles("DEALER", "GAME_RUNNER", "SUPER_ADMIN", "MANAGER")
  async listRounds(
    @Req() request: AuthRequest,
    @Query("date") dateParam?: string,
    @Query("dealerId") dealerIdParam?: string
  ) {
    const isDealer = request.user.role === "DEALER";
    const todayKey = istDateKey(new Date());
    const rawDate = (dateParam ?? "").trim();
    const isAllDates = rawDate.toLowerCase() === "all";
    const dateKey = isAllDates
      ? "all"
      : DATE_KEY_REGEX.test(rawDate)
        ? rawDate
        : todayKey;

    const filterDealerId = isDealer
      ? request.user.id
      : dealerIdParam && UUID_REGEX.test(dealerIdParam.trim())
        ? dealerIdParam.trim()
        : undefined;

    const [allDealers, tables, rows] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          role: "DEALER",
          ...(isDealer ? { id: request.user.id } : {}),
        },
        orderBy: { fullName: "asc" },
        select: {
          id: true,
          fullName: true,
          email: true,
          employeeId: true,
          profilePhotoUrl: true,
        },
      }),
      this.prisma.clubTable.findMany({
        where: { active: true },
        orderBy: [{ zone: "asc" }, { name: "asc" }],
        select: { id: true, name: true, zone: true },
      }),
      this.prisma.dealerGameRound.findMany({
        where: {
          ...(dateKey !== "all" ? { dateKey } : {}),
          ...(filterDealerId ? { dealerId: filterDealerId } : {}),
        },
        orderBy: [{ playedAt: "desc" }, { roundNumber: "desc" }],
        take: 500,
      }),
    ]);

    // Compute exact gap (seconds) between consecutive active rounds per dealer per day
    const gapMap = new Map<string, number | null>();
    const activeByDealerDay = new Map<string, typeof rows>();
    for (const r of rows) {
      if (r.isUndone) continue;
      const key = `${r.dealerId}::${r.dateKey}`;
      const list = activeByDealerDay.get(key) ?? [];
      list.push(r);
      activeByDealerDay.set(key, list);
    }
    for (const list of activeByDealerDay.values()) {
      const asc = [...list].sort(
        (a, b) => a.playedAt.getTime() - b.playedAt.getTime()
      );
      for (let i = 0; i < asc.length; i += 1) {
        if (i === 0) {
          gapMap.set(asc[i].id, null);
        } else {
          gapMap.set(
            asc[i].id,
            Math.max(
              0,
              Math.round(
                (asc[i].playedAt.getTime() - asc[i - 1].playedAt.getTime()) /
                  1000
              )
            )
          );
        }
      }
    }

    const serializedRounds = rows.map((row) =>
      serializeRound(row, gapMap.get(row.id) ?? null)
    );

    const dealerSummaries = allDealers.map((dealer) => {
      const dRounds = serializedRounds.filter((r) => r.dealerId === dealer.id);
      const activeRounds = dRounds.filter((r) => !r.isUndone);
      const latest = activeRounds[0] ?? null;
      return {
        dealerId: dealer.id,
        dealerName: dealer.fullName,
        dealerCode: dealerCodeOf(dealer),
        email: dealer.email ?? "",
        profilePhotoUrl: dealer.profilePhotoUrl,
        roundsCount: activeRounds.length,
        undoneCount: dRounds.length - activeRounds.length,
        lastRoundAt: latest?.playedAt ?? null,
        lastDayOfWeek: latest?.dayOfWeek ?? null,
        lastDateLabel: latest?.dateLabel ?? null,
        lastTimeWithSecLabel: latest?.timeWithSecLabel ?? null,
        lastFullTimestampLabel: latest?.fullTimestampLabel ?? null,
        lastTableLabel: latest?.tableLabel ?? null,
        rounds: activeRounds.slice(0, 12),
      };
    });

    const totalActiveRounds = serializedRounds.filter((r) => !r.isUndone).length;
    const latestActive = serializedRounds.find((r) => !r.isUndone) ?? null;

    return {
      dateKey,
      todayKey,
      serverNow: new Date().toISOString(),
      tables,
      summary: {
        totalDealers: allDealers.length,
        activeDealers: dealerSummaries.filter((d) => d.roundsCount > 0).length,
        totalRounds: totalActiveRounds,
        latestTimestampLabel: latestActive?.fullTimestampLabel ?? null,
        latestDealerName: latestActive?.dealerName ?? null,
      },
      dealers: dealerSummaries,
      rounds: serializedRounds,
    };
  }

  @Post("buzz")
  @Roles("DEALER", "SUPER_ADMIN")
  async recordRound(
    @Req() request: AuthRequest,
    @Body() body: { tableId?: string; note?: string }
  ) {
    const dealerId = request.user.id;
    const tableId =
      typeof body?.tableId === "string" && body.tableId.trim()
        ? body.tableId.trim()
        : null;
    const note =
      typeof body?.note === "string" && body.note.trim()
        ? body.note.trim().slice(0, 200)
        : null;
    const now = new Date();
    const dateKey = istDateKey(now);
    const dayOfWeek = istDayOfWeek(now);

    const saved = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${dealerId}::uuid FOR UPDATE`;

      const dealer = await tx.user.findUnique({
        where: { id: dealerId },
        select: { id: true, fullName: true, employeeId: true, role: true },
      });
      if (!dealer || (dealer.role !== "DEALER" && dealer.role !== "SUPER_ADMIN")) {
        throw new BadRequestException("Only dealer or super admin accounts can buzz rounds.");
      }

      const lastRound = await tx.dealerGameRound.findFirst({
        where: { dealerId, isUndone: false },
        orderBy: { playedAt: "desc" },
        select: { playedAt: true },
      });
      if (lastRound && now.getTime() - lastRound.playedAt.getTime() < 2000) {
        throw new ConflictException(
          "Wait 2 seconds before buzzing the next round."
        );
      }

      let tableLabel: string | null = null;
      if (tableId) {
        const tbl = await tx.clubTable.findUnique({
          where: { id: tableId },
          select: { id: true, name: true },
        });
        if (!tbl) {
          throw new NotFoundException("Selected table was not found.");
        }
        tableLabel = tbl.name;
      }

      const todayActiveCount = await tx.dealerGameRound.count({
        where: { dealerId, dateKey, isUndone: false },
      });

      const created = await tx.dealerGameRound.create({
        data: {
          id: randomUUID(),
          dealerId: dealer.id,
          dealerName: dealer.fullName,
          dealerCode: dealerCodeOf(dealer),
          tableId,
          tableLabel,
          roundNumber: todayActiveCount + 1,
          dateKey,
          dayOfWeek,
          note,
          playedAt: now,
        },
      });

      const gapSeconds = lastRound
        ? Math.max(
            0,
            Math.round((now.getTime() - lastRound.playedAt.getTime()) / 1000)
          )
        : null;

      return { created, gapSeconds };
    });

    // Zero notifications sent to SUPER_ADMIN — live WebSocket refresh only
    this.realtime.publish("dealer-rounds.updated");

    return {
      success: true,
      round: serializeRound(saved.created, saved.gapSeconds),
    };
  }

  @Post(":id/undo")
  @Roles("DEALER", "SUPER_ADMIN")
  async undoRound(@Param("id") id: string, @Req() request: AuthRequest) {
    if (!UUID_REGEX.test(id)) {
      throw new BadRequestException("Invalid round ID.");
    }
    const existing = await this.prisma.dealerGameRound.findUnique({
      where: { id },
    });
    if (!existing || (existing.dealerId !== request.user.id && request.user.role !== "SUPER_ADMIN")) {
      throw new NotFoundException("Round entry not found.");
    }
    if (existing.isUndone) {
      return { success: true, alreadyUndone: true };
    }
    await this.prisma.dealerGameRound.update({
      where: { id },
      data: {
        isUndone: true,
        undoneAt: new Date(),
        undoneByName: request.user.fullName || "Dealer",
      },
    });
    this.realtime.publish("dealer-rounds.updated");
    return { success: true };
  }
}

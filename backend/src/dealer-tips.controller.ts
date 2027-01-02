import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { NotificationsService } from "./notifications.service";
import { PrismaService } from "./prisma.service";
import { RealtimeService } from "./realtime.service";
import { AuthRequest, Roles, RolesGuard, SessionGuard } from "./security";
import { nextDealerTipCode } from "./short-code";

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function istDateKey(date: Date): string {
  const ist = new Date(date.getTime() + 330 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
}

function istTimeLabel(date: Date): string {
  return `${new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(date)} IST`;
}

function istDateLabel(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function empCodeOf(user: { employeeId: string | null; role: string }): string {
  if (user.employeeId && user.employeeId.trim()) return user.employeeId.trim();
  return user.role === "DEALER" ? "DLR" : user.role === "PLAYER" ? "GT" : "EMP";
}

function serializeTip(row: {
  tipCode: string;
  dealerCode: string;
  dealerName: string;
  playerCode: string;
  playerName: string;
  tableId: string | null;
  tableLabel: string;
  seatLabel: string | null;
  amountChips: number;
  note: string | null;
  dateKey: string;
  createdAt: Date;
}) {
  const dateLabel = istDateLabel(row.createdAt);
  const timeLabel = istTimeLabel(row.createdAt);
  return {
    tipCode: row.tipCode,
    dealerCode: row.dealerCode,
    dealerName: row.dealerName,
    playerCode: row.playerCode,
    playerName: row.playerName,
    tableId: row.tableId,
    tableLabel: row.tableLabel,
    seatLabel: row.seatLabel,
    amountChips: row.amountChips,
    note: row.note,
    dateKey: row.dateKey,
    dateLabel,
    timeLabel,
    fullTimestampLabel: `${dateLabel} · ${timeLabel}`,
    createdAt: row.createdAt.toISOString(),
  };
}

@Controller("api/dealer-tips")
@UseGuards(SessionGuard, RolesGuard)
export class DealerTipsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService
  ) {}

  @Get()
  @Roles("DEALER", "GAME_RUNNER", "SUPER_ADMIN", "MANAGER")
  async listTips(
    @Req() request: AuthRequest,
    @Query("date") dateParam?: string,
    @Query("tableId") tableIdParam?: string,
    @Query("dealerCode") dealerCodeParam?: string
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

    const filterTableId = tableIdParam?.trim() || undefined;
    const filterDealerCode = !isDealer && dealerCodeParam?.trim()
      ? dealerCodeParam.trim()
      : undefined;

    const [tables, activeBookings, tips, todayAgg, dealers] = await Promise.all([
      this.prisma.clubTable.findMany({
        where: { active: true },
        orderBy: [{ zone: "asc" }, { number: "asc" }],
        select: { id: true, name: true, number: true, zone: true },
      }),
      this.prisma.seatBooking.findMany({
        where: {
          checkedInAt: { not: null },
          checkedOutAt: null,
          ...(filterTableId ? { tableId: filterTableId } : {}),
        },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              employeeId: true,
              role: true,
            },
          },
          table: { select: { id: true, name: true, zone: true } },
          chairs: { orderBy: { chairLabel: "asc" }, select: { chairLabel: true } },
        },
        orderBy: [{ tableLabel: "asc" }, { checkedInAt: "asc" }],
      }),
      this.prisma.dealerTip.findMany({
        where: {
          ...(isDealer ? { dealerId: request.user.id } : {}),
          ...(dateKey !== "all" ? { dateKey } : {}),
          ...(filterTableId ? { tableId: filterTableId } : {}),
          ...(filterDealerCode ? { dealerCode: filterDealerCode } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 500,
      }),
      this.prisma.dealerTip.aggregate({
        where: {
          dateKey: todayKey,
          ...(isDealer ? { dealerId: request.user.id } : {}),
        },
        _sum: { amountChips: true },
        _count: { _all: true },
      }),
      this.prisma.user.findMany({
        where: {
          role: "DEALER",
          ...(isDealer ? { id: request.user.id } : {}),
        },
        select: { id: true, fullName: true, employeeId: true, role: true },
        orderBy: { fullName: "asc" },
      }),
    ]);

    const serializedTips = tips.map(serializeTip);
    const dealerTotalsMap = new Map<
      string,
      { dealerCode: string; dealerName: string; tipsCount: number; totalTipChips: number; tables: Set<string> }
    >();
    for (const d of dealers) {
      const code = empCodeOf(d);
      dealerTotalsMap.set(code, {
        dealerCode: code,
        dealerName: d.fullName,
        tipsCount: 0,
        totalTipChips: 0,
        tables: new Set<string>(),
      });
    }
    const uniquePlayers = new Set<string>();
    let totalTipChips = 0;
    for (const t of serializedTips) {
      totalTipChips += t.amountChips;
      uniquePlayers.add(t.playerCode);
      const entry = dealerTotalsMap.get(t.dealerCode) ?? {
        dealerCode: t.dealerCode,
        dealerName: t.dealerName,
        tipsCount: 0,
        totalTipChips: 0,
        tables: new Set<string>(),
      };
      entry.tipsCount += 1;
      entry.totalTipChips += t.amountChips;
      if (t.tableLabel) entry.tables.add(t.tableLabel);
      dealerTotalsMap.set(t.dealerCode, entry);
    }

    return {
      dateKey,
      todayKey,
      tables,
      activePlayers: activeBookings.map((b) => ({
        playerCode: empCodeOf(b.user),
        playerName: b.user.fullName,
        tableId: b.table.id,
        tableLabel: b.table.name || b.tableLabel,
        zone: b.table.zone,
        seatLabels: b.chairs.map((c) => c.chairLabel),
      })),
      summary: {
        totalTipsCount: serializedTips.length,
        totalTipChips,
        todayTipsCount: todayAgg._count._all,
        todayTipChips: todayAgg._sum.amountChips ?? 0,
        uniqueDealers: Array.from(dealerTotalsMap.values()).filter((d) => d.tipsCount > 0).length,
        uniquePlayers: uniquePlayers.size,
      },
      dealerTotals: Array.from(dealerTotalsMap.values()).map((d) => ({
        dealerCode: d.dealerCode,
        dealerName: d.dealerName,
        tipsCount: d.tipsCount,
        totalTipChips: d.totalTipChips,
        tables: Array.from(d.tables),
      })),
      tips: serializedTips,
    };
  }

  @Post()
  @Roles("DEALER", "SUPER_ADMIN")
  async createTip(
    @Req() request: AuthRequest,
    @Body()
    body: {
      playerCode?: string;
      seatBookingId?: string;
      tableId?: string;
      seatLabel?: string;
      amountChips?: number | string;
      note?: string;
    }
  ) {
    const amountChips = Number(body?.amountChips);
    if (!Number.isInteger(amountChips) || amountChips < 1 || amountChips > 1_000_000) {
      throw new BadRequestException("Enter a whole tip amount between 1 and 1,000,000 chips.");
    }

    const rawPlayerCode = (body?.playerCode ?? "").trim().toUpperCase();
    const rawSeatBookingId = (body?.seatBookingId ?? "").trim();
    const rawTableId = (body?.tableId ?? "").trim();
    const rawSeatLabel = (body?.seatLabel ?? "").trim().slice(0, 40) || null;
    const note =
      typeof body?.note === "string" ? body.note.trim().slice(0, 240) || null : null;

    if (!rawPlayerCode && !UUID_REGEX.test(rawSeatBookingId)) {
      throw new BadRequestException("Select a player (by Emp ID, e.g. GT-001) who gave the tip.");
    }

    const now = new Date();
    const dateKey = istDateKey(now);

    const created = await this.prisma.$transaction(async (tx) => {
      const dealer = await tx.user.findUnique({
        where: { id: request.user.id },
        select: { id: true, fullName: true, employeeId: true, role: true },
      });
      if (!dealer) throw new NotFoundException("Dealer account not found.");

      let player: { id: string; fullName: string; employeeId: string | null; role: string } | null =
        null;
      let resolvedBookingId: string | null = null;
      let resolvedTableId: string | null = rawTableId || null;
      let resolvedTableLabel = "";
      let resolvedSeatLabel = rawSeatLabel;

      if (rawSeatBookingId && UUID_REGEX.test(rawSeatBookingId)) {
        const booking = await tx.seatBooking.findUnique({
          where: { id: rawSeatBookingId },
          include: {
            user: { select: { id: true, fullName: true, employeeId: true, role: true } },
            table: { select: { id: true, name: true } },
            chairs: { orderBy: { chairLabel: "asc" }, select: { chairLabel: true } },
          },
        });
        if (booking) {
          player = booking.user;
          resolvedBookingId = booking.id;
          resolvedTableId = booking.table.id;
          resolvedTableLabel = booking.table.name || booking.tableLabel;
          if (!resolvedSeatLabel && booking.chairs.length) {
            resolvedSeatLabel = booking.chairs.map((c) => c.chairLabel).join(", ");
          }
        }
      }

      if (!player && rawPlayerCode) {
        player = await tx.user.findFirst({
          where: { role: "PLAYER", employeeId: { equals: rawPlayerCode, mode: "insensitive" } },
          select: { id: true, fullName: true, employeeId: true, role: true },
        });
        if (player) {
          const activeBooking = await tx.seatBooking.findFirst({
            where: { userId: player.id, checkedInAt: { not: null }, checkedOutAt: null },
            include: {
              table: { select: { id: true, name: true } },
              chairs: { orderBy: { chairLabel: "asc" }, select: { chairLabel: true } },
            },
            orderBy: { checkedInAt: "desc" },
          });
          if (activeBooking) {
            resolvedBookingId = activeBooking.id;
            if (!resolvedTableId) resolvedTableId = activeBooking.table.id;
            if (!resolvedTableLabel) {
              resolvedTableLabel = activeBooking.table.name || activeBooking.tableLabel;
            }
            if (!resolvedSeatLabel && activeBooking.chairs.length) {
              resolvedSeatLabel = activeBooking.chairs.map((c) => c.chairLabel).join(", ");
            }
          }
        }
      }

      if (!player) {
        throw new NotFoundException(
          `Player ${rawPlayerCode || ""} not found. Select a seated player or enter a valid Emp ID (e.g. GT-001).`
        );
      }

      if (resolvedTableId && !resolvedTableLabel) {
        const table = await tx.clubTable.findUnique({
          where: { id: resolvedTableId },
          select: { id: true, name: true },
        });
        if (!table) throw new NotFoundException("Selected table was not found.");
        resolvedTableLabel = table.name;
      }
      if (!resolvedTableLabel) {
        resolvedTableLabel = "Floor Table";
      }

      const tipCode = await nextDealerTipCode(tx);
      const dealerCode = empCodeOf(dealer);
      const playerCode = empCodeOf(player);

      return tx.dealerTip.create({
        data: {
          id: randomUUID(),
          tipCode,
          dealerId: dealer.id,
          dealerCode,
          dealerName: dealer.fullName,
          playerId: player.id,
          playerCode,
          playerName: player.fullName,
          seatBookingId: resolvedBookingId,
          tableId: resolvedTableId,
          tableLabel: resolvedTableLabel,
          seatLabel: resolvedSeatLabel,
          amountChips,
          note,
          dateKey,
          createdAt: now,
        },
      });
    });

    const tipMessage = `${created.dealerName} (${created.dealerCode}) received ${created.amountChips.toLocaleString("en-IN")} chips tip from ${created.playerName} (${created.playerCode}) at ${created.tableLabel}${created.seatLabel ? ` · Seat ${created.seatLabel}` : ""} · ${created.tipCode}`;

    // Explicitly requested: notify BOTH SUPER_ADMIN and GAME_RUNNER
    await this.notifications.createMany([
      {
        recipientRole: "SUPER_ADMIN",
        category: "TOKENS",
        type: "DEALER_TIP_RECORDED",
        title: `Dealer Tip · ${created.dealerCode} (+${created.amountChips.toLocaleString("en-IN")} chips)`,
        message: tipMessage,
        href: "/dealer-rounds",
      },
      {
        recipientRole: "GAME_RUNNER",
        category: "TOKENS",
        type: "DEALER_TIP_RECORDED",
        title: `Dealer Tip · ${created.dealerCode} (+${created.amountChips.toLocaleString("en-IN")} chips)`,
        message: tipMessage,
        href: "/dealer-rounds",
      },
    ]);

    this.realtime.publish("dealer-tips.updated");
    this.realtime.publish("dealer-rounds.updated");
    this.realtime.publish("notifications.updated");

    return {
      success: true,
      tip: serializeTip(created),
    };
  }

  @Delete(":tipCode")
  @Roles("SUPER_ADMIN")
  async deleteTip(@Param("tipCode") tipCode: string) {
    const clean = (tipCode ?? "").trim().toUpperCase();
    const existing = await this.prisma.dealerTip.findUnique({
      where: { tipCode: clean },
      select: { id: true, tipCode: true },
    });
    if (!existing) throw new NotFoundException(`Tip ${clean} not found.`);
    await this.prisma.dealerTip.delete({ where: { id: existing.id } });
    this.realtime.publish("dealer-tips.updated");
    this.realtime.publish("dealer-rounds.updated");
    return { success: true, tipCode: existing.tipCode };
  }
}

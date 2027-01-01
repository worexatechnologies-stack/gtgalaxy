import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { PlayerBonusType, Prisma } from "@prisma/client";
import { OFFICIAL_CHIP_DENOMINATIONS } from "./chip-vault.controller";
import { playingSeconds } from "./attendance";
import { PrismaService } from "./prisma.service";
import { RealtimeService } from "./realtime.service";
import { AuthRequest, Roles, RolesGuard, SessionGuard } from "./security";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DENOM_MAP = new Map<number, (typeof OFFICIAL_CHIP_DENOMINATIONS)[number]>(
  OFFICIAL_CHIP_DENOMINATIONS.map((c) => [c.denomination, c])
);

function assertUuid(value: string, label: string) {
  if (!UUID_REGEX.test(value)) {
    throw new BadRequestException(`Invalid ${label}.`);
  }
}

function serializeItems(raw: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(raw)) return [];
  const out: Array<{
    denomination: number;
    colorName: string;
    label: string;
    isBigCoin: boolean;
    quantity: number;
    subtotalInr: number;
  }> = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const denom = Number(obj.denomination);
    const qty = Number(obj.quantity);
    if (!Number.isFinite(denom) || !Number.isFinite(qty) || qty <= 0) continue;
    const spec = DENOM_MAP.get(denom);
    out.push({
      denomination: denom,
      colorName:
        typeof obj.colorName === "string"
          ? obj.colorName
          : spec?.colorName ?? String(denom),
      label: (
        typeof obj.label === "string" ? obj.label : spec?.label ?? `${denom}`
      ).replace(/\u20B9/g, "").trim(),
      isBigCoin: Boolean(obj.isBigCoin ?? spec?.isBigCoin ?? false),
      quantity: Math.floor(qty),
      subtotalInr: Math.floor(denom * qty),
    });
  }
  return out.sort((a, b) => a.denomination - b.denomination);
}

function compactItems(
  items: Array<{ denomination: number; quantity: number }>
): string {
  return items.map((i) => `${i.denomination}×${i.quantity}`).join(" · ");
}

function istDayRange(dateStr?: string): {
  dateKey: string;
  start: Date;
  end: Date;
} | null {
  const raw = (dateStr ?? "").trim();
  if (!raw) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) {
    throw new BadRequestException("Date must be formatted as YYYY-MM-DD.");
  }
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const startMs = Date.UTC(y, mo - 1, d) - 330 * 60 * 1000;
  return {
    dateKey: raw,
    start: new Date(startMs),
    end: new Date(startMs + 24 * 60 * 60 * 1000),
  };
}

function todayIstKey(): string {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function playerCode(user: { id: string; employeeId: string | null }): string {
  return user.employeeId || `PK-${user.id.slice(0, 6).toUpperCase()}`;
}

@Controller("api/cashier")
@UseGuards(SessionGuard, RolesGuard)
export class CashierRecordsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService
  ) {}

  /** Round-by-round buy-in ledger across all players (Cashier "Amount" tab). */
  @Get("rounds")
  @Roles("CASHIER", "GAME_RUNNER", "SUPER_ADMIN", "MANAGER", "ADMIN")
  async listRounds(
    @Query("date") dateParam?: string,
    @Query("search") searchParam?: string
  ) {
    const range = istDayRange(dateParam);
    const where: Prisma.ChipRequestWhereInput = range
      ? { createdAt: { gte: range.start, lt: range.end } }
      : {};

    const rows = await this.prisma.chipRequest.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            employeeId: true,
            phone: true,
            email: true,
            kycStatus: true,
            profilePhotoUrl: true,
            balanceAccount: { select: { balanceInr: true } },
          },
        },
        seatBooking: {
          select: {
            id: true,
            checkedInAt: true,
            seatInAt: true,
            checkedOutAt: true,
          },
        },
        chipIssue: {
          select: {
            issueCode: true,
            issuedByName: true,
            handedToGrByName: true,
            createdAt: true,
            grCollectedByName: true,
            grHandedAt: true,
          },
        },
      },
      orderBy: [{ createdAt: "desc" }],
      take: 500,
    });

    const q = (searchParam ?? "").trim().toLowerCase();
    const mapped = rows
      .map((r) => {
        const items = serializeItems(r.items);
        return {
          id: r.id,
          requestCode: r.requestCode,
          roundNumber: r.roundNumber,
          isExtraRequest: r.isExtraRequest,
          seatBookingId: r.seatBookingId,
          bookingCode: r.seatBookingId.slice(0, 8).toUpperCase(),
          playerId: r.user.id,
          playerCode: playerCode(r.user),
          playerName: r.user.fullName,
          playerPhone: r.user.phone ?? "",
          playerEmail: r.user.email ?? "",
          playerKycStatus: r.user.kycStatus,
          profilePhotoUrl: r.user.profilePhotoUrl,
          playerBalanceInr: r.user.balanceAccount?.balanceInr ?? 0,
          tableLabel: r.tableLabel,
          seatLabels: r.seatLabels,
          requestedAmountInr: r.requestedAmountInr,
          totalChipValueInr: r.totalChipValueInr,
          totalChipCount: r.totalChipCount,
          items,
          compactBreakdown: compactItems(items),
          paymentMethod: r.paymentMethod,
          paymentReference: r.paymentReference,
          status: r.status,
          isWithdrawal: r.isWithdrawal,
          withdrawalRemark: r.withdrawalRemark,
          requestedByName: r.requestedByName,
          requestedAt: r.createdAt.toISOString(),
          verifiedByName: r.verifiedByName,
          cashierAcceptedAt:
            (r.cashierAcceptedAt ?? r.verifiedAt)?.toISOString() ?? null,
          issueCode: r.chipIssue?.issueCode ?? null,
          issuedByName: r.chipIssue?.issuedByName ?? null,
          issuedToGrAt: r.chipIssue?.createdAt.toISOString() ?? null,
          grCollectedByName: r.chipIssue?.grCollectedByName ?? null,
          grHandedAt: r.chipIssue?.grHandedAt?.toISOString() ?? null,
          checkedInAt: r.seatBooking.checkedInAt?.toISOString() ?? null,
          seatInAt: r.seatBooking.seatInAt?.toISOString() ?? null,
          checkedOutAt: r.seatBooking.checkedOutAt?.toISOString() ?? null,
          cancelledAt: r.cancelledAt?.toISOString() ?? null,
          cancelReason: r.cancelReason,
        };
      })
      .filter((r) => {
        if (!q) return true;
        return (
          r.requestCode.toLowerCase().includes(q) ||
          r.playerName.toLowerCase().includes(q) ||
          r.playerCode.toLowerCase().includes(q) ||
          r.playerPhone.includes(q) ||
          r.tableLabel.toLowerCase().includes(q) ||
          r.seatLabels.some((s) => s.toLowerCase().includes(q)) ||
          (r.paymentReference ?? "").toLowerCase().includes(q)
        );
      });

    // Player totals summary
    const byPlayer = new Map<
      string,
      {
        playerId: string;
        playerCode: string;
        playerName: string;
        profilePhotoUrl: string | null;
        roundsCount: number;
        verifiedInr: number;
        issuedInr: number;
        cancelledCount: number;
      }
    >();
    for (const r of mapped) {
      const cur = byPlayer.get(r.playerId) ?? {
        playerId: r.playerId,
        playerCode: r.playerCode,
        playerName: r.playerName,
        profilePhotoUrl: r.profilePhotoUrl,
        roundsCount: 0,
        verifiedInr: 0,
        issuedInr: 0,
        cancelledCount: 0,
      };
      cur.roundsCount += 1;
      if (r.status === "PAYMENT_VERIFIED") cur.verifiedInr += r.totalChipValueInr;
      if (r.issueCode) cur.issuedInr += r.totalChipValueInr;
      if (r.status === "CANCELLED") cur.cancelledCount += 1;
      byPlayer.set(r.playerId, cur);
    }

    const totalBuyInInr = mapped
      .filter((r) => r.status === "PAYMENT_VERIFIED")
      .reduce((s, r) => s + r.totalChipValueInr, 0);
    const totalIssuedInr = mapped
      .filter((r) => Boolean(r.issueCode))
      .reduce((s, r) => s + r.totalChipValueInr, 0);
    const totalPendingInr = mapped
      .filter((r) => r.status === "PENDING")
      .reduce((s, r) => s + r.totalChipValueInr, 0);

    return {
      date: range?.dateKey ?? null,
      summary: {
        totalRounds: mapped.length,
        uniquePlayers: byPlayer.size,
        totalPendingInr,
        totalBuyInInr,
        totalIssuedInr,
        cancelledCount: mapped.filter((r) => r.status === "CANCELLED").length,
      },
      playerTotals: Array.from(byPlayer.values()).sort(
        (a, b) => b.verifiedInr - a.verifiedInr
      ),
      rounds: mapped,
    };
  }

  /** Daily master reconciliation sheet (Cashier "Reference Sheet" tab). */
  @Get("reference-sheet")
  @Roles("CASHIER", "SUPER_ADMIN", "MANAGER", "ADMIN")
  async getReferenceSheet(@Query("date") dateParam?: string) {
    const key = dateParam?.trim() || todayIstKey();
    const range = istDayRange(key)!;
    const now = new Date();

    const [bookings] = await Promise.all([
      this.prisma.seatBooking.findMany({
        where: {
          OR: [
            { createdAt: { gte: range.start, lt: range.end } },
            { checkedInAt: { gte: range.start, lt: range.end } },
            { chipRequests: { some: { createdAt: { gte: range.start, lt: range.end } } } },
            {
              chipRequests: {
                some: {
                  status: "CANCELLED",
                  OR: [
                    { cancelledAt: { gte: range.start, lt: range.end } },
                    { cancelledAt: null, updatedAt: { gte: range.start, lt: range.end } },
                  ],
                },
              },
            },
            { chipReturns: { some: { createdAt: { gte: range.start, lt: range.end } } } },
            { bonuses: { some: { createdAt: { gte: range.start, lt: range.end } } } },
          ],
        },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              employeeId: true,
              phone: true,
              email: true,
              profilePhotoUrl: true,
              balanceAccount: { select: { balanceInr: true } },
            },
          },
          chairs: { orderBy: { chairLabel: "asc" } },
          breaks: { select: { startedAt: true, endedAt: true } },
          chipRequests: {
            where: {
              OR: [
                { createdAt: { gte: range.start, lt: range.end } },
                {
                  status: "CANCELLED",
                  OR: [
                    { cancelledAt: { gte: range.start, lt: range.end } },
                    { cancelledAt: null, updatedAt: { gte: range.start, lt: range.end } },
                  ],
                },
              ],
            },
            orderBy: { createdAt: "asc" },
            include: { chipIssue: { select: { issueCode: true, grHandedAt: true, createdAt: true } } },
          },
          chipReturns: {
            where: { createdAt: { gte: range.start, lt: range.end } },
            orderBy: { createdAt: "asc" },
          },
          bonuses: {
            where: { createdAt: { gte: range.start, lt: range.end } },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const inDay = (d: Date | null | undefined) =>
      Boolean(d && d >= range.start && d < range.end);

    const rows = bookings.map((b) => {
      const dayRequests = b.chipRequests.filter((r) => inDay(r.createdAt));
      const verifiedBuyInInr = dayRequests
        .filter((r) => r.status === "PAYMENT_VERIFIED")
        .reduce((s, r) => s + r.totalChipValueInr, 0);
      const issuedInr = dayRequests
        .filter((r) => Boolean(r.chipIssue))
        .reduce((s, r) => s + r.totalChipValueInr, 0);
      const cashBuyInInr = dayRequests
        .filter((r) => r.status === "PAYMENT_VERIFIED" && r.paymentMethod === "CASH")
        .reduce((s, r) => s + r.totalChipValueInr, 0);
      const upiBuyInInr = dayRequests
        .filter((r) => r.status === "PAYMENT_VERIFIED" && r.paymentMethod === "UPI")
        .reduce((s, r) => s + r.totalChipValueInr, 0);
      const balanceBuyInInr = dayRequests
        .filter((r) => r.status === "PAYMENT_VERIFIED" && r.paymentMethod === "BALANCE")
        .reduce((s, r) => s + r.totalChipValueInr, 0);
      const leftoverClosed = b.chipReturns.filter((r) => r.status === "CLOSED");
      const leftoverInr = leftoverClosed.reduce(
        (s, r) => s + (r.countedTotalInr ?? 0),
        0
      );
      const keptBalanceInr = leftoverClosed
        .filter((r) => r.settlementChoice === "KEEP_BALANCE" || !r.settlementChoice)
        .reduce((s, r) => s + (r.countedTotalInr ?? 0), 0);
      const cashPayoutInr = leftoverClosed
        .filter((r) => r.settlementChoice === "CASH_PAYOUT" && r.payoutCompletedAt)
        .reduce((s, r) => s + (r.eligibleAmountInr ?? 0), 0);
      const bonusInr = b.bonuses.reduce((s, bn) => s + bn.amountInr, 0);
      const cancelledRemarks = b.chipRequests
        .filter(
          (r) =>
            r.status === "CANCELLED" &&
            inDay(r.cancelledAt ?? r.updatedAt)
        )
        .map((r) => `${r.requestCode}: ${r.withdrawalRemark ?? r.cancelReason ?? "Cancelled"}`);

      return {
        seatBookingId: b.id,
        playerId: b.user.id,
        playerCode: playerCode(b.user),
        playerName: b.user.fullName,
        playerPhone: b.user.phone ?? "",
        profilePhotoUrl: b.user.profilePhotoUrl,
        playerBalanceInr: b.user.balanceAccount?.balanceInr ?? 0,
        tableLabel: b.tableLabel,
        seatLabels: b.chairs.map((c) => c.chairLabel),
        checkedInAt: b.checkedInAt?.toISOString() ?? null,
        seatInAt: b.seatInAt?.toISOString() ?? null,
        checkedOutAt: b.checkedOutAt?.toISOString() ?? null,
        playSeconds: playingSeconds(b.seatInAt, b.checkedOutAt, b.breaks, now),
        roundsCount: dayRequests.length,
        verifiedBuyInInr,
        issuedInr,
        cashBuyInInr,
        upiBuyInInr,
        balanceBuyInInr,
        leftoverInr,
        keptBalanceInr,
        cashPayoutInr,
        bonusInr,
        remarksCount: cancelledRemarks.length,
        remarksSummary: cancelledRemarks.join(" | "),
        netVarianceInr: issuedInr - leftoverInr,
      };
    });

    const totals = {
      sessions: rows.length,
      totalBuyInInr: rows.reduce((s, r) => s + r.verifiedBuyInInr, 0),
      totalCashInr: rows.reduce((s, r) => s + r.cashBuyInInr, 0),
      totalUpiInr: rows.reduce((s, r) => s + r.upiBuyInInr, 0),
      totalBalanceInr: rows.reduce((s, r) => s + r.balanceBuyInInr, 0),
      totalIssuedInr: rows.reduce((s, r) => s + r.issuedInr, 0),
      totalLeftoverInr: rows.reduce((s, r) => s + r.leftoverInr, 0),
      totalKeptBalanceInr: rows.reduce((s, r) => s + r.keptBalanceInr, 0),
      totalCashPayoutInr: rows.reduce((s, r) => s + r.cashPayoutInr, 0),
      totalBonusInr: rows.reduce((s, r) => s + r.bonusInr, 0),
      totalRemarks: rows.reduce((s, r) => s + r.remarksCount, 0),
    };

    return { date: key, totals, rows };
  }

  /** Mid-session withdrawals & cancellations with full player photo & profile (Cashier "Remark" tab). */
  @Get("remarks")
  @Roles("CASHIER", "GAME_RUNNER", "SUPER_ADMIN", "MANAGER", "ADMIN")
  async listRemarks(@Query("search") searchParam?: string) {
    const rows = await this.prisma.chipRequest.findMany({
      where: {
        OR: [{ status: "CANCELLED" }, { isWithdrawal: true }],
      },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            employeeId: true,
            phone: true,
            email: true,
            kycStatus: true,
            profilePhotoUrl: true,
            createdAt: true,
            balanceAccount: { select: { balanceInr: true } },
            _count: { select: { seatBookings: true, chipRequests: true } },
          },
        },
        seatBooking: {
          select: { checkedInAt: true, seatInAt: true, checkedOutAt: true },
        },
      },
      orderBy: [{ cancelledAt: "desc" }, { updatedAt: "desc" }],
      take: 300,
    });

    const q = (searchParam ?? "").trim().toLowerCase();
    const remarks = rows
      .map((r) => {
        const items = serializeItems(r.items);
        return {
          id: r.id,
          requestCode: r.requestCode,
          roundNumber: r.roundNumber,
          isWithdrawal: r.isWithdrawal,
          remark: r.withdrawalRemark ?? r.cancelReason ?? "Cancelled without remark",
          requestedAmountInr: r.requestedAmountInr,
          paymentMethod: r.paymentMethod,
          paymentReference: r.paymentReference,
          items,
          compactBreakdown: compactItems(items),
          tableLabel: r.tableLabel,
          seatLabels: r.seatLabels,
          requestedByName: r.requestedByName,
          requestedAt: r.createdAt.toISOString(),
          verifiedByName: r.verifiedByName,
          cashierAcceptedAt:
            (r.cashierAcceptedAt ?? r.verifiedAt)?.toISOString() ?? null,
          cancelledByName: r.cancelledByName,
          cancelledAt: r.cancelledAt?.toISOString() ?? r.updatedAt.toISOString(),
          checkedInAt: r.seatBooking.checkedInAt?.toISOString() ?? null,
          seatInAt: r.seatBooking.seatInAt?.toISOString() ?? null,
          player: {
            id: r.user.id,
            playerCode: playerCode(r.user),
            fullName: r.user.fullName,
            phone: r.user.phone ?? "",
            email: r.user.email ?? "",
            kycStatus: r.user.kycStatus,
            profilePhotoUrl: r.user.profilePhotoUrl,
            balanceInr: r.user.balanceAccount?.balanceInr ?? 0,
            totalVisits: r.user._count.seatBookings,
            totalRequests: r.user._count.chipRequests,
            joinedAt: r.user.createdAt.toISOString(),
          },
        };
      })
      .filter((r) => {
        if (!q) return true;
        return (
          r.requestCode.toLowerCase().includes(q) ||
          r.player.fullName.toLowerCase().includes(q) ||
          r.player.playerCode.toLowerCase().includes(q) ||
          r.player.phone.includes(q) ||
          r.remark.toLowerCase().includes(q) ||
          r.tableLabel.toLowerCase().includes(q)
        );
      });

    return {
      summary: {
        totalRemarks: remarks.length,
        midSessionWithdrawals: remarks.filter((r) => r.isWithdrawal).length,
        totalCancelledValueInr: remarks.reduce(
          (s, r) => s + r.requestedAmountInr,
          0
        ),
      },
      remarks,
    };
  }

  /** Player bonuses list (Cashier "Bonus" tab). */
  @Get("bonuses")
  @Roles("CASHIER", "SUPER_ADMIN", "MANAGER", "ADMIN")
  async listBonuses() {
    const [bonuses, players] = await Promise.all([
      this.prisma.playerBonus.findMany({
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              employeeId: true,
              phone: true,
              profilePhotoUrl: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 300,
      }),
      this.prisma.user.findMany({
        where: { role: "PLAYER" },
        select: {
          id: true,
          fullName: true,
          employeeId: true,
          phone: true,
          profilePhotoUrl: true,
          seatBookings: {
            where: { checkedInAt: { not: null }, checkedOutAt: null },
            select: { id: true, tableLabel: true },
            take: 1,
          },
        },
        orderBy: { fullName: "asc" },
      }),
    ]);

    return {
      summary: {
        count: bonuses.length,
        totalBonusInr: bonuses.reduce((s, b) => s + b.amountInr, 0),
      },
      bonuses: bonuses.map((b) => ({
        id: b.id,
        playerId: b.user.id,
        playerCode: playerCode(b.user),
        playerName: b.user.fullName,
        playerPhone: b.user.phone ?? "",
        profilePhotoUrl: b.user.profilePhotoUrl,
        seatBookingId: b.seatBookingId,
        tableLabel: b.tableLabel,
        amountInr: b.amountInr,
        bonusType: b.bonusType,
        reason: b.reason,
        issuedByName: b.issuedByName,
        issuedByRole: b.issuedByRole,
        createdAt: b.createdAt.toISOString(),
      })),
      players: players.map((p) => ({
        id: p.id,
        playerCode: playerCode(p),
        fullName: p.fullName,
        phone: p.phone ?? "",
        profilePhotoUrl: p.profilePhotoUrl,
        activeBookingId: p.seatBookings[0]?.id ?? null,
        activeTableLabel: p.seatBookings[0]?.tableLabel ?? null,
      })),
    };
  }

  /** Record a bonus for a player (Cashier only; immutable audit record). */
  @Post("bonuses")
  @Roles("CASHIER")
  async createBonus(
    @Req() request: AuthRequest,
    @Body()
    body: {
      playerId?: string;
      seatBookingId?: string;
      amountInr?: number | string;
      bonusType?: string;
      reason?: string;
    }
  ) {
    const playerId = (body.playerId ?? "").trim();
    assertUuid(playerId, "player ID");
    const amountInr = Number(body.amountInr);
    if (!Number.isInteger(amountInr) || amountInr < 1 || amountInr > 1_000_000) {
      throw new BadRequestException(
        "Enter a valid bonus amount between 1 and 10,00,000."
      );
    }
    const reason =
      typeof body.reason === "string" ? body.reason.trim().slice(0, 280) : "";
    if (reason.length < 3) {
      throw new BadRequestException("Enter a reason for this bonus (min 3 characters).");
    }
    const rawType = (body.bonusType ?? "MANUAL").trim().toUpperCase();
    const bonusType = (
      Object.values(PlayerBonusType) as string[]
    ).includes(rawType)
      ? (rawType as PlayerBonusType)
      : PlayerBonusType.MANUAL;

    const player = await this.prisma.user.findFirst({
      where: { id: playerId, role: "PLAYER" },
      select: { id: true, fullName: true },
    });
    if (!player) throw new NotFoundException("Player not found.");

    let seatBookingId: string | null = null;
    let tableLabel: string | null = null;
    if (body.seatBookingId?.trim()) {
      assertUuid(body.seatBookingId.trim(), "booking ID");
      const booking = await this.prisma.seatBooking.findUnique({
        where: { id: body.seatBookingId.trim() },
        select: { id: true, tableLabel: true },
      });
      if (booking) {
        seatBookingId = booking.id;
        tableLabel = booking.tableLabel;
      }
    }

    const bonus = await this.prisma.playerBonus.create({
      data: {
        userId: player.id,
        seatBookingId,
        amountInr,
        bonusType,
        reason,
        tableLabel,
        issuedById: request.user.id,
        issuedByName: request.user.fullName || "Cashier",
        issuedByRole: request.user.role,
      },
    });

    this.realtime.publish("cashier.updated");
    return { success: true, id: bonus.id, amountInr: bonus.amountInr };
  }

  /** Read-only player balances accumulated strictly from leftover coins (no manual debit per club rule). */
  @Get("balances")
  @Roles("CASHIER", "GAME_RUNNER", "SUPER_ADMIN", "MANAGER", "ADMIN")
  async listBalances() {
    const [accounts, transactions] = await Promise.all([
      this.prisma.playerBalanceAccount.findMany({
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              employeeId: true,
              phone: true,
              email: true,
              kycStatus: true,
              profilePhotoUrl: true,
            },
          },
        },
        orderBy: [{ balanceInr: "desc" }, { updatedAt: "desc" }],
      }),
      this.prisma.playerBalanceTransaction.findMany({
        include: {
          user: {
            select: { id: true, fullName: true, employeeId: true, profilePhotoUrl: true },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 300,
      }),
    ]);

    return {
      summary: {
        playersWithBalance: accounts.filter((a) => a.balanceInr > 0).length,
        totalBalanceInr: accounts.reduce((s, a) => s + a.balanceInr, 0),
        totalCreditedInr: accounts.reduce((s, a) => s + a.totalCreditedInr, 0),
        totalDebitedInr: accounts.reduce((s, a) => s + a.totalDebitedInr, 0),
      },
      accounts: accounts.map((a) => ({
        userId: a.user.id,
        playerCode: playerCode(a.user),
        playerName: a.user.fullName,
        playerPhone: a.user.phone ?? "",
        playerEmail: a.user.email ?? "",
        playerKycStatus: a.user.kycStatus,
        profilePhotoUrl: a.user.profilePhotoUrl,
        balanceInr: a.balanceInr,
        totalCreditedInr: a.totalCreditedInr,
        totalDebitedInr: a.totalDebitedInr,
        updatedAt: a.updatedAt.toISOString(),
      })),
      transactions: transactions.map((t) => ({
        id: t.id,
        userId: t.user.id,
        playerCode: playerCode(t.user),
        playerName: t.user.fullName,
        profilePhotoUrl: t.user.profilePhotoUrl,
        type: t.type,
        amountInr: t.amountInr,
        balanceAfterInr: t.balanceAfterInr,
        note: t.note,
        actorName: t.actorName,
        actorRole: t.actorRole,
        createdAt: t.createdAt.toISOString(),
      })),
    };
  }
}

@Controller("api/players")
@UseGuards(SessionGuard, RolesGuard)
export class PlayerFullHistoryController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(":id/full-history")
  @Roles("SUPER_ADMIN", "RECEPTIONIST", "CASHIER", "GAME_RUNNER", "MANAGER", "ADMIN")
  async getFullHistory(@Param("id") id: string) {
    assertUuid(id, "player ID");
    const now = new Date();
    const user = await this.prisma.user.findFirst({
      where: { id, role: "PLAYER" },
      include: {
        balanceAccount: true,
        kycApplication: {
          select: { panNumber: true, address: true, reviewedAt: true, reviewedBy: true },
        },
      },
    });
    if (!user) throw new NotFoundException("Player not found.");

    const [bookings, requests, issues, returns, balanceTx, bonuses, orders] =
      await Promise.all([
        this.prisma.seatBooking.findMany({
          where: { userId: id },
          include: {
            chairs: { orderBy: { chairLabel: "asc" } },
            breaks: { orderBy: { startedAt: "asc" } },
            checkInActor: { select: { fullName: true } },
            checkOutActor: { select: { fullName: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
        this.prisma.chipRequest.findMany({
          where: { userId: id },
          include: { chipIssue: { select: { issueCode: true, createdAt: true, grHandedAt: true, grCollectedByName: true } } },
          orderBy: { createdAt: "desc" },
          take: 200,
        }),
        this.prisma.chipIssue.findMany({
          where: { userId: id },
          orderBy: { createdAt: "desc" },
          take: 200,
        }),
        this.prisma.chipReturnRequest.findMany({
          where: { userId: id },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
        this.prisma.playerBalanceTransaction.findMany({
          where: { userId: id },
          orderBy: { createdAt: "desc" },
          take: 200,
        }),
        this.prisma.playerBonus.findMany({
          where: { userId: id },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
        this.prisma.memberOrder.findMany({
          where: { userId: id },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
      ]);

    const totalBuyInInr = requests
      .filter((r) => r.status === "PAYMENT_VERIFIED")
      .reduce((s, r) => s + r.totalChipValueInr, 0);
    const totalCashBuyInInr = requests
      .filter((r) => r.status === "PAYMENT_VERIFIED" && r.paymentMethod === "CASH")
      .reduce((s, r) => s + r.totalChipValueInr, 0);
    const totalUpiBuyInInr = requests
      .filter((r) => r.status === "PAYMENT_VERIFIED" && r.paymentMethod === "UPI")
      .reduce((s, r) => s + r.totalChipValueInr, 0);
    const totalBalanceBuyInInr = requests
      .filter((r) => r.status === "PAYMENT_VERIFIED" && r.paymentMethod === "BALANCE")
      .reduce((s, r) => s + r.totalChipValueInr, 0);
    const totalLeftoverInr = returns
      .filter((r) => r.status === "CLOSED")
      .reduce((s, r) => s + (r.countedTotalInr ?? 0), 0);
    const totalBonusInr = bonuses.reduce((s, b) => s + b.amountInr, 0);
    const totalPlaySeconds = bookings.reduce(
      (s, b) => s + playingSeconds(b.seatInAt, b.checkedOutAt, b.breaks, now),
      0
    );

    return {
      profile: {
        id: user.id,
        playerCode: playerCode(user),
        fullName: user.fullName,
        phone: user.phone ?? "",
        email: user.email ?? "",
        kycStatus: user.kycStatus,
        panNumber: user.kycApplication?.panNumber ?? "",
        address: user.kycApplication?.address ?? "",
        profilePhotoUrl: user.profilePhotoUrl,
        joinedAt: user.createdAt.toISOString(),
        balanceInr: user.balanceAccount?.balanceInr ?? 0,
        totalBonusInr,
        totalBuyInInr,
        totalCashBuyInInr,
        totalUpiBuyInInr,
        totalBalanceBuyInInr,
        totalLeftoverInr,
        totalVisits: bookings.length,
        totalPlaySeconds,
        withdrawalsCount: requests.filter((r) => r.status === "CANCELLED").length,
      },
      visits: bookings.map((b) => ({
        id: b.id,
        bookingCode: b.id.slice(0, 8).toUpperCase(),
        tableLabel: b.tableLabel,
        zone: b.zone,
        seatLabels: b.chairs.map((c) => c.chairLabel),
        bookedAt: b.createdAt.toISOString(),
        checkedInAt: b.checkedInAt?.toISOString() ?? null,
        checkedInBy: b.checkInActor?.fullName ?? null,
        seatInAt: b.seatInAt?.toISOString() ?? null,
        checkedOutAt: b.checkedOutAt?.toISOString() ?? null,
        checkedOutBy: b.checkOutActor?.fullName ?? null,
        playSeconds: playingSeconds(b.seatInAt, b.checkedOutAt, b.breaks, now),
      })),
      rounds: requests.map((r) => {
        const items = serializeItems(r.items);
        return {
          id: r.id,
          requestCode: r.requestCode,
          roundNumber: r.roundNumber,
          isExtraRequest: r.isExtraRequest,
          tableLabel: r.tableLabel,
          seatLabels: r.seatLabels,
          requestedAmountInr: r.requestedAmountInr,
          items,
          compactBreakdown: compactItems(items),
          paymentMethod: r.paymentMethod,
          paymentReference: r.paymentReference,
          status: r.status,
          isWithdrawal: r.isWithdrawal,
          withdrawalRemark: r.withdrawalRemark ?? r.cancelReason,
          requestedByName: r.requestedByName,
          requestedAt: r.createdAt.toISOString(),
          verifiedByName: r.verifiedByName,
          cashierAcceptedAt:
            (r.cashierAcceptedAt ?? r.verifiedAt)?.toISOString() ?? null,
          issueCode: r.chipIssue?.issueCode ?? null,
          issuedToGrAt: r.chipIssue?.createdAt.toISOString() ?? null,
          grCollectedByName: r.chipIssue?.grCollectedByName ?? null,
          grHandedAt: r.chipIssue?.grHandedAt?.toISOString() ?? null,
          cancelledAt: r.cancelledAt?.toISOString() ?? null,
          cancelledByName: r.cancelledByName,
        };
      }),
      issues: issues.map((i) => ({
        id: i.id,
        issueCode: i.issueCode,
        tableLabel: i.tableLabel,
        items: serializeItems(i.items),
        compactBreakdown: compactItems(serializeItems(i.items)),
        totalChipValueInr: i.totalChipValueInr,
        issuedByName: i.issuedByName,
        createdAt: i.createdAt.toISOString(),
        grCollectedByName: i.grCollectedByName,
        grHandedAt: i.grHandedAt?.toISOString() ?? null,
      })),
      returns: returns.map((r) => ({
        id: r.id,
        returnCode: r.returnCode,
        tableLabel: r.tableLabel,
        items: serializeItems(r.countedItems ?? r.dealerItems),
        compactBreakdown: compactItems(serializeItems(r.countedItems ?? r.dealerItems)),
        claimedTotalInr: r.dealerTotalInr,
        countedTotalInr: r.countedTotalInr,
        settlementChoice: r.settlementChoice,
        status: r.status,
        submittedByName: r.dealerName,
        reconciledByName: r.reconciledByName,
        reconciledAt: r.reconciledAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
      balanceTransactions: balanceTx.map((t) => ({
        id: t.id,
        type: t.type,
        amountInr: t.amountInr,
        balanceAfterInr: t.balanceAfterInr,
        note: t.note,
        actorName: t.actorName,
        createdAt: t.createdAt.toISOString(),
      })),
      bonuses: bonuses.map((b) => ({
        id: b.id,
        amountInr: b.amountInr,
        bonusType: b.bonusType,
        reason: b.reason,
        tableLabel: b.tableLabel,
        issuedByName: b.issuedByName,
        createdAt: b.createdAt.toISOString(),
      })),
      foodOrders: orders.map((o) => ({
        id: o.id,
        ticketNumber: o.ticketNumber,
        status: o.status,
        tableLabel: o.tableLabel,
        total: o.total,
        items: o.items,
        createdAt: o.createdAt.toISOString(),
      })),
    };
  }
}

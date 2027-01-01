import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Prisma, type TokenTransactionType } from "@prisma/client";
import { CacheService } from "./cache.service";
import { NotificationsService } from "./notifications.service";
import { PrismaService } from "./prisma.service";
import { RealtimeService } from "./realtime.service";
import { AuthRequest, Roles, RolesGuard, SessionGuard } from "./security";

const TOKEN_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertTokenUuid(value: string, label: string) {
  if (!TOKEN_UUID_REGEX.test(value)) {
    throw new BadRequestException(`Invalid ${label}.`);
  }
}

function parseGivenAt(raw: unknown): Date {
  if (raw === undefined || raw === null || raw === "") {
    return new Date();
  }
  if (typeof raw !== "string") {
    throw new BadRequestException("Invalid chip given time.");
  }
  const trimmed = raw.trim();
  if (!trimmed) return new Date();
  // Interpret naive YYYY-MM-DDTHH:mm(:ss) strings as Asia/Kolkata (+05:30)
  const normalized =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(trimmed)
      ? `${trimmed.length === 16 ? `${trimmed}:00` : trimmed}+05:30`
      : trimmed;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException("Enter a valid date and time for when GR gave chips.");
  }
  const maxFutureMs = Date.now() + 10 * 60 * 1000;
  if (parsed.getTime() > maxFutureMs) {
    throw new BadRequestException("Chip given time cannot be in the future.");
  }
  return parsed;
}

function formatIstShort(date: Date): string {
  return `${date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })} IST`;
}

export const TOKEN_CONVERSION_RATE_INR = 100;
const MAX_ALLOCATION_INR = 10_000_000;
const MAX_TX_QUANTITY = 100_000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function getIndiaTodayRangeUtc(now = new Date()) {
  const istMs = now.getTime() + IST_OFFSET_MS;
  const istDate = new Date(istMs);
  istDate.setUTCHours(0, 0, 0, 0);
  const startUtc = new Date(istDate.getTime() - IST_OFFSET_MS);
  const endUtc = new Date(startUtc.getTime() + 24 * 60 * 60 * 1000);
  return { startUtc, endUtc };
}

function validateAmountAndTokens(rawAmount: unknown): {
  amountInr: number;
  tokensAllocated: number;
} {
  const amount =
    typeof rawAmount === "number"
      ? rawAmount
      : typeof rawAmount === "string"
        ? Number(rawAmount.trim())
        : NaN;

  if (!Number.isFinite(amount) || !Number.isInteger(amount)) {
    throw new BadRequestException("Enter a valid whole-number INR amount.");
  }
  if (amount < TOKEN_CONVERSION_RATE_INR) {
    throw new BadRequestException(
      `Minimum allocation is ${TOKEN_CONVERSION_RATE_INR} (1 chip token).`
    );
  }
  if (amount > MAX_ALLOCATION_INR) {
    throw new BadRequestException(
      `Maximum single allocation is ${MAX_ALLOCATION_INR.toLocaleString("en-IN")}.`
    );
  }
  if (amount % TOKEN_CONVERSION_RATE_INR !== 0) {
    throw new BadRequestException(
      `Amount must be a multiple of ${TOKEN_CONVERSION_RATE_INR} (${TOKEN_CONVERSION_RATE_INR} = 1 chip token).`
    );
  }
  return {
    amountInr: amount,
    tokensAllocated: amount / TOKEN_CONVERSION_RATE_INR,
  };
}

function validateTokenQuantity(rawQty: unknown): number {
  const qty =
    typeof rawQty === "number"
      ? rawQty
      : typeof rawQty === "string"
        ? Number(rawQty.trim())
        : NaN;
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_TX_QUANTITY) {
    throw new BadRequestException(
      `Enter a valid whole token quantity between 1 and ${MAX_TX_QUANTITY.toLocaleString("en-IN")}.`
    );
  }
  return qty;
}

@Controller("api/tokens")
@UseGuards(SessionGuard, RolesGuard)
export class TokensController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService
  ) {}

  private async publishTokenSync() {
    await this.cache.del("reception:bookings");
    this.realtime.publish("tokens.updated");
    this.realtime.publish("booking.updated");
  }

  private async ensureLockedBalance(
    tx: Prisma.TransactionClient,
    userId: string
  ) {
    await tx.playerTokenBalance.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
    const rows = await tx.$queryRaw<
      Array<{
        userId: string;
        totalAllocated: number;
        availableTokens: number;
        tokensAtTable: number;
        tokensUsed: number;
        tokensReturned: number;
        totalAmountInr: number;
      }>
    >`SELECT "userId", "totalAllocated", "availableTokens", "tokensAtTable", "tokensUsed", "tokensReturned", "totalAmountInr" FROM "PlayerTokenBalance" WHERE "userId" = ${userId}::uuid FOR UPDATE`;
    return rows[0];
  }

  private serializeTx(tx: {
    id: string;
    userId: string;
    seatBookingId: string | null;
    allocationId: string | null;
    tableId: string | null;
    tableLabel: string | null;
    receptionistId: string | null;
    dealerId: string | null;
    cashierId: string | null;
    counterpartyUserId: string | null;
    reversalOfId: string | null;
    type: TokenTransactionType;
    quantity: number;
    amountInr: number;
    source: string | null;
    note: string | null;
    createdAt: Date;
    user?: { fullName: string; email: string | null } | null;
    receptionist?: { fullName: string } | null;
    dealer?: { fullName: string } | null;
    cashier?: { fullName: string } | null;
    counterpartyUser?: { fullName: string } | null;
    reversedBy?: { id: string } | null;
  }) {
    return {
      id: tx.id,
      userId: tx.userId,
      playerName: tx.user?.fullName ?? null,
      seatBookingId: tx.seatBookingId,
      allocationId: tx.allocationId,
      tableId: tx.tableId,
      tableLabel: tx.tableLabel,
      receptionistId: tx.receptionistId,
      receptionistName: tx.receptionist?.fullName ?? null,
      dealerId: tx.dealerId,
      dealerName: tx.dealer?.fullName ?? null,
      cashierId: tx.cashierId,
      cashierName: tx.cashier?.fullName ?? null,
      counterpartyUserId: tx.counterpartyUserId,
      counterpartyName: tx.counterpartyUser?.fullName ?? null,
      reversalOfId: tx.reversalOfId,
      isReversed: Boolean(tx.reversedBy?.id),
      type: tx.type,
      quantity: tx.quantity,
      amountInr: tx.amountInr,
      source: tx.source,
      note: tx.note,
      createdAt: tx.createdAt.toISOString(),
    };
  }

  @Get("config")
  @Roles("PLAYER", "RECEPTIONIST", "CASHIER", "DEALER", "GAME_RUNNER", "SUPER_ADMIN")
  getConfig() {
    return {
      conversionRateInr: TOKEN_CONVERSION_RATE_INR,
      presets: [10000, 20000, 30000].map((amountInr) => ({
        amountInr,
        tokens: amountInr / TOKEN_CONVERSION_RATE_INR,
      })),
    };
  }

  @Post("allocate")
  @Roles("GAME_RUNNER")
  async allocateTokens(
    @Req() request: AuthRequest,
    @Body()
    body: {
      seatBookingId?: string;
      amountInr?: number | string;
      givenAt?: string;
      paymentReference?: string;
      note?: string;
    }
  ) {
    const seatBookingId = (body.seatBookingId ?? "").trim();
    if (!seatBookingId) {
      throw new BadRequestException("Select a checked-in booking to allocate tokens.");
    }
    assertTokenUuid(seatBookingId, "booking ID");
    const { amountInr, tokensAllocated } = validateAmountAndTokens(body.amountInr);
    const givenAt = parseGivenAt(body.givenAt);
    const givenAtIstLabel = formatIstShort(givenAt);
    const grName = request.user.fullName || "Game Runner (GR)";
    const paymentReference =
      typeof body.paymentReference === "string"
        ? body.paymentReference.trim().slice(0, 80) || null
        : null;
    const note =
      typeof body.note === "string" ? body.note.trim().slice(0, 300) || null : null;

    const result = await this.prisma.$transaction(async (tx) => {
      // Lock booking row so double-click / concurrent requests cannot double allocate
      const lockedBookings = await tx.$queryRaw<
        Array<{
          id: string;
          userId: string;
          tableId: string;
          tableLabel: string;
          checkedInAt: Date | null;
          checkedOutAt: Date | null;
        }>
      >`SELECT "id", "userId", "tableId", "tableLabel", "checkedInAt", "checkedOutAt" FROM "SeatBooking" WHERE "id" = ${seatBookingId}::uuid FOR UPDATE`;

      const booking = lockedBookings[0];
      if (!booking) {
        throw new NotFoundException("Booking not found.");
      }
      if (!booking.checkedInAt) {
        throw new ConflictException(
          "Complete guest check-in before allocating chip tokens."
        );
      }
      if (booking.checkedOutAt) {
        throw new ConflictException(
          "Cannot allocate tokens to a checked-out booking."
        );
      }

      const existingAlloc = await tx.tokenAllocation.findUnique({
        where: { seatBookingId: booking.id },
        select: { id: true, tokensAllocated: true, amountInr: true },
      });
      if (existingAlloc) {
        throw new ConflictException(
          `Tokens are already allocated for this booking (${existingAlloc.amountInr.toLocaleString("en-IN")} / ${existingAlloc.tokensAllocated} tokens).`
        );
      }

      const player = await tx.user.findUnique({
        where: { id: booking.userId },
        select: { id: true, fullName: true },
      });

      const balanceBefore = await this.ensureLockedBalance(tx, booking.userId);
      const updatedBalance = await tx.playerTokenBalance.update({
        where: { userId: booking.userId },
        data: {
          totalAllocated: balanceBefore.totalAllocated + tokensAllocated,
          availableTokens: balanceBefore.availableTokens + tokensAllocated,
          totalAmountInr: balanceBefore.totalAmountInr + amountInr,
        },
      });

      const allocation = await tx.tokenAllocation.create({
        data: {
          seatBookingId: booking.id,
          userId: booking.userId,
          tableId: booking.tableId,
          tableLabel: booking.tableLabel,
          receptionistId: request.user.id,
          amountInr,
          conversionRateInr: TOKEN_CONVERSION_RATE_INR,
          tokensAllocated,
          paymentReference,
          note,
          givenAt,
        },
      });

      await tx.tableTokenSession.upsert({
        where: { seatBookingId: booking.id },
        create: {
          tableId: booking.tableId,
          userId: booking.userId,
          seatBookingId: booking.id,
          tokensAtTable: 0,
          status: "ACTIVE",
        },
        update: {
          tableId: booking.tableId,
          status: "ACTIVE",
          closedAt: null,
        },
      });

      const transaction = await tx.tokenTransaction.create({
        data: {
          userId: booking.userId,
          seatBookingId: booking.id,
          allocationId: allocation.id,
          tableId: booking.tableId,
          tableLabel: booking.tableLabel,
          receptionistId: request.user.id,
          type: "ALLOCATION",
          quantity: tokensAllocated,
          amountInr,
          source: "GAME_RUNNER",
          note:
            note ??
            `GR (${grName}) gave ${tokensAllocated} chip tokens (${amountInr.toLocaleString("en-IN")}) at ${givenAtIstLabel}`,
        },
      });

      await tx.checkInAuditLog.create({
        data: {
          tableRequestId: booking.id,
          memberId: booking.userId,
          actorId: request.user.id,
          actorName: grName,
          action: "TOKEN_ALLOCATED",
          details: `GR gave ${tokensAllocated} tokens (${amountInr.toLocaleString("en-IN")}) on ${booking.tableLabel} at ${givenAtIstLabel}${paymentReference ? ` · Ref: ${paymentReference}` : ""}`,
        },
      });

      return {
        playerName: player?.fullName ?? "Club Member",
        allocation: {
          id: allocation.id,
          seatBookingId: allocation.seatBookingId,
          userId: allocation.userId,
          tableId: allocation.tableId,
          tableLabel: allocation.tableLabel,
          amountInr: allocation.amountInr,
          conversionRateInr: allocation.conversionRateInr,
          tokensAllocated: allocation.tokensAllocated,
          paymentReference: allocation.paymentReference,
          givenAt: (allocation.givenAt ?? allocation.createdAt).toISOString(),
          givenByName: grName,
          createdAt: allocation.createdAt.toISOString(),
        },
        balance: updatedBalance,
        transactionId: transaction.id,
      };
    });

    await this.publishTokenSync();
    await this.notifications.createMany([
      {
        recipientUserId: result.allocation.userId,
        category: "TOKENS",
        type: "TOKENS_ALLOCATED",
        title: "Chip Tokens Added",
        message: `${result.allocation.tokensAllocated} chip tokens (${result.allocation.amountInr.toLocaleString("en-IN")}) given by GR (${grName}) at ${givenAtIstLabel} for ${result.allocation.tableLabel}.`,
        href: "/member-dashboard",
      },
      {
        recipientRole: "RECEPTIONIST",
        category: "TOKENS",
        type: "TOKENS_ALLOCATED",
        title: `GR Gave Chips · ${result.playerName}`,
        message: `${result.allocation.tokensAllocated} chips (${result.allocation.amountInr.toLocaleString("en-IN")}) given by ${grName} at ${givenAtIstLabel}.`,
        href: "/reception",
      },
      {
        recipientRole: "CASHIER",
        category: "TOKENS",
        type: "TOKENS_ALLOCATED",
        title: `New Chips · ${result.playerName}`,
        message: `${result.allocation.tokensAllocated} chips (${result.allocation.amountInr.toLocaleString("en-IN")}) given by GR at ${givenAtIstLabel} · ${result.allocation.tableLabel}.`,
        href: "/cashier",
      },
      {
        recipientRole: "DEALER",
        category: "TOKENS",
        type: "TOKENS_ALLOCATED",
        title: `New Chips · ${result.playerName}`,
        message: `${result.allocation.tokensAllocated} chips (${result.allocation.amountInr.toLocaleString("en-IN")}) given by GR at ${givenAtIstLabel} · ${result.allocation.tableLabel}.`,
        href: "/dealer",
      },
      {
        recipientRole: "GAME_RUNNER",
        category: "TOKENS",
        type: "TOKENS_ALLOCATED",
        title: `Chips Recorded · ${result.playerName}`,
        message: `${result.allocation.tokensAllocated} chips (${result.allocation.amountInr.toLocaleString("en-IN")}) recorded at ${givenAtIstLabel}.`,
        href: "/gr",
      },
    ]);
    return { success: true, ...result };
  }

  @Get("reception")
  @Roles("RECEPTIONIST", "GAME_RUNNER", "SUPER_ADMIN")
  async getReceptionAllocations() {
    const allocations = await this.prisma.tokenAllocation.findMany({
      include: {
        user: { select: { fullName: true } },
        receptionist: { select: { fullName: true } },
        dealer: { select: { fullName: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    const byBookingId = Object.fromEntries(
      allocations.map((a) => [
        a.seatBookingId,
        {
          id: a.id,
          seatBookingId: a.seatBookingId,
          amountInr: a.amountInr,
          tokensAllocated: a.tokensAllocated,
          conversionRateInr: a.conversionRateInr,
          receptionistName: a.receptionist.fullName,
          givenByName: a.receptionist.fullName,
          givenAt: (a.givenAt ?? a.createdAt).toISOString(),
          dealerName: a.dealer?.fullName ?? null,
          reconciledAt: a.reconciledAt?.toISOString() ?? null,
          paymentReference: a.paymentReference,
          createdAt: a.createdAt.toISOString(),
        },
      ])
    );
    return { conversionRateInr: TOKEN_CONVERSION_RATE_INR, byBookingId };
  }

  @Get("my")
  @Roles("PLAYER")
  async getMyTokens(@Req() request: AuthRequest) {
    const [balance, allocations, transactions] = await Promise.all([
      this.prisma.playerTokenBalance.findUnique({
        where: { userId: request.user.id },
      }),
      this.prisma.tokenAllocation.findMany({
        where: { userId: request.user.id },
        include: {
          receptionist: { select: { fullName: true } },
          dealer: { select: { fullName: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      this.prisma.tokenTransaction.findMany({
        where: { userId: request.user.id },
        include: {
          receptionist: { select: { fullName: true } },
          dealer: { select: { fullName: true } },
          cashier: { select: { fullName: true } },
          counterpartyUser: { select: { fullName: true } },
          reversedBy: { select: { id: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
    ]);

    return {
      conversionRateInr: TOKEN_CONVERSION_RATE_INR,
      balance: {
        totalAllocated: balance?.totalAllocated ?? 0,
        availableTokens: balance?.availableTokens ?? 0,
        tokensAtTable: balance?.tokensAtTable ?? 0,
        tokensUsed: balance?.tokensUsed ?? 0,
        tokensReturned: balance?.tokensReturned ?? 0,
        totalAmountInr: balance?.totalAmountInr ?? 0,
        updatedAt: balance?.updatedAt?.toISOString() ?? null,
      },
      allocations: allocations.map((a) => ({
        id: a.id,
        seatBookingId: a.seatBookingId,
        tableLabel: a.tableLabel,
        amountInr: a.amountInr,
        conversionRateInr: a.conversionRateInr,
        tokensAllocated: a.tokensAllocated,
        receptionistName: a.receptionist.fullName,
        givenByName: a.receptionist.fullName,
        givenAt: (a.givenAt ?? a.createdAt).toISOString(),
        dealerName: a.dealer?.fullName ?? null,
        createdAt: a.createdAt.toISOString(),
      })),
      transactions: transactions.map((tx) => this.serializeTx(tx)),
    };
  }

  @Get("floor")
  @Roles("CASHIER", "DEALER", "GAME_RUNNER", "MANAGER", "ADMIN", "SUPER_ADMIN")
  async getFloorTokens() {
    return this.loadFloorTokens();
  }

  @Get("dealer")
  @Roles("CASHIER", "DEALER", "GAME_RUNNER", "MANAGER", "ADMIN", "SUPER_ADMIN")
  async getDealerTokens() {
    return this.loadFloorTokens();
  }

  private async loadFloorTokens() {
    const [activeBookings, sessions, recentTx] = await Promise.all([
      this.prisma.seatBooking.findMany({
        where: { checkedInAt: { not: null }, checkedOutAt: null },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              profilePhotoUrl: true,
              tokenBalance: true,
            },
          },
          table: { select: { id: true, number: true, name: true, zone: true } },
          chairs: { orderBy: { chairLabel: "asc" } },
          tokenAllocation: {
            include: {
              receptionist: { select: { fullName: true } },
              dealer: { select: { fullName: true } },
            },
          },
          tableTokenSession: true,
        },
        orderBy: [{ table: { zone: "asc" } }, { table: { number: "asc" } }, { checkedInAt: "asc" }],
      }),
      this.prisma.tableTokenSession.findMany({
        where: { status: "ACTIVE" },
        include: { table: { select: { id: true, number: true, name: true, zone: true } } },
      }),
      this.prisma.tokenTransaction.findMany({
        include: {
          user: { select: { fullName: true, email: true } },
          receptionist: { select: { fullName: true } },
          dealer: { select: { fullName: true } },
          cashier: { select: { fullName: true } },
          counterpartyUser: { select: { fullName: true } },
          reversedBy: { select: { id: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);

    const players = activeBookings.map((b) => ({
      seatBookingId: b.id,
      playerId: b.user.id,
      playerCode: `PLR-${b.user.id.slice(0, 6).toUpperCase()}`,
      playerName: b.user.fullName,
      profilePhotoUrl: b.user.profilePhotoUrl,
      tableId: b.table.id,
      tableNumber: b.table.number,
      tableName: b.table.name,
      zone: b.table.zone,
      chairs: b.chairs.map((c) => c.chairLabel),
      checkedInAt: b.checkedInAt?.toISOString() ?? null,
      allocationId: b.tokenAllocation?.id ?? null,
      amountInr: b.tokenAllocation?.amountInr ?? 0,
      bookingAllocatedTokens: b.tokenAllocation?.tokensAllocated ?? 0,
      receptionistName: b.tokenAllocation?.receptionist.fullName ?? null,
      givenByName: b.tokenAllocation?.receptionist.fullName ?? null,
      givenAt: b.tokenAllocation
        ? (b.tokenAllocation.givenAt ?? b.tokenAllocation.createdAt).toISOString()
        : null,
      dealerName: b.tokenAllocation?.dealer?.fullName ?? null,
      allocatedTokens: b.user.tokenBalance?.totalAllocated ?? 0,
      availableTokens: b.user.tokenBalance?.availableTokens ?? 0,
      tokensAtTable: b.user.tokenBalance?.tokensAtTable ?? 0,
      tokensUsed: b.user.tokenBalance?.tokensUsed ?? 0,
      tokensReturned: b.user.tokenBalance?.tokensReturned ?? 0,
      sessionTokensAtTable: b.tableTokenSession?.tokensAtTable ?? 0,
    }));

    const tableMap = new Map<
      string,
      {
        tableId: string;
        tableNumber: string;
        tableName: string;
        zone: string;
        activePlayers: number;
        totalAllocated: number;
        totalAtTable: number;
        totalAvailable: number;
      }
    >();

    for (const p of players) {
      const existing = tableMap.get(p.tableId) ?? {
        tableId: p.tableId,
        tableNumber: p.tableNumber,
        tableName: p.tableName,
        zone: p.zone,
        activePlayers: 0,
        totalAllocated: 0,
        totalAtTable: 0,
        totalAvailable: 0,
      };
      existing.activePlayers += 1;
      existing.totalAllocated += p.allocatedTokens;
      existing.totalAtTable += p.tokensAtTable;
      existing.totalAvailable += p.availableTokens;
      tableMap.set(p.tableId, existing);
    }

    for (const s of sessions) {
      if (!tableMap.has(s.tableId)) {
        tableMap.set(s.tableId, {
          tableId: s.table.id,
          tableNumber: s.table.number,
          tableName: s.table.name,
          zone: s.table.zone,
          activePlayers: 0,
          totalAllocated: 0,
          totalAtTable: s.tokensAtTable,
          totalAvailable: 0,
        });
      }
    }

    return {
      conversionRateInr: TOKEN_CONVERSION_RATE_INR,
      players,
      tableTotals: Array.from(tableMap.values()),
      transactions: recentTx.map((tx) => this.serializeTx(tx)),
    };
  }

  @Post("floor/transaction")
  @Roles("CASHIER", "DEALER", "GAME_RUNNER")
  async recordFloorTransaction(
    @Req() request: AuthRequest,
    @Body()
    body: {
      type?: string;
      seatBookingId?: string;
      targetSeatBookingId?: string;
      quantity?: number | string;
      source?: "TABLE" | "WALLET";
      note?: string;
      reversalOfId?: string;
    }
  ) {
    return this.executeFloorTransaction(request, body);
  }

  @Post("dealer/transaction")
  @Roles("CASHIER", "DEALER", "GAME_RUNNER")
  async recordDealerTransaction(
    @Req() request: AuthRequest,
    @Body()
    body: {
      type?: string;
      seatBookingId?: string;
      targetSeatBookingId?: string;
      quantity?: number | string;
      source?: "TABLE" | "WALLET";
      note?: string;
      reversalOfId?: string;
    }
  ) {
    return this.executeFloorTransaction(request, body);
  }

  private async executeFloorTransaction(
    request: AuthRequest,
    body: {
      type?: string;
      seatBookingId?: string;
      targetSeatBookingId?: string;
      quantity?: number | string;
      source?: "TABLE" | "WALLET";
      note?: string;
      reversalOfId?: string;
    }
  ) {
    const type = (body.type ?? "").trim().toUpperCase();
    const isGameRunner = request.user.role === "GAME_RUNNER";
    const isDealer = request.user.role === "DEALER";
    if (isGameRunner && !["MOVE_TO_TABLE", "CHIPS_RECEIVED", "TRANSFER"].includes(type)) {
      throw new ForbiddenException(
        "Only Cashier or Dealer can record chips used. Cage returns and reversals are Cashier-only."
      );
    }
    if (isDealer && !["MOVE_TO_TABLE", "CHIPS_RECEIVED", "CHIPS_USED", "TRANSFER"].includes(type)) {
      throw new ForbiddenException(
        "Only Cashier can record cage returns or reversals."
      );
    }
    const actorFallbackName = isGameRunner ? "Game Runner" : isDealer ? "Dealer" : "Cashier";
    const note =
      typeof body.note === "string" ? body.note.trim().slice(0, 300) || null : null;

    if (type === "REVERSAL") {
      const reversalOfId = (body.reversalOfId ?? "").trim();
      if (!reversalOfId) {
        throw new BadRequestException("Select the transaction entry to reverse.");
      }
      assertTokenUuid(reversalOfId, "transaction ID");
      return this.executeReversal(request, reversalOfId, note);
    }

    const seatBookingId = (body.seatBookingId ?? "").trim();
    if (!seatBookingId) {
      throw new BadRequestException("Select a checked-in player.");
    }
    assertTokenUuid(seatBookingId, "booking ID");
    const quantity = validateTokenQuantity(body.quantity);
    const source: "TABLE" | "WALLET" =
      body.source === "WALLET" ? "WALLET" : "TABLE";

    if (
      !["MOVE_TO_TABLE", "CHIPS_RECEIVED", "CHIPS_USED", "CHIPS_RETURNED", "TRANSFER"].includes(
        type
      )
    ) {
      throw new BadRequestException("Unsupported chip token transaction type.");
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const booking = await tx.seatBooking.findUnique({
        where: { id: seatBookingId },
        include: {
          user: { select: { id: true, fullName: true } },
          table: { select: { id: true, number: true, name: true } },
          tokenAllocation: true,
        },
      });
      if (!booking || !booking.checkedInAt || booking.checkedOutAt) {
        throw new ConflictException(
          "Tokens can only be updated for an active checked-in player."
        );
      }

      if (type === "TRANSFER") {
        const targetBookingId = (body.targetSeatBookingId ?? "").trim();
        if (!targetBookingId || targetBookingId === booking.id) {
          throw new BadRequestException("Choose a different checked-in player to transfer tokens to.");
        }
        assertTokenUuid(targetBookingId, "target booking ID");
        const targetBooking = await tx.seatBooking.findUnique({
          where: { id: targetBookingId },
          include: {
            user: { select: { id: true, fullName: true } },
            table: { select: { id: true, number: true, name: true } },
          },
        });
        if (!targetBooking || !targetBooking.checkedInAt || targetBooking.checkedOutAt) {
          throw new ConflictException("Recipient player must be checked in.");
        }

        // Lock both player balances in deterministic UUID order to prevent deadlocks
        const [firstId, secondId] = [booking.userId, targetBooking.userId].sort();
        await this.ensureLockedBalance(tx, firstId);
        if (secondId !== firstId) {
          await this.ensureLockedBalance(tx, secondId);
        }

        const fromBal = await tx.playerTokenBalance.findUniqueOrThrow({
          where: { userId: booking.userId },
        });
        const toBal = await tx.playerTokenBalance.findUniqueOrThrow({
          where: { userId: targetBooking.userId },
        });

        const fromPool =
          source === "TABLE" ? fromBal.tokensAtTable : fromBal.availableTokens;
        if (fromPool < quantity) {
          throw new ConflictException(
            `Insufficient ${source === "TABLE" ? "table" : "available"} tokens (${fromPool} available). Negative balances are not allowed.`
          );
        }

        await tx.playerTokenBalance.update({
          where: { userId: booking.userId },
          data:
            source === "TABLE"
              ? { tokensAtTable: fromBal.tokensAtTable - quantity }
              : { availableTokens: fromBal.availableTokens - quantity },
        });
        await tx.playerTokenBalance.update({
          where: { userId: targetBooking.userId },
          data:
            source === "TABLE"
              ? { tokensAtTable: toBal.tokensAtTable + quantity }
              : { availableTokens: toBal.availableTokens + quantity },
        });

        if (source === "TABLE") {
          await tx.tableTokenSession.upsert({
            where: { seatBookingId: booking.id },
            create: {
              tableId: booking.tableId,
              userId: booking.userId,
              seatBookingId: booking.id,
              dealerId: request.user.id,
              tokensAtTable: 0,
              status: "ACTIVE",
            },
            update: {
              dealerId: request.user.id,
              tokensAtTable: { decrement: Math.min(quantity, fromBal.tokensAtTable) },
            },
          });
          await tx.tableTokenSession.upsert({
            where: { seatBookingId: targetBooking.id },
            create: {
              tableId: targetBooking.tableId,
              userId: targetBooking.userId,
              seatBookingId: targetBooking.id,
              dealerId: request.user.id,
              tokensAtTable: quantity,
              status: "ACTIVE",
            },
            update: {
              dealerId: request.user.id,
              tokensAtTable: { increment: quantity },
              status: "ACTIVE",
            },
          });
        }

        const outTx = await tx.tokenTransaction.create({
          data: {
            userId: booking.userId,
            seatBookingId: booking.id,
            allocationId: booking.tokenAllocation?.id ?? null,
            tableId: booking.tableId,
            tableLabel: booking.table.name,
            dealerId: request.user.id,
            counterpartyUserId: targetBooking.userId,
            type: "TRANSFER_OUT",
            quantity,
            source,
            note:
              note ??
              `Transferred ${quantity} tokens to ${targetBooking.user.fullName}`,
          },
        });
        const inTx = await tx.tokenTransaction.create({
          data: {
            userId: targetBooking.userId,
            seatBookingId: targetBooking.id,
            tableId: targetBooking.tableId,
            tableLabel: targetBooking.table.name,
            dealerId: request.user.id,
            counterpartyUserId: booking.userId,
            type: "TRANSFER_IN",
            quantity,
            source,
            note:
              note ??
              `Received ${quantity} tokens from ${booking.user.fullName}`,
          },
        });

        await tx.checkInAuditLog.create({
          data: {
            tableRequestId: booking.id,
            memberId: booking.userId,
            actorId: request.user.id,
            actorName: request.user.fullName || actorFallbackName,
            action: "TOKEN_TRANSFER",
            details: `Transferred ${quantity} tokens (${source}) from ${booking.user.fullName} to ${targetBooking.user.fullName} on ${booking.table.name}`,
          },
        });

        return { outTxId: outTx.id, inTxId: inTx.id };
      }

      const bal = await this.ensureLockedBalance(tx, booking.userId);
      let nextData: Prisma.PlayerTokenBalanceUpdateInput;
      let sessionDelta = 0;
      let recordedSource: string = source;

      if (type === "MOVE_TO_TABLE") {
        if (bal.availableTokens < quantity) {
          throw new ConflictException(
            `Only ${bal.availableTokens} available token(s) left in player balance.`
          );
        }
        nextData = {
          availableTokens: bal.availableTokens - quantity,
          tokensAtTable: bal.tokensAtTable + quantity,
        };
        sessionDelta = quantity;
        recordedSource = "WALLET";
      } else if (type === "CHIPS_RECEIVED") {
        if (bal.tokensAtTable < quantity) {
          throw new ConflictException(
            `Only ${bal.tokensAtTable} token(s) currently at the table.`
          );
        }
        nextData = {
          tokensAtTable: bal.tokensAtTable - quantity,
          availableTokens: bal.availableTokens + quantity,
        };
        sessionDelta = -quantity;
        recordedSource = "TABLE";
      } else if (type === "CHIPS_USED") {
        const pool =
          source === "TABLE" ? bal.tokensAtTable : bal.availableTokens;
        if (pool < quantity) {
          throw new ConflictException(
            `Insufficient ${source === "TABLE" ? "table" : "available"} tokens (${pool} left). Negative balances are not allowed.`
          );
        }
        nextData =
          source === "TABLE"
            ? {
                tokensAtTable: bal.tokensAtTable - quantity,
                tokensUsed: bal.tokensUsed + quantity,
              }
            : {
                availableTokens: bal.availableTokens - quantity,
                tokensUsed: bal.tokensUsed + quantity,
              };
        sessionDelta = source === "TABLE" ? -quantity : 0;
      } else {
        // CHIPS_RETURNED
        const pool =
          source === "TABLE" ? bal.tokensAtTable : bal.availableTokens;
        if (pool < quantity) {
          throw new ConflictException(
            `Insufficient ${source === "TABLE" ? "table" : "available"} tokens (${pool} left). Negative balances are not allowed.`
          );
        }
        nextData =
          source === "TABLE"
            ? {
                tokensAtTable: bal.tokensAtTable - quantity,
                tokensReturned: bal.tokensReturned + quantity,
              }
            : {
                availableTokens: bal.availableTokens - quantity,
                tokensReturned: bal.tokensReturned + quantity,
              };
        sessionDelta = source === "TABLE" ? -quantity : 0;
      }

      const updatedBalance = await tx.playerTokenBalance.update({
        where: { userId: booking.userId },
        data: nextData,
      });

      const existingSession = await tx.tableTokenSession.findUnique({
        where: { seatBookingId: booking.id },
      });
      const nextSessionTokens = Math.max(
        0,
        (existingSession?.tokensAtTable ?? 0) + sessionDelta
      );
      await tx.tableTokenSession.upsert({
        where: { seatBookingId: booking.id },
        create: {
          tableId: booking.tableId,
          userId: booking.userId,
          seatBookingId: booking.id,
          dealerId: request.user.id,
          tokensAtTable: nextSessionTokens,
          status: "ACTIVE",
        },
        update: {
          dealerId: request.user.id,
          tokensAtTable: nextSessionTokens,
          status: "ACTIVE",
        },
      });

      if (booking.tokenAllocation && !booking.tokenAllocation.dealerId) {
        await tx.tokenAllocation.update({
          where: { id: booking.tokenAllocation.id },
          data: { dealerId: request.user.id },
        });
      }

      const created = await tx.tokenTransaction.create({
        data: {
          userId: booking.userId,
          seatBookingId: booking.id,
          allocationId: booking.tokenAllocation?.id ?? null,
          tableId: booking.tableId,
          tableLabel: booking.table.name,
          dealerId: request.user.id,
          type: type as TokenTransactionType,
          quantity,
          source: recordedSource,
          note,
        },
      });

      await tx.checkInAuditLog.create({
        data: {
          tableRequestId: booking.id,
          memberId: booking.userId,
          actorId: request.user.id,
          actorName: request.user.fullName || actorFallbackName,
          action: `TOKEN_${type}`,
          details: `${type} · ${quantity} tokens (${recordedSource}) on ${booking.table.name}${note ? ` · ${note}` : ""}`,
        },
      });

      return { transactionId: created.id, balance: updatedBalance };
    });

    await this.publishTokenSync();
    return { success: true, ...result };
  }

  private async executeReversal(
    request: AuthRequest,
    reversalOfId: string,
    note: string | null
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      const original = await tx.tokenTransaction.findUnique({
        where: { id: reversalOfId },
        include: { reversedBy: { select: { id: true } } },
      });
      if (!original) {
        throw new NotFoundException("Original token transaction not found.");
      }
      if (original.reversedBy) {
        throw new ConflictException("This transaction has already been reversed.");
      }
      if (
        original.type === "ALLOCATION" ||
        original.type === "REVERSAL" ||
        original.type === "TRANSFER_IN" ||
        original.type === "TRANSFER_OUT"
      ) {
        throw new ConflictException(
          "Only MOVE_TO_TABLE, CHIPS_RECEIVED, CHIPS_USED, or CHIPS_RETURNED entries can be reversed directly here."
        );
      }

      const bal = await this.ensureLockedBalance(tx, original.userId);
      const q = original.quantity;
      const src = original.source === "WALLET" ? "WALLET" : "TABLE";
      let update: Prisma.PlayerTokenBalanceUpdateInput;
      let sessionDelta = 0;

      if (original.type === "MOVE_TO_TABLE") {
        if (bal.tokensAtTable < q) {
          throw new ConflictException(
            `Cannot reverse: only ${bal.tokensAtTable} token(s) remain at the table.`
          );
        }
        update = {
          tokensAtTable: bal.tokensAtTable - q,
          availableTokens: bal.availableTokens + q,
        };
        sessionDelta = -q;
      } else if (original.type === "CHIPS_RECEIVED") {
        if (bal.availableTokens < q) {
          throw new ConflictException(
            `Cannot reverse: only ${bal.availableTokens} available token(s) remain in wallet.`
          );
        }
        update = {
          availableTokens: bal.availableTokens - q,
          tokensAtTable: bal.tokensAtTable + q,
        };
        sessionDelta = q;
      } else if (original.type === "CHIPS_USED") {
        if (bal.tokensUsed < q) {
          throw new ConflictException("Cannot reverse: used count is lower than entry quantity.");
        }
        update =
          src === "TABLE"
            ? { tokensUsed: bal.tokensUsed - q, tokensAtTable: bal.tokensAtTable + q }
            : { tokensUsed: bal.tokensUsed - q, availableTokens: bal.availableTokens + q };
        sessionDelta = src === "TABLE" ? q : 0;
      } else {
        // CHIPS_RETURNED
        if (bal.tokensReturned < q) {
          throw new ConflictException("Cannot reverse: returned count is lower than entry quantity.");
        }
        update =
          src === "TABLE"
            ? {
                tokensReturned: bal.tokensReturned - q,
                tokensAtTable: bal.tokensAtTable + q,
              }
            : {
                tokensReturned: bal.tokensReturned - q,
                availableTokens: bal.availableTokens + q,
              };
        sessionDelta = src === "TABLE" ? q : 0;
      }

      const updatedBalance = await tx.playerTokenBalance.update({
        where: { userId: original.userId },
        data: update,
      });

      if (original.seatBookingId && sessionDelta !== 0) {
        const sess = await tx.tableTokenSession.findUnique({
          where: { seatBookingId: original.seatBookingId },
        });
        if (sess) {
          await tx.tableTokenSession.update({
            where: { seatBookingId: original.seatBookingId },
            data: { tokensAtTable: Math.max(0, sess.tokensAtTable + sessionDelta) },
          });
        }
      }

      const rev = await tx.tokenTransaction.create({
        data: {
          userId: original.userId,
          seatBookingId: original.seatBookingId,
          allocationId: original.allocationId,
          tableId: original.tableId,
          tableLabel: original.tableLabel,
          dealerId: request.user.id,
          reversalOfId: original.id,
          type: "REVERSAL",
          quantity: q,
          source: original.source,
          note: note ?? `Reversal of ${original.type} (${q} tokens)`,
        },
      });

      await tx.checkInAuditLog.create({
        data: {
          tableRequestId: original.seatBookingId,
          memberId: original.userId,
          actorId: request.user.id,
          actorName: request.user.fullName || "Cashier",
          action: "TOKEN_REVERSAL",
          details: `Reversed ${original.type} (${q} tokens) via entry ${rev.id}`,
        },
      });

      return { reversalId: rev.id, balance: updatedBalance };
    });

    await this.publishTokenSync();
    return { success: true, ...result };
  }

  @Get("cashier")
  @Roles("CASHIER", "DEALER", "GAME_RUNNER", "MANAGER", "ADMIN", "SUPER_ADMIN")
  async getCashierMonitoring() {
    const { startUtc, endUtc } = getIndiaTodayRangeUtc();

    const [allocations, todayAllocations, allBalances, transactions] =
      await Promise.all([
        this.prisma.tokenAllocation.findMany({
          include: {
            user: { select: { id: true, fullName: true, tokenBalance: true } },
            table: { select: { number: true, name: true } },
            receptionist: { select: { fullName: true } },
            dealer: { select: { fullName: true } },
            reconciledBy: { select: { fullName: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 250,
        }),
        this.prisma.tokenAllocation.findMany({
          where: { createdAt: { gte: startUtc, lt: endUtc } },
          select: {
            amountInr: true,
            tokensAllocated: true,
            reconciledAt: true,
          },
        }),
        this.prisma.playerTokenBalance.findMany({
          select: {
            availableTokens: true,
            tokensAtTable: true,
            tokensReturned: true,
          },
        }),
        this.prisma.tokenTransaction.findMany({
          include: {
            user: { select: { fullName: true, email: true } },
            receptionist: { select: { fullName: true } },
            dealer: { select: { fullName: true } },
            cashier: { select: { fullName: true } },
            counterpartyUser: { select: { fullName: true } },
            reversedBy: { select: { id: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 200,
        }),
      ]);

    const summary = {
      todayAmountInr: todayAllocations.reduce((s, a) => s + a.amountInr, 0),
      todayTokensAllocated: todayAllocations.reduce(
        (s, a) => s + a.tokensAllocated,
        0
      ),
      totalWithPlayers: allBalances.reduce((s, b) => s + b.availableTokens, 0),
      totalAtTables: allBalances.reduce((s, b) => s + b.tokensAtTable, 0),
      totalReturned: allBalances.reduce((s, b) => s + b.tokensReturned, 0),
      pendingReconciliation: allocations.filter((a) => !a.reconciledAt).length,
      pendingReconciliationAmountInr: allocations
        .filter((a) => !a.reconciledAt)
        .reduce((s, a) => s + a.amountInr, 0),
    };

    const records = allocations.map((a) => ({
      allocationId: a.id,
      bookingId: a.seatBookingId,
      userId: a.user.id,
      playerName: a.user.fullName,
      amountInr: a.amountInr,
      tokensAllocated: a.tokensAllocated,
      tokensUsed: a.user.tokenBalance?.tokensUsed ?? 0,
      availableTokens: a.user.tokenBalance?.availableTokens ?? 0,
      tokensAtTable: a.user.tokenBalance?.tokensAtTable ?? 0,
      tokensReturned: a.user.tokenBalance?.tokensReturned ?? 0,
      tableNumber: a.table.number,
      tableName: a.table.name,
      receptionistName: a.receptionist.fullName,
      givenByName: a.receptionist.fullName,
      givenAt: (a.givenAt ?? a.createdAt).toISOString(),
      dealerName: a.dealer?.fullName ?? null,
      paymentReference: a.paymentReference,
      reconciledAt: a.reconciledAt?.toISOString() ?? null,
      reconciledByName: a.reconciledBy?.fullName ?? null,
      createdAt: a.createdAt.toISOString(),
    }));

    return {
      conversionRateInr: TOKEN_CONVERSION_RATE_INR,
      summary,
      records,
      transactions: transactions.map((tx) => this.serializeTx(tx)),
    };
  }

  @Post("cashier/:allocationId/reconcile")
  @Roles("CASHIER")
  async reconcileAllocation(
    @Req() request: AuthRequest,
    @Param("allocationId") allocationId: string,
    @Body() body: { paymentReference?: string; note?: string }
  ) {
    assertTokenUuid(allocationId, "allocation ID");
    const existing = await this.prisma.tokenAllocation.findUnique({
      where: { id: allocationId },
    });
    if (!existing) {
      throw new NotFoundException("Token allocation not found.");
    }
    if (existing.reconciledAt) {
      throw new ConflictException("This allocation is already reconciled.");
    }

    const paymentReference =
      typeof body.paymentReference === "string"
        ? body.paymentReference.trim().slice(0, 80) || existing.paymentReference
        : existing.paymentReference;
    const note =
      typeof body.note === "string" ? body.note.trim().slice(0, 240) || null : null;

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.tokenAllocation.update({
        where: { id: allocationId },
        data: {
          reconciledAt: now,
          reconciledById: request.user.id,
          paymentReference,
        },
      });

      await tx.checkInAuditLog.create({
        data: {
          tableRequestId: existing.seatBookingId,
          memberId: existing.userId,
          actorId: request.user.id,
          actorName: request.user.fullName || "Cashier",
          action: "TOKEN_RECONCILED",
          details: `Reconciled ${existing.tokensAllocated} tokens (${existing.amountInr.toLocaleString("en-IN")})${paymentReference ? ` · Ref: ${paymentReference}` : ""}${note ? ` · ${note}` : ""}`,
        },
      });
      return row;
    });

    await this.publishTokenSync();
    return {
      success: true,
      reconciledAt: updated.reconciledAt?.toISOString() ?? null,
      paymentReference: updated.paymentReference,
    };
  }
}

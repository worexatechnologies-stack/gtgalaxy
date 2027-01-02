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
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  GameSessionResultType,
  PlayerGameRound,
  PlayerRoundOutcome,
  Prisma,
  WithdrawalCategory,
  WithdrawalMethod,
  WithdrawalStatus,
} from "@prisma/client";
import { randomUUID } from "node:crypto";
import { playingSeconds } from "./attendance";
import {
  CALL_TIME_DONE_ACTOR,
  exactCallTimeDoneAt,
  formatCallTimeLabel,
  pausedReasonFromBreak,
} from "./call-time";
import { chipsToCash } from "./chip-ratio";
import { resolveActiveDealerForTable } from "./active-dealer";
import {
  nextRoundCode,
  nextSessionResultCode,
  nextWalletTxCode,
  nextWithdrawalCode,
} from "./short-code";
import {
  FinancialAccountingService,
  generateLedgerCode,
} from "./financial-accounting.service";
import { NotificationsService } from "./notifications.service";
import { PrismaService } from "./prisma.service";
import { RealtimeService } from "./realtime.service";
import { AuthRequest, Roles, RolesGuard, SessionGuard } from "./security";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(value: string, label: string) {
  if (!UUID_REGEX.test(value)) {
    throw new BadRequestException(`Invalid ${label}.`);
  }
}

const OFFICIAL_DENOMS = new Set([50, 100, 500, 1000, 5000, 25000]);

function validateCoinBreakdown(
  raw: unknown,
  expectedChips: number
): Array<{ denomination: number; quantity: number }> | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const normalized: Array<{ denomination: number; quantity: number }> = [];
  let sum = 0;
  const seen = new Set<number>();
  for (const item of raw) {
    const denom = Number((item as { denomination?: unknown })?.denomination);
    const qty = Number((item as { quantity?: unknown })?.quantity);
    if (!OFFICIAL_DENOMS.has(denom)) {
      throw new BadRequestException("Use only official denominations: 50, 100, 500, 1000, 5000, or 25000.");
    }
    if (seen.has(denom)) {
      throw new BadRequestException(`Duplicate coin denomination ${denom}.`);
    }
    if (!Number.isInteger(qty) || qty < 0 || qty > 1_000_000) {
      throw new BadRequestException(`Invalid quantity for denomination ${denom}.`);
    }
    if (qty > 0) {
      seen.add(denom);
      normalized.push({ denomination: denom, quantity: qty });
      sum += denom * qty;
    }
  }
  if (normalized.length === 0) return null;
  if (sum !== expectedChips) {
    throw new BadRequestException(
      `Coin breakdown (${sum} chips) must exactly match withdrawal chips (${expectedChips} chips).`
    );
  }
  return normalized.sort((a, b) => a.denomination - b.denomination);
}

@Controller("api/accounting")
@UseGuards(SessionGuard, RolesGuard)
export class FinancialAccountingController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounting: FinancialAccountingService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService
  ) {}

  @Get("my")
  @Roles("PLAYER")
  async getMyStatement(
    @Req() request: AuthRequest,
    @Query("period") period?: string,
    @Query("from") from?: string,
    @Query("to") to?: string
  ) {
    const statement = await this.accounting.buildPlayerStatement(
      request.user.id,
      period,
      from,
      to
    );
    if (!statement) throw new NotFoundException("Player account not found.");
    return statement;
  }

  @Get("players/:userId")
  @Roles("PLAYER", "GAME_RUNNER", "CASHIER", "SUPER_ADMIN", "MANAGER", "ADMIN")
  async getPlayerStatement(
    @Param("userId") userId: string,
    @Req() request: AuthRequest,
    @Query("period") period?: string,
    @Query("from") from?: string,
    @Query("to") to?: string
  ) {
    assertUuid(userId, "player ID");
    if (request.user.role === "PLAYER" && request.user.id !== userId) {
      throw new ForbiddenException(
        "Players can only view their own financial statement."
      );
    }
    const statement = await this.accounting.buildPlayerStatement(
      userId,
      period,
      from,
      to
    );
    if (!statement) throw new NotFoundException("Player account not found.");
    return statement;
  }

  @Get("overview")
  @Roles("GAME_RUNNER", "CASHIER", "SUPER_ADMIN", "MANAGER", "ADMIN")
  async getOverview(
    @Query("period") period?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("search") search?: string,
    @Query("grId") grId?: string,
    @Query("cashierId") cashierId?: string,
    @Query("type") type?: string,
    @Query("status") status?: string
  ) {
    return this.accounting.buildOverview({
      period,
      from,
      to,
      search,
      grId,
      cashierId,
      type,
      status,
    });
  }

  /** Record a round-wise WIN / LOSS / DRAW result for a player (GR & Super Admin). */
  @Get("rounds")
  @Roles("GAME_RUNNER", "CASHIER", "SUPER_ADMIN", "MANAGER", "ADMIN")
  async listPlayerRounds(@Query("seatBookingId") seatBookingId?: string, @Query("playerId") playerId?: string) {
    const where: Prisma.PlayerGameRoundWhereInput = {};
    if (seatBookingId?.trim()) {
      assertUuid(seatBookingId.trim(), "booking ID");
      where.seatBookingId = seatBookingId.trim();
    }
    if (playerId?.trim()) {
      assertUuid(playerId.trim(), "player ID");
      where.playerId = playerId.trim();
    }
    const rows = await this.prisma.playerGameRound.findMany({
      where,
      include: {
        player: { select: { id: true, fullName: true, employeeId: true } },
      },
      orderBy: [{ createdAt: "desc" }, { roundNumber: "desc" }],
      take: 300,
    });
    return {
      rounds: rows.map((r) => ({
        id: r.id,
        roundCode: r.roundCode,
        seatBookingId: r.seatBookingId,
        playerId: r.playerId,
        playerCode: r.player.employeeId || `PK-${r.player.id.slice(0, 6).toUpperCase()}`,
        playerName: r.player.fullName,
        tableLabel: r.tableLabel,
        grName: r.grName,
        dealerName: r.dealerName,
        roundNumber: r.roundNumber,
        outcome: r.outcome,
        winTokens: r.winTokens,
        lossTokens: r.lossTokens,
        winAmountInr: r.winAmountInr,
        lossAmountInr: r.lossAmountInr,
        netTokens: r.netTokens,
        netAmountInr: r.netAmountInr,
        status: r.status,
        reason: r.reason,
        note: r.note,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  @Post("rounds")
  @Roles("GAME_RUNNER", "SUPER_ADMIN")
  async recordPlayerRound(
    @Req() request: AuthRequest,
    @Body()
    body: {
      seatBookingId?: string;
      outcome?: string;
      inputMode?: "INR" | "TOKENS";
      amount?: number | string;
      note?: string;
    }
  ) {
    const seatBookingId = (body.seatBookingId ?? "").trim();
    assertUuid(seatBookingId, "seat booking ID");

    const outcomeRaw = (body.outcome ?? "").trim().toUpperCase();
    if (outcomeRaw !== "WIN" && outcomeRaw !== "LOSS" && outcomeRaw !== "DRAW") {
      throw new BadRequestException("Outcome must be WIN, LOSS, or DRAW.");
    }
    const outcome = outcomeRaw as PlayerRoundOutcome;
    const inputMode = (body.inputMode ?? "INR").toUpperCase() === "TOKENS" ? "TOKENS" : "INR";
    const rawNum = Number(body.amount ?? 0);

    let amountInr = 0;
    let tokenQty = 0;
    if (outcome !== "DRAW") {
      if (!Number.isInteger(rawNum) || rawNum <= 0 || rawNum > 100_000_000) {
        throw new BadRequestException("Enter a positive whole amount or token count.");
      }
      if (inputMode === "INR") {
        if (rawNum % 100 !== 0) {
          throw new BadRequestException(
            "INR amount must be an exact multiple of 100 (100 INR = 1 token; never rounded silently)."
          );
        }
        amountInr = rawNum;
        tokenQty = rawNum / 100;
      } else {
        tokenQty = rawNum;
        amountInr = rawNum * 100;
      }
    }

    const note =
      typeof body.note === "string"
        ? body.note.replace(/\u20B9/g, "").trim().slice(0, 300) || null
        : null;
    const grName = request.user.fullName || "Game Runner (GR)";
    const now = new Date();

    const created = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          userId: string;
          tableId: string;
          tableLabel: string;
          checkedInAt: Date | null;
          checkedOutAt: Date | null;
        }>
      >`SELECT "id", "userId", "tableId", "tableLabel", "checkedInAt", "checkedOutAt" FROM "SeatBooking" WHERE "id" = ${seatBookingId}::uuid FOR UPDATE`;
      const booking = locked[0];
      if (!booking || !booking.checkedInAt) {
        throw new NotFoundException("Checked-in player session not found.");
      }
      if (booking.checkedOutAt) {
        throw new ConflictException(
          "This player is already checked out. Cannot record a round."
        );
      }

      const [playerUser, verifiedReqs, issuedRows, existingRounds, sessionWithdrawals, bal] =
        await Promise.all([
          tx.user.findUnique({
            where: { id: booking.userId },
            select: { fullName: true, employeeId: true },
          }),
          tx.chipRequest.findMany({
            where: { seatBookingId: booking.id, status: "PAYMENT_VERIFIED" },
            select: { requestedAmountInr: true },
          }),
          tx.chipIssue.findMany({
            where: { seatBookingId: booking.id },
            select: { totalChipValueInr: true },
          }),
          tx.playerGameRound.findMany({
            where: { seatBookingId: booking.id, status: "VERIFIED" },
            select: { winAmountInr: true, lossAmountInr: true },
          }),
          tx.withdrawalSettlement.findMany({
            where: {
              seatBookingId: booking.id,
              status: { in: ["PENDING", "APPROVED", "PAID_CASH", "WALLET_CREDITED", "PAID_SPLIT", "PAID"] },
            },
            select: { amountInr: true },
          }),
          this.accounting.computeAuthoritativeBalance(tx, booking.userId),
        ]);

      const playerCode =
        playerUser?.employeeId || `PK-${booking.userId.slice(0, 6).toUpperCase()}`;
      const playerName = playerUser?.fullName || "Club Member";

      const issuedTokens = issuedRows.reduce((s, i) => s + i.totalChipValueInr, 0);
      const sessionBuyInInr =
        verifiedReqs.reduce((s, r) => s + r.requestedAmountInr, 0) ||
        issuedTokens * 100;
      const sessionWinInr = existingRounds.reduce((s, r) => s + r.winAmountInr, 0);
      const sessionLossInr = existingRounds.reduce((s, r) => s + r.lossAmountInr, 0);
      const sessionCommittedWdInr = sessionWithdrawals.reduce(
        (s, w) => s + w.amountInr,
        0
      );
      const sessionBalanceInr = Math.max(
        0,
        sessionBuyInInr + sessionWinInr - sessionLossInr - sessionCommittedWdInr
      );
      const effectiveAvailableInr = Math.min(
        bal.availableBalanceInr,
        sessionBalanceInr
      );
      const effectiveAvailableTokens = Math.floor(effectiveAvailableInr / 100);

      if (sessionBuyInInr === 0 && existingRounds.length === 0) {
        throw new ConflictException(
          `${playerCode} (${playerName}) has no buy-in chips yet. Add chips and complete handover before recording rounds.`
        );
      }

      if (effectiveAvailableTokens <= 0) {
        // Ensure timer is paused if somehow still running at 0 chips
        const openBreak = await tx.attendanceBreak.findFirst({
          where: { seatBookingId: booking.id, endedAt: null },
          select: { id: true },
        });
        if (!openBreak) {
          await tx.attendanceBreak.create({
            data: {
              seatBookingId: booking.id,
              startedAt: now,
              startedById: request.user.id,
              startedByName: `${grName} (Auto · 0 Chips)`,
            },
          });
        }
        throw new ConflictException(
          `${playerCode} (${playerName}) has 0 chips left and is paused. Ask them to Add Chips (Re-Buy) or Leave the Seat.`
        );
      }

      if (outcome === "LOSS" && amountInr > effectiveAvailableInr) {
        throw new BadRequestException(
          `Loss of ${tokenQty} chips exceeds ${playerCode}'s remaining balance (${effectiveAvailableTokens} chips). Maximum loss allowed is ${effectiveAvailableTokens} chips.`
        );
      }

      const prevCount = await tx.playerGameRound.count({
        where: { seatBookingId: booking.id },
      });
      const roundNumber = prevCount + 1;
      const winAmountInr = outcome === "WIN" ? amountInr : 0;
      const lossAmountInr = outcome === "LOSS" ? amountInr : 0;
      const winTokens = outcome === "WIN" ? tokenQty : 0;
      const lossTokens = outcome === "LOSS" ? tokenQty : 0;
      const netAmountInr = winAmountInr - lossAmountInr;
      const netTokens = winTokens - lossTokens;

      const roundCode = await nextRoundCode(tx);
      const row = await tx.playerGameRound.create({
        data: {
          roundCode,
          seatBookingId: booking.id,
          playerId: booking.userId,
          tableId: booking.tableId,
          tableLabel: booking.tableLabel,
          grId: request.user.id,
          grName,
          roundNumber,
          outcome,
          winTokens,
          lossTokens,
          winAmountInr,
          lossAmountInr,
          netTokens,
          netAmountInr,
          status: "VERIFIED",
          note,
        },
      });

      await this.accounting.recordEntry(tx, {
        idempotencyKey: `rnd-${row.id}`,
        playerId: booking.userId,
        grId: request.user.id,
        grName,
        seatBookingId: booking.id,
        referenceType: "GAME_ROUND",
        referenceId: row.id,
        referenceCode: row.roundCode,
        type:
          outcome === "WIN"
            ? "GAME_WIN"
            : outcome === "LOSS"
              ? "GAME_LOSS"
              : "APPROVED_ADJUSTMENT",
        amountInr: netAmountInr,
        tokenQty: netTokens,
        status: "VERIFIED",
        note: `Round ${roundNumber} ${outcome} (${netAmountInr >= 0 ? "+" : ""}${netAmountInr} INR / ${netTokens >= 0 ? "+" : ""}${netTokens} tok)${note ? ` · ${note}` : ""}`,
        createdAt: now,
      });

      await tx.checkInAuditLog.create({
        data: {
          tableRequestId: booking.id,
          memberId: booking.userId,
          actorId: request.user.id,
          actorName: grName,
          action: "PLAYER_GAME_ROUND_RECORDED",
          details: `${row.roundCode} · Round ${roundNumber} · ${outcome} ${netAmountInr >= 0 ? "+" : ""}${netAmountInr} INR (${netTokens >= 0 ? "+" : ""}${netTokens} tok)${note ? ` · ${note}` : ""}`,
        },
      });

      const remainingBalanceInr = Math.max(0, effectiveAvailableInr + netAmountInr);
      const remainingTokens = Math.floor(remainingBalanceInr / 100);
      let pausedOutOfChips = false;

      if (remainingTokens <= 0) {
        pausedOutOfChips = true;
        const openBreak = await tx.attendanceBreak.findFirst({
          where: { seatBookingId: booking.id, endedAt: null },
          select: { id: true },
        });
        if (!openBreak) {
          await tx.attendanceBreak.create({
            data: {
              seatBookingId: booking.id,
              startedAt: now,
              startedById: request.user.id,
              startedByName: `${grName} (Auto · 0 Chips)`,
            },
          });
        }
        await tx.checkInAuditLog.create({
          data: {
            tableRequestId: booking.id,
            memberId: booking.userId,
            actorId: request.user.id,
            actorName: grName,
            action: "PLAYER_PAUSED_OUT_OF_CHIPS",
            details: `${playerCode} (${playerName}) reached 0 chips after Round #${roundNumber} (${row.roundCode}). Timer auto-paused — awaiting Re-Buy or Release Seat.`,
          },
        });
      }

      return {
        row,
        playerCode,
        playerName,
        tableLabel: booking.tableLabel,
        pausedOutOfChips,
        remainingBalanceInr,
        remainingTokens,
      };
    });

    if (created.pausedOutOfChips) {
      await this.notifications.createMany([
        {
          recipientUserId: created.row.playerId,
          category: "TOKENS",
          type: "OUT_OF_CHIPS_PAUSED",
          title: "0 Chips Left · Timer Paused",
          message: `You have 0 chips left at ${created.tableLabel}. Your play timer is paused — tell GR if you want to add chips or leave the seat.`,
          href: "/member-dashboard",
        },
        {
          recipientRole: "GAME_RUNNER",
          category: "TOKENS",
          type: "OUT_OF_CHIPS_PAUSED",
          title: `Out of Chips · ${created.playerCode} (${created.playerName})`,
          message: `${created.tableLabel}: reached 0 chips and timer auto-paused. Ask player to Add Chips or Leave Seat.`,
          href: "/gr/sessions",
        },
      ]);
    }

    this.realtime.publish("accounting.updated");
    this.realtime.publish("cashier.updated");
    if (created.pausedOutOfChips) {
      this.realtime.publish("checkin.updated");
      this.realtime.publish("attendance.updated");
      this.realtime.publish("booking.updated");
    }
    return {
      success: true,
      round: created.row,
      pausedOutOfChips: created.pausedOutOfChips,
      remainingBalanceInr: created.remainingBalanceInr,
      remainingTokens: created.remainingTokens,
    };
  }

  /** Immutable adjustment/void of a previously recorded round (requires authorization + mandatory reason). */
  @Post("rounds/:id/adjust")
  @Roles("SUPER_ADMIN", "MANAGER")
  async adjustRound(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @Body()
    body: {
      reason?: string;
      voidOnly?: boolean;
      outcome?: string;
      amountInr?: number | string;
    }
  ) {
    assertUuid(id, "round ID");
    const reason = (body.reason ?? "").replace(/\u20B9/g, "").trim().slice(0, 300);
    if (reason.length < 5) {
      throw new BadRequestException("Enter adjustment reason (min 5 characters).");
    }
    const actorName = request.user.fullName || request.user.role;
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.playerGameRound.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException("Round not found.");
      if (existing.status !== "VERIFIED") {
        throw new ConflictException(`Round ${existing.roundCode} is already ${existing.status}.`);
      }

      const voidOnly = Boolean(body.voidOnly);
      await tx.playerGameRound.update({
        where: { id: existing.id },
        data: { status: voidOnly ? "VOIDED" : "ADJUSTED", reason },
      });

      await this.accounting.recordEntry(tx, {
        idempotencyKey: `rnd-rev-${existing.id}-${now.getTime()}`,
        playerId: existing.playerId,
        grId: request.user.id,
        grName: actorName,
        seatBookingId: existing.seatBookingId,
        referenceType: "GAME_ROUND",
        referenceId: existing.id,
        referenceCode: existing.roundCode,
        type: "REVERSAL",
        amountInr: -existing.netAmountInr,
        tokenQty: -existing.netTokens,
        status: "VERIFIED",
        note: `${voidOnly ? "Voided" : "Adjusted"} ${existing.roundCode}: ${reason}`,
        createdAt: now,
      });

      let replacement: PlayerGameRound | null = null;
      if (!voidOnly) {
        const outcomeRaw = (body.outcome ?? existing.outcome).toUpperCase();
        if (outcomeRaw !== "WIN" && outcomeRaw !== "LOSS" && outcomeRaw !== "DRAW") {
          throw new BadRequestException("Outcome must be WIN, LOSS, or DRAW.");
        }
        const outcome = outcomeRaw as PlayerRoundOutcome;
        const amountInr = Number(body.amountInr ?? 0);
        if (outcome !== "DRAW" && (!Number.isInteger(amountInr) || amountInr <= 0 || amountInr % 100 !== 0)) {
          throw new BadRequestException("Replacement amount must be a positive multiple of 100 INR.");
        }
        const winAmountInr = outcome === "WIN" ? amountInr : 0;
        const lossAmountInr = outcome === "LOSS" ? amountInr : 0;
        const winTokens = Math.floor(winAmountInr / 100);
        const lossTokens = Math.floor(lossAmountInr / 100);
        const replacementCode = await nextRoundCode(tx);
        replacement = await tx.playerGameRound.create({
          data: {
            roundCode: replacementCode,
            seatBookingId: existing.seatBookingId,
            playerId: existing.playerId,
            tableId: existing.tableId,
            tableLabel: existing.tableLabel,
            grId: request.user.id,
            grName: actorName,
            roundNumber: existing.roundNumber,
            outcome,
            winTokens,
            lossTokens,
            winAmountInr,
            lossAmountInr,
            netTokens: winTokens - lossTokens,
            netAmountInr: winAmountInr - lossAmountInr,
            status: "VERIFIED",
            adjustmentOfId: existing.id,
            reason,
          },
        });
        await this.accounting.recordEntry(tx, {
          idempotencyKey: `rnd-adj-${replacement.id}`,
          playerId: existing.playerId,
          grId: request.user.id,
          grName: actorName,
          seatBookingId: existing.seatBookingId,
          referenceType: "GAME_ROUND",
          referenceId: replacement.id,
          referenceCode: replacement.roundCode,
          type: "APPROVED_ADJUSTMENT",
          amountInr: replacement.netAmountInr,
          tokenQty: replacement.netTokens,
          status: "VERIFIED",
          note: `Replacement for ${existing.roundCode}: ${reason}`,
          createdAt: now,
        });
      }
      return { voided: existing.roundCode, replacement };
    });

    this.realtime.publish("accounting.updated");
    return { success: true, ...result };
  }

  /** Legacy/Session-level opening & closing verification (kept intact). */
  @Get("game-sessions")
  @Roles("GAME_RUNNER", "CASHIER", "SUPER_ADMIN", "MANAGER", "ADMIN")
  async listGameSessions(
    @Query("seatBookingId") seatBookingId?: string,
    @Query("playerId") playerId?: string
  ) {
    const where: Prisma.GameSessionResultWhereInput = {};
    if (seatBookingId?.trim()) {
      assertUuid(seatBookingId.trim(), "booking ID");
      where.seatBookingId = seatBookingId.trim();
    }
    if (playerId?.trim()) {
      assertUuid(playerId.trim(), "player ID");
      where.playerId = playerId.trim();
    }

    const [sessions, activeBookings] = await Promise.all([
      this.prisma.gameSessionResult.findMany({
        where,
        include: {
          player: { select: { id: true, fullName: true, employeeId: true, profilePhotoUrl: true } },
        },
        orderBy: { verifiedAt: "desc" },
        take: 250,
      }),
      this.prisma.seatBooking.findMany({
        where: { checkedInAt: { not: null }, checkedOutAt: null },
        include: {
          user: {
            select: { id: true, fullName: true, employeeId: true, phone: true, profilePhotoUrl: true },
          },
          chairs: {
            select: { chairLabel: true },
            orderBy: { chairLabel: "asc" },
          },
          breaks: {
            select: { id: true, startedAt: true, endedAt: true, startedByName: true },
            orderBy: { startedAt: "asc" },
          },
          chipRequests: {
            where: { status: { in: ["PENDING", "PAYMENT_VERIFIED"] } },
            select: {
              requestedAmountInr: true,
              totalChipValueInr: true,
              status: true,
              chipIssue: { select: { id: true } },
            },
          },
          chipIssues: { select: { totalChipValueInr: true, grHandedAt: true } },
          chipReturns: { where: { status: "CLOSED" }, select: { countedTotalInr: true } },
          withdrawals: {
            where: { status: { in: ["PENDING", "APPROVED", "PAID_CASH", "WALLET_CREDITED", "PAID_SPLIT", "PAID"] } },
            select: { category: true, amountInr: true },
          },
          playerGameRounds: {
            where: { status: "VERIFIED" },
            orderBy: { roundNumber: "asc" },
          },
          gameSessionResults: {
            where: { status: "VERIFIED" },
            orderBy: { verifiedAt: "desc" },
          },
        },
        orderBy: [{ checkedOutAt: "asc" }, { checkedInAt: "desc" }],
        take: 150,
      }),
    ]);

    const enrichedBookings = await Promise.all(
      activeBookings.map(async (b) => {
        const bal = await this.accounting.computeAuthoritativeBalance(this.prisma, b.userId);
        const issuedTokens = b.chipIssues.reduce((s, i) => s + i.totalChipValueInr, 0);
        const returnedTokens = b.chipReturns.reduce((s, r) => s + (r.countedTotalInr ?? 0), 0);
        const verifiedReqs = b.chipRequests.filter((r) => r.status === "PAYMENT_VERIFIED");
        const pendingRebuys = b.chipRequests.filter(
          (r) => r.status === "PENDING" || (r.status === "PAYMENT_VERIFIED" && !r.chipIssue)
        );
        const pendingHandovers = b.chipIssues.filter((i) => !i.grHandedAt);

        const sessionBuyInInr =
          verifiedReqs.reduce((s, r) => s + r.requestedAmountInr, 0) || issuedTokens * 100;
        const sessionWinInr = b.playerGameRounds.reduce((s, r) => s + r.winAmountInr, 0);
        const sessionLossInr = b.playerGameRounds.reduce((s, r) => s + r.lossAmountInr, 0);
        const sessionCommittedWdInr = b.withdrawals.reduce((s, w) => s + w.amountInr, 0);
        const sessionBalanceInr = Math.max(
          0,
          sessionBuyInInr + sessionWinInr - sessionLossInr - sessionCommittedWdInr
        );
        const effectiveAvailableInr = Math.min(bal.availableBalanceInr, sessionBalanceInr);
        const effectiveAvailableTokens = Math.floor(effectiveAvailableInr / 100);
        const sessionProfitWithdrawn = b.withdrawals
          .filter((w) => w.category === "PROFIT_ONLY" || w.category === "VERIFIED_WINNINGS")
          .reduce((s, w) => s + w.amountInr, 0);
        const sessionEligibleProfitInr = Math.max(
          0,
          Math.min(
            effectiveAvailableInr,
            Math.max(0, sessionWinInr - sessionLossInr) - sessionProfitWithdrawn
          )
        );
        const now = new Date();
        // Auto-pause if Call Time expired while active
        const doneAt = exactCallTimeDoneAt(b.seatInAt, b.breaks, b.plannedMinutes, now);
        if (doneAt && !b.checkedOutAt) {
          const autoBreak = await this.prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT "id" FROM "SeatBooking" WHERE "id" = ${b.id}::uuid FOR UPDATE`;
            const existingBreaks = await tx.attendanceBreak.findMany({
              where: { seatBookingId: b.id },
              select: { startedAt: true, endedAt: true },
              orderBy: { startedAt: "asc" },
            });
            const exact = exactCallTimeDoneAt(b.seatInAt, existingBreaks, b.plannedMinutes, now);
            if (!exact) return null;
            return tx.attendanceBreak.create({
              data: {
                id: randomUUID(),
                seatBookingId: b.id,
                startedAt: exact,
                startedByName: CALL_TIME_DONE_ACTOR,
              },
              select: { id: true, startedAt: true, endedAt: true, startedByName: true },
            });
          });
          if (autoBreak) {
            b.breaks.push(autoBreak);
            const label = formatCallTimeLabel(b.plannedMinutes);
            await this.notifications.createMany([
              {
                recipientRole: "GAME_RUNNER",
                category: "SEATING",
                type: "CALL_TIME_DONE",
                title: `Call Time Done · ${b.user.fullName}`,
                message: `${b.user.employeeId || `PK-${b.user.id.slice(0, 6).toUpperCase()}`} (${b.user.fullName}) finished ${label} call time at ${b.tableLabel}. Timer paused — extend timer or check chips & quit.`,
                href: "/gr/sessions",
              },
              {
                recipientUserId: b.user.id,
                category: "SEATING",
                type: "CALL_TIME_DONE",
                title: `Call Time Complete (${label})`,
                message: `Your ${label} call time at ${b.tableLabel} is complete and your timer is paused.`,
                href: "/member-dashboard",
              },
            ]);
          }
        }
        const activeBreak = b.breaks.find((br) => !br.endedAt) ?? null;
        const playSeconds = playingSeconds(b.seatInAt, b.checkedOutAt, b.breaks, now);
        const callTimeDone = Boolean(
          b.plannedMinutes && b.plannedMinutes > 0 && playSeconds >= b.plannedMinutes * 60
        );
        const remainingSeconds =
          b.plannedMinutes && b.plannedMinutes > 0
            ? Math.max(0, b.plannedMinutes * 60 - playSeconds)
            : null;
        const waitingForChips = sessionBuyInInr === 0 && b.playerGameRounds.length === 0;
        const outOfChips = !waitingForChips && effectiveAvailableTokens <= 0;
        const latestVerified = b.gameSessionResults[0] ?? null;
        return {
          seatBookingId: b.id,
          playerId: b.user.id,
          playerCode: b.user.employeeId || `PK-${b.user.id.slice(0, 6).toUpperCase()}`,
          playerName: b.user.fullName,
          phone: b.user.phone ?? "",
          profilePhotoUrl: b.user.profilePhotoUrl,
          zone: b.zone,
          tableId: b.tableId,
          tableLabel: b.tableLabel,
          chairs: b.chairs.map((c) => c.chairLabel),
          checkedInAt: b.checkedInAt?.toISOString() ?? null,
          seatInAt: b.seatInAt?.toISOString() ?? null,
          plannedMinutes: b.plannedMinutes ?? null,
          playSeconds,
          remainingSeconds,
          callTimeDone,
          pausedReason: pausedReasonFromBreak(activeBreak),
          checkedOutAt: b.checkedOutAt?.toISOString() ?? null,
          onBreak: Boolean(activeBreak),
          activeBreakStartedAt: activeBreak?.startedAt.toISOString() ?? null,
          activeBreakByName: activeBreak?.startedByName ?? null,
          waitingForChips,
          outOfChips,
          pendingRebuyCount: pendingRebuys.length,
          pendingRebuyTokens: pendingRebuys.reduce((s, r) => s + r.totalChipValueInr, 0),
          pendingHandoverCount: pendingHandovers.length,
          pendingHandoverTokens: pendingHandovers.reduce((s, i) => s + i.totalChipValueInr, 0),
          suggestedOpeningTokens: issuedTokens,
          suggestedClosingTokens: returnedTokens,
          roundsCount: b.playerGameRounds.length,
          roundsWinInr: sessionWinInr,
          roundsLossInr: sessionLossInr,
          availableBalanceInr: effectiveAvailableInr,
          availableTokens: effectiveAvailableTokens,
          eligibleProfitOnlyInr: sessionEligibleProfitInr,
          totalInvestedInr: sessionBuyInInr,
          lifetimeInvestedInr: bal.totalDepositsInr,
          hasVerifiedResult: Boolean(latestVerified),
          latestResult: latestVerified
            ? { ...latestVerified, verifiedAt: latestVerified.verifiedAt.toISOString() }
            : null,
        };
      })
    );

    return {
      sessions: sessions.map((s) => ({
        id: s.id,
        sessionCode: s.sessionCode,
        seatBookingId: s.seatBookingId,
        playerId: s.playerId,
        playerCode: s.player.employeeId || `PK-${s.player.id.slice(0, 6).toUpperCase()}`,
        playerName: s.player.fullName,
        profilePhotoUrl: s.player.profilePhotoUrl,
        tableLabel: s.tableLabel,
        grId: s.grId,
        grName: s.grName,
        dealerName: s.dealerName,
        openingTokens: s.openingTokens,
        closingTokens: s.closingTokens,
        netTokens: s.netTokens,
        netResultInr: s.netResultInr,
        resultType: s.resultType,
        status: s.status,
        note: s.note,
        verifiedAt: s.verifiedAt.toISOString(),
      })),
      bookings: enrichedBookings,
    };
  }

  @Post("game-sessions")
  @Roles("GAME_RUNNER", "SUPER_ADMIN")
  async verifyGameSession(
    @Req() request: AuthRequest,
    @Body()
    body: {
      seatBookingId?: string;
      openingTokens?: number | string;
      closingTokens?: number | string;
      note?: string;
      replacePrevious?: boolean;
    }
  ) {
    const seatBookingId = (body.seatBookingId ?? "").trim();
    assertUuid(seatBookingId, "seat booking ID");
    const openingTokens = Number(body.openingTokens);
    const closingTokens = Number(body.closingTokens);
    if (!Number.isInteger(openingTokens) || openingTokens < 0 || openingTokens > 10_000_000) {
      throw new BadRequestException("Opening tokens must be a whole number >= 0.");
    }
    if (!Number.isInteger(closingTokens) || closingTokens < 0 || closingTokens > 10_000_000) {
      throw new BadRequestException("Closing tokens must be a whole number >= 0.");
    }
    const note =
      typeof body.note === "string"
        ? body.note.replace(/\u20B9/g, "").trim().slice(0, 320) || null
        : null;
    const replacePrevious = Boolean(body.replacePrevious);
    const grName = request.user.fullName || "Game Runner (GR)";
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string; userId: string; tableId: string; tableLabel: string; checkedInAt: Date | null }>
      >`SELECT "id", "userId", "tableId", "tableLabel", "checkedInAt" FROM "SeatBooking" WHERE "id" = ${seatBookingId}::uuid FOR UPDATE`;
      const booking = locked[0];
      if (!booking || !booking.checkedInAt) {
        throw new NotFoundException("Checked-in seat booking not found.");
      }

      const existingVerified = await tx.gameSessionResult.findFirst({
        where: { seatBookingId: booking.id, status: "VERIFIED" },
        orderBy: { verifiedAt: "desc" },
      });
      if (existingVerified && !replacePrevious) {
        throw new ConflictException(
          `Session result ${existingVerified.sessionCode} is already verified. Enable 'Replace Previous Result' with a reason.`
        );
      }
      if (existingVerified && (!note || note.length < 5)) {
        throw new BadRequestException("Enter a reason (min 5 chars) when replacing a verified result.");
      }

      const netTokens = closingTokens - openingTokens;
      const netResultInr = chipsToCash(netTokens);
      const resultType: GameSessionResultType =
        netTokens > 0 ? "PROFIT" : netTokens < 0 ? "LOSS" : "NO_PROFIT_NO_LOSS";

      const sessionCode = await nextSessionResultCode(tx);
      const created = await tx.gameSessionResult.create({
        data: {
          sessionCode,
          seatBookingId: booking.id,
          playerId: booking.userId,
          tableId: booking.tableId,
          tableLabel: booking.tableLabel,
          grId: request.user.id,
          grName,
          openingTokens,
          closingTokens,
          netTokens,
          netResultInr,
          resultType,
          status: "VERIFIED",
          note,
          verifiedAt: now,
        },
      });

      if (existingVerified) {
        await tx.gameSessionResult.update({
          where: { id: existingVerified.id },
          data: { status: "SUPERSEDED", supersededById: created.id },
        });
      }

      await this.accounting.recordEntry(tx, {
        idempotencyKey: `gs-verified-${created.id}`,
        playerId: booking.userId,
        grId: request.user.id,
        grName,
        seatBookingId: booking.id,
        referenceType: "GAME_SESSION",
        referenceId: created.id,
        referenceCode: created.sessionCode,
        type: "GAME_RESULT_VERIFIED",
        amountInr: netResultInr,
        tokenQty: netTokens,
        status: "VERIFIED",
        note: `Opening ${openingTokens} -> Closing ${closingTokens} (${resultType})${note ? ` · ${note}` : ""}`,
        createdAt: now,
      });

      return created;
    });

    this.realtime.publish("accounting.updated");
    this.realtime.publish("cashier.updated");
    return { success: true, session: result };
  }

  /** List withdrawal settlements across all statuses. */
  @Get("withdrawals")
  @Roles("GAME_RUNNER", "CASHIER", "SUPER_ADMIN", "MANAGER", "ADMIN")
  async listWithdrawals(
    @Query("status") statusParam?: string,
    @Query("category") categoryParam?: string,
    @Query("search") searchParam?: string
  ) {
    const where: Prisma.WithdrawalSettlementWhereInput = {};
    if (statusParam && statusParam !== "ALL") {
      const valid = Object.values(WithdrawalStatus) as string[];
      if (valid.includes(statusParam)) where.status = statusParam as WithdrawalStatus;
    }
    if (categoryParam && categoryParam !== "ALL") {
      const valid = Object.values(WithdrawalCategory) as string[];
      if (valid.includes(categoryParam)) where.category = categoryParam as WithdrawalCategory;
    }

    const [rows, compliance] = await Promise.all([
      this.prisma.withdrawalSettlement.findMany({
        where,
        include: {
          user: {
            select: { id: true, fullName: true, employeeId: true, phone: true, profilePhotoUrl: true },
          },
          chipReturn: { select: { returnCode: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 300,
      }),
      this.prisma.chipVaultCompliance.findUnique({ where: { id: "default" } }),
    ]);

    const q = (searchParam ?? "").trim().toLowerCase();
    const uniquePlayerIds = Array.from(new Set(rows.map((w) => w.user.id)));
    const balMap = new Map<string, Awaited<ReturnType<FinancialAccountingService["computeAuthoritativeBalance"]>>>();
    await Promise.all(
      uniquePlayerIds.map(async (pid) => {
        const snap = await this.accounting.computeAuthoritativeBalance(this.prisma, pid);
        balMap.set(pid, snap);
      })
    );

    const mapped = rows
      .map((w) => {
        const snap = balMap.get(w.user.id);
        return {
          id: w.id,
          settlementCode: w.settlementCode,
          playerId: w.user.id,
          playerCode: w.user.employeeId || `PK-${w.user.id.slice(0, 6).toUpperCase()}`,
          playerName: w.user.fullName,
          playerPhone: w.user.phone ?? "",
          profilePhotoUrl: w.user.profilePhotoUrl,
          seatBookingId: w.seatBookingId,
          chipReturnCode: w.chipReturn?.returnCode ?? null,
          category: w.category,
          paymentMethod: w.paymentMethod,
          tokenQty: w.tokenQty,
          amountInr: w.amountInr,
          originalInvestmentInr: snap?.totalDepositsInr ?? 0,
          winningAmountInr: Math.max(0, snap?.netProfitLossInr ?? 0),
          returnedChipBreakdown: Array.isArray(w.returnedChipBreakdown)
            ? (w.returnedChipBreakdown as Array<{ denomination: number; quantity: number }>)
            : [],
          cashReceivedFromGrInr: w.cashReceivedFromGrInr,
          cashPaidToPlayerInr: w.cashPaidToPlayerInr,
          walletCreditedInr: w.walletCreditedInr,
          requestedCashTokens:
            w.requestedCashTokens ??
            (w.paymentMethod === "WALLET" ? 0 : w.tokenQty),
          requestedWalletTokens:
            w.requestedWalletTokens ??
            (w.paymentMethod === "WALLET" ? w.tokenQty : 0),
          requestedCashInr:
            (w.requestedCashTokens ?? (w.paymentMethod === "WALLET" ? 0 : w.tokenQty)) * 100,
          requestedWalletInr:
            (w.requestedWalletTokens ?? (w.paymentMethod === "WALLET" ? w.tokenQty : 0)) * 100,
          walletTxId: w.walletTxId,
          remainingBalanceAfterInr: w.remainingBalanceAfterInr,
          status: w.status,
          paymentReference: w.paymentReference,
          failureReason: w.failureReason,
          grName: w.grName,
          cashierName: w.cashierName,
          approvedByName: w.approvedByName,
          note: w.note,
          createdAt: w.createdAt.toISOString(),
          approvedAt: w.approvedAt?.toISOString() ?? null,
          paidAt: w.paidAt?.toISOString() ?? null,
          failedAt: w.failedAt?.toISOString() ?? null,
          rejectedAt: w.rejectedAt?.toISOString() ?? null,
          sessionClosedAt: w.sessionClosedAt?.toISOString() ?? null,
        };
      })
      .filter((w) => {
        if (!q) return true;
        return (
          w.settlementCode.toLowerCase().includes(q) ||
          w.playerName.toLowerCase().includes(q) ||
          w.playerCode.toLowerCase().includes(q) ||
          (w.paymentReference ?? "").toLowerCase().includes(q)
        );
      });

    return {
      cashRedemptionEnabled: true,
      complianceNote: Boolean(compliance?.cashRedemptionEnabled),
      summary: {
        pendingCount: mapped.filter((m) => m.status === "PENDING").length,
        approvedCount: mapped.filter((m) => m.status === "APPROVED").length,
        paidCashCount: mapped.filter((m) => m.status === "PAID_CASH" || m.status === "PAID").length,
        walletCreditedCount: mapped.filter((m) => m.status === "WALLET_CREDITED").length,
        paidSplitCount: mapped.filter((m) => m.status === "PAID_SPLIT").length,
        failedCount: mapped.filter((m) => m.status === "FAILED").length,
        pendingAmountInr: mapped
          .filter((m) => m.status === "PENDING" || m.status === "APPROVED")
          .reduce((s, m) => s + m.amountInr, 0),
        paidCashAmountInr: mapped.reduce((s, m) => {
          if (m.status === "PAID_CASH" || m.status === "PAID") return s + m.amountInr;
          if (m.status === "PAID_SPLIT") return s + (m.cashPaidToPlayerInr ?? 0);
          return s;
        }, 0),
        walletCreditedAmountInr: mapped.reduce((s, m) => {
          if (m.status === "WALLET_CREDITED") return s + m.amountInr;
          if (m.status === "PAID_SPLIT") return s + (m.walletCreditedInr ?? 0);
          return s;
        }, 0),
        paidAmountInr: mapped
          .filter(
            (m) =>
              m.status === "PAID_CASH" ||
              m.status === "WALLET_CREDITED" ||
              m.status === "PAID_SPLIT" ||
              m.status === "PAID"
          )
          .reduce((s, m) => s + m.amountInr, 0),
        failedAmountInr: mapped
          .filter((m) => m.status === "FAILED")
          .reduce((s, m) => s + m.amountInr, 0),
      },
      withdrawals: mapped,
    };
  }

  /**
   * Create checkout withdrawal request:
   * - PROFIT_ONLY: withdraws only eligible verified net profit; keeps original investment & session open.
   * - FULL_BALANCE: withdraws the complete verified available balance; closes active session on settlement.
   * - Payment methods: CASH (physical cash payout) or WALLET (separate club wallet credit).
   */
  @Post("withdrawals")
  @Roles("GAME_RUNNER", "CASHIER", "SUPER_ADMIN")
  async createWithdrawal(
    @Req() request: AuthRequest,
    @Body()
    body: {
      playerId?: string;
      seatBookingId?: string;
      category?: string;
      paymentMethod?: string;
      tokenQty?: number | string;
      amountInr?: number | string;
      walletTokens?: number | string;
      cashTokens?: number | string;
      returnedChipBreakdown?: Array<{ denomination?: number | string; quantity?: number | string }>;
      bonusChips?: number | string;
      bonusReason?: string;
      note?: string;
      idempotencyKey?: string;
    }
  ) {
    const playerId = (body.playerId ?? "").trim();
    assertUuid(playerId, "player ID");

    // Optional bonus during Off Loading: STRICTLY GAME_RUNNER or SUPER_ADMIN (never Cashier)
    const rawBonusChips =
      body.bonusChips !== undefined && body.bonusChips !== ""
        ? Number(body.bonusChips)
        : 0;
    const bonusChips = Number.isFinite(rawBonusChips) ? Math.floor(rawBonusChips) : NaN;
    if (Number.isNaN(bonusChips) || bonusChips < 0 || bonusChips > 10_000) {
      throw new BadRequestException("Bonus chips must be a whole number between 0 and 10,000.");
    }
    if (
      bonusChips > 0 &&
      request.user.role !== "GAME_RUNNER" &&
      request.user.role !== "SUPER_ADMIN"
    ) {
      throw new ForbiddenException("Only GR or Super Admin can add a bonus during Off Loading.");
    }
    const bonusReason =
      typeof body.bonusReason === "string"
        ? body.bonusReason.replace(/\u20B9/g, "").trim().slice(0, 200)
        : "";
    if (bonusChips > 0 && bonusReason.length < 3) {
      throw new BadRequestException("Enter a short reason for the bonus (min 3 characters).");
    }

    const catRaw = (body.category ?? "PROFIT_ONLY").trim().toUpperCase();
    const category: WithdrawalCategory =
      catRaw === "FULL_BALANCE"
        ? WithdrawalCategory.FULL_BALANCE
        : catRaw === "PROFIT_ONLY"
          ? WithdrawalCategory.PROFIT_ONLY
          : catRaw === "VERIFIED_WINNINGS"
            ? WithdrawalCategory.VERIFIED_WINNINGS
            : WithdrawalCategory.REMAINING_BALANCE;

    const methodRaw = (body.paymentMethod ?? "CASH").trim().toUpperCase();
    let requestedMethod: WithdrawalMethod =
      methodRaw === "SPLIT"
        ? WithdrawalMethod.SPLIT
        : methodRaw === "WALLET"
          ? WithdrawalMethod.WALLET
          : methodRaw === "UPI"
            ? WithdrawalMethod.UPI
            : methodRaw === "BANK_TRANSFER"
              ? WithdrawalMethod.BANK_TRANSFER
              : WithdrawalMethod.CASH;

    const seatBookingId = body.seatBookingId?.trim() || null;
    if (seatBookingId) assertUuid(seatBookingId, "seat booking ID");

    const note =
      typeof body.note === "string"
        ? body.note.replace(/\u20B9/g, "").trim().slice(0, 320) || null
        : null;
    const idempotencyKey =
      (body.idempotencyKey ?? "").trim() || `wd-req-${randomUUID()}`;
    const actorName = request.user.fullName || request.user.role;
    const now = new Date();

    const created = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.withdrawalSettlement.findUnique({ where: { idempotencyKey } });
      if (existing) return existing;

      // Serialize concurrent withdrawals for this player
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${playerId}::uuid FOR UPDATE`;

      const bal = await this.accounting.computeAuthoritativeBalance(tx, playerId);

      // Block FULL_BALANCE checkout if unreconciled pending chip returns exist
      if (category === "FULL_BALANCE") {
        const openReturns = await tx.chipReturnRequest.count({
          where: {
            userId: playerId,
            status: { in: ["PENDING_COUNT", "DISCREPANCY_HOLD"] },
          },
        });
        if (openReturns > 0) {
          throw new ConflictException(
            `Cannot request FULL_BALANCE checkout while ${openReturns} physical chip return(s) remain unreconciled.`
          );
        }
      }

      let eligibleProfitCapInr = bal.eligibleProfitOnlyInr;
      if (seatBookingId && (category === "PROFIT_ONLY" || category === "VERIFIED_WINNINGS")) {
        const [sessRounds, sessWd] = await Promise.all([
          tx.playerGameRound.findMany({
            where: { seatBookingId, status: "VERIFIED" },
            select: { winAmountInr: true, lossAmountInr: true },
          }),
          tx.withdrawalSettlement.aggregate({
            where: {
              seatBookingId,
              category: { in: ["PROFIT_ONLY", "VERIFIED_WINNINGS"] },
              status: { in: ["PENDING", "APPROVED", "PAID_CASH", "WALLET_CREDITED", "PAID_SPLIT", "PAID"] },
            },
            _sum: { amountInr: true },
          }),
        ]);
        const sessWins = sessRounds.reduce((s, r) => s + r.winAmountInr, 0);
        const sessLosses = sessRounds.reduce((s, r) => s + r.lossAmountInr, 0);
        const sessProfitWd = sessWd._sum.amountInr ?? 0;
        eligibleProfitCapInr = Math.max(
          0,
          Math.min(
            bal.availableBalanceInr,
            Math.max(0, sessWins - sessLosses) - sessProfitWd
          )
        );
      }

      let amountInr = 0;
      let tokenQty = 0;
      if (category === "FULL_BALANCE") {
        if (bal.availableBalanceInr <= 0) {
          throw new ConflictException("Player has 0 available balance for FULL_BALANCE withdrawal.");
        }
        amountInr = bal.availableBalanceInr;
        tokenQty = Math.floor(amountInr / 100);
      } else {
        const rawTok = body.tokenQty !== undefined ? Number(body.tokenQty) : NaN;
        const rawAmt = body.amountInr !== undefined ? Number(body.amountInr) : NaN;
        if (Number.isInteger(rawAmt) && rawAmt > 0) {
          if (rawAmt % 100 !== 0) {
            throw new BadRequestException("Withdrawal amount must be an exact multiple of 100 INR.");
          }
          amountInr = rawAmt;
          tokenQty = rawAmt / 100;
        } else if (Number.isInteger(rawTok) && rawTok > 0) {
          tokenQty = rawTok;
          amountInr = rawTok * 100;
        } else if (category === "PROFIT_ONLY") {
          amountInr = eligibleProfitCapInr;
          tokenQty = Math.floor(amountInr / 100);
        } else {
          throw new BadRequestException("Enter a valid positive withdrawal amount or token count.");
        }

        if (amountInr <= 0) {
          throw new ConflictException("No eligible balance/profit available for this withdrawal.");
        }
        if (amountInr > bal.availableBalanceInr) {
          throw new ConflictException(
            `Requested withdrawal (${amountInr.toLocaleString("en-IN")}) exceeds available balance (${bal.availableBalanceInr.toLocaleString("en-IN")}).`
          );
        }
        if (category === "PROFIT_ONLY" || category === "VERIFIED_WINNINGS") {
          if (amountInr > eligibleProfitCapInr) {
            throw new ConflictException(
              `Requested profit withdrawal (${amountInr.toLocaleString("en-IN")}) exceeds remaining eligible verified profit (${eligibleProfitCapInr.toLocaleString("en-IN")}). Profit already withdrawn cannot be withdrawn again.`
            );
          }
        }
      }

      const validatedBreakdown = validateCoinBreakdown(
        body.returnedChipBreakdown,
        tokenQty
      );

      // Compute & validate Cash Refund vs Keep in Wallet split
      let requestedCashTokens = requestedMethod === "WALLET" ? 0 : tokenQty;
      let requestedWalletTokens = requestedMethod === "WALLET" ? tokenQty : 0;
      let paymentMethod: WithdrawalMethod = requestedMethod;

      if (
        requestedMethod === "SPLIT" ||
        body.walletTokens !== undefined ||
        body.cashTokens !== undefined
      ) {
        const wTok = Number(body.walletTokens ?? 0);
        const cTok = Number(body.cashTokens ?? 0);
        if (!Number.isInteger(wTok) || !Number.isInteger(cTok) || wTok < 0 || cTok < 0) {
          throw new BadRequestException(
            "Wallet Tokens and Cash Refund Tokens must be non-negative whole numbers."
          );
        }
        if (wTok + cTok !== tokenQty) {
          throw new BadRequestException(
            `Wallet Tokens (${wTok}) + Cash Refund Tokens (${cTok}) = ${wTok + cTok}, which must exactly equal Total Returned Tokens (${tokenQty}).`
          );
        }
        requestedWalletTokens = wTok;
        requestedCashTokens = cTok;
        // Auto-route pure splits cleanly to keep cash/wallet rules airtight
        if (wTok === 0) paymentMethod = WithdrawalMethod.CASH;
        else if (cTok === 0) paymentMethod = WithdrawalMethod.WALLET;
        else paymentMethod = WithdrawalMethod.SPLIT;
      }

      const remainingAfter = Math.max(0, bal.availableBalanceInr - amountInr);
      const settlementCode = await nextWithdrawalCode(tx);
      const row = await tx.withdrawalSettlement.create({
        data: {
          settlementCode,
          idempotencyKey,
          userId: playerId,
          seatBookingId,
          grId: request.user.role === "GAME_RUNNER" ? request.user.id : null,
          grName: request.user.role === "GAME_RUNNER" ? actorName : null,
          cashierId: request.user.role === "CASHIER" ? request.user.id : null,
          cashierName: request.user.role === "CASHIER" ? actorName : null,
          category,
          paymentMethod,
          tokenQty,
          amountInr,
          requestedCashTokens,
          requestedWalletTokens,
          remainingBalanceAfterInr: remainingAfter,
          returnedChipBreakdown: validatedBreakdown
            ? (validatedBreakdown as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          status: "PENDING",
          note,
        },
      });

      await this.accounting.recordEntry(tx, {
        idempotencyKey: `wd-req-${row.id}`,
        playerId,
        grId: row.grId,
        grName: row.grName,
        cashierId: row.cashierId,
        cashierName: row.cashierName,
        seatBookingId,
        referenceType: "WITHDRAWAL",
        referenceId: row.id,
        referenceCode: row.settlementCode,
        type:
          category === "PROFIT_ONLY" || category === "VERIFIED_WINNINGS"
            ? "PROFIT_WITHDRAWAL"
            : category === "FULL_BALANCE"
              ? "FULL_BALANCE_WITHDRAWAL"
              : "WITHDRAWAL_REQUESTED",
        amountInr,
        tokenQty,
        paymentMethod: row.paymentMethod,
        status: "PENDING",
        note: `${category} (${row.paymentMethod}${row.paymentMethod === "SPLIT" ? ` · ${row.requestedWalletTokens ?? 0}W / ${row.requestedCashTokens ?? 0}C` : ""}) · Remaining after: ${remainingAfter.toLocaleString("en-IN")} INR${note ? ` · ${note}` : ""}`,
        createdAt: now,
      });

      if (bonusChips > 0) {
        const bonusInr = bonusChips * 100;
        const bk = seatBookingId
          ? await tx.seatBooking.findUnique({
              where: { id: seatBookingId },
              select: { tableLabel: true },
            })
          : null;
        const createdBonus = await tx.playerBonus.create({
          data: {
            userId: playerId,
            seatBookingId,
            amountInr: bonusInr,
            bonusType: "MANUAL",
            reason: `Off Loading (${row.settlementCode}): ${bonusReason}`,
            tableLabel: bk?.tableLabel ?? null,
            issuedById: request.user.id,
            issuedByName: actorName,
            issuedByRole: request.user.role,
          },
        });
        await this.accounting.recordEntry(tx, {
          idempotencyKey: `bonus-${createdBonus.id}`,
          playerId,
          grId: request.user.role === "GAME_RUNNER" ? request.user.id : null,
          grName: request.user.role === "GAME_RUNNER" ? actorName : null,
          cashierId: request.user.role === "SUPER_ADMIN" ? request.user.id : null,
          cashierName: request.user.role === "SUPER_ADMIN" ? actorName : null,
          seatBookingId,
          referenceType: "BONUS",
          referenceId: createdBonus.id,
          referenceCode: `BN-${createdBonus.id.slice(0, 6).toUpperCase()}`,
          type: "BONUS_CREDITED",
          amountInr: bonusInr,
          tokenQty: bonusChips,
          status: "COMPLETED",
          note: `Off Loading bonus (${row.settlementCode}): ${bonusReason}`,
          createdAt: now,
        });
      }

      return row;
    });

    await this.notifications.createMany([
      {
        recipientRole: "CASHIER",
        category: "TOKENS",
        type: "WITHDRAWAL_REQUESTED",
        title: `Settlement ${created.settlementCode} · ${created.amountInr.toLocaleString("en-IN")} (${created.paymentMethod})`,
        message: `${created.category.replaceAll("_", " ")} (${created.tokenQty} tokens) awaiting Cashier settlement.`,
        href: "/cashier/statements",
      },
    ]);

    this.realtime.publish("accounting.updated");
    this.realtime.publish("cashier.updated");
    return { success: true, withdrawal: created };
  }

  @Post("withdrawals/:id/approve")
  @Roles("CASHIER", "MANAGER", "SUPER_ADMIN")
  async approveWithdrawal(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @Body() body?: { note?: string }
  ) {
    assertUuid(id, "withdrawal ID");
    const actorName = request.user.fullName || request.user.role;
    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; status: WithdrawalStatus; settlementCode: string; userId: string; amountInr: number; tokenQty: number; paymentMethod: string; seatBookingId: string | null }>>`SELECT "id", "status", "settlementCode", "userId", "amountInr", "tokenQty", "paymentMethod", "seatBookingId" FROM "WithdrawalSettlement" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const row = locked[0];
      if (!row) throw new NotFoundException("Withdrawal not found.");
      if (row.status !== "PENDING") {
        throw new ConflictException(`Cannot approve withdrawal in status ${row.status}.`);
      }
      const saved = await tx.withdrawalSettlement.update({
        where: { id: row.id },
        data: {
          status: "APPROVED",
          approvedAt: now,
          approvedById: request.user.id,
          approvedByName: actorName,
          cashierId: request.user.id,
          cashierName: actorName,
          ...(body?.note ? { note: body.note.replace(/\u20B9/g, "").trim().slice(0, 280) } : {}),
        },
      });
      await this.accounting.recordEntry(tx, {
        idempotencyKey: `wd-approved-${row.id}`,
        playerId: row.userId,
        cashierId: request.user.id,
        cashierName: actorName,
        seatBookingId: row.seatBookingId,
        referenceType: "WITHDRAWAL",
        referenceId: row.id,
        referenceCode: row.settlementCode,
        type: "WITHDRAWAL_APPROVED",
        amountInr: row.amountInr,
        tokenQty: row.tokenQty,
        paymentMethod: row.paymentMethod,
        status: "VERIFIED",
        note: "Approved by Cashier — awaiting completion.",
        createdAt: now,
      });
      return saved;
    });
    this.realtime.publish("accounting.updated");
    this.realtime.publish("cashier.updated");
    return { success: true, withdrawal: updated };
  }


  /**
   * COMPLETE CASH PAYMENT (Direct Cashier flow — NO Super Admin compliance lock needed!)
   * Mutually exclusive: wallet credit = 0, NEVER creates wallet tx!
   */
  @Post("withdrawals/:id/complete-cash")
  @Roles("CASHIER", "SUPER_ADMIN")
  async completeCashPayment(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @Body()
    body: {
      cashReceivedFromGrInr?: number | string;
      coinsConfirmed?: boolean;
      playerConfirmedReceived?: boolean;
      paymentReference?: string;
      note?: string;
    }
  ) {
    assertUuid(id, "withdrawal ID");
    const cashReceived = Number(body.cashReceivedFromGrInr);
    const paymentReference = (body.paymentReference ?? "").trim().slice(0, 80);
    if (body.playerConfirmedReceived !== true) {
      throw new BadRequestException("Confirm that the player physically received the cash.");
    }
    if (paymentReference.length < 3) {
      throw new BadRequestException("Enter cash receipt / reference (min 3 characters).");
    }
    const actorName = request.user.fullName || request.user.role;
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          status: WithdrawalStatus;
          settlementCode: string;
          userId: string;
          amountInr: number;
          tokenQty: number;
          category: WithdrawalCategory;
          paymentMethod: WithdrawalMethod;
          seatBookingId: string | null;
          returnedChipBreakdown: unknown;
        }>
      >`SELECT "id", "status", "settlementCode", "userId", "amountInr", "tokenQty", "category", "paymentMethod", "seatBookingId", "returnedChipBreakdown" FROM "WithdrawalSettlement" WHERE "id" = ${id}::uuid FOR UPDATE`;

      const row = locked[0];
      if (!row) throw new NotFoundException("Withdrawal not found.");
      if (row.status !== "APPROVED" && row.status !== "PENDING") {
        throw new ConflictException(`Settlement ${row.settlementCode} is already ${row.status} — duplicate payout blocked.`);
      }
      if (row.paymentMethod !== "CASH") {
        throw new BadRequestException(
          `This settlement is marked ${row.paymentMethod} — use ${row.paymentMethod === "SPLIT" ? "Confirm Split Payout" : "Complete Wallet Payout"} instead.`
        );
      }
      if (!Number.isInteger(cashReceived) || cashReceived !== row.amountInr) {
        throw new BadRequestException(
          `Actual cash received from GR (${Number.isFinite(cashReceived) ? cashReceived : 0}) must exactly match approved settlement amount (${row.amountInr}).`
        );
      }

      let closedSessionAt: Date | null = null;
      if (row.category === "FULL_BALANCE" && row.seatBookingId) {
        const bk = await tx.seatBooking.findUnique({
          where: { id: row.seatBookingId },
          select: { checkedOutAt: true },
        });
        if (bk && !bk.checkedOutAt) {
          await tx.seatBooking.update({
            where: { id: row.seatBookingId },
            data: { checkedOutAt: now, checkedOutBy: request.user.id },
          });
          await tx.seatBookingChair.updateMany({
            where: { bookingId: row.seatBookingId },
            data: { activeKey: null },
          });
          closedSessionAt = now;
        }
      }

      const saved = await tx.withdrawalSettlement.update({
        where: { id: row.id },
        data: {
          status: "PAID_CASH",
          cashReceivedFromGrInr: cashReceived,
          cashPaidToPlayerInr: row.amountInr,
          walletCreditedInr: 0,
          walletTxId: null,
          balanceDeducted: true,
          paymentReference,
          cashierId: request.user.id,
          cashierName: actorName,
          paidAt: now,
          sessionClosedAt: closedSessionAt,
          ...(body.note ? { note: body.note.replace(/\u20B9/g, "").trim().slice(0, 280) } : {}),
        },
      });

      await this.returnCoinsToVaultTx(
        tx,
        row.returnedChipBreakdown,
        row.settlementCode,
        row.userId,
        row.seatBookingId,
        request.user.id,
        actorName,
        request.user.role,
        "CASH_PAYOUT_COMPLETED"
      );

      await this.accounting.recordEntry(tx, {
        idempotencyKey: `wd-cash-${row.id}`,
        playerId: row.userId,
        cashierId: request.user.id,
        cashierName: actorName,
        seatBookingId: row.seatBookingId,
        referenceType: "WITHDRAWAL",
        referenceId: row.id,
        referenceCode: row.settlementCode,
        type: "CASH_PAYOUT",
        amountInr: row.amountInr,
        tokenQty: row.tokenQty,
        paymentMethod: "CASH",
        paymentReference,
        status: "COMPLETED",
        note: `PAID_CASH ${row.amountInr} INR (wallet credit = 0)${closedSessionAt ? " · Session closed" : ""}`,
        createdAt: now,
      });

      return saved;
    });

    this.realtime.publish("accounting.updated");
    this.realtime.publish("cashier.updated");
    this.realtime.publish("chip-vault.updated");
    this.realtime.publish("checkin.updated");
    return { success: true, withdrawal: updated };
  }


  /**
   * COMPLETE WALLET PAYOUT (MUTUALLY EXCLUSIVE: cash payout = 0, credits SEPARATE PlayerWalletAccount!)
   */
  @Post("withdrawals/:id/complete-wallet")
  @Roles("CASHIER", "SUPER_ADMIN")
  async completeWalletPayment(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @Body() body?: { note?: string }
  ) {
    assertUuid(id, "withdrawal ID");
    const actorName = request.user.fullName || request.user.role;
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          status: WithdrawalStatus;
          settlementCode: string;
          userId: string;
          amountInr: number;
          tokenQty: number;
          category: WithdrawalCategory;
          paymentMethod: WithdrawalMethod;
          seatBookingId: string | null;
          returnedChipBreakdown: unknown;
        }>
      >`SELECT "id", "status", "settlementCode", "userId", "amountInr", "tokenQty", "category", "paymentMethod", "seatBookingId", "returnedChipBreakdown" FROM "WithdrawalSettlement" WHERE "id" = ${id}::uuid FOR UPDATE`;

      const row = locked[0];
      if (!row) throw new NotFoundException("Withdrawal not found.");
      if (row.status !== "APPROVED" && row.status !== "PENDING") {
        throw new ConflictException(`Settlement ${row.settlementCode} is already ${row.status} — duplicate payout blocked.`);
      }
      if (row.paymentMethod !== "WALLET") {
        throw new BadRequestException(
          `This settlement is marked ${row.paymentMethod} — use ${row.paymentMethod === "SPLIT" ? "Confirm Split Payout" : "Complete Cash Payment"} instead.`
        );
      }

      const walletAcct = await tx.playerWalletAccount.upsert({
        where: { userId: row.userId },
        create: {
          userId: row.userId,
          balanceInr: row.amountInr,
          totalCreditedInr: row.amountInr,
          totalDebitedInr: 0,
        },
        update: {
          balanceInr: { increment: row.amountInr },
          totalCreditedInr: { increment: row.amountInr },
        },
      });

      const txCode = await nextWalletTxCode(tx);
      const wTx = await tx.playerWalletTransaction.create({
        data: {
          txCode,
          idempotencyKey: `wallet-credit-${row.id}`,
          userId: row.userId,
          settlementId: row.id,
          type: "WALLET_CREDIT",
          amountInr: row.amountInr,
          balanceAfterInr: walletAcct.balanceInr,
          note: `Wallet payout from ${row.settlementCode} (${row.category})`,
          actorId: request.user.id,
          actorName,
        },
      });

      let closedSessionAt: Date | null = null;
      if (row.category === "FULL_BALANCE" && row.seatBookingId) {
        const bk = await tx.seatBooking.findUnique({
          where: { id: row.seatBookingId },
          select: { checkedOutAt: true },
        });
        if (bk && !bk.checkedOutAt) {
          await tx.seatBooking.update({
            where: { id: row.seatBookingId },
            data: { checkedOutAt: now, checkedOutBy: request.user.id },
          });
          await tx.seatBookingChair.updateMany({
            where: { bookingId: row.seatBookingId },
            data: { activeKey: null },
          });
          closedSessionAt = now;
        }
      }

      const saved = await tx.withdrawalSettlement.update({
        where: { id: row.id },
        data: {
          status: "WALLET_CREDITED",
          cashReceivedFromGrInr: 0,
          cashPaidToPlayerInr: 0,
          walletCreditedInr: row.amountInr,
          walletTxId: wTx.txCode,
          balanceDeducted: true,
          paymentReference: wTx.txCode,
          cashierId: request.user.id,
          cashierName: actorName,
          paidAt: now,
          sessionClosedAt: closedSessionAt,
          ...(body?.note ? { note: body.note.replace(/\u20B9/g, "").trim().slice(0, 280) } : {}),
        },
      });

      await this.returnCoinsToVaultTx(
        tx,
        row.returnedChipBreakdown,
        row.settlementCode,
        row.userId,
        row.seatBookingId,
        request.user.id,
        actorName,
        request.user.role,
        "WALLET_PAYOUT_COMPLETED"
      );

      await this.accounting.recordEntry(tx, {
        idempotencyKey: `wd-wallet-payout-${row.id}`,
        playerId: row.userId,
        cashierId: request.user.id,
        cashierName: actorName,
        seatBookingId: row.seatBookingId,
        referenceType: "WITHDRAWAL",
        referenceId: row.id,
        referenceCode: row.settlementCode,
        type: "WALLET_PAYOUT",
        amountInr: row.amountInr,
        tokenQty: row.tokenQty,
        paymentMethod: "WALLET",
        paymentReference: wTx.txCode,
        status: "COMPLETED",
        note: `WALLET_CREDITED ${row.amountInr} INR (cash payout = 0, ref ${wTx.txCode})${closedSessionAt ? " · Session closed" : ""}`,
        createdAt: now,
      });

      return saved;
    });

    this.realtime.publish("accounting.updated");
    this.realtime.publish("cashier.updated");
    this.realtime.publish("chip-vault.updated");
    this.realtime.publish("checkin.updated");
    return { success: true, withdrawal: updated };
  }

  /**
   * COMPLETE SPLIT PAYOUT (Credits exact walletTokens*100 to Wallet AND hands exact cashTokens*100 as Cash!)
   * Strictly validates walletTokens + cashTokens === tokenQty; prevents duplicate settlement via row lock.
   */
  @Post("withdrawals/:id/complete-split")
  @Roles("CASHIER", "SUPER_ADMIN")
  async completeSplitPayment(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @Body()
    body?: {
      cashReceivedFromGrInr?: number | string;
      coinsConfirmed?: boolean;
      playerConfirmedReceived?: boolean;
      paymentReference?: string;
      note?: string;
    }
  ) {
    assertUuid(id, "withdrawal ID");
    const actorName = request.user.fullName || request.user.role;
    const cashReceived = Number(body?.cashReceivedFromGrInr);
    const ref =
      typeof body?.paymentReference === "string"
        ? body.paymentReference.trim().slice(0, 80)
        : "";
    if (!Number.isInteger(cashReceived) || cashReceived <= 0) {
      throw new BadRequestException("Enter the exact cash refund amount handed to the player.");
    }
    if (!body?.coinsConfirmed) {
      throw new BadRequestException("Confirm that you physically counted the returned chips.");
    }
    if (!body?.playerConfirmedReceived) {
      throw new BadRequestException("Confirm that the player received their cash refund slice.");
    }
    if (ref.length < 3) {
      throw new BadRequestException("Enter a cash receipt/reference (min 3 characters).");
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          status: WithdrawalStatus;
          settlementCode: string;
          userId: string;
          amountInr: number;
          tokenQty: number;
          category: WithdrawalCategory;
          paymentMethod: WithdrawalMethod;
          requestedCashTokens: number | null;
          requestedWalletTokens: number | null;
          seatBookingId: string | null;
          returnedChipBreakdown: unknown;
        }>
      >`SELECT "id", "status", "settlementCode", "userId", "amountInr", "tokenQty", "category", "paymentMethod", "requestedCashTokens", "requestedWalletTokens", "seatBookingId", "returnedChipBreakdown" FROM "WithdrawalSettlement" WHERE "id" = ${id}::uuid FOR UPDATE`;

      const row = locked[0];
      if (!row) throw new NotFoundException("Withdrawal not found.");
      if (row.status !== "APPROVED" && row.status !== "PENDING") {
        throw new ConflictException(
          `Settlement ${row.settlementCode} is already ${row.status} — duplicate payout blocked.`
        );
      }
      if (row.paymentMethod !== "SPLIT") {
        throw new BadRequestException(
          `Settlement ${row.settlementCode} is marked ${row.paymentMethod} — use the matching payout action.`
        );
      }

      const cashTok = row.requestedCashTokens ?? 0;
      const walletTok = row.requestedWalletTokens ?? 0;
      if (cashTok <= 0 || walletTok <= 0 || cashTok + walletTok !== row.tokenQty) {
        throw new BadRequestException(
          `Invalid split configuration on ${row.settlementCode}: ${walletTok}W + ${cashTok}C != ${row.tokenQty}.`
        );
      }
      const cashInr = cashTok * 100;
      const walletInr = walletTok * 100;
      if (cashReceived !== cashInr) {
        throw new BadRequestException(
          `Cash refund (${cashReceived.toLocaleString("en-IN")}) must exactly match Cash slice (${cashInr.toLocaleString("en-IN")} INR / ${cashTok} tokens).`
        );
      }

      const walletAcct = await tx.playerWalletAccount.upsert({
        where: { userId: row.userId },
        create: {
          userId: row.userId,
          balanceInr: walletInr,
          totalCreditedInr: walletInr,
          totalDebitedInr: 0,
        },
        update: {
          balanceInr: { increment: walletInr },
          totalCreditedInr: { increment: walletInr },
        },
      });

      const txCode = await nextWalletTxCode(tx);
      const wTx = await tx.playerWalletTransaction.create({
        data: {
          txCode,
          idempotencyKey: `wallet-credit-${row.id}`,
          userId: row.userId,
          settlementId: row.id,
          type: "WALLET_CREDIT",
          amountInr: walletInr,
          balanceAfterInr: walletAcct.balanceInr,
          note: `Split payout wallet slice from ${row.settlementCode} (${walletTok} tokens)`,
          actorId: request.user.id,
          actorName,
        },
      });

      let closedSessionAt: Date | null = null;
      if (row.category === "FULL_BALANCE" && row.seatBookingId) {
        const bk = await tx.seatBooking.findUnique({
          where: { id: row.seatBookingId },
          select: { checkedOutAt: true },
        });
        if (bk && !bk.checkedOutAt) {
          await tx.seatBooking.update({
            where: { id: row.seatBookingId },
            data: { checkedOutAt: now, checkedOutBy: request.user.id },
          });
          await tx.seatBookingChair.updateMany({
            where: { bookingId: row.seatBookingId },
            data: { activeKey: null },
          });
          closedSessionAt = now;
        }
      }

      const saved = await tx.withdrawalSettlement.update({
        where: { id: row.id },
        data: {
          status: "PAID_SPLIT",
          cashReceivedFromGrInr: cashInr,
          cashPaidToPlayerInr: cashInr,
          walletCreditedInr: walletInr,
          walletTxId: wTx.txCode,
          balanceDeducted: true,
          paymentReference: ref,
          cashierId: request.user.id,
          cashierName: actorName,
          paidAt: now,
          sessionClosedAt: closedSessionAt,
          ...(body?.note ? { note: body.note.replace(/\u20B9/g, "").trim().slice(0, 280) } : {}),
        },
      });

      await this.returnCoinsToVaultTx(
        tx,
        row.returnedChipBreakdown,
        row.settlementCode,
        row.userId,
        row.seatBookingId,
        request.user.id,
        actorName,
        request.user.role,
        "SPLIT_PAYOUT_COMPLETED"
      );

      await this.accounting.recordEntry(tx, {
        idempotencyKey: `wd-split-cash-${row.id}`,
        playerId: row.userId,
        cashierId: request.user.id,
        cashierName: actorName,
        seatBookingId: row.seatBookingId,
        referenceType: "WITHDRAWAL",
        referenceId: row.id,
        referenceCode: row.settlementCode,
        type: "CASH_PAYOUT",
        amountInr: cashInr,
        tokenQty: cashTok,
        paymentMethod: "CASH",
        paymentReference: ref,
        status: "COMPLETED",
        note: `Split CASH slice ${cashInr} INR (${cashTok} tokens, ref ${ref})`,
        createdAt: now,
      });

      await this.accounting.recordEntry(tx, {
        idempotencyKey: `wd-split-wallet-${row.id}`,
        playerId: row.userId,
        cashierId: request.user.id,
        cashierName: actorName,
        seatBookingId: row.seatBookingId,
        referenceType: "WITHDRAWAL",
        referenceId: row.id,
        referenceCode: row.settlementCode,
        type: "WALLET_PAYOUT",
        amountInr: walletInr,
        tokenQty: walletTok,
        paymentMethod: "WALLET",
        paymentReference: wTx.txCode,
        status: "COMPLETED",
        note: `Split WALLET slice ${walletInr} INR (${walletTok} tokens, ref ${wTx.txCode})${closedSessionAt ? " · Session closed" : ""}`,
        createdAt: now,
      });

      return saved;
    });

    this.realtime.publish("accounting.updated");
    this.realtime.publish("cashier.updated");
    this.realtime.publish("chip-vault.updated");
    this.realtime.publish("checkin.updated");
    return { success: true, withdrawal: updated };
  }

  private async returnCoinsToVaultTx(
    tx: Prisma.TransactionClient,
    rawBreakdown: unknown,
    settlementCode: string,
    playerUserId: string,
    seatBookingId: string | null,
    actorId: string,
    actorName: string,
    actorRole: string,
    paymentStatus: string
  ) {
    if (!Array.isArray(rawBreakdown) || rawBreakdown.length === 0) return;
    const items = rawBreakdown
      .map((entry) => {
        const obj = entry as { denomination?: unknown; quantity?: unknown };
        return {
          denomination: Number(obj.denomination),
          quantity: Math.floor(Number(obj.quantity)),
        };
      })
      .filter(
        (item) =>
          Number.isFinite(item.denomination) &&
          item.denomination > 0 &&
          Number.isFinite(item.quantity) &&
          item.quantity > 0
      );
    if (items.length === 0) return;

    const [player, booking] = await Promise.all([
      tx.user.findUnique({ where: { id: playerUserId }, select: { fullName: true } }),
      seatBookingId
        ? tx.seatBooking.findUnique({
            where: { id: seatBookingId },
            select: { tableId: true, tableLabel: true },
          })
        : Promise.resolve(null),
    ]);
    const playerName = player?.fullName ?? "Club Member";
    const tableDealer = booking?.tableId
      ? await resolveActiveDealerForTable(tx, booking.tableId)
      : null;

    for (const item of items) {
      const invRows = await tx.$queryRaw<
        Array<{ denomination: number; issuedToPlayersQty: number }>
      >`SELECT "denomination", "issuedToPlayersQty" FROM "ChipInventory" WHERE "denomination" = ${item.denomination} FOR UPDATE`;
      const inv = invRows[0];
      if (!inv) continue;
      const issuedDecrement = Math.min(Math.max(0, inv.issuedToPlayersQty), item.quantity);
      await tx.chipInventory.update({
        where: { denomination: item.denomination },
        data: {
          issuedToPlayersQty: { decrement: issuedDecrement },
          availableQty: { increment: item.quantity },
          returnedQty: { increment: item.quantity },
          updatedById: actorId,
          updatedByName: actorName,
        },
      });
      await tx.chipVaultTransaction.create({
        data: {
          denomination: item.denomination,
          type: "RETURN_FROM_PLAYER",
          quantity: item.quantity,
          source: "PLAYER",
          totalValueInr: item.denomination * item.quantity,
          paymentStatus,
          actorId,
          actorName,
          actorRole,
          playerUserId,
          playerName,
          dealerUserId: tableDealer?.dealerId ?? null,
          dealerName: tableDealer?.dealerName ?? null,
          tableId: booking?.tableId ?? null,
          tableLabel: booking?.tableLabel ?? null,
          note: `Off Loading ${settlementCode} settled (${item.denomination}×${item.quantity}${tableDealer ? ` · Dealer: ${tableDealer.dealerName}` : ""})${issuedDecrement < item.quantity ? " [floor/win pool adjusted]" : ""}`,
        },
      });
    }
  }

  /** Legacy alias kept compatible with existing callers. */
  @Post("withdrawals/:id/mark-paid")
  @Roles("CASHIER", "SUPER_ADMIN")
  async markWithdrawalPaid(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @Body() body: { paymentReference?: string; cashReceivedFromGrInr?: number; note?: string }
  ) {
    const existing = await this.prisma.withdrawalSettlement.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Withdrawal not found.");
    if (existing.paymentMethod === "WALLET") {
      return this.completeWalletPayment(id, request, { note: body.note });
    }
    if (existing.paymentMethod === "SPLIT") {
      throw new BadRequestException(
        `Settlement ${existing.settlementCode} is a SPLIT payout — use /withdrawals/${id}/complete-split.`
      );
    }
    return this.completeCashPayment(id, request, {
      cashReceivedFromGrInr: body.cashReceivedFromGrInr ?? existing.amountInr,
      playerConfirmedReceived: true,
      paymentReference: body.paymentReference,
      note: body.note,
    });
  }

  @Post("withdrawals/:id/mark-failed")
  @Roles("CASHIER", "SUPER_ADMIN")
  async markWithdrawalFailed(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @Body() body: { failureReason?: string }
  ) {
    assertUuid(id, "withdrawal ID");
    const failureReason = (body.failureReason ?? "").trim().slice(0, 280);
    if (failureReason.length < 4) {
      throw new BadRequestException("Enter failure reason (min 4 characters).");
    }
    const actorName = request.user.fullName || request.user.role;
    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; status: WithdrawalStatus; settlementCode: string; userId: string; amountInr: number; tokenQty: number; paymentMethod: string; seatBookingId: string | null }>>`SELECT "id", "status", "settlementCode", "userId", "amountInr", "tokenQty", "paymentMethod", "seatBookingId" FROM "WithdrawalSettlement" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const row = locked[0];
      if (!row) throw new NotFoundException("Withdrawal not found.");
      if (["PAID", "PAID_CASH", "WALLET_CREDITED", "PAID_SPLIT", "FAILED", "REJECTED"].includes(row.status)) {
        throw new ConflictException(`Cannot mark withdrawal FAILED from status ${row.status}.`);
      }
      const saved = await tx.withdrawalSettlement.update({
        where: { id: row.id },
        data: { status: "FAILED", failureReason, cashierId: request.user.id, cashierName: actorName, failedAt: now },
      });
      await this.accounting.recordEntry(tx, {
        idempotencyKey: `wd-failed-${row.id}`,
        playerId: row.userId,
        cashierId: request.user.id,
        cashierName: actorName,
        seatBookingId: row.seatBookingId,
        referenceType: "WITHDRAWAL",
        referenceId: row.id,
        referenceCode: row.settlementCode,
        type: "WITHDRAWAL_FAILED",
        amountInr: row.amountInr,
        tokenQty: row.tokenQty,
        paymentMethod: row.paymentMethod,
        status: "FAILED",
        note: `Payment failed (NOT counted as withdrawn): ${failureReason}`,
        createdAt: now,
      });
      return saved;
    });
    this.realtime.publish("accounting.updated");
    this.realtime.publish("cashier.updated");
    return { success: true, withdrawal: updated };
  }


  @Post("withdrawals/:id/reject")
  @Roles("CASHIER", "MANAGER", "SUPER_ADMIN")
  async rejectWithdrawal(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @Body() body: { reason?: string }
  ) {
    assertUuid(id, "withdrawal ID");
    const reason = (body.reason ?? "").trim().slice(0, 280);
    if (reason.length < 4) {
      throw new BadRequestException("Enter rejection reason (min 4 characters).");
    }
    const actorName = request.user.fullName || request.user.role;
    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; status: WithdrawalStatus; settlementCode: string; userId: string; amountInr: number; tokenQty: number; paymentMethod: string; seatBookingId: string | null }>>`SELECT "id", "status", "settlementCode", "userId", "amountInr", "tokenQty", "paymentMethod", "seatBookingId" FROM "WithdrawalSettlement" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const row = locked[0];
      if (!row) throw new NotFoundException("Withdrawal not found.");
      if (row.status !== "PENDING" && row.status !== "APPROVED") {
        throw new ConflictException(`Cannot reject withdrawal in status ${row.status}.`);
      }
      const saved = await tx.withdrawalSettlement.update({
        where: { id: row.id },
        data: { status: "REJECTED", failureReason: reason, cashierId: request.user.id, cashierName: actorName, rejectedAt: now },
      });
      await this.accounting.recordEntry(tx, {
        idempotencyKey: `wd-rejected-${row.id}`,
        playerId: row.userId,
        cashierId: request.user.id,
        cashierName: actorName,
        seatBookingId: row.seatBookingId,
        referenceType: "WITHDRAWAL",
        referenceId: row.id,
        referenceCode: row.settlementCode,
        type: "WITHDRAWAL_REJECTED",
        amountInr: row.amountInr,
        tokenQty: row.tokenQty,
        paymentMethod: row.paymentMethod,
        status: "REJECTED",
        note: `Rejected: ${reason}`,
        createdAt: now,
      });
      return saved;
    });
    this.realtime.publish("accounting.updated");
    this.realtime.publish("cashier.updated");
    return { success: true, withdrawal: updated };
  }


  @Get("daily-report")
  @Roles("CASHIER", "SUPER_ADMIN", "MANAGER", "ADMIN")
  async getDailyReport(@Query("date") dateParam?: string) {
    const raw = (dateParam ?? "").trim();
    const ist = new Date(Date.now() + 330 * 60 * 1000);
    const today = `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
    const key = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : today;
    const overview = await this.accounting.buildOverview({ from: key, to: key });
    return { date: key, ...overview };
  }
}

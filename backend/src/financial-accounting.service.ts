import { BadRequestException, Injectable } from "@nestjs/common";
import {
  FinancialLedgerStatus,
  FinancialLedgerType,
  Prisma,
} from "@prisma/client";
import { randomBytes } from "node:crypto";
import { chipsToCash } from "./chip-ratio";
import { PrismaService } from "./prisma.service";
import { nextLedgerCode } from "./short-code";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type AccountingPeriod = "daily" | "weekly" | "monthly" | "lifetime";

export function generateLedgerCode(prefix: string, len = 6, now = new Date()): string {
  const ist = new Date(now.getTime() + 330 * 60 * 1000);
  const yy = String(ist.getUTCFullYear()).slice(-2);
  const mm = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(ist.getUTCDate()).padStart(2, "0");
  const bytes = randomBytes(len);
  let suffix = "";
  for (let i = 0; i < len; i += 1) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `${prefix}-${yy}${mm}${dd}-${suffix}`;
}

export function resolvePeriodRange(
  periodRaw?: string,
  fromRaw?: string,
  toRaw?: string
): { period: AccountingPeriod; start: Date | null; end: Date | null; label: string } {
  const fromClean = (fromRaw ?? "").trim();
  const toClean = (toRaw ?? "").trim();
  if (fromClean || toClean) {
    const parseDate = (s: string, endOfDay: boolean) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
      if (!m) {
        throw new BadRequestException("Date filter must be formatted as YYYY-MM-DD.");
      }
      const startMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - 330 * 60 * 1000;
      return new Date(endOfDay ? startMs + 24 * 60 * 60 * 1000 : startMs);
    };
    return {
      period: "lifetime",
      start: fromClean ? parseDate(fromClean, false) : null,
      end: toClean ? parseDate(toClean, true) : null,
      label: `${fromClean || "Start"} to ${toClean || "Today"}`,
    };
  }

  const normalized = (periodRaw ?? "lifetime").trim().toLowerCase() as AccountingPeriod;
  const nowIst = new Date(Date.now() + 330 * 60 * 1000);
  const y = nowIst.getUTCFullYear();
  const m = nowIst.getUTCMonth();
  const d = nowIst.getUTCDate();
  const dayStartMs = Date.UTC(y, m, d) - 330 * 60 * 1000;

  if (normalized === "daily") {
    return {
      period: "daily",
      start: new Date(dayStartMs),
      end: new Date(dayStartMs + 24 * 60 * 60 * 1000),
      label: "Today (IST)",
    };
  }
  if (normalized === "weekly") {
    const dow = nowIst.getUTCDay();
    const diffToMon = dow === 0 ? 6 : dow - 1;
    const weekStartMs = dayStartMs - diffToMon * 24 * 60 * 60 * 1000;
    return {
      period: "weekly",
      start: new Date(weekStartMs),
      end: new Date(weekStartMs + 7 * 24 * 60 * 60 * 1000),
      label: "This Week (Mon–Sun IST)",
    };
  }
  if (normalized === "monthly") {
    const monthStartMs = Date.UTC(y, m, 1) - 330 * 60 * 1000;
    const nextMonthMs = Date.UTC(y, m + 1, 1) - 330 * 60 * 1000;
    return {
      period: "monthly",
      start: new Date(monthStartMs),
      end: new Date(nextMonthMs),
      label: "This Month (IST)",
    };
  }
  return { period: "lifetime", start: null, end: null, label: "Lifetime" };
}

function inRange(date: Date, start: Date | null, end: Date | null): boolean {
  if (start && date < start) return false;
  if (end && date >= end) return false;
  return true;
}

function playerCodeOf(user: { id: string; employeeId: string | null }): string {
  return user.employeeId || `PK-${user.id.slice(0, 6).toUpperCase()}`;
}

export interface RecordLedgerInput {
  idempotencyKey: string;
  playerId: string;
  grId?: string | null;
  grName?: string | null;
  dealerId?: string | null;
  dealerName?: string | null;
  cashierId?: string | null;
  cashierName?: string | null;
  seatBookingId?: string | null;
  referenceType: string;
  referenceId?: string | null;
  referenceCode?: string | null;
  type: FinancialLedgerType;
  amountInr: number;
  tokenQty?: number;
  denominationBreakdown?: unknown;
  paymentMethod?: string | null;
  paymentReference?: string | null;
  status: FinancialLedgerStatus;
  note?: string | null;
  createdAt?: Date;
}

export interface AuthoritativeBalanceSnapshot {
  totalDepositsInr: number;
  totalTokensCredited: number;
  totalWinningInr: number;
  totalLossInr: number;
  netProfitLossInr: number;
  completedCashPayoutsInr: number;
  completedWalletPayoutsInr: number;
  completedWithdrawalsInr: number;
  openPendingWithdrawalsInr: number;
  failedWithdrawalsInr: number;
  totalAccountBalanceInr: number;
  availableBalanceInr: number;
  availableTokens: number;
  eligibleProfitOnlyInr: number;
  separateWalletBalanceInr: number;
}

export interface PlayerFinancialSummary {
  playerId: string;
  playerCode: string;
  fullName: string;
  phone: string;
  email: string;
  kycStatus: string;
  profilePhotoUrl: string | null;
  totalInvestedInr: number;
  totalDepositedInr: number;
  balanceRebuyInInr: number;
  totalTokensCredited: number;
  totalTokensIssued: number;
  totalTokensReturned: number;
  outstandingAtTableTokens: number;
  currentTokenBalance: number;
  tokenBalanceValueInr: number;
  totalGameProfitInr: number;
  totalGameLossInr: number;
  netProfitLossInr: number;
  netResultStatus: "PROFIT" | "LOSS" | "NO_PROFIT_NO_LOSS";
  verifiedSessionsCount: number;
  winningRoundsCount: number;
  losingRoundsCount: number;
  drawRoundsCount: number;
  eligibleProfitOnlyInr: number;
  totalWithdrawnInr: number;
  totalCashPayoutsInr: number;
  totalWalletPayoutsInr: number;
  pendingWithdrawalInr: number;
  failedWithdrawalInr: number;
  availableBalanceInr: number;
  separateWalletBalanceInr: number;
  totalBonusInr: number;
  depositsCount: number;
  withdrawalsCount: number;
}

@Injectable()
export class FinancialAccountingService {
  constructor(private readonly prisma: PrismaService) {}

  async recordEntry(
    tx: Prisma.TransactionClient,
    input: RecordLedgerInput
  ): Promise<void> {
    const existing = await tx.financialLedgerEntry.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      select: { id: true },
    });
    if (existing) return;

    const cleanNote = input.note
      ? input.note.replace(/\u20B9/g, "").trim().slice(0, 500) || null
      : null;

    const transactionCode = await nextLedgerCode(tx);
    await tx.financialLedgerEntry.create({
      data: {
        transactionCode,
        idempotencyKey: input.idempotencyKey,
        playerId: input.playerId,
        grId: input.grId ?? null,
        grName: input.grName ?? null,
        dealerId: input.dealerId ?? null,
        dealerName: input.dealerName ?? null,
        cashierId: input.cashierId ?? null,
        cashierName: input.cashierName ?? null,
        seatBookingId: input.seatBookingId ?? null,
        referenceType: input.referenceType,
        referenceId: input.referenceId ?? null,
        referenceCode: input.referenceCode ?? null,
        type: input.type,
        amountInr: Math.round(input.amountInr),
        tokenQty: Math.round(input.tokenQty ?? 0),
        denominationBreakdown:
          input.denominationBreakdown !== undefined
            ? (input.denominationBreakdown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        paymentMethod: input.paymentMethod ?? null,
        paymentReference: input.paymentReference ?? null,
        status: input.status,
        note: cleanNote,
        ...(input.createdAt ? { createdAt: input.createdAt } : {}),
      },
    });
  }

  /**
   * Single authoritative balance calculation used across ALL dashboards and withdrawal guards:
   *   Available Balance = Deposits + Verified Wins - Verified Losses - Completed Withdrawals - Open Pending Withdrawals
   * Never double-counts round results, session summaries, chip issues, chip returns, or wallet credits.
   */
  async computeAuthoritativeBalance(
    db: Prisma.TransactionClient | PrismaService,
    playerId: string
  ): Promise<AuthoritativeBalanceSnapshot> {
    const [requests, rounds, sessions, withdrawals, wallet] = await Promise.all([
      db.chipRequest.findMany({
        where: {
          userId: playerId,
          status: "PAYMENT_VERIFIED",
          paymentMethod: { in: ["CASH", "UPI", "BALANCE"] },
        },
        select: { requestedAmountInr: true, totalChipValueInr: true, paymentMethod: true },
      }),
      db.playerGameRound.findMany({
        where: { playerId, status: "VERIFIED" },
        select: { seatBookingId: true, winAmountInr: true, lossAmountInr: true },
      }),
      db.gameSessionResult.findMany({
        where: { playerId, status: "VERIFIED" },
        select: { seatBookingId: true, netResultInr: true },
      }),
      db.withdrawalSettlement.findMany({
        where: { userId: playerId },
        select: {
          category: true,
          status: true,
          amountInr: true,
          cashPaidToPlayerInr: true,
          walletCreditedInr: true,
        },
      }),
      db.playerWalletAccount.findUnique({ where: { userId: playerId } }),
    ]);

    const externalRequests = requests.filter(
      (r) => r.paymentMethod === "CASH" || r.paymentMethod === "UPI"
    );
    const totalDepositsInr = externalRequests.reduce((s, r) => s + r.requestedAmountInr, 0);
    const totalTokensCredited = externalRequests.reduce((s, r) => s + r.totalChipValueInr, 0);
    const balanceBuyInsInr = requests
      .filter((r) => r.paymentMethod === "BALANCE")
      .reduce((s, r) => s + r.requestedAmountInr, 0);

    const bookingsWithRounds = new Set(rounds.map((r) => r.seatBookingId));
    const roundWins = rounds.reduce((s, r) => s + r.winAmountInr, 0);
    const roundLosses = rounds.reduce((s, r) => s + r.lossAmountInr, 0);

    // Avoid double-counting: only aggregate GameSessionResult for bookings with zero PlayerGameRound rows
    const fallbackSessions = sessions.filter((s) => !bookingsWithRounds.has(s.seatBookingId));
    const sessionWins = fallbackSessions
      .filter((s) => s.netResultInr > 0)
      .reduce((s, r) => s + r.netResultInr, 0);
    const sessionLosses = fallbackSessions
      .filter((s) => s.netResultInr < 0)
      .reduce((s, r) => s + Math.abs(r.netResultInr), 0);

    const totalWinningInr = roundWins + sessionWins;
    const totalLossInr = roundLosses + sessionLosses;
    const netProfitLossInr = totalWinningInr - totalLossInr;

    const completedCashPayoutsInr = withdrawals.reduce((s, w) => {
      if (w.status === "PAID_CASH" || w.status === "PAID") return s + w.amountInr;
      if (w.status === "PAID_SPLIT") return s + (w.cashPaidToPlayerInr ?? 0);
      return s;
    }, 0);
    const completedWalletPayoutsInr = withdrawals.reduce((s, w) => {
      if (w.status === "WALLET_CREDITED") return s + w.amountInr;
      if (w.status === "PAID_SPLIT") return s + (w.walletCreditedInr ?? 0);
      return s;
    }, 0);
    const completedWithdrawalsInr = completedCashPayoutsInr + completedWalletPayoutsInr;

    const openPendingWithdrawalsInr = withdrawals
      .filter((w) => w.status === "PENDING" || w.status === "APPROVED")
      .reduce((s, w) => s + w.amountInr, 0);
    const failedWithdrawalsInr = withdrawals
      .filter((w) => w.status === "FAILED")
      .reduce((s, w) => s + w.amountInr, 0);

    const committedProfitWithdrawalsInr = withdrawals
      .filter(
        (w) =>
          (w.category === "PROFIT_ONLY" || w.category === "VERIFIED_WINNINGS") &&
          (w.status === "PENDING" ||
            w.status === "APPROVED" ||
            w.status === "PAID_CASH" ||
            w.status === "WALLET_CREDITED" ||
            w.status === "PAID_SPLIT" ||
            w.status === "PAID")
      )
      .reduce((s, w) => s + w.amountInr, 0);

    const totalAccountBalanceInr = Math.max(
      0,
      totalDepositsInr +
        balanceBuyInsInr +
        totalWinningInr -
        totalLossInr -
        completedWithdrawalsInr
    );
    const availableBalanceInr = Math.max(
      0,
      totalAccountBalanceInr - openPendingWithdrawalsInr
    );
    const availableTokens = Math.floor(availableBalanceInr / 100);
    const eligibleProfitOnlyInr = Math.max(
      0,
      Math.min(
        availableBalanceInr,
        Math.max(0, netProfitLossInr) - committedProfitWithdrawalsInr
      )
    );

    return {
      totalDepositsInr,
      totalTokensCredited,
      totalWinningInr,
      totalLossInr,
      netProfitLossInr,
      completedCashPayoutsInr,
      completedWalletPayoutsInr,
      completedWithdrawalsInr,
      openPendingWithdrawalsInr,
      failedWithdrawalsInr,
      totalAccountBalanceInr,
      availableBalanceInr,
      availableTokens,
      eligibleProfitOnlyInr,
      separateWalletBalanceInr: wallet?.balanceInr ?? 0,
    };
  }

  async buildPlayerStatement(
    playerId: string,
    periodRaw?: string,
    fromRaw?: string,
    toRaw?: string
  ) {
    const range = resolvePeriodRange(periodRaw, fromRaw, toRaw);

    const [
      user,
      lifetimeBal,
      requests,
      issues,
      returns,
      playerRounds,
      gameSessions,
      withdrawals,
      walletTx,
      bonuses,
      ledgerEntries,
      activeBookings,
      compliance,
    ] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: playerId },
        select: {
          id: true,
          fullName: true,
          employeeId: true,
          phone: true,
          email: true,
          kycStatus: true,
          profilePhotoUrl: true,
        },
      }),
      this.computeAuthoritativeBalance(this.prisma, playerId),
      this.prisma.chipRequest.findMany({
        where: { userId: playerId },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.chipIssue.findMany({
        where: { userId: playerId },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.chipReturnRequest.findMany({
        where: { userId: playerId },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.playerGameRound.findMany({
        where: { playerId },
        orderBy: [{ createdAt: "desc" }, { roundNumber: "desc" }],
      }),
      this.prisma.gameSessionResult.findMany({
        where: { playerId },
        orderBy: { verifiedAt: "desc" },
      }),
      this.prisma.withdrawalSettlement.findMany({
        where: { userId: playerId },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.playerWalletTransaction.findMany({
        where: { userId: playerId },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      this.prisma.playerBonus.findMany({
        where: { userId: playerId },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.financialLedgerEntry.findMany({
        where: {
          playerId,
          ...(range.start || range.end
            ? {
                createdAt: {
                  ...(range.start ? { gte: range.start } : {}),
                  ...(range.end ? { lt: range.end } : {}),
                },
              }
            : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 400,
      }),
      this.prisma.seatBooking.findMany({
        where: { userId: playerId, checkedInAt: { not: null }, checkedOutAt: null },
        select: { id: true, tableId: true, tableLabel: true, checkedInAt: true, seatInAt: true },
        orderBy: { checkedInAt: "desc" },
      }),
      this.prisma.chipVaultCompliance.findUnique({ where: { id: "default" } }),
    ]);

    if (!user) return null;

    const pReqs = requests.filter((r) => inRange(r.createdAt, range.start, range.end));
    const pIssues = issues.filter((i) => inRange(i.createdAt, range.start, range.end));
    const pReturns = returns.filter((r) => inRange(r.createdAt, range.start, range.end));
    const pRounds = playerRounds.filter((r) => inRange(r.createdAt, range.start, range.end));
    const pVerifiedRounds = pRounds.filter((r) => r.status === "VERIFIED");
    const pSessions = gameSessions.filter(
      (s) => s.status === "VERIFIED" && inRange(s.verifiedAt, range.start, range.end)
    );
    const pWithdrawals = withdrawals.filter((w) =>
      inRange(w.createdAt, range.start, range.end)
    );
    const pBonuses = bonuses.filter((b) => inRange(b.createdAt, range.start, range.end));

    const verifiedExt = pReqs.filter(
      (r) =>
        r.status === "PAYMENT_VERIFIED" &&
        (r.paymentMethod === "CASH" || r.paymentMethod === "UPI")
    );
    const totalInvestedInr = verifiedExt.reduce((s, r) => s + r.requestedAmountInr, 0);
    const totalTokensCredited = verifiedExt.reduce((s, r) => s + r.totalChipValueInr, 0);
    const balanceRebuyInInr = pReqs
      .filter((r) => r.status === "PAYMENT_VERIFIED" && r.paymentMethod === "BALANCE")
      .reduce((s, r) => s + r.requestedAmountInr, 0);

    const bookingsWithRounds = new Set(playerRounds.filter((r) => r.status === "VERIFIED").map((r) => r.seatBookingId));
    const fallbackSess = pSessions.filter((s) => !bookingsWithRounds.has(s.seatBookingId));

    const totalGameProfitInr =
      pVerifiedRounds.reduce((s, r) => s + r.winAmountInr, 0) +
      fallbackSess.filter((s) => s.netResultInr > 0).reduce((s, r) => s + r.netResultInr, 0);
    const totalGameLossInr =
      pVerifiedRounds.reduce((s, r) => s + r.lossAmountInr, 0) +
      fallbackSess.filter((s) => s.netResultInr < 0).reduce((s, r) => s + Math.abs(r.netResultInr), 0);
    const netProfitLossInr = totalGameProfitInr - totalGameLossInr;
    const netResultStatus: PlayerFinancialSummary["netResultStatus"] =
      netProfitLossInr > 0
        ? "PROFIT"
        : netProfitLossInr < 0
          ? "LOSS"
          : "NO_PROFIT_NO_LOSS";

    const totalCashPayoutsInr = pWithdrawals.reduce((s, w) => {
      if (w.status === "PAID_CASH" || w.status === "PAID") return s + w.amountInr;
      if (w.status === "PAID_SPLIT") return s + (w.cashPaidToPlayerInr ?? 0);
      return s;
    }, 0);
    const totalWalletPayoutsInr = pWithdrawals.reduce((s, w) => {
      if (w.status === "WALLET_CREDITED") return s + w.amountInr;
      if (w.status === "PAID_SPLIT") return s + (w.walletCreditedInr ?? 0);
      return s;
    }, 0);
    const totalWithdrawnInr = totalCashPayoutsInr + totalWalletPayoutsInr;
    const pendingWithdrawalInr = pWithdrawals
      .filter((w) => w.status === "PENDING" || w.status === "APPROVED")
      .reduce((s, w) => s + w.amountInr, 0);
    const failedWithdrawalInr = pWithdrawals
      .filter((w) => w.status === "FAILED")
      .reduce((s, w) => s + w.amountInr, 0);

    const totalTokensIssued = pIssues.reduce((s, i) => s + i.totalChipValueInr, 0);
    const totalTokensReturned = pReturns
      .filter((r) => r.status === "CLOSED")
      .reduce((s, r) => s + (r.countedTotalInr ?? 0), 0);
    const lifetimeIssued = issues.reduce((s, i) => s + i.totalChipValueInr, 0);
    const lifetimeReturned = returns
      .filter((r) => r.status === "CLOSED")
      .reduce((s, r) => s + (r.countedTotalInr ?? 0), 0);

    const summary: PlayerFinancialSummary = {
      playerId: user.id,
      playerCode: playerCodeOf(user),
      fullName: user.fullName,
      phone: user.phone ?? "",
      email: user.email ?? "",
      kycStatus: user.kycStatus,
      profilePhotoUrl: user.profilePhotoUrl,
      totalInvestedInr,
      totalDepositedInr: totalInvestedInr,
      balanceRebuyInInr,
      totalTokensCredited,
      totalTokensIssued,
      totalTokensReturned,
      outstandingAtTableTokens: Math.max(0, lifetimeIssued - lifetimeReturned),
      currentTokenBalance: lifetimeBal.availableTokens,
      tokenBalanceValueInr: lifetimeBal.totalAccountBalanceInr,
      totalGameProfitInr,
      totalGameLossInr,
      netProfitLossInr,
      netResultStatus,
      verifiedSessionsCount: pSessions.length,
      winningRoundsCount: pVerifiedRounds.filter((r) => r.outcome === "WIN").length,
      losingRoundsCount: pVerifiedRounds.filter((r) => r.outcome === "LOSS").length,
      drawRoundsCount: pVerifiedRounds.filter((r) => r.outcome === "DRAW").length,
      eligibleProfitOnlyInr: lifetimeBal.eligibleProfitOnlyInr,
      totalWithdrawnInr,
      totalCashPayoutsInr,
      totalWalletPayoutsInr,
      pendingWithdrawalInr,
      failedWithdrawalInr,
      availableBalanceInr: lifetimeBal.availableBalanceInr,
      separateWalletBalanceInr: lifetimeBal.separateWalletBalanceInr,
      totalBonusInr: pBonuses.reduce((s, b) => s + b.amountInr, 0),
      depositsCount: verifiedExt.length,
      withdrawalsCount: pWithdrawals.filter(
        (w) =>
          w.status === "PAID_CASH" ||
          w.status === "WALLET_CREDITED" ||
          w.status === "PAID_SPLIT" ||
          w.status === "PAID"
      ).length,
    };

    return {
      period: range.period,
      periodLabel: range.label,
      conversionRate: 100,
      cashRedemptionEnabled: Boolean(compliance?.cashRedemptionEnabled),
      summary,
      activeBookings: activeBookings.map((b) => ({
        id: b.id,
        tableId: b.tableId,
        tableLabel: b.tableLabel,
        checkedInAt: b.checkedInAt?.toISOString() ?? null,
        seatInAt: b.seatInAt?.toISOString() ?? null,
      })),
      rounds: pRounds.map((r) => ({
        id: r.id,
        roundCode: r.roundCode,
        seatBookingId: r.seatBookingId,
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
      deposits: pReqs.map((r) => ({
        id: r.id,
        requestCode: r.requestCode,
        roundNumber: r.roundNumber,
        amountInr: r.requestedAmountInr,
        tokenQty: r.totalChipValueInr,
        paymentMethod: r.paymentMethod,
        paymentReference: r.paymentReference,
        status: r.status,
        grName: r.requestedByName,
        cashierName: r.verifiedByName,
        tableLabel: r.tableLabel,
        createdAt: r.createdAt.toISOString(),
        verifiedAt: r.verifiedAt?.toISOString() ?? null,
      })),
      gameSessions: gameSessions
        .filter((s) => inRange(s.verifiedAt, range.start, range.end))
        .map((s) => ({
          id: s.id,
          sessionCode: s.sessionCode,
          seatBookingId: s.seatBookingId,
          tableLabel: s.tableLabel,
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
      withdrawals: pWithdrawals.map((w) => ({
        id: w.id,
        settlementCode: w.settlementCode,
        category: w.category,
        paymentMethod: w.paymentMethod,
        tokenQty: w.tokenQty,
        amountInr: w.amountInr,
        cashReceivedFromGrInr: w.cashReceivedFromGrInr,
        cashPaidToPlayerInr: w.cashPaidToPlayerInr,
        walletCreditedInr: w.walletCreditedInr,
        walletTxId: w.walletTxId,
        remainingBalanceAfterInr: w.remainingBalanceAfterInr,
        status: w.status,
        paymentReference: w.paymentReference,
        failureReason: w.failureReason,
        grName: w.grName,
        cashierName: w.cashierName,
        note: w.note,
        createdAt: w.createdAt.toISOString(),
        approvedAt: w.approvedAt?.toISOString() ?? null,
        paidAt: w.paidAt?.toISOString() ?? null,
        failedAt: w.failedAt?.toISOString() ?? null,
      })),
      walletTransactions: walletTx.map((wt) => ({
        id: wt.id,
        txCode: wt.txCode,
        type: wt.type,
        amountInr: wt.amountInr,
        balanceAfterInr: wt.balanceAfterInr,
        note: wt.note,
        actorName: wt.actorName,
        createdAt: wt.createdAt.toISOString(),
      })),
      ledger: ledgerEntries.map((l) => ({
        id: l.id,
        transactionCode: l.transactionCode,
        type: l.type,
        status: l.status,
        amountInr: l.amountInr,
        tokenQty: l.tokenQty,
        denominationBreakdown: l.denominationBreakdown,
        paymentMethod: l.paymentMethod,
        paymentReference: l.paymentReference,
        referenceCode: l.referenceCode,
        grName: l.grName,
        dealerName: l.dealerName,
        cashierName: l.cashierName,
        note: l.note,
        createdAt: l.createdAt.toISOString(),
      })),
    };
  }

  async buildOverview(filters: {
    period?: string;
    from?: string;
    to?: string;
    search?: string;
    grId?: string;
    cashierId?: string;
    type?: string;
    status?: string;
  }) {
    const range = resolvePeriodRange(filters.period, filters.from, filters.to);
    const q = (filters.search ?? "").trim().toLowerCase();
    const grFilter = (filters.grId ?? "").trim() || undefined;
    const cashierFilter = (filters.cashierId ?? "").trim() || undefined;
    const typeFilter = (filters.type ?? "").trim().toUpperCase() || undefined;
    const statusFilter = (filters.status ?? "").trim().toUpperCase() || undefined;

    const [
      players,
      wallets,
      requests,
      issues,
      returns,
      playerRounds,
      gameSessions,
      dealerRounds,
      withdrawals,
      bonuses,
      ledgerEntries,
      staffUsers,
      compliance,
    ] = await Promise.all([
      this.prisma.user.findMany({
        where: { role: "PLAYER" },
        select: {
          id: true,
          fullName: true,
          employeeId: true,
          phone: true,
          email: true,
          kycStatus: true,
          profilePhotoUrl: true,
        },
        orderBy: { fullName: "asc" },
      }),
      this.prisma.playerWalletAccount.findMany(),
      this.prisma.chipRequest.findMany({ orderBy: { createdAt: "desc" } }),
      this.prisma.chipIssue.findMany({ orderBy: { createdAt: "desc" } }),
      this.prisma.chipReturnRequest.findMany({ orderBy: { createdAt: "desc" } }),
      this.prisma.playerGameRound.findMany({
        where: { status: "VERIFIED" },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.gameSessionResult.findMany({
        where: { status: "VERIFIED" },
        orderBy: { verifiedAt: "desc" },
      }),
      this.prisma.dealerGameRound.findMany({
        where: { isUndone: false },
        orderBy: { playedAt: "desc" },
        take: 500,
      }),
      this.prisma.withdrawalSettlement.findMany({ orderBy: { createdAt: "desc" } }),
      this.prisma.playerBonus.findMany({ orderBy: { createdAt: "desc" } }),
      this.prisma.financialLedgerEntry.findMany({
        where: {
          ...(range.start || range.end
            ? {
                createdAt: {
                  ...(range.start ? { gte: range.start } : {}),
                  ...(range.end ? { lt: range.end } : {}),
                },
              }
            : {}),
          ...(grFilter ? { grId: grFilter } : {}),
          ...(cashierFilter ? { cashierId: cashierFilter } : {}),
          ...(typeFilter && typeFilter !== "ALL"
            ? { type: typeFilter as FinancialLedgerType }
            : {}),
          ...(statusFilter && statusFilter !== "ALL"
            ? { status: statusFilter as FinancialLedgerStatus }
            : {}),
        },
        include: {
          player: { select: { id: true, fullName: true, employeeId: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 400,
      }),
      this.prisma.user.findMany({
        where: { role: { in: ["GAME_RUNNER", "CASHIER", "DEALER", "SUPER_ADMIN"] } },
        select: { id: true, fullName: true, role: true, employeeId: true },
        orderBy: { fullName: "asc" },
      }),
      this.prisma.chipVaultCompliance.findUnique({ where: { id: "default" } }),
    ]);

    const walletByUser = new Map(wallets.map((w) => [w.userId, w.balanceInr]));
    const pReqs = requests.filter(
      (r) =>
        inRange(r.createdAt, range.start, range.end) &&
        (!grFilter || r.requestedById === grFilter) &&
        (!cashierFilter || r.verifiedById === cashierFilter)
    );
    const pIssues = issues.filter(
      (i) =>
        inRange(i.createdAt, range.start, range.end) &&
        (!cashierFilter || i.issuedById === cashierFilter)
    );
    const pReturns = returns.filter(
      (r) =>
        inRange(r.createdAt, range.start, range.end) &&
        (!cashierFilter || r.reconciledById === cashierFilter)
    );
    const pRounds = playerRounds.filter(
      (r) =>
        inRange(r.createdAt, range.start, range.end) &&
        (!grFilter || r.grId === grFilter)
    );
    const pSessions = gameSessions.filter(
      (s) =>
        inRange(s.verifiedAt, range.start, range.end) &&
        (!grFilter || s.grId === grFilter)
    );
    const pWithdrawals = withdrawals.filter(
      (w) =>
        inRange(w.createdAt, range.start, range.end) &&
        (!grFilter || w.grId === grFilter) &&
        (!cashierFilter || w.cashierId === cashierFilter)
    );
    const pBonuses = bonuses.filter((b) => inRange(b.createdAt, range.start, range.end));

    const playerRows: PlayerFinancialSummary[] = players
      .map((u) => {
        const uReqs = pReqs.filter((r) => r.userId === u.id);
        const uExt = uReqs.filter(
          (r) =>
            r.status === "PAYMENT_VERIFIED" &&
            (r.paymentMethod === "CASH" || r.paymentMethod === "UPI")
        );
        const uIssues = pIssues.filter((i) => i.userId === u.id);
        const uClosedRet = pReturns.filter((r) => r.userId === u.id && r.status === "CLOSED");
        const uRounds = pRounds.filter((r) => r.playerId === u.id);
        const uLifeRounds = playerRounds.filter((r) => r.playerId === u.id);
        const uLifeBookingsWithRounds = new Set(uLifeRounds.map((r) => r.seatBookingId));
        const uSessions = pSessions.filter(
          (s) => s.playerId === u.id && !uLifeBookingsWithRounds.has(s.seatBookingId)
        );
        const uWithdrawals = pWithdrawals.filter((w) => w.userId === u.id);
        const uBonuses = pBonuses.filter((b) => b.userId === u.id);

        const totalInvestedInr = uExt.reduce((s, r) => s + r.requestedAmountInr, 0);
        const totalTokensCredited = uExt.reduce((s, r) => s + r.totalChipValueInr, 0);
        const totalGameProfitInr =
          uRounds.reduce((s, r) => s + r.winAmountInr, 0) +
          uSessions.filter((s) => s.netResultInr > 0).reduce((s, r) => s + r.netResultInr, 0);
        const totalGameLossInr =
          uRounds.reduce((s, r) => s + r.lossAmountInr, 0) +
          uSessions.filter((s) => s.netResultInr < 0).reduce((s, r) => s + Math.abs(r.netResultInr), 0);
        const netProfitLossInr = totalGameProfitInr - totalGameLossInr;

        const totalCashPayoutsInr = uWithdrawals.reduce((s, w) => {
          if (w.status === "PAID_CASH" || w.status === "PAID") return s + w.amountInr;
          if (w.status === "PAID_SPLIT") return s + (w.cashPaidToPlayerInr ?? 0);
          return s;
        }, 0);
        const totalWalletPayoutsInr = uWithdrawals.reduce((s, w) => {
          if (w.status === "WALLET_CREDITED") return s + w.amountInr;
          if (w.status === "PAID_SPLIT") return s + (w.walletCreditedInr ?? 0);
          return s;
        }, 0);
        const totalWithdrawnInr = totalCashPayoutsInr + totalWalletPayoutsInr;
        const pendingWithdrawalInr = uWithdrawals
          .filter((w) => w.status === "PENDING" || w.status === "APPROVED")
          .reduce((s, w) => s + w.amountInr, 0);
        const failedWithdrawalInr = uWithdrawals
          .filter((w) => w.status === "FAILED")
          .reduce((s, w) => s + w.amountInr, 0);

        // Lifetime authoritative balance
        const lifeDeposits = requests
          .filter(
            (r) =>
              r.userId === u.id &&
              r.status === "PAYMENT_VERIFIED" &&
              (r.paymentMethod === "CASH" || r.paymentMethod === "UPI")
          )
          .reduce((s, r) => s + r.requestedAmountInr, 0);
        const lifeBalanceBuyIns = requests
          .filter(
            (r) =>
              r.userId === u.id &&
              r.status === "PAYMENT_VERIFIED" &&
              r.paymentMethod === "BALANCE"
          )
          .reduce((s, r) => s + r.requestedAmountInr, 0);
        const lifeSessions = gameSessions.filter(
          (s) => s.playerId === u.id && !uLifeBookingsWithRounds.has(s.seatBookingId)
        );
        const lifeWins =
          uLifeRounds.reduce((s, r) => s + r.winAmountInr, 0) +
          lifeSessions.filter((s) => s.netResultInr > 0).reduce((s, r) => s + r.netResultInr, 0);
        const lifeLosses =
          uLifeRounds.reduce((s, r) => s + r.lossAmountInr, 0) +
          lifeSessions.filter((s) => s.netResultInr < 0).reduce((s, r) => s + Math.abs(r.netResultInr), 0);
        const lifeWd = withdrawals.filter((w) => w.userId === u.id);
        const lifeCompletedWd = lifeWd
          .filter(
            (w) =>
              w.status === "PAID_CASH" ||
              w.status === "WALLET_CREDITED" ||
              w.status === "PAID_SPLIT" ||
              w.status === "PAID"
          )
          .reduce((s, w) => s + w.amountInr, 0);
        const lifeOpenWd = lifeWd
          .filter((w) => w.status === "PENDING" || w.status === "APPROVED")
          .reduce((s, w) => s + w.amountInr, 0);
        const lifeCommittedProfitWd = lifeWd
          .filter(
            (w) =>
              (w.category === "PROFIT_ONLY" || w.category === "VERIFIED_WINNINGS") &&
              ["PENDING", "APPROVED", "PAID_CASH", "WALLET_CREDITED", "PAID_SPLIT", "PAID"].includes(w.status)
          )
          .reduce((s, w) => s + w.amountInr, 0);
        const totalAcctBal = Math.max(
          0,
          lifeDeposits + lifeBalanceBuyIns + lifeWins - lifeLosses - lifeCompletedWd
        );
        const availBal = Math.max(0, totalAcctBal - lifeOpenWd);
        const lifeIssued = issues.filter((i) => i.userId === u.id).reduce((s, i) => s + i.totalChipValueInr, 0);
        const lifeRet = returns.filter((r) => r.userId === u.id && r.status === "CLOSED").reduce((s, r) => s + (r.countedTotalInr ?? 0), 0);

        return {
          playerId: u.id,
          playerCode: playerCodeOf(u),
          fullName: u.fullName,
          phone: u.phone ?? "",
          email: u.email ?? "",
          kycStatus: u.kycStatus,
          profilePhotoUrl: u.profilePhotoUrl,
          totalInvestedInr,
          totalDepositedInr: totalInvestedInr,
          balanceRebuyInInr: uReqs
            .filter((r) => r.status === "PAYMENT_VERIFIED" && r.paymentMethod === "BALANCE")
            .reduce((s, r) => s + r.requestedAmountInr, 0),
          totalTokensCredited,
          totalTokensIssued: uIssues.reduce((s, i) => s + i.totalChipValueInr, 0),
          totalTokensReturned: uClosedRet.reduce((s, r) => s + (r.countedTotalInr ?? 0), 0),
          outstandingAtTableTokens: Math.max(0, lifeIssued - lifeRet),
          currentTokenBalance: Math.floor(availBal / 100),
          tokenBalanceValueInr: totalAcctBal,
          totalGameProfitInr,
          totalGameLossInr,
          netProfitLossInr,
          netResultStatus: (netProfitLossInr > 0
            ? "PROFIT"
            : netProfitLossInr < 0
              ? "LOSS"
              : "NO_PROFIT_NO_LOSS") as PlayerFinancialSummary["netResultStatus"],
          verifiedSessionsCount: uSessions.length,
          winningRoundsCount: uRounds.filter((r) => r.outcome === "WIN").length,
          losingRoundsCount: uRounds.filter((r) => r.outcome === "LOSS").length,
          drawRoundsCount: uRounds.filter((r) => r.outcome === "DRAW").length,
          eligibleProfitOnlyInr: Math.max(
            0,
            Math.min(availBal, Math.max(0, lifeWins - lifeLosses) - lifeCommittedProfitWd)
          ),
          totalWithdrawnInr,
          totalCashPayoutsInr,
          totalWalletPayoutsInr,
          pendingWithdrawalInr,
          failedWithdrawalInr,
          availableBalanceInr: availBal,
          separateWalletBalanceInr: walletByUser.get(u.id) ?? 0,
          totalBonusInr: uBonuses.reduce((s, b) => s + b.amountInr, 0),
          depositsCount: uExt.length,
          withdrawalsCount: uWithdrawals.filter(
            (w) =>
              w.status === "PAID_CASH" ||
              w.status === "WALLET_CREDITED" ||
              w.status === "PAID_SPLIT" ||
              w.status === "PAID"
          ).length,
        };
      })
      .filter((row) => {
        if (!q) return true;
        return (
          row.fullName.toLowerCase().includes(q) ||
          row.playerCode.toLowerCase().includes(q) ||
          row.phone.includes(q) ||
          row.email.toLowerCase().includes(q)
        );
      });

    // GR rollup
    const grMap = new Map<
      string,
      {
        staffId: string;
        name: string;
        playersServed: Set<string>;
        depositsLoggedCount: number;
        depositAmountInr: number;
        tokensRequested: number;
        roundsEnteredCount: number;
        sessionsVerifiedCount: number;
        withdrawalsInitiatedCount: number;
      }
    >();
    const ensureGr = (id: string, name: string) => {
      const cur = grMap.get(id) ?? {
        staffId: id,
        name,
        playersServed: new Set<string>(),
        depositsLoggedCount: 0,
        depositAmountInr: 0,
        tokensRequested: 0,
        roundsEnteredCount: 0,
        sessionsVerifiedCount: 0,
        withdrawalsInitiatedCount: 0,
      };
      grMap.set(id, cur);
      return cur;
    };
    for (const r of pReqs) {
      const cur = ensureGr(r.requestedById, r.requestedByName);
      cur.playersServed.add(r.userId);
      cur.depositsLoggedCount += 1;
      if (r.status === "PAYMENT_VERIFIED" && r.paymentMethod !== "BALANCE") {
        cur.depositAmountInr += r.requestedAmountInr;
      }
      cur.tokensRequested += r.totalChipValueInr;
    }
    for (const rnd of pRounds) {
      const cur = ensureGr(rnd.grId, rnd.grName);
      cur.playersServed.add(rnd.playerId);
      cur.roundsEnteredCount += 1;
    }
    for (const s of pSessions) {
      const cur = ensureGr(s.grId, s.grName);
      cur.playersServed.add(s.playerId);
      cur.sessionsVerifiedCount += 1;
    }
    for (const w of pWithdrawals) {
      if (!w.grId) continue;
      const cur = ensureGr(w.grId, w.grName ?? "GR");
      cur.playersServed.add(w.userId);
      cur.withdrawalsInitiatedCount += 1;
    }

    // Cashier rollup
    const cashierMap = new Map<
      string,
      {
        staffId: string;
        name: string;
        depositsVerifiedCount: number;
        amountVerifiedInr: number;
        tokensIssued: number;
        returnsReconciledCount: number;
        tokensReturned: number;
        cashReceivedFromGrInr: number;
        cashPaidOutInr: number;
        walletCreditedInr: number;
        withdrawalsFailedCount: number;
      }
    >();
    const ensureCashier = (id: string, name: string) => {
      const cur = cashierMap.get(id) ?? {
        staffId: id,
        name,
        depositsVerifiedCount: 0,
        amountVerifiedInr: 0,
        tokensIssued: 0,
        returnsReconciledCount: 0,
        tokensReturned: 0,
        cashReceivedFromGrInr: 0,
        cashPaidOutInr: 0,
        walletCreditedInr: 0,
        withdrawalsFailedCount: 0,
      };
      cashierMap.set(id, cur);
      return cur;
    };
    for (const r of pReqs) {
      if (!r.verifiedById || r.status !== "PAYMENT_VERIFIED") continue;
      const cur = ensureCashier(r.verifiedById, r.verifiedByName ?? "Cashier");
      cur.depositsVerifiedCount += 1;
      if (r.paymentMethod !== "BALANCE") cur.amountVerifiedInr += r.requestedAmountInr;
    }
    for (const i of pIssues) {
      ensureCashier(i.issuedById, i.issuedByName).tokensIssued += i.totalChipValueInr;
    }
    for (const r of pReturns) {
      if (!r.reconciledById || r.status !== "CLOSED") continue;
      const cur = ensureCashier(r.reconciledById, r.reconciledByName ?? "Cashier");
      cur.returnsReconciledCount += 1;
      cur.tokensReturned += r.countedTotalInr ?? 0;
    }
    for (const w of pWithdrawals) {
      if (!w.cashierId) continue;
      const cur = ensureCashier(w.cashierId, w.cashierName ?? "Cashier");
      if (w.status === "PAID_CASH" || w.status === "PAID") {
        cur.cashReceivedFromGrInr += w.cashReceivedFromGrInr ?? 0;
        cur.cashPaidOutInr += w.cashPaidToPlayerInr ?? w.amountInr;
      }
      if (w.status === "WALLET_CREDITED") {
        cur.walletCreditedInr += w.walletCreditedInr ?? w.amountInr;
      }
      if (w.status === "PAID_SPLIT") {
        cur.cashReceivedFromGrInr += w.cashReceivedFromGrInr ?? 0;
        cur.cashPaidOutInr += w.cashPaidToPlayerInr ?? 0;
        cur.walletCreditedInr += w.walletCreditedInr ?? 0;
      }
      if (w.status === "FAILED") cur.withdrawalsFailedCount += 1;
    }

    // Dealer rollup (active buzzer rounds + session count)
    const dealerMap = new Map<
      string,
      { dealerId: string; dealerName: string; dealerCode: string; roundsCount: number; lastTableLabel: string | null }
    >();
    for (const dr of dealerRounds.filter((d) => inRange(d.playedAt, range.start, range.end))) {
      const cur = dealerMap.get(dr.dealerId) ?? {
        dealerId: dr.dealerId,
        dealerName: dr.dealerName,
        dealerCode: dr.dealerCode,
        roundsCount: 0,
        lastTableLabel: dr.tableLabel,
      };
      cur.roundsCount += 1;
      dealerMap.set(dr.dealerId, cur);
    }

    const totalInvestedInr = playerRows.reduce((s, r) => s + r.totalInvestedInr, 0);
    const totalGameProfitInr = playerRows.reduce((s, r) => s + r.totalGameProfitInr, 0);
    const totalGameLossInr = playerRows.reduce((s, r) => s + r.totalGameLossInr, 0);

    return {
      period: range.period,
      periodLabel: range.label,
      conversionRate: 100,
      cashRedemptionEnabled: Boolean(compliance?.cashRedemptionEnabled),
      summary: {
        totalPlayers: playerRows.length,
        totalInvestedInr,
        totalAmountReceivedInr: totalInvestedInr,
        totalTokensCredited: playerRows.reduce((s, r) => s + r.totalTokensCredited, 0),
        totalTokensIssued: playerRows.reduce((s, r) => s + r.totalTokensIssued, 0),
        totalTokensReturned: playerRows.reduce((s, r) => s + r.totalTokensReturned, 0),
        totalReturnedValueInr: chipsToCash(
          playerRows.reduce((s, r) => s + r.totalTokensReturned, 0)
        ),
        totalGameProfitInr,
        totalGameLossInr,
        netProfitLossInr: totalGameProfitInr - totalGameLossInr,
        totalWithdrawnInr: playerRows.reduce((s, r) => s + r.totalWithdrawnInr, 0),
        totalCashPayoutsInr: playerRows.reduce((s, r) => s + r.totalCashPayoutsInr, 0),
        totalWalletPayoutsInr: playerRows.reduce((s, r) => s + r.totalWalletPayoutsInr, 0),
        pendingWithdrawalInr: playerRows.reduce((s, r) => s + r.pendingWithdrawalInr, 0),
        failedWithdrawalInr: playerRows.reduce((s, r) => s + r.failedWithdrawalInr, 0),
        totalTokenBalanceValueInr: playerRows.reduce((s, r) => s + r.availableBalanceInr, 0),
        totalSeparateWalletInr: playerRows.reduce((s, r) => s + r.separateWalletBalanceInr, 0),
        totalBonusInr: playerRows.reduce((s, r) => s + r.totalBonusInr, 0),
      },
      staffOptions: {
        grs: staffUsers.filter((s) => s.role === "GAME_RUNNER" || s.role === "SUPER_ADMIN"),
        cashiers: staffUsers.filter((s) => s.role === "CASHIER" || s.role === "SUPER_ADMIN"),
        dealers: staffUsers.filter((s) => s.role === "DEALER"),
      },
      players: playerRows,
      grReports: Array.from(grMap.values()).map((g) => ({
        staffId: g.staffId,
        name: g.name,
        playersServedCount: g.playersServed.size,
        depositsLoggedCount: g.depositsLoggedCount,
        depositAmountInr: g.depositAmountInr,
        tokensRequested: g.tokensRequested,
        roundsEnteredCount: g.roundsEnteredCount,
        sessionsVerifiedCount: g.sessionsVerifiedCount,
        withdrawalsInitiatedCount: g.withdrawalsInitiatedCount,
      })),
      cashierReports: Array.from(cashierMap.values()),
      dealerReports: Array.from(dealerMap.values()),
      ledger: ledgerEntries
        .filter((l) => {
          if (!q) return true;
          return (
            l.transactionCode.toLowerCase().includes(q) ||
            l.player.fullName.toLowerCase().includes(q) ||
            playerCodeOf(l.player).toLowerCase().includes(q) ||
            (l.referenceCode ?? "").toLowerCase().includes(q) ||
            (l.paymentReference ?? "").toLowerCase().includes(q) ||
            (l.note ?? "").toLowerCase().includes(q)
          );
        })
        .map((l) => ({
          id: l.id,
          transactionCode: l.transactionCode,
          playerId: l.player.id,
          playerCode: playerCodeOf(l.player),
          playerName: l.player.fullName,
          type: l.type,
          status: l.status,
          amountInr: l.amountInr,
          tokenQty: l.tokenQty,
          denominationBreakdown: l.denominationBreakdown,
          paymentMethod: l.paymentMethod,
          paymentReference: l.paymentReference,
          referenceCode: l.referenceCode,
          grName: l.grName,
          dealerName: l.dealerName,
          cashierName: l.cashierName,
          note: l.note,
          createdAt: l.createdAt.toISOString(),
        })),
    };
  }
}

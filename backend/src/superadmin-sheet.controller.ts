import {
  BadRequestException,
  Controller,
  Get,
  Query,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Response } from "express";
import { Prisma } from "@prisma/client";
import { playingSeconds } from "./attendance";
import { OFFICIAL_CHIP_DENOMINATIONS } from "./chip-vault.controller";
import { chipsToCash, computePnl } from "./chip-ratio";
import { PrismaService } from "./prisma.service";
import { Roles, RolesGuard, SessionGuard } from "./security";
import { buildXlsxWorkbook, type ExcelSheet } from "./xlsx-builder";

const DENOMS = OFFICIAL_CHIP_DENOMINATIONS.map((d) => d.denomination);

function playerCodeOf(user: { id: string; employeeId: string | null }): string {
  return user.employeeId || `PK-${user.id.slice(0, 6).toUpperCase()}`;
}

function bookingCodeOf(id: string): string {
  return `BK-${id.slice(0, 6).toUpperCase()}`;
}

function parseIstDateBound(raw: string | undefined, endOfDay: boolean): Date | null {
  const clean = (raw ?? "").trim();
  if (!clean) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) {
    throw new BadRequestException("Date filter must be YYYY-MM-DD.");
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const startMs = Date.UTC(y, m - 1, d) - 330 * 60 * 1000;
  return new Date(endOfDay ? startMs + 24 * 60 * 60 * 1000 - 1 : startMs);
}

function formatIst(value: Date | null | undefined): string {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(value);
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

function todayIstKey(): string {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
}

function parseCoinQtyMap(raw: Prisma.JsonValue | null | undefined): Record<number, number> {
  const map: Record<number, number> = { 50: 0, 100: 0, 500: 0, 1000: 0, 5000: 0, 25000: 0 };
  if (!Array.isArray(raw)) return map;
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const denom = Number(obj.denomination);
    const qty = Number(obj.quantity);
    if (Number.isFinite(denom) && Number.isFinite(qty) && qty > 0) {
      map[denom] = (map[denom] ?? 0) + Math.floor(qty);
    }
  }
  return map;
}

function compactCoins(map: Record<number, number>): string {
  return DENOMS.filter((d) => (map[d] ?? 0) > 0)
    .map((d) => `${d}x${map[d]}`)
    .join(" · ");
}

function matchesSearch(haystack: Array<string | null | undefined>, q: string): boolean {
  if (!q) return true;
  return haystack.some((v) => (v ?? "").toLowerCase().includes(q));
}

@Controller("api/superadmin/sheet")
@UseGuards(SessionGuard, RolesGuard)
@Roles("SUPER_ADMIN", "MANAGER")
export class SuperAdminSheetController {
  constructor(private readonly prisma: PrismaService) {}

  private async buildMasterData(fromParam?: string, toParam?: string, searchParam?: string) {
    const fromDate = parseIstDateBound(fromParam, false);
    const toDate = parseIstDateBound(toParam, true);
    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException("'From' date cannot be after 'To' date.");
    }
    const q = (searchParam ?? "").trim().toLowerCase();
    const now = new Date();

    const dateFilter = (field: "createdAt" | "givenAt") =>
      fromDate || toDate
        ? {
            [field]: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {};

    const [
      players,
      bookings,
      chipRequests,
      chipIssues,
      chipReturns,
      balanceAccounts,
      balanceTxs,
      bonuses,
      orders,
      dealerTips,
    ] = await Promise.all([
      this.prisma.user.findMany({
        where: { role: "PLAYER" },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          employeeId: true,
          fullName: true,
          phone: true,
          email: true,
          kycStatus: true,
          profilePhotoUrl: true,
          createdAt: true,
        },
      }),
      this.prisma.seatBooking.findMany({
        where: dateFilter("createdAt"),
        orderBy: { createdAt: "desc" },
        include: {
          user: {
            select: {
              id: true,
              employeeId: true,
              fullName: true,
              phone: true,
            },
          },
          table: { select: { name: true, zone: true } },
          chairs: { orderBy: { chairLabel: "asc" }, select: { chairLabel: true } },
          breaks: { select: { startedAt: true, endedAt: true } },
        },
      }),
      this.prisma.chipRequest.findMany({
        where: dateFilter("createdAt"),
        orderBy: { createdAt: "desc" },
        include: {
          user: {
            select: { id: true, employeeId: true, fullName: true, phone: true },
          },
          table: { select: { name: true, zone: true } },
          chipIssue: {
            select: {
              issueCode: true,
              createdAt: true,
              grHandedAt: true,
              grCollectedByName: true,
              issuedByName: true,
            },
          },
        },
      }),
      this.prisma.chipIssue.findMany({
        where: dateFilter("createdAt"),
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          issueCode: true,
          chipRequestId: true,
          seatBookingId: true,
          userId: true,
          items: true,
          totalChipValueInr: true,
          totalChipCount: true,
          createdAt: true,
          grHandedAt: true,
        },
      }),
      this.prisma.chipReturnRequest.findMany({
        where: dateFilter("createdAt"),
        orderBy: { createdAt: "desc" },
        include: {
          user: {
            select: { id: true, employeeId: true, fullName: true, phone: true },
          },
          table: { select: { name: true, zone: true } },
        },
      }),
      this.prisma.playerBalanceAccount.findMany({
        select: {
          userId: true,
          balanceInr: true,
          totalCreditedInr: true,
          totalDebitedInr: true,
          updatedAt: true,
        },
      }),
      this.prisma.playerBalanceTransaction.findMany({
        where: dateFilter("createdAt"),
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: { id: true, employeeId: true, fullName: true } },
          chipReturn: { select: { returnCode: true } },
        },
      }),
      this.prisma.playerBonus.findMany({
        where: dateFilter("createdAt"),
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: { id: true, employeeId: true, fullName: true } },
        },
      }),
      this.prisma.memberOrder.findMany({
        where: dateFilter("createdAt"),
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          userId: true,
          total: true,
          status: true,
          tableLabel: true,
          createdAt: true,
        },
      }),
      this.prisma.dealerTip.findMany({
        where: dateFilter("createdAt"),
        orderBy: { createdAt: "desc" },
        take: 1000,
      }),
    ]);

    const balanceMap = new Map(balanceAccounts.map((b) => [b.userId, b]));
    const bookingById = new Map(bookings.map((b) => [b.id, b]));

    const playerSummaryRows = players
      .map((p) => {
        const pCode = playerCodeOf(p);
        const pBookings = bookings.filter((b) => b.userId === p.id);
        const pReqs = chipRequests.filter((r) => r.userId === p.id);
        const pIssues = chipIssues.filter((i) => i.userId === p.id);
        const pReturns = chipReturns.filter((r) => r.userId === p.id);
        const pBonuses = bonuses.filter((b) => b.userId === p.id);
        const pOrders = orders.filter(
          (o) => o.userId === p.id && o.status !== "CANCELLED"
        );

        const latestBooking = pBookings[0] ?? null;
        const firstBooking = pBookings.length ? pBookings[pBookings.length - 1] : null;
        let totalPlaySeconds = 0;
        let lastCheckIn: Date | null = null;
        let lastSeatIn: Date | null = null;
        let lastCheckOut: Date | null = null;

        for (const b of pBookings) {
          totalPlaySeconds += playingSeconds(b.seatInAt, b.checkedOutAt, b.breaks, now);
          if (b.checkedInAt && (!lastCheckIn || b.checkedInAt > lastCheckIn)) {
            lastCheckIn = b.checkedInAt;
          }
          if (b.seatInAt && (!lastSeatIn || b.seatInAt > lastSeatIn)) {
            lastSeatIn = b.seatInAt;
          }
          if (b.checkedOutAt && (!lastCheckOut || b.checkedOutAt > lastCheckOut)) {
            lastCheckOut = b.checkedOutAt;
          }
        }

        let cashPaid = 0;
        let upiPaid = 0;
        let balancePaid = 0;
        let pendingPaid = 0;
        let pendingCount = 0;
        let withdrawnCount = 0;
        let withdrawnAmount = 0;
        let verifiedRounds = 0;
        for (const r of pReqs) {
          if (r.status === "PAYMENT_VERIFIED") {
            verifiedRounds += 1;
            if (r.paymentMethod === "CASH") cashPaid += r.requestedAmountInr;
            else if (r.paymentMethod === "BALANCE") balancePaid += r.requestedAmountInr;
            else upiPaid += r.requestedAmountInr;
          } else if (r.status === "PENDING") {
            pendingCount += 1;
            pendingPaid += r.requestedAmountInr;
          } else if (r.status === "CANCELLED") {
            withdrawnCount += 1;
            withdrawnAmount += r.requestedAmountInr;
          }
        }

        const totalDenomQty: Record<number, number> = {
          50: 0,
          100: 0,
          500: 0,
          1000: 0,
          5000: 0,
          25000: 0,
        };
        let totalChipsIssuedValue = 0;
        let totalChipsIssuedQty = 0;
        for (const iss of pIssues) {
          totalChipsIssuedValue += iss.totalChipValueInr;
          totalChipsIssuedQty += iss.totalChipCount;
          const dm = parseCoinQtyMap(iss.items);
          for (const d of DENOMS) {
            totalDenomQty[d] += dm[d] ?? 0;
          }
        }

        let leftoverReturnedChips = 0;
        let keptBalanceValue = 0;
        let cashPayoutValue = 0;
        let hasClosedReturn = false;
        for (const ret of pReturns) {
          if (ret.status === "CLOSED") {
            hasClosedReturn = true;
            const chipVal = ret.countedTotalInr ?? ret.dealerTotalInr;
            leftoverReturnedChips += chipVal;
            if (ret.settlementChoice === "KEEP_BALANCE" || !ret.settlementChoice) {
              keptBalanceValue += chipsToCash(chipVal);
            } else if (ret.settlementChoice === "CASH_PAYOUT" && ret.payoutCompletedAt) {
              cashPayoutValue += ret.eligibleAmountInr ?? 0;
            }
          }
        }
        const totalInvested = cashPaid + upiPaid + balancePaid;
        const pnl = computePnl(totalInvested, leftoverReturnedChips, hasClosedReturn);
        const leftoverReturnedValue = pnl.returnedCashInr;

        const currentBalance = balanceMap.get(p.id)?.balanceInr ?? 0;
        const totalBonus = pBonuses.reduce((sum, b) => sum + b.amountInr, 0);
        const foodTotal = pOrders.reduce((sum, o) => sum + o.total, 0);

        let currentStatus = "Registered";
        if (latestBooking) {
          if (latestBooking.checkedOutAt) currentStatus = "Checked Out";
          else if (latestBooking.seatInAt) currentStatus = "Playing";
          else if (latestBooking.checkedInAt) currentStatus = "Waiting Chips";
          else currentStatus = "Booked";
        }

        return {
          userId: p.id,
          playerCode: pCode,
          fullName: p.fullName,
          phone: p.phone ?? "",
          email: p.email ?? "",
          kycStatus: p.kycStatus,
          profilePhotoUrl: p.profilePhotoUrl,
          registeredAt: p.createdAt.toISOString(),
          registeredAtLabel: formatIst(p.createdAt),
          totalVisits: pBookings.length,
          latestTable: latestBooking?.table?.name ?? latestBooking?.tableLabel ?? "",
          latestSeat: latestBooking?.chairs.map((c) => c.chairLabel).join(", ") ?? "",
          currentStatus,
          totalPlaySeconds,
          totalPlayLabel: formatDuration(totalPlaySeconds),
          buyInRoundsCount: verifiedRounds,
          totalPaidCash: cashPaid,
          totalPaidUpi: upiPaid,
          totalPaidBalance: balancePaid,
          totalPaidVerified: cashPaid + upiPaid + balancePaid,
          pendingRequestsCount: pendingCount,
          pendingAmount: pendingPaid,
          withdrawnCount,
          withdrawnAmount,
          totalChipsIssuedValue,
          totalChipsIssuedQty,
          coins50: totalDenomQty[50],
          coins100: totalDenomQty[100],
          coins500: totalDenomQty[500],
          coins1000: totalDenomQty[1000],
          coins5000: totalDenomQty[5000],
          coins25000: totalDenomQty[25000],
          leftoverReturnedValue,
          leftoverReturnedChips,
          netPnlCash: pnl.netPnlCashInr,
          pnlStatus: pnl.pnlStatus,
          keptBalanceValue,
          cashPayoutValue,
          currentBalance,
          totalBonus,
          foodOrdersCount: pOrders.length,
          foodTotal,
          firstVisitLabel: formatIst(firstBooking?.createdAt ?? null),
          lastCheckInLabel: formatIst(lastCheckIn),
          lastSeatInLabel: formatIst(lastSeatIn),
          lastCheckOutLabel: formatIst(lastCheckOut),
        };
      })
      .filter((row) =>
        matchesSearch(
          [
            row.playerCode,
            row.userId,
            row.fullName,
            row.phone,
            row.email,
            row.latestTable,
            row.latestSeat,
          ],
          q
        )
      );

    const buyInRows = chipRequests
      .map((r) => {
        const dm = parseCoinQtyMap(r.items);
        const pCode = playerCodeOf(r.user);
        const bCode = bookingCodeOf(r.seatBookingId);
        return {
          id: r.id,
          requestCode: r.requestCode,
          roundNumber: r.roundNumber,
          isExtraRequest: r.isExtraRequest,
          bookingCode: bCode,
          playerCode: pCode,
          userId: r.user.id,
          playerName: r.user.fullName,
          phone: r.user.phone ?? "",
          tableName: r.table?.name ?? r.tableLabel,
          seatLabels: r.seatLabels.join(", "),
          status: r.status,
          paymentMethod: r.paymentMethod,
          paymentReference: r.paymentReference ?? "",
          totalAmount: r.requestedAmountInr,
          chipPoints: r.totalChipValueInr,
          totalChipCount: r.totalChipCount,
          coins50: dm[50],
          coins100: dm[100],
          coins500: dm[500],
          coins1000: dm[1000],
          coins5000: dm[5000],
          coins25000: dm[25000],
          coinBreakdown: compactCoins(dm),
          grName: r.requestedByName,
          grSubmitLabel: formatIst(r.givenAt ?? r.createdAt),
          cashierName: r.verifiedByName ?? "",
          cashierAcceptedLabel: formatIst(r.cashierAcceptedAt ?? r.verifiedAt),
          issueCode: r.chipIssue?.issueCode ?? "",
          issuedToGrLabel: formatIst(r.chipIssue?.createdAt ?? null),
          grHandedLabel: formatIst(r.chipIssue?.grHandedAt ?? null),
          isWithdrawal: r.isWithdrawal,
          remark: r.withdrawalRemark ?? r.cancelReason ?? r.verificationNote ?? r.note ?? "",
          cancelledByName: r.cancelledByName ?? "",
          cancelledAtLabel: formatIst(r.cancelledAt),
        };
      })
      .filter((r) =>
        matchesSearch(
          [
            r.requestCode,
            r.issueCode,
            r.bookingCode,
            r.playerCode,
            r.userId,
            r.playerName,
            r.phone,
            r.tableName,
            r.paymentReference,
            r.remark,
          ],
          q
        )
      );

    const returnRows = chipReturns
      .map((ret) => {
        const pCode = playerCodeOf(ret.user);
        return {
          id: ret.id,
          returnCode: ret.returnCode,
          bookingCode: bookingCodeOf(ret.seatBookingId),
          playerCode: pCode,
          userId: ret.user.id,
          playerName: ret.user.fullName,
          tableName: ret.table?.name ?? ret.tableLabel,
          seatLabels: ret.seatLabels.join(", "),
          status: ret.status,
          settlementChoice: ret.settlementChoice ?? "",
          submittedCoins: ret.dealerTotalCount,
          submittedValue: ret.dealerTotalInr,
          submittedCashValue: chipsToCash(ret.dealerTotalInr),
          countedCoins: ret.countedTotalCount ?? 0,
          countedValue: ret.countedTotalInr ?? 0,
          countedCashValue: chipsToCash(ret.countedTotalInr ?? 0),
          discrepancy: ret.discrepancyInr ?? 0,
          issuedTotal: ret.issuedTotalInr,
          expectedReturn: ret.expectedReturnInr,
          submittedByName: ret.dealerName,
          submittedAtLabel: formatIst(ret.createdAt),
          reconciledByName: ret.reconciledByName ?? "",
          reconciledAtLabel: formatIst(ret.reconciledAt),
          payoutRef: ret.payoutReference ?? "",
          note: ret.discrepancyNote ?? ret.dealerNote ?? "",
        };
      })
      .filter((r) =>
        matchesSearch(
          [
            r.returnCode,
            r.bookingCode,
            r.playerCode,
            r.userId,
            r.playerName,
            r.tableName,
            r.payoutRef,
            r.note,
          ],
          q
        )
      );

    const sessionRows = bookings
      .map((b) => {
        const pCode = playerCodeOf(b.user);
        const sReqs = chipRequests.filter((r) => r.seatBookingId === b.id);
        const sIssues = chipIssues.filter((i) => i.seatBookingId === b.id);
        const sReturns = chipReturns.filter(
          (r) => r.seatBookingId === b.id && r.status === "CLOSED"
        );
        const sOrders = orders.filter(
          (o) =>
            o.userId === b.userId &&
            o.status !== "CANCELLED" &&
            o.createdAt >= b.createdAt &&
            (!b.checkedOutAt || o.createdAt <= b.checkedOutAt)
        );
        const playSec = playingSeconds(b.seatInAt, b.checkedOutAt, b.breaks, now);
        const verifiedPaid = sReqs
          .filter((r) => r.status === "PAYMENT_VERIFIED")
          .reduce((sum, r) => sum + r.requestedAmountInr, 0);
        const chipsIssued = sIssues.reduce((sum, i) => sum + i.totalChipValueInr, 0);
        const returnedChips = sReturns.reduce(
          (sum, r) => sum + (r.countedTotalInr ?? r.dealerTotalInr),
          0
        );
        const sPnl = computePnl(verifiedPaid, returnedChips, sReturns.length > 0);
        const returnedVal = sPnl.returnedCashInr;
        return {
          id: b.id,
          bookingCode: bookingCodeOf(b.id),
          playerCode: pCode,
          userId: b.user.id,
          playerName: b.user.fullName,
          phone: b.user.phone ?? "",
          zone: b.zone,
          tableName: b.table?.name ?? b.tableLabel,
          seatLabels: b.chairs.map((c) => c.chairLabel).join(", "),
          status: b.checkedOutAt
            ? "CHECKED_OUT"
            : b.seatInAt
              ? "PLAYING"
              : b.checkedInAt
                ? "WAITING_CHIPS"
                : b.status,
          bookedAtLabel: formatIst(b.createdAt),
          checkInLabel: formatIst(b.checkedInAt),
          seatInLabel: formatIst(b.seatInAt),
          checkOutLabel: formatIst(b.checkedOutAt),
          playDurationLabel: formatDuration(playSec),
          playMinutes: Math.round(playSec / 60),
          roundsCount: sReqs.filter((r) => r.status !== "CANCELLED").length,
          verifiedPaid,
          chipsIssued,
          leftoverReturned: returnedVal,
          netPnlCash: sPnl.netPnlCashInr,
          pnlStatus: sPnl.pnlStatus,
          foodOrdersCount: sOrders.length,
        };
      })
      .filter((s) =>
        matchesSearch(
          [s.bookingCode, s.playerCode, s.userId, s.playerName, s.phone, s.tableName, s.seatLabels],
          q
        )
      );

    const ledgerRows = [
      ...balanceTxs.map((tx) => ({
        recordType: "BALANCE_TX",
        refId: tx.id.slice(0, 8).toUpperCase(),
        playerCode: playerCodeOf(tx.user),
        userId: tx.user.id,
        playerName: tx.user.fullName,
        category: tx.type,
        amount: tx.amountInr,
        balanceAfter: tx.balanceAfterInr,
        relatedRef:
          tx.chipReturn?.returnCode ??
          (tx.seatBookingId ? bookingCodeOf(tx.seatBookingId) : ""),
        actor: tx.actorName,
        note: tx.note ?? "",
        createdAt: tx.createdAt.getTime(),
        createdAtLabel: formatIst(tx.createdAt),
      })),
      ...bonuses.map((bn) => ({
        recordType: "BONUS",
        refId: bn.id.slice(0, 8).toUpperCase(),
        playerCode: playerCodeOf(bn.user),
        userId: bn.user.id,
        playerName: bn.user.fullName,
        category: bn.bonusType,
        amount: bn.amountInr,
        balanceAfter: null as number | null,
        relatedRef:
          bn.seatBookingId && bookingById.has(bn.seatBookingId)
            ? bookingCodeOf(bn.seatBookingId)
            : bn.tableLabel ?? "",
        actor: bn.issuedByName,
        note: bn.reason,
        createdAt: bn.createdAt.getTime(),
        createdAtLabel: formatIst(bn.createdAt),
      })),
    ]
      .sort((a, b) => b.createdAt - a.createdAt)
      .filter((l) =>
        matchesSearch(
          [l.refId, l.playerCode, l.userId, l.playerName, l.category, l.relatedRef, l.actor, l.note],
          q
        )
      );

    const tipRows = dealerTips
      .map((t) => ({
        tipCode: t.tipCode,
        dealerCode: t.dealerCode,
        dealerName: t.dealerName,
        playerCode: t.playerCode,
        playerName: t.playerName,
        tableLabel: t.tableLabel,
        seatLabel: t.seatLabel || "",
        amountChips: t.amountChips,
        note: t.note || "",
        createdAtLabel: formatIst(t.createdAt),
      }))
      .filter((t) =>
        matchesSearch(
          [t.tipCode, t.dealerCode, t.dealerName, t.playerCode, t.playerName, t.tableLabel, t.seatLabel, t.note],
          q
        )
      );

    const summary = {
      totalPlayers: playerSummaryRows.length,
      totalPaidCash: playerSummaryRows.reduce((s, r) => s + r.totalPaidCash, 0),
      totalPaidUpi: playerSummaryRows.reduce((s, r) => s + r.totalPaidUpi, 0),
      totalPaidBalance: playerSummaryRows.reduce((s, r) => s + r.totalPaidBalance, 0),
      totalPaidVerified: playerSummaryRows.reduce((s, r) => s + r.totalPaidVerified, 0),
      totalChipsIssuedValue: playerSummaryRows.reduce((s, r) => s + r.totalChipsIssuedValue, 0),
      totalChipsIssuedQty: playerSummaryRows.reduce((s, r) => s + r.totalChipsIssuedQty, 0),
      totalLeftoverReturned: playerSummaryRows.reduce((s, r) => s + r.leftoverReturnedValue, 0),
      totalProfit: playerSummaryRows
        .filter((r) => r.pnlStatus === "PROFIT")
        .reduce((s, r) => s + r.netPnlCash, 0),
      totalLoss: playerSummaryRows
        .filter((r) => r.pnlStatus === "LOSS")
        .reduce((s, r) => s + Math.abs(r.netPnlCash), 0),
      totalCurrentBalance: playerSummaryRows.reduce((s, r) => s + r.currentBalance, 0),
      totalBonus: playerSummaryRows.reduce((s, r) => s + r.totalBonus, 0),
      totalFoodValue: playerSummaryRows.reduce((s, r) => s + r.foodTotal, 0),
      totalBuyInRows: buyInRows.length,
      totalReturnRows: returnRows.length,
      totalSessionRows: sessionRows.length,
      totalLedgerRows: ledgerRows.length,
      totalTipRows: tipRows.length,
      totalDealerTipChips: tipRows.reduce((s, r) => s + r.amountChips, 0),
    };

    return {
      generatedAt: now.toISOString(),
      generatedAtLabel: formatIst(now),
      filters: {
        from: (fromParam ?? "").trim(),
        to: (toParam ?? "").trim(),
        search: (searchParam ?? "").trim(),
      },
      summary,
      players: playerSummaryRows,
      buyIns: buyInRows,
      returns: returnRows,
      sessions: sessionRows,
      ledger: ledgerRows,
      tips: tipRows,
    };
  }

  @Get()
  async getSheet(
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("search") search?: string
  ) {
    return this.buildMasterData(from, to, search);
  }

  @Get("export.xlsx")
  async exportWorkbook(
    @Res() res: Response,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("search") search?: string
  ) {
    const data = await this.buildMasterData(from, to, search);

    const playerSheet: ExcelSheet = {
      name: "Player Summary",
      columns: [
        { header: "Emp / Player ID", width: 15 },
        { header: "Full Name", width: 22 },
        { header: "Phone", width: 15 },
        { header: "Email", width: 26 },
        { header: "KYC Status", width: 15 },
        { header: "Registered (IST)", width: 22 },
        { header: "Current Status", width: 15 },
        { header: "Total Visits", width: 12, numeric: true },
        { header: "Latest Table", width: 16 },
        { header: "Latest Seat", width: 16 },
        { header: "Play Time", width: 12 },
        { header: "Verified Rounds", width: 14, numeric: true },
        { header: "Paid Cash", width: 14, numeric: true },
        { header: "Paid UPI", width: 14, numeric: true },
        { header: "Paid Balance", width: 14, numeric: true },
        { header: "Total Paid", width: 14, numeric: true },
        { header: "Pending Count", width: 13, numeric: true },
        { header: "Pending Amount", width: 15, numeric: true },
        { header: "Withdrawn Count", width: 15, numeric: true },
        { header: "Withdrawn Amount", width: 16, numeric: true },
        { header: "Chips Issued Value", width: 17, numeric: true },
        { header: "Chips Taken Qty", width: 15, numeric: true },
        { header: "50 Coins", width: 11, numeric: true },
        { header: "100 Coins", width: 11, numeric: true },
        { header: "500 Coins", width: 11, numeric: true },
        { header: "1,000 Coins", width: 12, numeric: true },
        { header: "5,000 Coins", width: 12, numeric: true },
        { header: "25,000 Coins", width: 13, numeric: true },
        { header: "Off Loading (Cash)", width: 20, numeric: true },
        { header: "Profit / Loss (Cash)", width: 18, numeric: true },
        { header: "P&L Status", width: 12 },
        { header: "Kept in Balance", width: 15, numeric: true },
        { header: "Cash Payout", width: 14, numeric: true },
        { header: "Club Balance", width: 14, numeric: true },
        { header: "Total Bonus", width: 13, numeric: true },
        { header: "Food Orders", width: 12, numeric: true },
        { header: "Food Total", width: 13, numeric: true },
        { header: "First Visit (IST)", width: 22 },
        { header: "Last Check-In (IST)", width: 22 },
        { header: "Last Seat-In (IST)", width: 22 },
        { header: "Last Check-Out (IST)", width: 22 },
      ],
      rows: data.players.map((p) => [
        p.playerCode,
        p.fullName,
        p.phone,
        p.email,
        p.kycStatus,
        p.registeredAtLabel,
        p.currentStatus,
        p.totalVisits,
        p.latestTable,
        p.latestSeat,
        p.totalPlayLabel,
        p.buyInRoundsCount,
        p.totalPaidCash,
        p.totalPaidUpi,
        p.totalPaidBalance,
        p.totalPaidVerified,
        p.pendingRequestsCount,
        p.pendingAmount,
        p.withdrawnCount,
        p.withdrawnAmount,
        p.totalChipsIssuedValue,
        p.totalChipsIssuedQty,
        p.coins50,
        p.coins100,
        p.coins500,
        p.coins1000,
        p.coins5000,
        p.coins25000,
        p.leftoverReturnedValue,
        p.netPnlCash,
        p.pnlStatus,
        p.keptBalanceValue,
        p.cashPayoutValue,
        p.currentBalance,
        p.totalBonus,
        p.foodOrdersCount,
        p.foodTotal,
        p.firstVisitLabel,
        p.lastCheckInLabel,
        p.lastSeatInLabel,
        p.lastCheckOutLabel,
      ]),
      autoSumCols: [7, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32, 33, 34, 35, 36],
    };

    const buyInSheet: ExcelSheet = {
      name: "Chip Buy-Ins",
      columns: [
        { header: "Request ID", width: 17 },
        { header: "Round", width: 8, numeric: true },
        { header: "Extra?", width: 8 },
        { header: "Booking ID", width: 12 },
        { header: "Emp / Player ID", width: 15 },
        { header: "Player Name", width: 20 },
        { header: "Phone", width: 14 },
        { header: "Table", width: 15 },
        { header: "Seat(s)", width: 14 },
        { header: "Status", width: 18 },
        { header: "Method", width: 9 },
        { header: "Payment Ref", width: 18 },
        { header: "Cash Invested", width: 14, numeric: true },
        { header: "Chip Points", width: 12, numeric: true },
        { header: "Total Coins", width: 11, numeric: true },
        { header: "50 Qty", width: 9, numeric: true },
        { header: "100 Qty", width: 9, numeric: true },
        { header: "500 Qty", width: 9, numeric: true },
        { header: "1,000 Qty", width: 10, numeric: true },
        { header: "5,000 Qty", width: 10, numeric: true },
        { header: "25,000 Qty", width: 11, numeric: true },
        { header: "Coin Breakdown", width: 28 },
        { header: "GR Name", width: 18 },
        { header: "GR Submit (IST)", width: 22 },
        { header: "Cashier Name", width: 18 },
        { header: "Cashier Accepted (IST)", width: 22 },
        { header: "Issue ID", width: 17 },
        { header: "Issued to GR (IST)", width: 22 },
        { header: "Timer Start / Handed (IST)", width: 23 },
        { header: "Withdrawn?", width: 11 },
        { header: "Remark / Note", width: 28 },
        { header: "Cancelled By", width: 16 },
        { header: "Cancelled At (IST)", width: 22 },
      ],
      rows: data.buyIns.map((r) => [
        r.requestCode,
        r.roundNumber,
        r.isExtraRequest,
        r.bookingCode,
        r.playerCode,
        r.playerName,
        r.phone,
        r.tableName,
        r.seatLabels,
        r.status,
        r.paymentMethod,
        r.paymentReference,
        r.totalAmount,
        r.chipPoints,
        r.totalChipCount,
        r.coins50,
        r.coins100,
        r.coins500,
        r.coins1000,
        r.coins5000,
        r.coins25000,
        r.coinBreakdown,
        r.grName,
        r.grSubmitLabel,
        r.cashierName,
        r.cashierAcceptedLabel,
        r.issueCode,
        r.issuedToGrLabel,
        r.grHandedLabel,
        r.isWithdrawal,
        r.remark,
        r.cancelledByName,
        r.cancelledAtLabel,
      ]),
      autoSumCols: [12, 13, 14, 15, 16, 17, 18, 19, 20],
    };

    const returnSheet: ExcelSheet = {
      name: "Off Loading",
      columns: [
        { header: "Return ID", width: 17 },
        { header: "Booking ID", width: 12 },
        { header: "Emp / Player ID", width: 15 },
        { header: "Player Name", width: 20 },
        { header: "Table", width: 15 },
        { header: "Seat(s)", width: 14 },
        { header: "Status", width: 17 },
        { header: "Preference", width: 15 },
        { header: "Submitted Coins", width: 14, numeric: true },
        { header: "Submitted Chips", width: 14, numeric: true },
        { header: "Submitted Cash (x100)", width: 19, numeric: true },
        { header: "Counted Coins", width: 13, numeric: true },
        { header: "Counted Chips", width: 13, numeric: true },
        { header: "Counted Cash (x100)", width: 18, numeric: true },
        { header: "Discrepancy (Chips)", width: 17, numeric: true },
        { header: "Issued Chips", width: 13, numeric: true },
        { header: "Expected Return (Chips)", width: 20, numeric: true },
        { header: "Submitted By", width: 18 },
        { header: "Submitted At (IST)", width: 22 },
        { header: "Reconciled By", width: 18 },
        { header: "Reconciled At (IST)", width: 22 },
        { header: "Payout Ref", width: 16 },
        { header: "Note", width: 26 },
      ],
      rows: data.returns.map((r) => [
        r.returnCode,
        r.bookingCode,
        r.playerCode,
        r.playerName,
        r.tableName,
        r.seatLabels,
        r.status,
        r.settlementChoice,
        r.submittedCoins,
        r.submittedValue,
        r.submittedCashValue,
        r.countedCoins,
        r.countedValue,
        r.countedCashValue,
        r.discrepancy,
        r.issuedTotal,
        r.expectedReturn,
        r.submittedByName,
        r.submittedAtLabel,
        r.reconciledByName,
        r.reconciledAtLabel,
        r.payoutRef,
        r.note,
      ]),
      autoSumCols: [8, 9, 10, 11, 12, 13, 14, 15, 16],
    };

    const sessionSheet: ExcelSheet = {
      name: "Visits & Sessions",
      columns: [
        { header: "Booking ID", width: 12 },
        { header: "Emp / Player ID", width: 15 },
        { header: "Player Name", width: 20 },
        { header: "Phone", width: 14 },
        { header: "Zone", width: 10 },
        { header: "Table", width: 15 },
        { header: "Seat(s)", width: 14 },
        { header: "Status", width: 15 },
        { header: "Booked At (IST)", width: 22 },
        { header: "Check-In (IST)", width: 22 },
        { header: "Seat-In / Timer (IST)", width: 22 },
        { header: "Check-Out (IST)", width: 22 },
        { header: "Play Time", width: 12 },
        { header: "Play Minutes", width: 12, numeric: true },
        { header: "Rounds", width: 9, numeric: true },
        { header: "Verified Paid (Cash)", width: 18, numeric: true },
        { header: "Chips Issued (Pts)", width: 17, numeric: true },
        { header: "Off Loading (Cash)", width: 20, numeric: true },
        { header: "Profit / Loss (Cash)", width: 18, numeric: true },
        { header: "P&L Status", width: 12 },
        { header: "Food Orders", width: 12, numeric: true },
      ],
      rows: data.sessions.map((s) => [
        s.bookingCode,
        s.playerCode,
        s.playerName,
        s.phone,
        s.zone,
        s.tableName,
        s.seatLabels,
        s.status,
        s.bookedAtLabel,
        s.checkInLabel,
        s.seatInLabel,
        s.checkOutLabel,
        s.playDurationLabel,
        s.playMinutes,
        s.roundsCount,
        s.verifiedPaid,
        s.chipsIssued,
        s.leftoverReturned,
        s.netPnlCash,
        s.pnlStatus,
        s.foodOrdersCount,
      ]),
      autoSumCols: [13, 14, 15, 16, 17, 18, 20],
    };

    const ledgerSheet: ExcelSheet = {
      name: "Bonuses & Balances",
      columns: [
        { header: "Record Type", width: 13 },
        { header: "Ref ID", width: 12 },
        { header: "Emp / Player ID", width: 15 },
        { header: "Player Name", width: 20 },
        { header: "Category / Type", width: 17 },
        { header: "Amount", width: 13, numeric: true },
        { header: "Balance After", width: 14, numeric: true },
        { header: "Related Ref", width: 16 },
        { header: "Actor", width: 18 },
        { header: "Note / Reason", width: 30 },
        { header: "Date & Time (IST)", width: 22 },
      ],
      rows: data.ledger.map((l) => [
        l.recordType,
        l.refId,
        l.playerCode,
        l.playerName,
        l.category,
        l.amount,
        l.balanceAfter,
        l.relatedRef,
        l.actor,
        l.note,
        l.createdAtLabel,
      ]),
      autoSumCols: [5],
    };

    const tipsSheet: ExcelSheet = {
      name: "Dealer Tips",
      columns: [
        { header: "Tip ID", width: 12 },
        { header: "Dealer Emp ID", width: 14 },
        { header: "Dealer Name", width: 20 },
        { header: "Player Emp ID", width: 14 },
        { header: "Player Name", width: 20 },
        { header: "Table", width: 15 },
        { header: "Seat", width: 14 },
        { header: "Tip Chips", width: 13, numeric: true },
        { header: "Note", width: 26 },
        { header: "Date & Time (IST)", width: 22 },
      ],
      rows: data.tips.map((t) => [
        t.tipCode,
        t.dealerCode,
        t.dealerName,
        t.playerCode,
        t.playerName,
        t.tableLabel,
        t.seatLabel,
        t.amountChips,
        t.note,
        t.createdAtLabel,
      ]),
      autoSumCols: [7],
    };

    const buffer = buildXlsxWorkbook([
      playerSheet,
      buyInSheet,
      returnSheet,
      sessionSheet,
      ledgerSheet,
      tipsSheet,
    ]);

    const dateStamp = data.filters.from || data.filters.to
      ? `${data.filters.from || "start"}_to_${data.filters.to || todayIstKey()}`
      : todayIstKey();
    const filename = `GT-Galaxy-Player-Master-Sheet-${dateStamp}.xlsx`;

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Cache-Control", "no-store");
    res.send(buffer);
  }
}

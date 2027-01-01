import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ChipReturnSettlement,
  ChipReturnStatus,
  Prisma,
} from "@prisma/client";
import { randomBytes } from "node:crypto";
import { OFFICIAL_CHIP_DENOMINATIONS } from "./chip-vault.controller";
import { CacheService } from "./cache.service";
import { NotificationsService } from "./notifications.service";
import { PrismaService } from "./prisma.service";
import { RealtimeService } from "./realtime.service";
import { AuthRequest, Roles, RolesGuard, SessionGuard } from "./security";
import { promoteNextWaitlistForChair, type WaitlistPromotionResult } from "./waitlist";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DENOM_MAP = new Map<
  number,
  (typeof OFFICIAL_CHIP_DENOMINATIONS)[number]
>(OFFICIAL_CHIP_DENOMINATIONS.map((c) => [c.denomination, c]));
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_COIN_QTY = 100_000;

export interface CustodyCoinItem {
  denomination: number;
  colorName: string;
  label: string;
  isBigCoin: boolean;
  quantity: number;
  subtotalInr: number;
}

function assertUuid(value: string, label: string) {
  if (!UUID_REGEX.test(value)) {
    throw new BadRequestException(`Invalid ${label}.`);
  }
}

function generateCode(prefix: string, now = new Date()): string {
  const ist = new Date(now.getTime() + 330 * 60 * 1000);
  const yy = String(ist.getUTCFullYear()).slice(-2);
  const mm = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(ist.getUTCDate()).padStart(2, "0");
  const bytes = randomBytes(4);
  let suffix = "";
  for (let i = 0; i < 4; i += 1) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `${prefix}-${yy}${mm}${dd}-${suffix}`;
}

function serializeItems(raw: Prisma.JsonValue | null | undefined): CustodyCoinItem[] {
  if (!Array.isArray(raw)) return [];
  const out: CustodyCoinItem[] = [];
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

function parseCoinItems(
  raw: Array<{ denomination?: number | string; quantity?: number | string }> | undefined
): { items: CustodyCoinItem[]; totalInr: number; totalCount: number } {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new BadRequestException("Enter at least one chip denomination quantity.");
  }
  const seen = new Set<number>();
  const items: CustodyCoinItem[] = [];
  let totalInr = 0;
  let totalCount = 0;
  for (const entry of raw) {
    const denom = Number(entry?.denomination);
    const qty = Number(entry?.quantity);
    const spec = DENOM_MAP.get(denom);
    if (!spec) {
      throw new BadRequestException(
        "Allowed denominations: 50, 100, 500, 1,000, 5,000, 25,000."
      );
    }
    if (seen.has(denom)) {
      throw new BadRequestException(
        `Duplicate denomination entry for ${denom.toLocaleString("en-IN")}.`
      );
    }
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_COIN_QTY) {
      throw new BadRequestException(
        `Quantity for ${denom.toLocaleString("en-IN")} must be an integer between 1 and ${MAX_COIN_QTY.toLocaleString("en-IN")}.`
      );
    }
    seen.add(denom);
    const subtotalInr = denom * qty;
    totalInr += subtotalInr;
    totalCount += qty;
    items.push({
      denomination: denom,
      colorName: spec.colorName,
      label: spec.label,
      isBigCoin: spec.isBigCoin,
      quantity: qty,
      subtotalInr,
    });
  }
  items.sort((a, b) => a.denomination - b.denomination);
  return { items, totalInr, totalCount };
}

function itemsMatchExactly(a: CustodyCoinItem[], b: CustodyCoinItem[]): boolean {
  if (a.length !== b.length) return false;
  const mapA = new Map<number, number>(a.map((i) => [i.denomination, i.quantity]));
  for (const item of b) {
    if (mapA.get(item.denomination) !== item.quantity) return false;
  }
  return true;
}

function compactItems(items: CustodyCoinItem[]): string {
  return items
    .map((item) => `${item.denomination}×${item.quantity}`)
    .join(" · ");
}

function summarizeItems(items: CustodyCoinItem[]): string {
  return items
    .map((i) => `${i.quantity}× ${i.colorName} ${i.denomination.toLocaleString("en-IN")}`)
    .join(", ");
}

@Controller("api/chip-custody")
@UseGuards(SessionGuard, RolesGuard)
export class ChipCustodyController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService
  ) {}

  @Get()
  @Roles("CASHIER", "DEALER", "GAME_RUNNER", "SUPER_ADMIN", "ADMIN", "MANAGER")
  async getCustodyOverview() {
    const [issues, returns, inventory, compliance, activeBookings, openRequests] =
      await Promise.all([
        this.prisma.chipIssue.findMany({
          include: {
            chipRequest: {
              select: {
                requestCode: true,
                roundNumber: true,
                paymentMethod: true,
                paymentReference: true,
                requestedByName: true,
                isExtraRequest: true,
                createdAt: true,
                verifiedAt: true,
                cashierAcceptedAt: true,
              },
            },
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
          },
          orderBy: { createdAt: "desc" },
          take: 200,
        }),
        this.prisma.chipReturnRequest.findMany({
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
          },
          orderBy: { createdAt: "desc" },
          take: 200,
        }),
        this.prisma.chipInventory.findMany({
          orderBy: { denomination: "asc" },
        }),
        this.prisma.chipVaultCompliance.findUnique({ where: { id: "default" } }),
        this.prisma.seatBooking.findMany({
          where: { checkedInAt: { not: null }, checkedOutAt: null },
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
            table: { select: { id: true, number: true, name: true, zone: true } },
            chairs: { orderBy: { chairLabel: "asc" } },
            chipIssues: {
              select: {
                id: true,
                items: true,
                totalChipValueInr: true,
                grHandedAt: true,
                dealerConfirmedAt: true,
                dealerReceivedItems: true,
              },
            },
            chipReturns: {
              select: {
                status: true,
                countedTotalInr: true,
                dealerTotalInr: true,
                countedItems: true,
                dealerItems: true,
              },
            },
          },
          orderBy: [{ table: { zone: "asc" } }, { table: { number: "asc" } }],
        }),
        this.prisma.chipRequest.findMany({
          where: {
            status: { in: ["PENDING", "PAYMENT_VERIFIED"] },
            chipIssue: null,
          },
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                employeeId: true,
                phone: true,
                profilePhotoUrl: true,
                balanceAccount: { select: { balanceInr: true } },
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 200,
        }),
      ]);

    const openReqByBooking = new Map<
      string,
      { pendingCount: number; pendingInr: number; verifiedCount: number; verifiedInr: number }
    >();
    for (const r of openRequests) {
      const cur = openReqByBooking.get(r.seatBookingId) ?? {
        pendingCount: 0,
        pendingInr: 0,
        verifiedCount: 0,
        verifiedInr: 0,
      };
      if (r.status === "PENDING") {
        cur.pendingCount += 1;
        cur.pendingInr += r.totalChipValueInr;
      } else {
        cur.verifiedCount += 1;
        cur.verifiedInr += r.totalChipValueInr;
      }
      openReqByBooking.set(r.seatBookingId, cur);
    }

    const pendingRequestsOnly = openRequests.filter((r) => r.status === "PENDING");
    const verifiedAwaitingIssue = openRequests.filter((r) => r.status === "PAYMENT_VERIFIED");

    const summary = {
      totalIssuedCount: issues.length,
      totalIssuedValueInr: issues.reduce((s, r) => s + r.totalChipValueInr, 0),
      pendingRequestCount: pendingRequestsOnly.length,
      pendingRequestValueInr: pendingRequestsOnly.reduce((s, r) => s + r.totalChipValueInr, 0),
      awaitingIssueCount: verifiedAwaitingIssue.length,
      awaitingIssueValueInr: verifiedAwaitingIssue.reduce((s, r) => s + r.totalChipValueInr, 0),
      pendingGrHandovers: issues.filter((r) => !r.grHandedAt).length,
      pendingGrHandoverValueInr: issues
        .filter((r) => !r.grHandedAt)
        .reduce((s, r) => s + r.totalChipValueInr, 0),
      grHandedCount: issues.filter((r) => Boolean(r.grHandedAt)).length,
      pendingDealerReceipts: issues.filter((r) => !r.grHandedAt).length,
      pendingDealerReceiptValueInr: issues
        .filter((r) => !r.grHandedAt)
        .reduce((s, r) => s + r.totalChipValueInr, 0),
      dealerConfirmedCount: issues.filter((r) => Boolean(r.grHandedAt)).length,
      dealerMismatchCount: issues.filter((r) => r.dealerReceiptMismatch).length,
      pendingReturns: returns.filter((r) => r.status === "PENDING_COUNT").length,
      discrepancyHolds: returns.filter((r) => r.status === "DISCREPANCY_HOLD").length,
      closedReturns: returns.filter((r) => r.status === "CLOSED").length,
      closedReturnValueInr: returns
        .filter((r) => r.status === "CLOSED")
        .reduce((s, r) => s + (r.countedTotalInr ?? 0), 0),
    };

    return {
      summary,
      compliance: {
        cashRedemptionEnabled: compliance?.cashRedemptionEnabled ?? false,
        refundsEnabled: compliance?.refundsEnabled ?? false,
        legalApprovalNote: compliance?.legalApprovalNote ?? null,
      },
      awaitingIssueRequests: openRequests.map((r) => {
        const items = serializeItems(r.items);
        return {
          id: r.id,
          requestCode: r.requestCode,
          roundNumber: r.roundNumber,
          seatBookingId: r.seatBookingId,
          playerId: r.user.id,
          playerCode:
            r.user.employeeId || `PK-${r.user.id.slice(0, 6).toUpperCase()}`,
          playerName: r.user.fullName,
          playerPhone: r.user.phone ?? "",
          profilePhotoUrl: r.user.profilePhotoUrl,
          playerBalanceInr: r.user.balanceAccount?.balanceInr ?? 0,
          tableLabel: r.tableLabel,
          seatLabels: r.seatLabels,
          isExtraRequest: r.isExtraRequest,
          paymentMethod: r.paymentMethod,
          paymentReference: r.paymentReference,
          requestedByName: r.requestedByName,
          status: r.status,
          items,
          compactBreakdown: compactItems(items),
          totalChipValueInr: r.totalChipValueInr,
          totalChipCount: r.totalChipCount,
          createdAt: r.createdAt.toISOString(),
        };
      }),
      inventory: inventory.map((row) => ({
        denomination: row.denomination,
        colorName: row.colorName,
        label: row.label,
        isBigCoin: row.isBigCoin,
        availableQty: row.availableQty,
        availableValueInr: row.availableQty * row.denomination,
        issuedToPlayersQty: row.issuedToPlayersQty,
        allocatedToDealersQty: row.allocatedToDealersQty,
        returnedQty: row.returnedQty,
        damagedQty: row.damagedQty,
        missingQty: row.missingQty,
      })),
      issues: issues.map((row) => {
        const items = serializeItems(row.items);
        return {
          id: row.id,
          issueCode: row.issueCode,
          chipRequestId: row.chipRequestId,
          requestCode: row.chipRequest.requestCode,
          roundNumber: row.chipRequest.roundNumber,
          isExtraRequest: row.chipRequest.isExtraRequest,
          paymentMethod: row.chipRequest.paymentMethod,
          paymentReference: row.chipRequest.paymentReference,
          requestedByName: row.chipRequest.requestedByName,
          requestedAt: row.chipRequest.createdAt.toISOString(),
          cashierAcceptedAt: (row.chipRequest.cashierAcceptedAt ?? row.chipRequest.verifiedAt)?.toISOString() ?? null,
          seatBookingId: row.seatBookingId,
          playerId: row.user.id,
          playerCode:
            row.user.employeeId || `PK-${row.user.id.slice(0, 6).toUpperCase()}`,
          playerName: row.user.fullName,
          playerPhone: row.user.phone ?? "",
          playerEmail: row.user.email ?? "",
          playerKycStatus: row.user.kycStatus,
          playerBalanceInr: row.user.balanceAccount?.balanceInr ?? 0,
          profilePhotoUrl: row.user.profilePhotoUrl,
          tableLabel: row.tableLabel,
          seatLabels: row.seatLabels,
          items,
          compactBreakdown: compactItems(items),
          totalChipValueInr: row.totalChipValueInr,
          totalChipCount: row.totalChipCount,
          issuedByName: row.issuedByName,
          handedToGrByName: row.handedToGrByName ?? row.issuedByName,
          note: row.note,
          grCollectedByName: row.grCollectedByName,
          grHandedAt: row.grHandedAt?.toISOString() ?? null,
          grHandoverNote: row.grHandoverNote,
          dealerConfirmedAt: row.dealerConfirmedAt?.toISOString() ?? null,
          dealerConfirmedByName: row.dealerConfirmedByName,
          dealerReceivedItems: row.dealerReceivedItems
            ? serializeItems(row.dealerReceivedItems)
            : null,
          dealerConfirmNote: row.dealerConfirmNote,
          dealerReceiptMismatch: row.dealerReceiptMismatch,
          createdAt: row.createdAt.toISOString(),
        };
      }),
      returns: returns.map((row) => {
        const dealerItems = serializeItems(row.dealerItems);
        return {
          id: row.id,
          returnCode: row.returnCode,
          seatBookingId: row.seatBookingId,
          playerId: row.user.id,
          playerCode:
            row.user.employeeId || `PK-${row.user.id.slice(0, 6).toUpperCase()}`,
          playerName: row.user.fullName,
          playerPhone: row.user.phone ?? "",
          playerBalanceInr: row.user.balanceAccount?.balanceInr ?? 0,
          profilePhotoUrl: row.user.profilePhotoUrl,
          tableLabel: row.tableLabel,
          seatLabels: row.seatLabels,
          submittedByRole: row.submittedByRole,
          dealerName: row.dealerName,
          dealerItems,
          compactBreakdown: compactItems(dealerItems),
          dealerTotalInr: row.dealerTotalInr,
          dealerTotalCount: row.dealerTotalCount,
          dealerNote: row.dealerNote,
          settlementChoice: row.settlementChoice,
          payoutCompletedAt: row.payoutCompletedAt?.toISOString() ?? null,
          payoutCompletedByName: row.payoutCompletedByName,
          payoutReference: row.payoutReference,
          issuedTotalInr: row.issuedTotalInr,
          transferredInInr: row.transferredInInr,
          transferredOutInr: row.transferredOutInr,
          expectedReturnInr: row.expectedReturnInr,
          countedItems: row.countedItems ? serializeItems(row.countedItems) : null,
          countedTotalInr: row.countedTotalInr,
          countedTotalCount: row.countedTotalCount,
          discrepancyInr: row.discrepancyInr,
          hasDenomMismatch: row.hasDenomMismatch,
          discrepancyNote: row.discrepancyNote,
          eligibleAmountInr: row.eligibleAmountInr,
          cashRedemptionAuthorized: row.cashRedemptionAuthorized,
          status: row.status,
          reconciledByName: row.reconciledByName,
          reconciledAt: row.reconciledAt?.toISOString() ?? null,
          supervisorApprovedByName: row.supervisorApprovedByName,
          supervisorApprovedAt: row.supervisorApprovedAt?.toISOString() ?? null,
          supervisorNote: row.supervisorNote,
          createdAt: row.createdAt.toISOString(),
        };
      }),
      activeSessions: activeBookings.map((b) => {
        const denomTotals = new Map<number, number>();
        let issuedTotalInr = 0;
        let confirmedReceivedInr = 0;
        let pendingReceiptCount = 0;
        let pendingReceiptInr = 0;
        for (const iss of b.chipIssues) {
          issuedTotalInr += iss.totalChipValueInr;
          if (iss.grHandedAt) {
            confirmedReceivedInr += iss.totalChipValueInr;
          } else {
            pendingReceiptCount += 1;
            pendingReceiptInr += iss.totalChipValueInr;
          }
          for (const it of serializeItems(iss.items)) {
            denomTotals.set(
              it.denomination,
              (denomTotals.get(it.denomination) ?? 0) + it.quantity
            );
          }
        }
        const openReq = openReqByBooking.get(b.id) ?? {
          pendingCount: 0,
          pendingInr: 0,
          verifiedCount: 0,
          verifiedInr: 0,
        };
        const priorReturnedInr = b.chipReturns
          .filter((r) => r.status === "CLOSED")
          .reduce((s, r) => s + (r.countedTotalInr ?? 0), 0);
        const pendingReturns = b.chipReturns.filter(
          (r) => r.status === "PENDING_COUNT" || r.status === "DISCREPANCY_HOLD"
        );
        const pendingReturnCount = pendingReturns.length;
        const pendingReturnInr = pendingReturns.reduce(
          (s, r) => s + (r.dealerTotalInr ?? 0),
          0
        );
        // Remaining coin breakdown subtracts both CLOSED and open PENDING/HOLD returns
        // AND reconciles mixed-denomination returns so total value NEVER exceeds expectedRemainingInr.
        const remainingMap = new Map<number, number>(denomTotals);
        for (const r of b.chipReturns) {
          const itemsToSubtract =
            r.status === "CLOSED"
              ? serializeItems(r.countedItems ?? r.dealerItems)
              : r.status === "PENDING_COUNT" || r.status === "DISCREPANCY_HOLD"
                ? serializeItems(r.dealerItems)
                : [];
          for (const it of itemsToSubtract) {
            remainingMap.set(
              it.denomination,
              Math.max(0, (remainingMap.get(it.denomination) ?? 0) - it.quantity)
            );
          }
        }
        // Keep physical 6-coin math strictly isolated from legacy 100 token transfers
        const expectedRemainingInr = Math.max(
          0,
          issuedTotalInr - priorReturnedInr - pendingReturnInr
        );
        // Trim or re-split remaining coins so sum(denom * qty) === expectedRemainingInr exactly
        const denomsDesc = [25000, 5000, 1000, 500, 100, 50];
        let mapTotalInr = 0;
        for (const [denom, qty] of remainingMap.entries()) {
          if (qty > 0) mapTotalInr += denom * qty;
          else remainingMap.delete(denom);
        }
        if (expectedRemainingInr === 0) {
          remainingMap.clear();
        } else if (mapTotalInr > expectedRemainingInr) {
          let excess = mapTotalInr - expectedRemainingInr;
          for (const denom of [...denomsDesc].reverse()) {
            const avail = remainingMap.get(denom) ?? 0;
            if (avail <= 0 || excess < denom) continue;
            const take = Math.min(avail, Math.floor(excess / denom));
            const nextQty = avail - take;
            if (nextQty > 0) remainingMap.set(denom, nextQty);
            else remainingMap.delete(denom);
            excess -= take * denom;
            if (excess === 0) break;
          }
          // If cross-denomination math left a small odd remainder, rebuild exact split for expectedRemainingInr
          if (excess !== 0) {
            remainingMap.clear();
            let left = expectedRemainingInr;
            for (const denom of denomsDesc) {
              if (left >= denom) {
                const q = Math.floor(left / denom);
                remainingMap.set(denom, q);
                left -= q * denom;
              }
            }
          }
        }
        return {
          seatBookingId: b.id,
          playerId: b.user.id,
          playerCode:
            b.user.employeeId || `PK-${b.user.id.slice(0, 6).toUpperCase()}`,
          playerName: b.user.fullName,
          profilePhotoUrl: b.user.profilePhotoUrl,
          tableId: b.table.id,
          tableName: b.table.name,
          tableNumber: b.table.number,
          zone: b.table.zone,
          chairs: b.chairs.map((c) => c.chairLabel),
          checkedInAt: b.checkedInAt?.toISOString() ?? null,
          seatInAt: b.seatInAt?.toISOString() ?? null,
          playerBalanceInr: b.user.balanceAccount?.balanceInr ?? 0,
          pendingRequestCount: openReq.pendingCount,
          pendingRequestInr: openReq.pendingInr,
          awaitingIssueCount: openReq.verifiedCount,
          awaitingIssueInr: openReq.verifiedInr,
          issuedTotalInr,
          confirmedReceivedInr,
          pendingReceiptCount,
          pendingReceiptInr,
          transferredInInr: 0,
          transferredOutInr: 0,
          priorReturnedInr,
          pendingReturnCount,
          pendingReturnInr,
          expectedRemainingInr,
          issuedByDenom: Object.fromEntries(denomTotals),
          remainingByDenom: Object.fromEntries(remainingMap),
        };
      }),
    };
  }

  /** Player read-only end-to-end wallet, payment balance, timestamps & full history. */
  @Get("my")
  @Roles("PLAYER")
  async getMyPhysicalChips(@Req() request: AuthRequest) {
    const [requests, issues, returns, balanceAcct, balanceTx, bonuses] =
      await Promise.all([
        this.prisma.chipRequest.findMany({
          where: { userId: request.user.id },
          include: {
            chipIssue: {
              select: {
                issueCode: true,
                issuedByName: true,
                createdAt: true,
                grCollectedByName: true,
                grHandedAt: true,
                dealerConfirmedAt: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
        this.prisma.chipIssue.findMany({
          where: { userId: request.user.id },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
        this.prisma.chipReturnRequest.findMany({
          where: { userId: request.user.id },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
        this.prisma.playerBalanceAccount.findUnique({
          where: { userId: request.user.id },
          select: { balanceInr: true, totalCreditedInr: true, totalDebitedInr: true, updatedAt: true },
        }),
        this.prisma.playerBalanceTransaction.findMany({
          where: { userId: request.user.id },
          orderBy: { createdAt: "desc" },
          take: 150,
        }),
        this.prisma.playerBonus.findMany({
          where: { userId: request.user.id },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
      ]);

    const totalRequestedInr = requests
      .filter((r) => r.status !== "CANCELLED")
      .reduce((s, r) => s + r.totalChipValueInr, 0);
    const totalVerifiedInr = requests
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
    const totalIssuedInr = issues.reduce((s, i) => s + i.totalChipValueInr, 0);
    const totalConfirmedInr = issues
      .filter((i) => Boolean(i.grHandedAt))
      .reduce((s, i) => s + i.totalChipValueInr, 0);
    const totalReturnedInr = returns
      .filter((r) => r.status === "CLOSED")
      .reduce((s, r) => s + (r.countedTotalInr ?? 0), 0);
    const totalCashPayoutInr = returns
      .filter((r) => r.status === "CLOSED" && r.settlementChoice === "CASH_PAYOUT" && r.payoutCompletedAt)
      .reduce((s, r) => s + (r.eligibleAmountInr ?? 0), 0);
    const totalBonusInr = bonuses.reduce((s, b) => s + b.amountInr, 0);
    const withdrawalsCount = requests.filter((r) => r.status === "CANCELLED").length;

    const timeline: Array<{
      id: string;
      category: "PAYMENT" | "BALANCE" | "RETURN" | "BONUS" | "REMARK";
      eventType: string;
      title: string;
      referenceCode: string;
      tableLabel: string | null;
      seatLabels: string[];
      paymentMethod: string | null;
      paymentReference: string | null;
      compactBreakdown: string | null;
      amountInr: number;
      direction: "CREDIT" | "DEBIT" | "NEUTRAL" | "CANCELLED";
      balanceAfterInr: number | null;
      status: string;
      note: string | null;
      timestamp: string;
      timings: Array<{ label: string; at: string }>;
    }> = [];

    for (const r of requests) {
      const items = serializeItems(r.items);
      const compact = compactItems(items);
      const timings: Array<{ label: string; at: string }> = [
        { label: "Requested", at: r.createdAt.toISOString() },
      ];
      if (r.cashierAcceptedAt ?? r.verifiedAt) {
        timings.push({
          label: r.status === "PAYMENT_REJECTED" ? "Rejected" : "Cashier Verified",
          at: (r.cashierAcceptedAt ?? r.verifiedAt)!.toISOString(),
        });
      }
      if (r.chipIssue?.createdAt) {
        timings.push({ label: "Issued to GR", at: r.chipIssue.createdAt.toISOString() });
      }
      if (r.chipIssue?.grHandedAt) {
        timings.push({ label: "Timer Started", at: r.chipIssue.grHandedAt.toISOString() });
      }
      if (r.cancelledAt) {
        timings.push({ label: "Cancelled", at: r.cancelledAt.toISOString() });
      }

      timeline.push({
        id: `req-${r.id}`,
        category: r.status === "CANCELLED" ? "REMARK" : "PAYMENT",
        eventType: r.status === "CANCELLED" ? "WITHDRAWAL_REMARK" : r.status,
        title:
          r.status === "CANCELLED"
            ? r.isWithdrawal
              ? `Withdrawn Mid-Session · Round ${r.roundNumber}`
              : `Request Cancelled · Round ${r.roundNumber}`
            : `Buy-In Round ${r.roundNumber}${r.isExtraRequest ? " (Extra)" : ""}`,
        referenceCode: r.chipIssue?.issueCode
          ? `${r.requestCode} → ${r.chipIssue.issueCode}`
          : r.requestCode,
        tableLabel: r.tableLabel,
        seatLabels: r.seatLabels,
        paymentMethod: r.paymentMethod,
        paymentReference: r.paymentReference,
        compactBreakdown: compact || null,
        amountInr: r.totalChipValueInr,
        direction:
          r.status === "CANCELLED" || r.status === "PAYMENT_REJECTED"
            ? "CANCELLED"
            : r.status === "PAYMENT_VERIFIED"
              ? "DEBIT"
              : "NEUTRAL",
        balanceAfterInr: null,
        status: r.status,
        note: r.withdrawalRemark ?? r.cancelReason ?? r.verificationNote ?? r.note ?? null,
        timestamp: (r.cancelledAt ?? r.chipIssue?.grHandedAt ?? r.verifiedAt ?? r.createdAt).toISOString(),
        timings,
      });
    }

    for (const tx of balanceTx) {
      const isDebit = tx.type === "BUYIN_DEBIT";
      timeline.push({
        id: `bal-${tx.id}`,
        category: "BALANCE",
        eventType: tx.type,
        title:
          tx.type === "LEFTOVER_CREDIT"
            ? "Wallet Credited · Leftover Coins"
            : isDebit
              ? "Balance Used · Chip Buy-In"
              : "Balance Refunded · Reversal",
        referenceCode: "WALLET",
        tableLabel: null,
        seatLabels: [],
        paymentMethod: null,
        paymentReference: null,
        compactBreakdown: null,
        amountInr: tx.amountInr,
        direction: isDebit ? "DEBIT" : "CREDIT",
        balanceAfterInr: tx.balanceAfterInr,
        status: isDebit ? "DEBITED" : "CREDITED",
        note: tx.note,
        timestamp: tx.createdAt.toISOString(),
        timings: [{ label: isDebit ? "Debited" : "Credited", at: tx.createdAt.toISOString() }],
      });
    }

    for (const ret of returns) {
      const items = serializeItems(ret.countedItems ?? ret.dealerItems);
      const timings: Array<{ label: string; at: string }> = [
        { label: "Submitted by GR", at: ret.createdAt.toISOString() },
      ];
      if (ret.reconciledAt) {
        timings.push({ label: "Cashier Counted", at: ret.reconciledAt.toISOString() });
      }
      if (ret.payoutCompletedAt) {
        timings.push({ label: "Cash Paid", at: ret.payoutCompletedAt.toISOString() });
      }
      timeline.push({
        id: `ret-${ret.id}`,
        category: "RETURN",
        eventType: ret.settlementChoice ?? "LEFTOVER_RETURN",
        title:
          ret.settlementChoice === "CASH_PAYOUT"
            ? "Leftover Coins · Cash Payout"
            : "Leftover Coins · Kept in Balance",
        referenceCode: ret.returnCode,
        tableLabel: ret.tableLabel,
        seatLabels: ret.seatLabels,
        paymentMethod: ret.settlementChoice === "CASH_PAYOUT" ? "CASH" : "BALANCE",
        paymentReference: ret.payoutReference ?? null,
        compactBreakdown: compactItems(items) || null,
        amountInr: ret.countedTotalInr ?? ret.dealerTotalInr,
        direction: ret.status === "CLOSED" ? "CREDIT" : "NEUTRAL",
        balanceAfterInr: null,
        status: ret.status,
        note: ret.discrepancyNote ?? ret.dealerNote ?? null,
        timestamp: (ret.payoutCompletedAt ?? ret.reconciledAt ?? ret.createdAt).toISOString(),
        timings,
      });
    }

    for (const b of bonuses) {
      timeline.push({
        id: `bon-${b.id}`,
        category: "BONUS",
        eventType: b.bonusType,
        title: `Bonus · ${b.bonusType}`,
        referenceCode: "BONUS",
        tableLabel: b.tableLabel,
        seatLabels: [],
        paymentMethod: null,
        paymentReference: null,
        compactBreakdown: null,
        amountInr: b.amountInr,
        direction: "CREDIT",
        balanceAfterInr: null,
        status: "ISSUED",
        note: b.reason,
        timestamp: b.createdAt.toISOString(),
        timings: [{ label: "Issued", at: b.createdAt.toISOString() }],
      });
    }

    timeline.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    return {
      summary: {
        totalRequestedInr,
        totalVerifiedInr,
        totalCashBuyInInr,
        totalUpiBuyInInr,
        totalBalanceBuyInInr,
        totalIssuedInr,
        totalConfirmedInr,
        totalReturnedInr,
        totalCashPayoutInr,
        expectedInPlayInr: Math.max(0, totalIssuedInr - totalReturnedInr),
        balanceInr: balanceAcct?.balanceInr ?? 0,
        totalBalanceCreditedInr: balanceAcct?.totalCreditedInr ?? 0,
        balanceUpdatedAt: balanceAcct?.updatedAt?.toISOString() ?? null,
        totalBonusInr,
        withdrawalsCount,
        pendingRequests: requests.filter((r) => r.status === "PENDING").length,
        awaitingIssueCount: requests.filter(
          (r) => r.status === "PAYMENT_VERIFIED" && !r.chipIssue
        ).length,
      },
      requests: requests.map((r) => {
        const items = serializeItems(r.items);
        return {
          id: r.id,
          requestCode: r.requestCode,
          roundNumber: r.roundNumber,
          tableLabel: r.tableLabel,
          seatLabels: r.seatLabels,
          isExtraRequest: r.isExtraRequest,
          paymentMethod: r.paymentMethod,
          paymentReference: r.paymentReference,
          status: r.status,
          isWithdrawal: r.isWithdrawal,
          withdrawalRemark: r.withdrawalRemark ?? r.cancelReason,
          items,
          compactBreakdown: compactItems(items),
          totalChipValueInr: r.totalChipValueInr,
          totalChipCount: r.totalChipCount,
          issueCode: r.chipIssue?.issueCode ?? null,
          cashierAcceptedAt:
            (r.cashierAcceptedAt ?? r.verifiedAt)?.toISOString() ?? null,
          issuedToGrAt: r.chipIssue?.createdAt.toISOString() ?? null,
          grHandedAt: r.chipIssue?.grHandedAt?.toISOString() ?? null,
          dealerConfirmedAt: r.chipIssue?.dealerConfirmedAt?.toISOString() ?? null,
          cancelledAt: r.cancelledAt?.toISOString() ?? null,
          createdAt: r.createdAt.toISOString(),
        };
      }),
      returns: returns.map((r) => {
        const items = serializeItems(r.countedItems ?? r.dealerItems);
        return {
          id: r.id,
          returnCode: r.returnCode,
          tableLabel: r.tableLabel,
          seatLabels: r.seatLabels,
          status: r.status,
          settlementChoice: r.settlementChoice,
          dealerTotalInr: r.dealerTotalInr,
          countedTotalInr: r.countedTotalInr,
          eligibleAmountInr: r.eligibleAmountInr,
          payoutCompletedAt: r.payoutCompletedAt?.toISOString() ?? null,
          payoutReference: r.payoutReference,
          reconciledAt: r.reconciledAt?.toISOString() ?? null,
          discrepancyInr: r.discrepancyInr,
          items,
          compactBreakdown: compactItems(items),
          createdAt: r.createdAt.toISOString(),
        };
      }),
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
        createdAt: b.createdAt.toISOString(),
      })),
      timeline,
    };
  }

  /** Step 6B: Cashier physically counts & issues chips for a PAYMENT_VERIFIED GR request. */
  @Post("issue")
  @Roles("CASHIER")
  async issueChips(
    @Req() request: AuthRequest,
    @Body()
    body: {
      chipRequestId?: string;
      physicalCountConfirmed?: boolean;
      note?: string;
    }
  ) {
    const chipRequestId = (body.chipRequestId ?? "").trim();
    if (!chipRequestId) {
      throw new BadRequestException("Select a verified GR chip request to issue.");
    }
    assertUuid(chipRequestId, "chip request ID");
    if (body.physicalCountConfirmed !== true) {
      throw new BadRequestException(
        "Confirm that every physical chip denomination has been counted before issuing."
      );
    }
    const note =
      typeof body.note === "string" ? body.note.trim().slice(0, 280) || null : null;
    const cashierName = request.user.fullName || "Cashier";

    let outcome: {
      id: string;
      issueCode: string;
      requestCode: string;
      playerName: string;
      playerCode: string;
      tableLabel: string;
      totalChipValueInr: number;
      totalChipCount: number;
      items: CustodyCoinItem[];
    } | null = null;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const issueCode = generateCode("CI");
      try {
        outcome = await this.prisma.$transaction(async (tx) => {
          const lockedReq = await tx.$queryRaw<
            Array<{
              id: string;
              requestCode: string;
              seatBookingId: string;
              userId: string;
              tableId: string;
              tableLabel: string;
              seatLabels: string[];
              items: Prisma.JsonValue;
              totalChipValueInr: number;
              totalChipCount: number;
              status: string;
              paymentMethod: string;
              paymentReference: string | null;
            }>
          >`SELECT "id", "requestCode", "seatBookingId", "userId", "tableId", "tableLabel", "seatLabels", "items", "totalChipValueInr", "totalChipCount", "status", "paymentMethod", "paymentReference" FROM "ChipRequest" WHERE "id" = ${chipRequestId}::uuid FOR UPDATE`;

          const chipReq = lockedReq[0];
          if (!chipReq) {
            throw new NotFoundException("GR chip request not found.");
          }
          if (chipReq.status !== "PAYMENT_VERIFIED") {
            throw new ConflictException(
              "Only PAYMENT_VERIFIED chip requests can be issued. Verify payment first."
            );
          }

          const booking = await tx.seatBooking.findUnique({
            where: { id: chipReq.seatBookingId },
            select: { checkedInAt: true, checkedOutAt: true },
          });
          if (!booking || !booking.checkedInAt || booking.checkedOutAt) {
            throw new ConflictException(
              "Cannot issue physical chips because this player has already checked out."
            );
          }

          const existingIssue = await tx.chipIssue.findUnique({
            where: { chipRequestId: chipReq.id },
            select: { issueCode: true },
          });
          if (existingIssue) {
            throw new ConflictException(
              `Chips for ${chipReq.requestCode} were already issued under ${existingIssue.issueCode}.`
            );
          }

          const items = serializeItems(chipReq.items);
          if (!items.length) {
            throw new BadRequestException("Chip request has no denomination breakdown.");
          }

          // Lock all needed ChipInventory rows in ascending denomination order (prevents deadlocks & negative stock)
          const sortedDenoms = items.map((i) => i.denomination).sort((a, b) => a - b);
          for (const denom of sortedDenoms) {
            const invRows = await tx.$queryRaw<
              Array<{ denomination: number; availableQty: number; issuedToPlayersQty: number }>
            >`SELECT "denomination", "availableQty", "issuedToPlayersQty" FROM "ChipInventory" WHERE "denomination" = ${denom} FOR UPDATE`;
            const inv = invRows[0];
            const item = items.find((i) => i.denomination === denom)!;
            if (!inv || inv.availableQty < item.quantity) {
              throw new ConflictException(
                `Insufficient physical vault stock for ${item.colorName} ${denom.toLocaleString("en-IN")}. Needed: ${item.quantity}, Available: ${inv?.availableQty ?? 0}.`
              );
            }
          }

          const player = await tx.user.findUnique({
            where: { id: chipReq.userId },
            select: { fullName: true, employeeId: true },
          });
          const playerName = player?.fullName ?? "Club Member";
          const playerCode =
            player?.employeeId || `PK-${chipReq.userId.slice(0, 6).toUpperCase()}`;

          for (const item of items) {
            await tx.chipInventory.update({
              where: { denomination: item.denomination },
              data: {
                availableQty: { decrement: item.quantity },
                issuedToPlayersQty: { increment: item.quantity },
                updatedById: request.user.id,
                updatedByName: cashierName,
              },
            });
            await tx.chipVaultTransaction.create({
              data: {
                denomination: item.denomination,
                type: "ISSUE_TO_PLAYER",
                quantity: item.quantity,
                source: "VAULT",
                totalValueInr: item.subtotalInr,
                paymentStatus: "PAYMENT_VERIFIED",
                actorId: request.user.id,
                actorName: cashierName,
                actorRole: request.user.role,
                playerUserId: chipReq.userId,
                playerName,
                tableId: chipReq.tableId,
                tableLabel: chipReq.tableLabel,
                note: `Issued ${issueCode} for ${chipReq.requestCode} (${chipReq.paymentMethod}${chipReq.paymentReference ? ` Ref: ${chipReq.paymentReference}` : ""})`,
              },
            });
          }

          const issue = await tx.chipIssue.create({
            data: {
              issueCode,
              chipRequestId: chipReq.id,
              seatBookingId: chipReq.seatBookingId,
              userId: chipReq.userId,
              tableId: chipReq.tableId,
              tableLabel: chipReq.tableLabel,
              seatLabels: chipReq.seatLabels,
              items: items as unknown as Prisma.InputJsonValue,
              totalChipValueInr: chipReq.totalChipValueInr,
              totalChipCount: chipReq.totalChipCount,
              physicalCountConfirmed: true,
              issuedById: request.user.id,
              issuedByName: cashierName,
              handedToGrByName: cashierName,
              note,
            },
          });

          await tx.checkInAuditLog.create({
            data: {
              tableRequestId: chipReq.seatBookingId,
              memberId: chipReq.userId,
              actorId: request.user.id,
              actorName: cashierName,
              action: "CHIP_ISSUED",
              details: `${issueCode} (from ${chipReq.requestCode}) · ${playerName} (${playerCode}) · ${chipReq.totalChipValueInr.toLocaleString("en-IN")} (${summarizeItems(items)}) · Physical count confirmed · Vault updated`,
            },
          });

          return {
            id: issue.id,
            issueCode: issue.issueCode,
            requestCode: chipReq.requestCode,
            playerName,
            playerCode,
            tableLabel: chipReq.tableLabel,
            totalChipValueInr: issue.totalChipValueInr,
            totalChipCount: issue.totalChipCount,
            items,
          };
        });
        break;
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002" &&
          attempt < 4
        ) {
          continue;
        }
        throw error;
      }
    }

    if (!outcome) {
      throw new ConflictException("Could not generate a unique issue ID. Try again.");
    }

    await this.notifications.createMany([
      {
        recipientRole: "GAME_RUNNER",
        category: "TOKENS",
        type: "CHIP_ISSUED_TO_GR",
        title: `Collect Coins · ${outcome.issueCode}`,
        message: `Cashier issued ${outcome.totalChipValueInr.toLocaleString("en-IN")} (${compactItems(outcome.items)}) for ${outcome.playerName} (${outcome.requestCode}). Collect and confirm handover in /gr/handover to start timer.`,
        href: "/gr/handover",
      },
      // Dealer workflow paused/commented out; Super Admin monitors live dashboards directly
    ]);

    this.realtime.publish("chip-custody.updated");
    this.realtime.publish("chip-requests.updated");
    this.realtime.publish("chip-vault.updated");
    this.realtime.publish("cashier.updated");
    this.realtime.publish("tokens.updated");

    return { success: true, ...outcome };
  }

  /** GR confirms physically handing Cashier-issued coins to the member — starts Seat-In & play timer! */
  @Post("issues/:id/confirm-gr-handover")
  @Roles("GAME_RUNNER")
  async confirmGrHandover(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @Body() body?: { note?: string }
  ) {
    assertUuid(id, "issue ID");
    const grName = request.user.fullName || "Game Runner (GR)";
    const note =
      typeof body?.note === "string" ? body.note.trim().slice(0, 280) || null : null;
    const now = new Date();

    const outcome = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          issueCode: string;
          seatBookingId: string;
          userId: string;
          tableLabel: string;
          totalChipValueInr: number;
          items: Prisma.JsonValue;
          grHandedAt: Date | null;
        }>
      >`SELECT "id", "issueCode", "seatBookingId", "userId", "tableLabel", "totalChipValueInr", "items", "grHandedAt" FROM "ChipIssue" WHERE "id" = ${id}::uuid FOR UPDATE`;

      const iss = locked[0];
      if (!iss) throw new NotFoundException("Chip issue transaction not found.");
      if (iss.grHandedAt) {
        throw new ConflictException(
          `Handover for ${iss.issueCode} was already confirmed at ${iss.grHandedAt.toISOString()}.`
        );
      }

      await tx.chipIssue.update({
        where: { id: iss.id },
        data: {
          grCollectedById: request.user.id,
          grCollectedByName: grName,
          grHandedAt: now,
          grHandoverNote: note,
        },
      });

      const booking = await tx.seatBooking.findUnique({
        where: { id: iss.seatBookingId },
        select: { id: true, seatInAt: true, user: { select: { fullName: true } } },
      });
      const startedTimerNow = Boolean(booking && !booking.seatInAt);
      if (booking && !booking.seatInAt) {
        await tx.seatBooking.update({
          where: { id: booking.id },
          data: { seatInAt: now },
        });
      }

      const playerName = booking?.user.fullName ?? "Club Member";
      const items = serializeItems(iss.items);
      await tx.checkInAuditLog.create({
        data: {
          tableRequestId: iss.seatBookingId,
          memberId: iss.userId,
          actorId: request.user.id,
          actorName: grName,
          action: startedTimerNow ? "SEAT_IN_TIMER_STARTED" : "CHIP_GR_HANDED_TO_MEMBER",
          details: `${iss.issueCode} · ${playerName} at ${iss.tableLabel} · GR handed ${iss.totalChipValueInr.toLocaleString("en-IN")} (${compactItems(items)}) to member${startedTimerNow ? " · SEAT-IN & PLAY TIMER STARTED" : ""}${note ? ` · ${note}` : ""}`,
        },
      });

      return {
        issueCode: iss.issueCode,
        playerId: iss.userId,
        playerName,
        tableLabel: iss.tableLabel,
        totalChipValueInr: iss.totalChipValueInr,
        startedTimerNow,
      };
    });

    await this.notifications.createMany([
      {
        recipientRole: "CASHIER",
        category: "TOKENS",
        type: "CHIP_GR_HANDED_TO_MEMBER",
        title: `Handed to Member · ${outcome.issueCode}`,
        message: `${grName} handed ${outcome.totalChipValueInr.toLocaleString("en-IN")} to ${outcome.playerName} (${outcome.tableLabel})${outcome.startedTimerNow ? " · Play timer started." : "."}`,
        href: "/cashier/amount",
      },
      {
        recipientUserId: outcome.playerId,
        category: "TOKENS",
        type: "SEAT_IN_TIMER_STARTED",
        title: outcome.startedTimerNow ? "Chips Received · Timer Started" : "Additional Chips Received",
        message: `GR (${grName}) handed you ${outcome.totalChipValueInr.toLocaleString("en-IN")} chips at ${outcome.tableLabel}.${outcome.startedTimerNow ? " Your play timer is now live." : ""}`,
        href: "/member-dashboard",
      },
    ]);

    this.realtime.publish("chip-custody.updated");
    this.realtime.publish("chip-requests.updated");
    this.realtime.publish("checkin.updated");
    this.realtime.publish("attendance.updated");
    this.realtime.publish("cashier.updated");
    this.realtime.publish("tokens.updated");

    return {
      success: true,
      issueCode: outcome.issueCode,
      grHandedAt: now.toISOString(),
      seatInStarted: outcome.startedTimerNow,
    };
  }

  /** Section 7: Dealer confirms physical denomination-wise chips received from Cashier. */
  @Post("issues/:id/confirm-receipt")
  @Roles("DEALER")
  async confirmDealerReceipt(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @Body()
    body: {
      receivedItems?: Array<{ denomination?: number | string; quantity?: number | string }>;
      note?: string;
    }
  ) {
    assertUuid(id, "issue ID");
    const dealerName = request.user.fullName || "Dealer";
    const note =
      typeof body.note === "string" ? body.note.trim().slice(0, 280) || null : null;
    const now = new Date();

    const parsedReceived = body.receivedItems?.length
      ? parseCoinItems(body.receivedItems)
      : null;

    const outcome = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          issueCode: string;
          seatBookingId: string;
          userId: string;
          tableLabel: string;
          items: Prisma.JsonValue;
          totalChipValueInr: number;
          dealerConfirmedAt: Date | null;
        }>
      >`SELECT "id", "issueCode", "seatBookingId", "userId", "tableLabel", "items", "totalChipValueInr", "dealerConfirmedAt" FROM "ChipIssue" WHERE "id" = ${id}::uuid FOR UPDATE`;

      const iss = locked[0];
      if (!iss) throw new NotFoundException("Chip issue transaction not found.");
      if (iss.dealerConfirmedAt) {
        throw new ConflictException(
          `Receipt for ${iss.issueCode} was already confirmed.`
        );
      }

      const issuedItems = serializeItems(iss.items);
      const receivedItems = parsedReceived ? parsedReceived.items : issuedItems;
      const mismatch = !itemsMatchExactly(issuedItems, receivedItems);
      if (mismatch && (!note || note.length < 3)) {
        throw new BadRequestException(
          "Add a short note explaining the denomination mismatch (min 3 characters)."
        );
      }

      // Never modifies ChipInventory or verified payment records
      await tx.chipIssue.update({
        where: { id: iss.id },
        data: {
          dealerConfirmedAt: now,
          dealerConfirmedById: request.user.id,
          dealerConfirmedByName: dealerName,
          dealerReceivedItems: receivedItems as unknown as Prisma.InputJsonValue,
          dealerConfirmNote: note,
          dealerReceiptMismatch: mismatch,
        },
      });

      const player = await tx.user.findUnique({
        where: { id: iss.userId },
        select: { fullName: true },
      });
      const playerName = player?.fullName ?? "Club Member";

      await tx.checkInAuditLog.create({
        data: {
          tableRequestId: iss.seatBookingId,
          memberId: iss.userId,
          actorId: request.user.id,
          actorName: dealerName,
          action: mismatch
            ? "CHIP_DEALER_RECEIPT_MISMATCH"
            : "CHIP_DEALER_RECEIVED",
          details: `${iss.issueCode} · ${playerName} at ${iss.tableLabel} · ${mismatch ? `MISMATCH reported: ${summarizeItems(receivedItems)} vs issued ${summarizeItems(issuedItems)}` : `Confirmed exact physical receipt (${summarizeItems(receivedItems)})`}${note ? ` · ${note}` : ""}`,
        },
      });

      return {
        issueCode: iss.issueCode,
        playerName,
        tableLabel: iss.tableLabel,
        mismatch,
        totalChipValueInr: iss.totalChipValueInr,
      };
    });

    await this.notifications.createMany([
      {
        recipientRole: "CASHIER",
        category: "TOKENS",
        type: outcome.mismatch ? "CHIP_RECEIPT_MISMATCH" : "CHIP_DEALER_RECEIVED",
        title: outcome.mismatch
          ? `Receipt Mismatch · ${outcome.issueCode}`
          : `Dealer Received · ${outcome.issueCode}`,
        message: `${dealerName} ${outcome.mismatch ? "reported a denomination mismatch for" : "confirmed physical receipt of"} ${outcome.playerName} (${outcome.tableLabel}).`,
        href: "/cashier/issue",
      },
      {
        recipientRole: "GAME_RUNNER",
        category: "TOKENS",
        type: "CHIP_DEALER_RECEIVED",
        title: `Dealer Confirmed · ${outcome.issueCode}`,
        message: `${outcome.playerName} (${outcome.tableLabel}) chips confirmed by ${dealerName}.`,
        href: "/gr/history",
      },
      {
        recipientRole: "SUPER_ADMIN",
        category: "TOKENS",
        type: outcome.mismatch ? "CHIP_RECEIPT_MISMATCH" : "CHIP_DEALER_RECEIVED",
        title: outcome.mismatch
          ? `Dealer Receipt Mismatch · ${outcome.issueCode}`
          : `Dealer Receipt Confirmed · ${outcome.issueCode}`,
        message: `${dealerName} · ${outcome.playerName} · ${outcome.tableLabel}.`,
        href: "/dealer/history",
      },
    ]);

    this.realtime.publish("chip-custody.updated");
    this.realtime.publish("tokens.updated");

    return {
      success: true,
      issueCode: outcome.issueCode,
      dealerConfirmedAt: now.toISOString(),
      dealerReceiptMismatch: outcome.mismatch,
    };
  }

  /** GR (or legacy Dealer) submits a final leftover chip return request for Cashier physical counting. */
  @Post("returns")
  @Roles("GAME_RUNNER")
  async createReturnRequest(
    @Req() request: AuthRequest,
    @Body()
    body: {
      seatBookingId?: string;
      items?: Array<{ denomination?: number | string; quantity?: number | string }>;
      settlementChoice?: string;
      note?: string;
    }
  ) {
    const seatBookingId = (body.seatBookingId ?? "").trim();
    if (!seatBookingId) {
      throw new BadRequestException("Select a player session to return leftover chips for.");
    }
    assertUuid(seatBookingId, "booking ID");
    const parsed = parseCoinItems(body.items);
    const choiceRaw = (body.settlementChoice ?? "").trim().toUpperCase();
    if (choiceRaw !== "KEEP_BALANCE" && choiceRaw !== "CASH_PAYOUT") {
      throw new BadRequestException(
        "Choose what the player wants for leftover coins: KEEP_BALANCE or CASH_PAYOUT."
      );
    }
    const settlementChoice = choiceRaw as ChipReturnSettlement;
    const dealerNote =
      typeof body.note === "string" ? body.note.trim().slice(0, 280) || null : null;
    const actorName = request.user.fullName || "Game Runner (GR)";

    let created: { row: { id: string; returnCode: string; status: ChipReturnStatus; cashRedemptionAuthorized: boolean }; playerName: string } | null = null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const returnCode = generateCode("RET");
      try {
        created = await this.prisma.$transaction(async (tx) => {
          const booking = await tx.seatBooking.findUnique({
            where: { id: seatBookingId },
            include: {
              user: { select: { id: true, fullName: true, employeeId: true } },
              chairs: { orderBy: { chairLabel: "asc" } },
              chipIssues: { select: { totalChipValueInr: true } },
              chipReturns: {
                where: { status: { in: ["CLOSED", "PENDING_COUNT", "DISCREPANCY_HOLD"] } },
                select: { status: true, countedTotalInr: true, dealerTotalInr: true },
              },
            },
          });
          if (!booking) {
            throw new NotFoundException("Session booking not found.");
          }
          if (!booking.checkedInAt) {
            throw new ConflictException("Only checked-in sessions can submit chip returns.");
          }

          const issuedTotalInr = booking.chipIssues.reduce(
            (s, i) => s + i.totalChipValueInr,
            0
          );
          const priorClosedReturnsInr = booking.chipReturns
            .filter((r) => r.status === "CLOSED")
            .reduce((s, r) => s + (r.countedTotalInr ?? 0), 0);
          const pendingReturnsInr = booking.chipReturns
            .filter((r) => r.status === "PENDING_COUNT" || r.status === "DISCREPANCY_HOLD")
            .reduce((s, r) => s + (r.dealerTotalInr ?? 0), 0);
          // Keep physical 6-coin expected return strictly isolated from legacy 100 token transfers
          const transferredInInr = 0;
          const transferredOutInr = 0;
          const expectedReturnInr = Math.max(
            0,
            issuedTotalInr - priorClosedReturnsInr - pendingReturnsInr
          );

          // Prevent accidental over-return (e.g. clicking Fill Issued Coins after partial return).
          // Allow legitimate poker winnings ONLY with a clear note (min 5 chars) for Cashier audit.
          if (parsed.totalInr > expectedReturnInr && (!dealerNote || dealerNote.length < 5)) {
            throw new ConflictException(
              `Leftover total (${parsed.totalInr.toLocaleString("en-IN")}) exceeds expected remaining (${expectedReturnInr.toLocaleString("en-IN")})` +
                (pendingReturnsInr > 0
                  ? ` (already ${pendingReturnsInr.toLocaleString("en-IN")} pending Cashier count). `
                  : ". ") +
                `Lower the coin count, or add a remark (min 5 chars) explaining table winnings.`
            );
          }
          const seatLabels = booking.chairs.map((c) => c.chairLabel);
          const compliance = await tx.chipVaultCompliance.findUnique({
            where: { id: "default" },
          });

          const row = await tx.chipReturnRequest.create({
            data: {
              returnCode,
              seatBookingId: booking.id,
              userId: booking.user.id,
              tableId: booking.tableId,
              tableLabel: booking.tableLabel,
              seatLabels,
              submittedByRole: request.user.role,
              dealerId: request.user.id,
              dealerName: actorName,
              dealerItems: parsed.items as unknown as Prisma.InputJsonValue,
              dealerTotalInr: parsed.totalInr,
              dealerTotalCount: parsed.totalCount,
              dealerNote,
              settlementChoice,
              issuedTotalInr,
              transferredInInr,
              transferredOutInr,
              expectedReturnInr,
              eligibleAmountInr: 0,
              cashRedemptionAuthorized: compliance?.cashRedemptionEnabled ?? false,
              status: "PENDING_COUNT",
            },
          });

          await tx.checkInAuditLog.create({
            data: {
              tableRequestId: booking.id,
              memberId: booking.user.id,
              actorId: request.user.id,
              actorName,
              action: "CHIP_RETURN_REQUESTED",
              details: `${returnCode} · ${booking.user.fullName} · GR reported leftover ${parsed.totalInr.toLocaleString("en-IN")} (${compactItems(parsed.items)}) · Player chose: ${settlementChoice === "KEEP_BALANCE" ? "Keep in Balance" : "Cash Payout"} · Awaiting Cashier physical count`,
            },
          });

          return { row, playerName: booking.user.fullName };
        });
        break;
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002" &&
          attempt < 4
        ) {
          continue;
        }
        throw error;
      }
    }
    if (!created) {
      throw new ConflictException("Could not generate a unique return ID. Try again.");
    }

    await this.notifications.createMany([
      {
        recipientRole: "CASHIER",
        category: "TOKENS",
        type: "CHIP_RETURN_REQUESTED",
        title: `Leftover Coins · ${created.row.returnCode}`,
        message: `GR (${actorName}) sent ${parsed.totalInr.toLocaleString("en-IN")} leftover (${compactItems(parsed.items)}) for ${created.playerName} · Choice: ${settlementChoice === "KEEP_BALANCE" ? "Keep in Balance" : "Cash Payout"}.`,
        href: "/cashier/returns",
      },
      // Super Admin monitors live /cashier/returns directly — zero notifications sent
    ]);

    this.realtime.publish("chip-custody.updated");
    this.realtime.publish("cashier.updated");
    this.realtime.publish("tokens.updated");

    return {
      success: true,
      id: created.row.id,
      returnCode: created.row.returnCode,
      settlementChoice,
      status: created.row.status,
      eligibleAmountInr: 0,
      cashRedemptionAuthorized: created.row.cashRedemptionAuthorized,
    };
  }

  /** Step 6C-2: Cashier physically counts returned chips, compares vs GR claim, credits Balance or records authorized Cash Payout. */
  @Post("returns/:id/reconcile")
  @Roles("CASHIER")
  async reconcileReturn(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @Body()
    body: {
      countedItems?: Array<{ denomination?: number | string; quantity?: number | string }>;
      payoutReference?: string;
      settlementOverride?: string;
      note?: string;
    }
  ) {
    assertUuid(id, "return request ID");
    const counted = parseCoinItems(body.countedItems);
    const note =
      typeof body.note === "string" ? body.note.trim().slice(0, 280) || null : null;
    const payoutReference =
      typeof body.payoutReference === "string"
        ? body.payoutReference.trim().slice(0, 80) || null
        : null;
    const cashierName = request.user.fullName || "Cashier";
    const now = new Date();

    const outcome = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          returnCode: string;
          seatBookingId: string;
          userId: string;
          tableId: string;
          tableLabel: string;
          dealerItems: Prisma.JsonValue;
          dealerTotalInr: number;
          issuedTotalInr: number;
          settlementChoice: ChipReturnSettlement | null;
          status: ChipReturnStatus;
        }>
      >`SELECT "id", "returnCode", "seatBookingId", "userId", "tableId", "tableLabel", "dealerItems", "dealerTotalInr", "issuedTotalInr", "settlementChoice", "status" FROM "ChipReturnRequest" WHERE "id" = ${id}::uuid FOR UPDATE`;

      const ret = locked[0];
      if (!ret) throw new NotFoundException("Chip return request not found.");
      if (ret.status !== "PENDING_COUNT") {
        throw new ConflictException(
          `Return ${ret.returnCode} is currently ${ret.status.replaceAll("_", " ")} and cannot be recounted here.`
        );
      }

      const dealerItems = serializeItems(ret.dealerItems);
      const exactMatch =
        counted.totalInr === ret.dealerTotalInr &&
        itemsMatchExactly(counted.items, dealerItems);
      const discrepancyInr = counted.totalInr - ret.dealerTotalInr;

      // Never enable cash payouts unless explicitly authorized by legal compliance setting in /chips
      const compliance = await tx.chipVaultCompliance.findUnique({
        where: { id: "default" },
      });
      const cashRedemptionAuthorized = Boolean(compliance?.cashRedemptionEnabled);
      const overrideToBalance =
        (body.settlementOverride ?? "").trim().toUpperCase() === "KEEP_BALANCE";
      const isCashChoice =
        ret.settlementChoice === "CASH_PAYOUT" && !overrideToBalance;
      const isKeepBalance =
        overrideToBalance ||
        !ret.settlementChoice ||
        ret.settlementChoice === "KEEP_BALANCE";
      const eligibleAmountInr =
        isCashChoice && cashRedemptionAuthorized ? counted.totalInr : 0;

      // Never silently swallow a player's leftover coins as 0 when cash redemption is disabled
      if (exactMatch && isCashChoice && !cashRedemptionAuthorized) {
        throw new ConflictException(
          "Cash redemption is disabled in compliance settings. Select 'Credit to Club Balance instead' so the player's coins are never lost."
        );
      }

      const player = await tx.user.findUnique({
        where: { id: ret.userId },
        select: { fullName: true },
      });
      const playerName = player?.fullName ?? "Club Member";

      if (!exactMatch) {
        const saved = await tx.chipReturnRequest.update({
          where: { id: ret.id },
          data: {
            countedItems: counted.items as unknown as Prisma.InputJsonValue,
            countedTotalInr: counted.totalInr,
            countedTotalCount: counted.totalCount,
            discrepancyInr,
            hasDenomMismatch: true,
            discrepancyNote:
              note ?? "Physical count does not match GR leftover return request.",
            eligibleAmountInr: 0,
            cashRedemptionAuthorized,
            status: "DISCREPANCY_HOLD",
            reconciledById: request.user.id,
            reconciledByName: cashierName,
            reconciledAt: now,
          },
        });

        await tx.checkInAuditLog.create({
          data: {
            tableRequestId: ret.seatBookingId,
            memberId: ret.userId,
            actorId: request.user.id,
            actorName: cashierName,
            action: "CHIP_RETURN_DISCREPANCY",
            details: `${ret.returnCode} HOLD · GR Claimed ${ret.dealerTotalInr.toLocaleString("en-IN")} vs Counted ${counted.totalInr.toLocaleString("en-IN")} (Diff: ${discrepancyInr >= 0 ? "+" : ""}${discrepancyInr.toLocaleString("en-IN")}) · Supervisor approval required`,
          },
        });

        return {
          status: saved.status,
          returnCode: ret.returnCode,
          playerName,
          settlementChoice: ret.settlementChoice,
          creditedBalanceInr: 0,
          discrepancyInr,
          eligibleAmountInr: 0,
          cashRedemptionAuthorized,
          requiresSupervisor: true,
        };
      }

      // Exact match: safely return chips into ChipInventory (atomic lock, never negative)
      for (const item of counted.items) {
        const invRows = await tx.$queryRaw<
          Array<{ denomination: number; issuedToPlayersQty: number }>
        >`SELECT "denomination", "issuedToPlayersQty" FROM "ChipInventory" WHERE "denomination" = ${item.denomination} FOR UPDATE`;
        const inv = invRows[0];
        if (!inv || inv.issuedToPlayersQty < item.quantity) {
          throw new ConflictException(
            `Only ${inv?.issuedToPlayersQty ?? 0} coin(s) of ${item.denomination.toLocaleString("en-IN")} are tracked as issued across all tables (trying to return ${item.quantity}). Verify vault/floor stock before closing.`
          );
        }
      }

      for (const item of counted.items) {
        await tx.chipInventory.update({
          where: { denomination: item.denomination },
          data: {
            issuedToPlayersQty: { decrement: item.quantity },
            availableQty: { increment: item.quantity },
            returnedQty: { increment: item.quantity },
            updatedById: request.user.id,
            updatedByName: cashierName,
          },
        });
        await tx.chipVaultTransaction.create({
          data: {
            denomination: item.denomination,
            type: "RETURN_FROM_PLAYER",
            quantity: item.quantity,
            source: "PLAYER",
            totalValueInr: item.subtotalInr,
            paymentStatus: isKeepBalance
              ? "CREDITED_TO_BALANCE"
              : cashRedemptionAuthorized
                ? "CASH_PAYOUT_COMPLETED"
                : "CASH_PAYOUT_COMPLIANCE_LOCKED",
            actorId: request.user.id,
            actorName: cashierName,
            actorRole: request.user.role,
            playerUserId: ret.userId,
            playerName,
            tableId: ret.tableId,
            tableLabel: ret.tableLabel,
            note: `Reconciled ${ret.returnCode} exact match (${compactItems(counted.items)}) · ${isKeepBalance ? "Kept in Balance" : cashRedemptionAuthorized ? `Cash Payout${payoutReference ? ` Ref: ${payoutReference}` : ""}` : "Cash redemption disabled"}`,
          },
        });
      }

      // If player chose KEEP_BALANCE, credit PlayerBalanceAccount atomically & write immutable ledger row
      let creditedBalanceInr = 0;
      if (isKeepBalance) {
        const acct = await tx.playerBalanceAccount.upsert({
          where: { userId: ret.userId },
          create: {
            userId: ret.userId,
            balanceInr: counted.totalInr,
            totalCreditedInr: counted.totalInr,
            totalDebitedInr: 0,
          },
          update: {
            balanceInr: { increment: counted.totalInr },
            totalCreditedInr: { increment: counted.totalInr },
          },
        });
        await tx.playerBalanceTransaction.create({
          data: {
            userId: ret.userId,
            type: "LEFTOVER_CREDIT",
            amountInr: counted.totalInr,
            balanceAfterInr: acct.balanceInr,
            chipReturnId: ret.id,
            seatBookingId: ret.seatBookingId,
            note: `Leftover coins kept in balance (${ret.returnCode}: ${compactItems(counted.items)})`,
            actorId: request.user.id,
            actorName: cashierName,
            actorRole: request.user.role,
          },
        });
        creditedBalanceInr = counted.totalInr;
      }

      const payoutDone = isCashChoice && cashRedemptionAuthorized;
      const saved = await tx.chipReturnRequest.update({
        where: { id: ret.id },
        data: {
          countedItems: counted.items as unknown as Prisma.InputJsonValue,
          countedTotalInr: counted.totalInr,
          countedTotalCount: counted.totalCount,
          discrepancyInr: 0,
          hasDenomMismatch: false,
          discrepancyNote: note,
          settlementChoice: isKeepBalance ? "KEEP_BALANCE" : "CASH_PAYOUT",
          eligibleAmountInr,
          cashRedemptionAuthorized,
          payoutCompletedAt: payoutDone ? now : null,
          payoutCompletedById: payoutDone ? request.user.id : null,
          payoutCompletedByName: payoutDone ? cashierName : null,
          payoutReference: payoutDone ? payoutReference : null,
          status: "CLOSED",
          reconciledById: request.user.id,
          reconciledByName: cashierName,
          reconciledAt: now,
        },
      });

      await tx.checkInAuditLog.create({
        data: {
          tableRequestId: ret.seatBookingId,
          memberId: ret.userId,
          actorId: request.user.id,
          actorName: cashierName,
          action: "CHIP_RETURN_CLOSED",
          details: `${ret.returnCode} CLOSED · Counted ${counted.totalInr.toLocaleString("en-IN")} (${compactItems(counted.items)}) · ${isKeepBalance ? `Credited ${creditedBalanceInr.toLocaleString("en-IN")} to Player Balance` : cashRedemptionAuthorized ? `Cash Payout ${eligibleAmountInr.toLocaleString("en-IN")}${payoutReference ? ` Ref: ${payoutReference}` : ""}` : "Cash Payout requested (redemption disabled in compliance settings)"}`,
        },
      });

      return {
        status: saved.status,
        returnCode: ret.returnCode,
        playerName,
        settlementChoice: ret.settlementChoice,
        creditedBalanceInr,
        discrepancyInr: 0,
        eligibleAmountInr,
        cashRedemptionAuthorized,
        requiresSupervisor: false,
      };
    });

    await this.notifications.createMany(
      outcome.requiresSupervisor
        ? [
            {
              recipientRole: "MANAGER",
              category: "TOKENS",
              type: "CHIP_RETURN_DISCREPANCY",
              title: `Discrepancy Hold · ${outcome.returnCode}`,
              message: `${outcome.playerName}: ${outcome.discrepancyInr.toLocaleString("en-IN")} mismatch flagged by ${cashierName}. Supervisor approval required.`,
              href: "/cashier/returns",
            },
          ]
        : [
            {
              recipientRole: "GAME_RUNNER",
              category: "TOKENS",
              type: "CHIP_RETURN_CLOSED",
              title: `Leftover Closed · ${outcome.returnCode}`,
              message: `Cashier counted & closed return for ${outcome.playerName}${outcome.creditedBalanceInr > 0 ? ` · ${outcome.creditedBalanceInr.toLocaleString("en-IN")} added to balance.` : "."}`,
              href: "/gr/returns",
            },
          ]
    );

    this.realtime.publish("chip-custody.updated");
    this.realtime.publish("chip-vault.updated");
    this.realtime.publish("cashier.updated");
    this.realtime.publish("tokens.updated");

    return { success: true, ...outcome };
  }

  /** Step 6C-3: Supervisor (MANAGER / ADMIN — NOT SUPER_ADMIN view-only) approves discrepancy mismatch to close. */
  @Post("returns/:id/approve-discrepancy")
  @Roles("MANAGER", "ADMIN")
  async approveDiscrepancy(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @Body() body: { supervisorNote?: string }
  ) {
    assertUuid(id, "return request ID");
    const supervisorNote =
      typeof body.supervisorNote === "string"
        ? body.supervisorNote.trim().slice(0, 280)
        : "";
    if (supervisorNote.length < 5) {
      throw new BadRequestException(
        "Enter a supervisor approval note (at least 5 characters)."
      );
    }
    const supervisorName = request.user.fullName || request.user.role;
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          returnCode: string;
          seatBookingId: string;
          userId: string;
          tableId: string;
          tableLabel: string;
          countedItems: Prisma.JsonValue | null;
          countedTotalInr: number | null;
          discrepancyInr: number | null;
          settlementChoice: ChipReturnSettlement | null;
          status: ChipReturnStatus;
        }>
      >`SELECT "id", "returnCode", "seatBookingId", "userId", "tableId", "tableLabel", "countedItems", "countedTotalInr", "discrepancyInr", "settlementChoice", "status" FROM "ChipReturnRequest" WHERE "id" = ${id}::uuid FOR UPDATE`;

      const ret = locked[0];
      if (!ret) throw new NotFoundException("Chip return request not found.");
      if (ret.status !== "DISCREPANCY_HOLD") {
        throw new ConflictException("Only DISCREPANCY_HOLD returns require supervisor approval.");
      }

      const countedItems = serializeItems(ret.countedItems);
      const player = await tx.user.findUnique({
        where: { id: ret.userId },
        select: { fullName: true },
      });
      const playerName = player?.fullName ?? "Club Member";

      for (const item of countedItems) {
        const invRows = await tx.$queryRaw<
          Array<{ denomination: number; issuedToPlayersQty: number }>
        >`SELECT "denomination", "issuedToPlayersQty" FROM "ChipInventory" WHERE "denomination" = ${item.denomination} FOR UPDATE`;
        const inv = invRows[0];
        if (!inv || inv.issuedToPlayersQty < item.quantity) {
          throw new ConflictException(
            `Counted return exceeds issued count for ${item.denomination.toLocaleString("en-IN")}. Reconcile vault stock first.`
          );
        }
      }

      for (const item of countedItems) {
        await tx.chipInventory.update({
          where: { denomination: item.denomination },
          data: {
            issuedToPlayersQty: { decrement: item.quantity },
            availableQty: { increment: item.quantity },
            returnedQty: { increment: item.quantity },
            updatedById: request.user.id,
            updatedByName: supervisorName,
          },
        });
        await tx.chipVaultTransaction.create({
          data: {
            denomination: item.denomination,
            type: "RETURN_FROM_PLAYER",
            quantity: item.quantity,
            source: "PLAYER",
            totalValueInr: item.subtotalInr,
            paymentStatus: "NO_AUTO_REFUND",
            actorId: request.user.id,
            actorName: supervisorName,
            actorRole: request.user.role,
            playerUserId: ret.userId,
            playerName,
            tableId: ret.tableId,
            tableLabel: ret.tableLabel,
            note: `Supervisor-approved return ${ret.returnCode}: ${supervisorNote}`,
          },
        });
      }

      const compliance = await tx.chipVaultCompliance.findUnique({
        where: { id: "default" },
      });
      const cashRedemptionAuthorized = Boolean(compliance?.cashRedemptionEnabled);
      const shouldCreditBalance =
        !ret.settlementChoice ||
        ret.settlementChoice === "KEEP_BALANCE" ||
        !cashRedemptionAuthorized;

      const saved = await tx.chipReturnRequest.update({
        where: { id: ret.id },
        data: {
          status: "CLOSED",
          settlementChoice: shouldCreditBalance ? "KEEP_BALANCE" : "CASH_PAYOUT",
          eligibleAmountInr:
            !shouldCreditBalance && cashRedemptionAuthorized
              ? ret.countedTotalInr ?? 0
              : 0,
          cashRedemptionAuthorized,
          supervisorApprovedById: request.user.id,
          supervisorApprovedByName: supervisorName,
          supervisorApprovedAt: now,
          supervisorNote,
        },
      });

      const creditAmount = ret.countedTotalInr ?? 0;
      if (creditAmount > 0 && shouldCreditBalance) {
        const acct = await tx.playerBalanceAccount.upsert({
          where: { userId: ret.userId },
          create: {
            userId: ret.userId,
            balanceInr: creditAmount,
            totalCreditedInr: creditAmount,
            totalDebitedInr: 0,
          },
          update: {
            balanceInr: { increment: creditAmount },
            totalCreditedInr: { increment: creditAmount },
          },
        });
        await tx.playerBalanceTransaction.create({
          data: {
            userId: ret.userId,
            type: "LEFTOVER_CREDIT",
            amountInr: creditAmount,
            balanceAfterInr: acct.balanceInr,
            chipReturnId: ret.id,
            seatBookingId: ret.seatBookingId,
            note: `Supervisor-approved leftover balance (${ret.returnCode}): ${supervisorNote}`,
            actorId: request.user.id,
            actorName: supervisorName,
            actorRole: request.user.role,
          },
        });
      }

      await tx.checkInAuditLog.create({
        data: {
          tableRequestId: ret.seatBookingId,
          memberId: ret.userId,
          actorId: request.user.id,
          actorName: supervisorName,
          action: "CHIP_RETURN_SUPERVISOR_APPROVED",
          details: `${ret.returnCode} discrepancy (${(ret.discrepancyInr ?? 0).toLocaleString("en-IN")}) approved and closed: ${supervisorNote}`,
        },
      });

      return { returnCode: saved.returnCode, status: saved.status };
    });

    this.realtime.publish("chip-custody.updated");
    this.realtime.publish("chip-vault.updated");
    this.realtime.publish("tokens.updated");

    return { success: true, ...result };
  }

  /** Cancel a mistaken PENDING_COUNT leftover return before Cashier counts it. */
  @Post("returns/:id/cancel")
  @Roles("GAME_RUNNER", "CASHIER")
  async cancelPendingReturn(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @Body() body?: { reason?: string }
  ) {
    assertUuid(id, "return request ID");
    const actorName = request.user.fullName || request.user.role;
    const reason =
      typeof body?.reason === "string" && body.reason.trim().length >= 3
        ? body.reason.trim().slice(0, 280)
        : "Cancelled before Cashier count";

    const cancelled = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          returnCode: string;
          seatBookingId: string;
          userId: string;
          dealerTotalInr: number;
          status: ChipReturnStatus;
        }>
      >`SELECT "id", "returnCode", "seatBookingId", "userId", "dealerTotalInr", "status" FROM "ChipReturnRequest" WHERE "id" = ${id}::uuid FOR UPDATE`;

      const ret = locked[0];
      if (!ret) throw new NotFoundException("Leftover return request not found.");
      if (ret.status !== "PENDING_COUNT") {
        throw new ConflictException(
          `Only PENDING_COUNT returns can be cancelled (currently ${ret.status.replaceAll("_", " ")}).`
        );
      }

      const saved = await tx.chipReturnRequest.update({
        where: { id: ret.id },
        data: {
          status: "REJECTED",
          discrepancyNote: `Cancelled by ${actorName}: ${reason}`,
          reconciledById: request.user.id,
          reconciledByName: actorName,
          reconciledAt: new Date(),
        },
      });

      await tx.checkInAuditLog.create({
        data: {
          tableRequestId: ret.seatBookingId,
          memberId: ret.userId,
          actorId: request.user.id,
          actorName,
          action: "CHIP_RETURN_CANCELLED",
          details: `${ret.returnCode} (${ret.dealerTotalInr.toLocaleString("en-IN")}) cancelled before Cashier count: ${reason}`,
        },
      });

      return saved;
    });

    this.realtime.publish("chip-custody.updated");
    this.realtime.publish("cashier.updated");
    this.realtime.publish("tokens.updated");

    return { success: true, returnCode: cancelled.returnCode, status: cancelled.status };
  }

  /** GR releases a seated player's chair when they quit or finish playing (checks blockers & auto-promotes Queue #1). */
  @Post("bookings/:id/release-seat")
  @Roles("GAME_RUNNER")
  async releaseSeat(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @Body() body?: { note?: string; overrideReason?: string }
  ) {
    assertUuid(id, "booking ID");
    const now = new Date();
    const grName = request.user.fullName || "Game Runner (GR)";
    const note =
      typeof body?.note === "string" ? body.note.trim().slice(0, 280) : "";
    const overrideReason =
      typeof body?.overrideReason === "string"
        ? body.overrideReason.trim().slice(0, 280)
        : "";

    const outcome = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "SeatBooking" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const booking = await tx.seatBooking.findUnique({
        where: { id },
        include: {
          user: { select: { id: true, fullName: true } },
          chairs: { orderBy: { chairLabel: "asc" } },
        },
      });
      if (!booking) {
        throw new NotFoundException("Seat booking not found.");
      }
      if (!booking.checkedInAt) {
        throw new ConflictException("Only checked-in players can be released from a seat.");
      }
      if (booking.checkedOutAt) {
        throw new ConflictException(
          `${booking.user.fullName || "This player"} was already checked out / seat released.`
        );
      }

      const [openFoodCount, openPhysReqs, openPhysIssues, openPhysReturns] =
        await Promise.all([
          tx.memberOrder.count({
            where: {
              userId: booking.userId,
              status: { in: ["NEW", "ACCEPTED", "PREPARING", "READY"] },
              createdAt: { gte: new Date(booking.createdAt.getTime() - 60_000) },
            },
          }),
          tx.chipRequest.count({
            where: {
              seatBookingId: booking.id,
              status: { in: ["PENDING", "PAYMENT_VERIFIED"] },
              chipIssue: null,
            },
          }),
          tx.chipIssue.count({
            where: {
              seatBookingId: booking.id,
              grHandedAt: null,
            },
          }),
          tx.chipReturnRequest.count({
            where: {
              seatBookingId: booking.id,
              status: { in: ["PENDING_COUNT", "DISCREPANCY_HOLD"] },
            },
          }),
        ]);

      const hasBlockers =
        openFoodCount > 0 ||
        openPhysReqs > 0 ||
        openPhysIssues > 0 ||
        openPhysReturns > 0;

      if (hasBlockers && overrideReason.length < 5) {
        const blockers: string[] = [];
        if (openPhysReqs > 0) blockers.push(`${openPhysReqs} unissued chip request(s)`);
        if (openPhysIssues > 0) blockers.push(`${openPhysIssues} pending GR handover(s)`);
        if (openPhysReturns > 0) blockers.push(`${openPhysReturns} leftover return(s) waiting Cashier count`);
        if (openFoodCount > 0) blockers.push(`${openFoodCount} open food order(s)`);
        throw new ConflictException(
          `Cannot release seat yet: ${blockers.join(", ")}. Finish them first or enter an override reason (min 5 chars).`
        );
      }

      const updated = await tx.seatBooking.updateMany({
        where: { id, checkedInAt: { not: null }, checkedOutAt: null },
        data: { checkedOutAt: now, checkedOutBy: request.user.id },
      });
      if (!updated.count) {
        throw new ConflictException("This seat was already released.");
      }

      await tx.attendanceBreak.updateMany({
        where: { seatBookingId: id, endedAt: null },
        data: {
          endedAt: now,
          endedById: request.user.id,
          endedByName: grName,
        },
      });

      const activeChairs = booking.chairs.filter((c) => c.activeKey !== null);
      const chairsToPromote = activeChairs.length ? activeChairs : booking.chairs;

      await tx.seatBookingChair.updateMany({
        where: { bookingId: id, activeKey: { not: null } },
        data: { activeKey: null },
      });

      const promoted: WaitlistPromotionResult[] = [];
      for (const chair of chairsToPromote) {
        const next = await promoteNextWaitlistForChair(tx, {
          tableId: booking.tableId,
          chairId: chair.chairId,
          chairLabel: chair.chairLabel,
          zone: booking.zone,
          tableLabel: booking.tableLabel,
          actorId: request.user.id,
          actorName: grName,
          now,
        });
        if (next) promoted.push(next);
      }

      const chairLabels = booking.chairs.map((c) => c.chairLabel);
      const tableFull = chairLabels.length
        ? `${booking.zone} · ${booking.tableLabel} (${chairLabels.join(", ")})`
        : `${booking.zone} · ${booking.tableLabel}`;

      await tx.checkInAuditLog.create({
        data: {
          tableRequestId: booking.id,
          memberId: booking.userId,
          actorId: request.user.id,
          actorName: grName,
          action: overrideReason ? "CHECKED_OUT_OVERRIDE" : "GR_RELEASED_SEAT",
          details: `GR released seat for ${booking.user.fullName || "Club Member"} from ${tableFull} (player quit / finished)${overrideReason ? ` · Override: ${overrideReason}` : ""}${note ? ` · ${note}` : ""}`,
        },
      });

      return {
        bookingId: booking.id,
        memberId: booking.userId,
        memberName: booking.user.fullName || "Club Member",
        tableLabel: tableFull,
        releasedChairs: chairLabels,
        promotedWaitlist: promoted,
      };
    });

    await this.cache.del(
      "reception:bookings",
      "floor:plan",
      "club:tables:staff",
      "club:tables:member",
      "public:overview"
    );

    await this.notifications.createMany([
      {
        recipientUserId: outcome.memberId,
        category: "SEATING",
        type: "CHECKED_OUT",
        title: "Seat Released",
        message: `GR (${grName}) released your seat at ${outcome.tableLabel}. Your play time is saved on the Weekly Leaderboard.`,
        href: "/member-dashboard",
      },
      {
        recipientRole: "RECEPTIONIST",
        category: "SEATING",
        type: "CHECKED_OUT",
        title: `Seat Released by GR · ${outcome.memberName}`,
        message: `${grName} released ${outcome.memberName} from ${outcome.tableLabel}. Chair is now free.`,
        href: "/reception",
      },
      ...outcome.promotedWaitlist.map((p) => ({
        recipientUserId: p.memberId,
        category: "SEATING" as const,
        type: "WAITLIST_PROMOTED",
        title: "Seat Ready · Waitlist Promoted",
        message: `You moved from Queue #1 into ${p.chairLabel} at ${p.tableLabel}!`,
        href: "/member-dashboard?view=tables",
      })),
    ]);

    this.realtime.publish("checkin.updated");
    this.realtime.publish("attendance.updated");
    this.realtime.publish("booking.updated");
    this.realtime.publish("seat.updated");
    this.realtime.publish("waitlist.updated");
    this.realtime.publish("table.requests.updated");
    this.realtime.publish("club.tables.updated");
    this.realtime.publish("chip-custody.updated");
    this.realtime.publish("chip-requests.updated");
    this.realtime.publish("cashier.updated");

    return {
      success: true,
      checkedOutAt: now.toISOString(),
      releasedChairs: outcome.releasedChairs,
      promotedWaitlist: outcome.promotedWaitlist,
    };
  }
}

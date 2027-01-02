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
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { memoryStorage } from "multer";
import { ChipPaymentMethod, ChipRequestStatus, Prisma } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { OFFICIAL_CHIP_DENOMINATIONS } from "./chip-vault.controller";
import {
  CASH_BUYIN_STEP_INR,
  CHIP_CASH_RATIO,
  MAX_CASH_BUYIN_INR,
  MIN_CASH_BUYIN_INR,
  cashToChips,
  chipsToCash,
} from "./chip-ratio";
import { formatCallTimeLabel, parseCallTimeInput } from "./call-time";
import { NotificationsService } from "./notifications.service";
import { nextChipRequestCode, nextWalletTxCode } from "./short-code";
import { FinancialAccountingService } from "./financial-accounting.service";
import { PrismaService } from "./prisma.service";
import { RealtimeService } from "./realtime.service";
import { AuthRequest, Roles, RolesGuard, SessionGuard } from "./security";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DENOM_MAP = new Map<
  number,
  (typeof OFFICIAL_CHIP_DENOMINATIONS)[number]
>(OFFICIAL_CHIP_DENOMINATIONS.map((c) => [c.denomination, c]));
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_AMOUNT_INR = 10_000_000;
const MAX_COIN_QTY = 100_000;
const MAX_PAYMENT_PROOF_BYTES = 5 * 1024 * 1024;
const ALLOWED_PROOF_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];

type UploadedProofFile = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

function detectImageMime(buffer: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

function safeProofFileName(original: string, mime: string): string {
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  const base = original
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return `${base || "upi-proof"}.${ext}`;
}

export interface ChipRequestItemPayload {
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

function generateRequestCode(now = new Date()): string {
  const ist = new Date(now.getTime() + 330 * 60 * 1000);
  const yy = String(ist.getUTCFullYear()).slice(-2);
  const mm = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(ist.getUTCDate()).padStart(2, "0");
  const bytes = randomBytes(4);
  let suffix = "";
  for (let i = 0; i < 4; i += 1) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `CR-${yy}${mm}${dd}-${suffix}`;
}

function formatIstShort(date: Date): string {
  return `${date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })} IST`;
}

function compactItems(items: ChipRequestItemPayload[]): string {
  return items
    .map((item) => `${item.denomination}×${item.quantity}`)
    .join(" · ");
}

function summarizeItems(items: ChipRequestItemPayload[]): string {
  return items
    .map((item) => `${item.quantity}× ${item.colorName} ${item.denomination.toLocaleString("en-IN")}`)
    .join(", ");
}

function serializeItems(raw: Prisma.JsonValue): ChipRequestItemPayload[] {
  if (!Array.isArray(raw)) return [];
  const out: ChipRequestItemPayload[] = [];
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
        typeof obj.label === "string"
          ? obj.label
          : spec?.label ?? `${denom}`
      ).replace(/\u20B9/g, "").trim(),
      isBigCoin: Boolean(obj.isBigCoin ?? spec?.isBigCoin ?? false),
      quantity: Math.floor(qty),
      subtotalInr: Math.floor(denom * qty),
    });
  }
  return out;
}

@Controller("api/chip-requests")
@UseGuards(SessionGuard, RolesGuard)
export class ChipRequestsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
    private readonly accounting: FinancialAccountingService
  ) {}

  @Get()
  @Roles("GAME_RUNNER", "CASHIER", "SUPER_ADMIN", "MANAGER", "ADMIN", "DEALER", "RECEPTIONIST")
  async listRequests(
    @Query("status") statusQuery?: string,
    @Query("extraOnly") extraOnlyQuery?: string,
    @Query("search") searchQuery?: string
  ) {
    const where: Prisma.ChipRequestWhereInput = {};
    if (statusQuery && statusQuery !== "ALL") {
      const validStatuses = Object.values(ChipRequestStatus) as string[];
      if (validStatuses.includes(statusQuery)) {
        where.status = statusQuery as ChipRequestStatus;
      }
    }
    if (extraOnlyQuery === "true") {
      where.isExtraRequest = true;
    }

    const [statusGroups, extraCount, filteredRows, activeBookings] = await Promise.all([
      this.prisma.chipRequest.groupBy({
        by: ["status"],
        _count: { _all: true },
        _sum: { totalChipValueInr: true, requestedAmountInr: true },
      }),
      this.prisma.chipRequest.count({
        where: { isExtraRequest: true },
      }),
      this.prisma.chipRequest.findMany({
        where,
        omit: { paymentProofData: true },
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
              walletAccount: { select: { balanceInr: true } },
            },
          },
          seatBooking: {
            select: { checkedInAt: true, seatInAt: true, checkedOutAt: true },
          },
          table: {
            select: { id: true, number: true, name: true, zone: true },
          },
          chipIssue: {
            select: {
              id: true,
              issueCode: true,
              issuedByName: true,
              createdAt: true,
              grHandedAt: true,
              grCollectedByName: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 250,
      }),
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
              walletAccount: { select: { balanceInr: true } },
            },
          },
          table: {
            select: { id: true, number: true, name: true, zone: true },
          },
          chairs: { orderBy: { chairLabel: "asc" } },
        },
        orderBy: [{ table: { zone: "asc" } }, { table: { number: "asc" } }, { checkedInAt: "asc" }],
      }),
    ]);

    const activeBookingIds = activeBookings.map((b) => b.id);
    const activePlayerIds = Array.from(new Set(activeBookings.map((b) => b.user.id)));
    const [activeBookingStats, pendingBalanceGroups] = await Promise.all([
      activeBookingIds.length > 0
        ? this.prisma.chipRequest.groupBy({
            by: ["seatBookingId", "status"],
            where: {
              seatBookingId: { in: activeBookingIds },
              status: { not: "CANCELLED" },
            },
            _count: { _all: true },
            _sum: { totalChipValueInr: true, requestedAmountInr: true },
          })
        : Promise.resolve([]),
      activePlayerIds.length > 0
        ? this.prisma.chipRequest.groupBy({
            by: ["userId"],
            where: {
              userId: { in: activePlayerIds },
              paymentMethod: "BALANCE",
              status: "PENDING",
            },
            _sum: { requestedAmountInr: true },
          })
        : Promise.resolve([]),
    ]);
    const pendingBalanceByUser = new Map<string, number>();
    for (const g of pendingBalanceGroups) {
      pendingBalanceByUser.set(g.userId, g._sum.requestedAmountInr ?? 0);
    }

    const perBookingStats = new Map<
      string,
      { activeCount: number; pendingCount: number; verifiedInr: number }
    >();
    let totalRequests = 0;
    let pending = 0;
    let verified = 0;
    let rejected = 0;
    let cancelled = 0;
    let pendingValueInr = 0;
    let verifiedValueInr = 0;
    let pendingCashInr = 0;
    let verifiedCashInr = 0;

    for (const g of statusGroups) {
      const cnt = g._count._all;
      const sumChips = g._sum.totalChipValueInr ?? 0;
      const sumCash = g._sum.requestedAmountInr ?? chipsToCash(sumChips);
      totalRequests += cnt;
      if (g.status === "PENDING") {
        pending = cnt;
        pendingValueInr = sumChips;
        pendingCashInr = sumCash;
      } else if (g.status === "PAYMENT_VERIFIED") {
        verified = cnt;
        verifiedValueInr = sumChips;
        verifiedCashInr = sumCash;
      } else if (g.status === "PAYMENT_REJECTED") {
        rejected = cnt;
      } else if (g.status === "CANCELLED") {
        cancelled = cnt;
      }
    }

    for (const row of activeBookingStats) {
      const cur = perBookingStats.get(row.seatBookingId) ?? {
        activeCount: 0,
        pendingCount: 0,
        verifiedInr: 0,
      };
      cur.activeCount += row._count._all;
      if (row.status === "PENDING") cur.pendingCount += row._count._all;
      if (row.status === "PAYMENT_VERIFIED") {
        cur.verifiedInr += row._sum.requestedAmountInr ?? 0;
      }
      perBookingStats.set(row.seatBookingId, cur);
    }

    const q = (searchQuery ?? "").trim().toLowerCase();
    const mappedRequests = filteredRows
      .map((r) => {
        const playerCode =
          r.user.employeeId || `PK-${r.user.id.slice(0, 6).toUpperCase()}`;
        const items = serializeItems(r.items);
        return {
          id: r.id,
          requestCode: r.requestCode,
          seatBookingId: r.seatBookingId,
          bookingCode: r.seatBookingId.slice(0, 8).toUpperCase(),
          userId: r.user.id,
          playerCode,
          playerName: r.user.fullName,
          playerPhone: r.user.phone ?? "",
          playerEmail: r.user.email ?? "",
          playerKycStatus: r.user.kycStatus,
          playerBalanceInr:
            (r.user.walletAccount?.balanceInr ?? 0) +
            (r.user.balanceAccount?.balanceInr ?? 0),
          playerWalletBalanceInr: r.user.walletAccount?.balanceInr ?? 0,
          playerClubBalanceInr: r.user.balanceAccount?.balanceInr ?? 0,
          profilePhotoUrl: r.user.profilePhotoUrl,
          tableId: r.table.id,
          tableNumber: r.table.number,
          tableName: r.table.name,
          tableLabel: r.tableLabel,
          zone: r.table.zone,
          seatLabels: r.seatLabels,
          roundNumber: r.roundNumber,
          isExtraRequest: r.isExtraRequest,
          requestedAmountInr: r.requestedAmountInr,
          cashAmountInr: r.requestedAmountInr,
          items,
          compactBreakdown: compactItems(items),
          totalChipValueInr: r.totalChipValueInr,
          chipPoints: r.totalChipValueInr,
          totalChipCount: r.totalChipCount,
          paymentMethod: r.paymentMethod,
          paymentReference: r.paymentReference,
          hasPaymentProof: Boolean(r.paymentProofMimeType),
          paymentProofUrl: r.paymentProofMimeType
            ? `/api/chip-requests/${r.id}/payment-proof`
            : null,
          paymentProofFileName: r.paymentProofFileName ?? null,
          paymentProofSize: r.paymentProofSize ?? null,
          givenAt: (r.givenAt ?? r.createdAt).toISOString(),
          checkedInAt: r.seatBooking?.checkedInAt?.toISOString() ?? null,
          seatInAt: r.seatBooking?.seatInAt?.toISOString() ?? null,
          note: r.note,
          status: r.status,
          requestedById: r.requestedById,
          requestedByName: r.requestedByName,
          verifiedById: r.verifiedById,
          verifiedByName: r.verifiedByName,
          verifiedAt: r.verifiedAt?.toISOString() ?? null,
          cashierAcceptedAt: (r.cashierAcceptedAt ?? r.verifiedAt)?.toISOString() ?? null,
          verificationNote: r.verificationNote,
          isWithdrawal: r.isWithdrawal,
          withdrawalRemark: r.withdrawalRemark,
          cancelledByName: r.cancelledByName,
          cancelledAt: r.cancelledAt?.toISOString() ?? null,
          cancelReason: r.cancelReason,
          chipIssue: r.chipIssue
            ? {
                id: r.chipIssue.id,
                issueCode: r.chipIssue.issueCode,
                issuedByName: r.chipIssue.issuedByName,
                createdAt: r.chipIssue.createdAt.toISOString(),
                grHandedAt: r.chipIssue.grHandedAt?.toISOString() ?? null,
                grCollectedByName: r.chipIssue.grCollectedByName ?? null,
              }
            : null,
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        };
      })
      .filter((r) => {
        if (!q) return true;
        return (
          r.requestCode.toLowerCase().includes(q) ||
          r.playerCode.toLowerCase().includes(q) ||
          r.playerName.toLowerCase().includes(q) ||
          r.tableName.toLowerCase().includes(q) ||
          (r.paymentReference ?? "").toLowerCase().includes(q) ||
          r.requestedByName.toLowerCase().includes(q) ||
          r.seatLabels.some((s) => s.toLowerCase().includes(q))
        );
      });

    return {
      denominations: OFFICIAL_CHIP_DENOMINATIONS,
      summary: {
        total: totalRequests,
        pending,
        verified,
        rejected,
        cancelled,
        extraCount,
        pendingValueInr,
        verifiedValueInr,
        pendingCashInr,
        verifiedCashInr,
      },
      activePlayers: activeBookings.map((b) => {
        const st = perBookingStats.get(b.id);
        return {
          seatBookingId: b.id,
          bookingCode: b.id.slice(0, 8).toUpperCase(),
          playerId: b.user.id,
          playerCode:
            b.user.employeeId || `PK-${b.user.id.slice(0, 6).toUpperCase()}`,
          fullName: b.user.fullName,
          phone: b.user.phone ?? "",
          email: b.user.email ?? "",
          kycStatus: b.user.kycStatus,
          balanceInr: Math.max(
            0,
            (b.user.walletAccount?.balanceInr ?? 0) +
              (b.user.balanceAccount?.balanceInr ?? 0) -
              (pendingBalanceByUser.get(b.user.id) ?? 0)
          ),
          walletBalanceInr: b.user.walletAccount?.balanceInr ?? 0,
          clubBalanceInr: b.user.balanceAccount?.balanceInr ?? 0,
          reservedBalanceInr: pendingBalanceByUser.get(b.user.id) ?? 0,
          profilePhotoUrl: b.user.profilePhotoUrl,
          tableId: b.table.id,
          tableNumber: b.table.number,
          tableName: b.table.name,
          zone: b.table.zone,
          chairs: b.chairs.map((c) => c.chairLabel),
          checkedInAt: b.checkedInAt?.toISOString() ?? null,
          seatInAt: b.seatInAt?.toISOString() ?? null,
          plannedMinutes: b.plannedMinutes ?? null,
          priorRequestCount: st?.activeCount ?? 0,
          priorPendingCount: st?.pendingCount ?? 0,
          priorVerifiedInr: st?.verifiedInr ?? 0,
        };
      }),
      requests: mappedRequests,
    };
  }

  @Post()
  @Roles("GAME_RUNNER")
  async createRequest(
    @Req() request: AuthRequest,
    @Body()
    body: {
      seatBookingId?: string;
      requestedAmountInr?: number | string;
      items?: Array<{ denomination?: number | string; quantity?: number | string }>;
      paymentMethod?: string;
      paymentReference?: string;
      givenAt?: string;
      note?: string;
      callTimeMinutes?: number | string | null;
      plannedMinutes?: number | string | null;
      plannedHours?: number | string | null;
    }
  ) {
    const seatBookingId = (body.seatBookingId ?? "").trim();
    if (!seatBookingId) {
      throw new BadRequestException("Select a checked-in player first.");
    }
    assertUuid(seatBookingId, "booking ID");

    const parsedCallTime = parseCallTimeInput(body);
    if (parsedCallTime.error) {
      throw new BadRequestException(parsedCallTime.error);
    }
    const callTimeInput = parsedCallTime.value;

    const requestedAmountInr =
      typeof body.requestedAmountInr === "number"
        ? body.requestedAmountInr
        : typeof body.requestedAmountInr === "string"
          ? Number(body.requestedAmountInr.trim())
          : NaN;
    if (
      !Number.isInteger(requestedAmountInr) ||
      requestedAmountInr < MIN_CASH_BUYIN_INR ||
      requestedAmountInr > MAX_CASH_BUYIN_INR ||
      requestedAmountInr % CASH_BUYIN_STEP_INR !== 0
    ) {
      throw new BadRequestException(
        `Enter cash invested in multiples of ${CASH_BUYIN_STEP_INR.toLocaleString("en-IN")} (e.g. 5,000 = 50 chips, 15,000 = 150 chips).`
      );
    }
    const expectedChipPoints = cashToChips(requestedAmountInr);

    // Allow optional GR coin mix; if omitted, auto-split starting from Black 50 / White 100 upward.
    let rawItemsInput = body.items;
    if (!Array.isArray(rawItemsInput) || rawItemsInput.length === 0) {
      let rem = expectedChipPoints;
      const autoMap = new Map<number, number>();
      const add = (denom: number, qty: number) => {
        const take = Math.max(0, Math.min(qty, Math.floor(rem / denom)));
        if (take > 0) {
          autoMap.set(denom, (autoMap.get(denom) ?? 0) + take);
          rem -= take * denom;
        }
      };
      for (const denom of [25000, 5000, 1000, 500, 100, 50]) {
        if (rem >= denom) add(denom, Math.floor(rem / denom));
      }
      rawItemsInput = Array.from(autoMap.entries()).map(([denomination, quantity]) => ({
        denomination,
        quantity,
      }));
    }

    const seenDenoms = new Set<number>();
    const normalizedItems: ChipRequestItemPayload[] = [];
    let totalChipValueInr = 0;
    let totalChipCount = 0;

    for (const rawItem of rawItemsInput) {
      const denom = Number(rawItem?.denomination);
      const qty = Number(rawItem?.quantity);
      const spec = DENOM_MAP.get(denom);
      if (!spec) {
        throw new BadRequestException(
          "Invalid chip denomination. Allowed: 50, 100, 500, 1,000, 5,000, 25,000."
        );
      }
      if (seenDenoms.has(denom)) {
        throw new BadRequestException(
          `Duplicate denomination entry for ${denom.toLocaleString("en-IN")}.`
        );
      }
      if (!Number.isInteger(qty) || qty < 1 || qty > MAX_COIN_QTY) {
        throw new BadRequestException(
          `Enter a whole quantity (1–${MAX_COIN_QTY.toLocaleString("en-IN")}) for ${spec.colorName} ${denom.toLocaleString("en-IN")}.`
        );
      }
      seenDenoms.add(denom);
      const subtotalInr = denom * qty;
      totalChipValueInr += subtotalInr;
      totalChipCount += qty;
      normalizedItems.push({
        denomination: denom,
        colorName: spec.colorName,
        label: spec.label,
        isBigCoin: spec.isBigCoin,
        quantity: qty,
        subtotalInr,
      });
    }
    normalizedItems.sort((a, b) => a.denomination - b.denomination);

    if (totalChipValueInr !== expectedChipPoints) {
      throw new BadRequestException(
        `Selected chips (${totalChipValueInr.toLocaleString("en-IN")}) must equal cash minus 2 zeros (${requestedAmountInr.toLocaleString("en-IN")} ÷ ${CHIP_CASH_RATIO} = ${expectedChipPoints.toLocaleString("en-IN")} chips).`
      );
    }

    const methodRaw = (body.paymentMethod ?? "").trim().toUpperCase();
    if (methodRaw !== "CASH" && methodRaw !== "UPI" && methodRaw !== "BALANCE") {
      throw new BadRequestException("Select payment method: Cash, UPI, or Club Balance.");
    }
    const paymentMethod = methodRaw as ChipPaymentMethod;
    const rawRef =
      typeof body.paymentReference === "string"
        ? body.paymentReference.trim().slice(0, 80) || null
        : null;
    const paymentReference =
      paymentMethod === "BALANCE" ? rawRef || "Club Balance" : rawRef;
    if (paymentMethod === "UPI" && (!paymentReference || paymentReference.length < 4)) {
      throw new BadRequestException(
        "Enter the UPI transaction reference (at least 4 characters)."
      );
    }

    // Always capture the exact server-side submit date and time automatically
    const givenAt = new Date();
    const givenAtLabel = formatIstShort(givenAt);
    const note =
      typeof body.note === "string" ? body.note.trim().slice(0, 300) || null : null;
    const grName = request.user.fullName || "Game Runner (GR)";

    let created: {
      id: string;
      requestCode: string;
      isExtraRequest: boolean;
      playerId: string;
      playerName: string;
      playerCode: string;
      tableLabel: string;
      seatLabels: string[];
      totalChipValueInr: number;
      totalChipCount: number;
    } | null = null;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        created = await this.prisma.$transaction(async (tx) => {
          const requestCode = await nextChipRequestCode(tx);
          const lockedBookings = await tx.$queryRaw<
            Array<{
              id: string;
              userId: string;
              tableId: string;
              tableLabel: string;
              checkedInAt: Date | null;
              checkedOutAt: Date | null;
              plannedMinutes: number | null;
            }>
          >`SELECT "id", "userId", "tableId", "tableLabel", "checkedInAt", "checkedOutAt", "plannedMinutes" FROM "SeatBooking" WHERE "id" = ${seatBookingId}::uuid FOR UPDATE`;

          const booking = lockedBookings[0];
          if (!booking) {
            throw new NotFoundException("Active booking not found.");
          }
          if (!booking.checkedInAt) {
            throw new ConflictException(
              "Only checked-in players can submit chip requests."
            );
          }
          if (booking.checkedOutAt) {
            throw new ConflictException(
              "Cannot submit chip requests for a checked-out player."
            );
          }

          if (paymentMethod === "BALANCE") {
            const [walletRows, balRows] = await Promise.all([
              tx.$queryRaw<Array<{ balanceInr: number }>>`
                SELECT "balanceInr" FROM "PlayerWalletAccount"
                WHERE "userId" = ${booking.userId}::uuid
                FOR UPDATE
              `,
              tx.$queryRaw<Array<{ balanceInr: number }>>`
                SELECT "balanceInr" FROM "PlayerBalanceAccount"
                WHERE "userId" = ${booking.userId}::uuid
                FOR UPDATE
              `,
            ]);
            const walletBal = walletRows[0]?.balanceInr ?? 0;
            const clubBal = balRows[0]?.balanceInr ?? 0;
            const currentBalance = walletBal + clubBal;
            const openReserved = await tx.chipRequest.aggregate({
              where: {
                userId: booking.userId,
                paymentMethod: "BALANCE",
                status: "PENDING",
              },
              _sum: { requestedAmountInr: true },
            });
            const reservedInr = openReserved._sum.requestedAmountInr ?? 0;
            const availableBalance = Math.max(0, currentBalance - reservedInr);
            if (availableBalance < requestedAmountInr) {
              throw new ConflictException(
                `Insufficient Wallet / Club Balance. Available: ${availableBalance.toLocaleString("en-IN")}` +
                  (reservedInr > 0
                    ? ` (Total: ${currentBalance.toLocaleString("en-IN")}, ${reservedInr.toLocaleString("en-IN")} pending in another request).`
                    : `. Requested cash: ${requestedAmountInr.toLocaleString("en-IN")}.`)
              );
            }
          }

          const [player, chairs, priorActiveCount, priorAllCount] = await Promise.all([
            tx.user.findUnique({
              where: { id: booking.userId },
              select: { id: true, fullName: true, employeeId: true },
            }),
            tx.seatBookingChair.findMany({
              where: { bookingId: booking.id },
              orderBy: { chairLabel: "asc" },
              select: { chairLabel: true },
            }),
            tx.chipRequest.count({
              where: {
                seatBookingId: booking.id,
                status: { not: "CANCELLED" },
              },
            }),
            tx.chipRequest.count({
              where: { seatBookingId: booking.id },
            }),
          ]);
          const seatLabels = chairs.map((c) => c.chairLabel);
          const roundNumber = priorAllCount + 1;
          const isExtraRequest = priorActiveCount > 0;
          const nextPlannedMinutes =
            callTimeInput !== undefined ? callTimeInput : booking.plannedMinutes;
          if (!isExtraRequest && (!nextPlannedMinutes || nextPlannedMinutes <= 0)) {
            throw new BadRequestException(
              "Set the player's Call Time (e.g. 10m, 1h–10h, or custom minutes) before starting their first buy-in."
            );
          }
          if (callTimeInput !== undefined && callTimeInput !== booking.plannedMinutes) {
            await tx.seatBooking.update({
              where: { id: booking.id },
              data: { plannedMinutes: nextPlannedMinutes },
            });
          }
          const callTimeLabel =
            nextPlannedMinutes && nextPlannedMinutes > 0
              ? ` · Call Time: ${formatCallTimeLabel(nextPlannedMinutes)}`
              : "";
          const playerName = player?.fullName ?? "Club Member";
          const playerCode =
            player?.employeeId || `PK-${booking.userId.slice(0, 6).toUpperCase()}`;

          const row = await tx.chipRequest.create({
            data: {
              requestCode,
              seatBookingId: booking.id,
              userId: booking.userId,
              tableId: booking.tableId,
              tableLabel: booking.tableLabel,
              seatLabels,
              roundNumber,
              isExtraRequest,
              requestedAmountInr,
              items: normalizedItems as unknown as Prisma.InputJsonValue,
              totalChipValueInr,
              totalChipCount,
              paymentMethod,
              paymentReference,
              givenAt,
              note,
              // Always start PENDING — GR can never mark a payment verified
              status: "PENDING",
              requestedById: request.user.id,
              requestedByName: grName,
            },
          });

          const breakdown = summarizeItems(normalizedItems);
          await tx.checkInAuditLog.create({
            data: {
              tableRequestId: booking.id,
              memberId: booking.userId,
              actorId: request.user.id,
              actorName: grName,
              action: isExtraRequest ? "CHIP_REQUEST_EXTRA" : "CHIP_REQUEST_CREATED",
              details: `${requestCode}${isExtraRequest ? " [EXTRA]" : ""} · ${playerName} (${playerCode}) · Invested ${requestedAmountInr.toLocaleString("en-IN")} → ${totalChipValueInr.toLocaleString("en-IN")} chips (${breakdown}) · ${paymentMethod}${paymentReference ? ` Ref: ${paymentReference}` : ""}${callTimeLabel} · Time: ${givenAtLabel} · Forwarded to Cashier (Pending)`,
            },
          });

          await this.accounting.recordEntry(tx, {
            idempotencyKey: `cr-pending-${row.id}`,
            playerId: booking.userId,
            grId: request.user.id,
            grName,
            seatBookingId: booking.id,
            referenceType: "CHIP_REQUEST",
            referenceId: row.id,
            referenceCode: row.requestCode,
            type: "DEPOSIT_PENDING",
            amountInr: requestedAmountInr,
            tokenQty: totalChipValueInr,
            denominationBreakdown: normalizedItems,
            paymentMethod,
            paymentReference,
            status: "PENDING",
            note: `${isExtraRequest ? "Extra " : ""}Deposit request (${requestedAmountInr.toLocaleString("en-IN")} / 100 = ${totalChipValueInr} tokens)`,
            createdAt: givenAt,
          });

          return {
            id: row.id,
            requestCode: row.requestCode,
            isExtraRequest,
            playerId: booking.userId,
            playerName,
            playerCode,
            tableLabel: booking.tableLabel,
            seatLabels,
            totalChipValueInr,
            totalChipCount,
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

    if (!created) {
      throw new ConflictException("Could not generate a unique chip request ID. Try again.");
    }

    const extraPrefix = created.isExtraRequest ? "Extra " : "";
    await this.notifications.createMany([
      {
        recipientRole: "CASHIER",
        category: "TOKENS",
        type: created.isExtraRequest ? "CHIP_REQUEST_EXTRA" : "CHIP_REQUEST_CREATED",
        title: `${extraPrefix}Chip Request ${created.requestCode} · ${requestedAmountInr.toLocaleString("en-IN")} → ${created.totalChipValueInr.toLocaleString("en-IN")} chips`,
        message: `${created.playerName} (${created.playerCode}) at ${created.tableLabel}${created.seatLabels.length ? ` (${created.seatLabels.join(", ")})` : ""} · Cash ${requestedAmountInr.toLocaleString("en-IN")} (${compactItems(normalizedItems)}) · ${paymentMethod}${paymentReference ? ` (${paymentReference})` : ""} · by ${grName} at ${givenAtLabel}.`,
        href: "/cashier/requests",
      },
      // Removed self-echo CHIP_REQUEST_SENT back to GR (GR already sees submit confirmation)
      // Super Admin monitors live dashboards directly — zero notifications sent
    ]);

    this.realtime.publish("chip-requests.updated");
    this.realtime.publish("tokens.updated");

    return {
      success: true,
      requestId: created.id,
      requestCode: created.requestCode,
      status: "PENDING",
      isExtraRequest: created.isExtraRequest,
      totalChipValueInr: created.totalChipValueInr,
      totalChipCount: created.totalChipCount,
      givenAt: givenAt.toISOString(),
      submittedAtLabel: givenAtLabel,
    };
  }

  @Post(":id/verify")
  @Roles("CASHIER")
  async verifyRequest(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @Body()
    body: {
      decision?: string;
      note?: string;
      paymentReference?: string;
    }
  ) {
    assertUuid(id, "chip request ID");
    const decision = (body.decision ?? "").trim().toUpperCase();
    if (decision !== "PAYMENT_VERIFIED" && decision !== "PAYMENT_REJECTED") {
      throw new BadRequestException(
        "Decision must be PAYMENT_VERIFIED or PAYMENT_REJECTED."
      );
    }
    const note =
      typeof body.note === "string" ? body.note.trim().slice(0, 280) || null : null;
    if (decision === "PAYMENT_REJECTED" && (!note || note.length < 3)) {
      throw new BadRequestException(
        "Enter a short rejection reason (at least 3 characters)."
      );
    }
    const incomingRef =
      typeof body.paymentReference === "string"
        ? body.paymentReference.trim().slice(0, 80) || null
        : null;
    const cashierName = request.user.fullName || "Cashier";
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          requestCode: string;
          seatBookingId: string;
          userId: string;
          tableLabel: string;
          status: ChipRequestStatus;
          requestedAmountInr: number;
          totalChipValueInr: number;
          paymentMethod: ChipPaymentMethod;
          paymentReference: string | null;
        }>
      >`SELECT "id", "requestCode", "seatBookingId", "userId", "tableLabel", "status", "requestedAmountInr", "totalChipValueInr", "paymentMethod", "paymentReference" FROM "ChipRequest" WHERE "id" = ${id}::uuid FOR UPDATE`;

      const row = locked[0];
      if (!row) {
        throw new NotFoundException("Chip request not found.");
      }
      if (row.status !== "PENDING") {
        throw new ConflictException(
          `This request is already ${row.status.replaceAll("_", " ")} and cannot be updated again.`
        );
      }

      const finalRef = incomingRef ?? row.paymentReference;
      let debitedBalanceAfter: number | null = null;

      // Atomically debit PlayerWalletAccount &/or legacy PlayerBalanceAccount in CASH when verifying a BALANCE buy-in
      if (decision === "PAYMENT_VERIFIED" && row.paymentMethod === "BALANCE") {
        const [walletRows, balRows] = await Promise.all([
          tx.$queryRaw<Array<{ balanceInr: number; totalDebitedInr: number }>>`
            SELECT "balanceInr", "totalDebitedInr"
            FROM "PlayerWalletAccount"
            WHERE "userId" = ${row.userId}::uuid
            FOR UPDATE
          `,
          tx.$queryRaw<Array<{ balanceInr: number; totalDebitedInr: number }>>`
            SELECT "balanceInr", "totalDebitedInr"
            FROM "PlayerBalanceAccount"
            WHERE "userId" = ${row.userId}::uuid
            FOR UPDATE
          `,
        ]);
        const walletAcct = walletRows[0] ?? null;
        const clubAcct = balRows[0] ?? null;
        const totalAvailable = (walletAcct?.balanceInr ?? 0) + (clubAcct?.balanceInr ?? 0);
        if (totalAvailable < row.requestedAmountInr) {
          throw new ConflictException(
            `Insufficient Wallet / Club Balance to verify ${row.requestCode}. Available: ${totalAvailable.toLocaleString("en-IN")}, Needed: ${row.requestedAmountInr.toLocaleString("en-IN")} cash.`
          );
        }

        // Debit Wallet first (authoritative), then any remaining slice from legacy Club Balance
        let remainingToDebit = row.requestedAmountInr;
        let walletAfter = walletAcct?.balanceInr ?? 0;
        let clubAfter = clubAcct?.balanceInr ?? 0;

        if (walletAcct && walletAcct.balanceInr > 0 && remainingToDebit > 0) {
          const walletDebit = Math.min(walletAcct.balanceInr, remainingToDebit);
          const updatedWallet = await tx.playerWalletAccount.update({
            where: { userId: row.userId },
            data: {
              balanceInr: { decrement: walletDebit },
              totalDebitedInr: { increment: walletDebit },
            },
          });
          walletAfter = updatedWallet.balanceInr;
          remainingToDebit -= walletDebit;
          const txCode = await nextWalletTxCode(tx);
          await tx.playerWalletTransaction.create({
            data: {
              txCode,
              idempotencyKey: `wallet-buyin-${row.id}`,
              userId: row.userId,
              type: "WALLET_DEBIT",
              amountInr: walletDebit,
              balanceAfterInr: updatedWallet.balanceInr,
              note: `Used Wallet ${walletDebit.toLocaleString("en-IN")} cash → ${Math.floor(walletDebit / 100)} chips (${row.requestCode})`,
              actorId: request.user.id,
              actorName: cashierName,
            },
          });
        }

        if (clubAcct && clubAcct.balanceInr > 0 && remainingToDebit > 0) {
          const clubDebit = Math.min(clubAcct.balanceInr, remainingToDebit);
          const updatedClub = await tx.playerBalanceAccount.update({
            where: { userId: row.userId },
            data: {
              balanceInr: { decrement: clubDebit },
              totalDebitedInr: { increment: clubDebit },
            },
          });
          clubAfter = updatedClub.balanceInr;
          remainingToDebit -= clubDebit;
          await tx.playerBalanceTransaction.create({
            data: {
              userId: row.userId,
              type: "BUYIN_DEBIT",
              amountInr: clubDebit,
              balanceAfterInr: updatedClub.balanceInr,
              seatBookingId: row.seatBookingId,
              note: `Used Club Balance ${clubDebit.toLocaleString("en-IN")} cash → ${Math.floor(clubDebit / 100)} chips (${row.requestCode})`,
              actorId: request.user.id,
              actorName: cashierName,
              actorRole: request.user.role,
            },
          });
        }

        debitedBalanceAfter = walletAfter + clubAfter;
      }

      const saved = await tx.chipRequest.update({
        where: { id: row.id },
        data: {
          status: decision as ChipRequestStatus,
          paymentReference: finalRef,
          verifiedById: request.user.id,
          verifiedByName: cashierName,
          verifiedAt: now,
          cashierAcceptedAt: decision === "PAYMENT_VERIFIED" ? now : null,
          verificationNote: note,
        },
      });

      const player = await tx.user.findUnique({
        where: { id: row.userId },
        select: { fullName: true },
      });

      await tx.checkInAuditLog.create({
        data: {
          tableRequestId: row.seatBookingId,
          memberId: row.userId,
          actorId: request.user.id,
          actorName: cashierName,
          action:
            decision === "PAYMENT_VERIFIED"
              ? "CHIP_REQUEST_VERIFIED"
              : "CHIP_REQUEST_REJECTED",
          details: `${row.requestCode} · ${player?.fullName ?? "Guest"} · Invested ${row.requestedAmountInr.toLocaleString("en-IN")} → ${row.totalChipValueInr.toLocaleString("en-IN")} chips (${row.paymentMethod}${finalRef ? ` Ref: ${finalRef}` : ""}) marked ${decision === "PAYMENT_VERIFIED" ? "Payment Verified" : "Payment Rejected"}${debitedBalanceAfter !== null ? ` · Balance after: ${debitedBalanceAfter.toLocaleString("en-IN")}` : ""}${note ? ` · ${note}` : ""}`,
        },
      });

      await this.accounting.recordEntry(tx, {
        idempotencyKey: `cr-decision-${row.id}`,
        playerId: row.userId,
        cashierId: request.user.id,
        cashierName,
        seatBookingId: row.seatBookingId,
        referenceType: "CHIP_REQUEST",
        referenceId: row.id,
        referenceCode: row.requestCode,
        type:
          decision === "PAYMENT_VERIFIED"
            ? row.paymentMethod === "BALANCE"
              ? "BALANCE_BUYIN_DEBIT"
              : "DEPOSIT_VERIFIED"
            : "DEPOSIT_REJECTED",
        amountInr: row.requestedAmountInr,
        tokenQty: row.totalChipValueInr,
        paymentMethod: row.paymentMethod,
        paymentReference: finalRef,
        status: decision === "PAYMENT_VERIFIED" ? "VERIFIED" : "REJECTED",
        note: note ?? `${row.paymentMethod} ${decision === "PAYMENT_VERIFIED" ? "verified" : "rejected"} by ${cashierName}`,
        createdAt: now,
      });

      return {
        id: saved.id,
        requestCode: saved.requestCode,
        userId: saved.userId,
        playerName: player?.fullName ?? "Guest",
        requestedAmountInr: saved.requestedAmountInr,
        totalChipValueInr: saved.totalChipValueInr,
        status: saved.status,
      };
    });

    const isVerified = updated.status === "PAYMENT_VERIFIED";
    await this.notifications.createMany([
      {
        recipientRole: "GAME_RUNNER",
        category: "TOKENS",
        type: updated.status,
        title: `${updated.requestCode} · ${isVerified ? "Payment Verified" : "Payment Rejected"}`,
        message: `Cashier (${cashierName}) marked ${updated.requestedAmountInr.toLocaleString("en-IN")} cash → ${updated.totalChipValueInr.toLocaleString("en-IN")} chips for ${updated.playerName} as ${isVerified ? "Payment Verified — Cashier will issue coins to you" : "Payment Rejected"}${note ? ` — ${note}` : ""}.`,
        href: "/gr/history",
      },
      // Dealer paused & Super Admin monitors live dashboards without notifications
      {
        recipientUserId: updated.userId,
        category: "TOKENS",
        type: updated.status,
        title: isVerified ? "Chip Payment Verified" : "Chip Payment Rejected",
        message: `Request ${updated.requestCode} (${updated.requestedAmountInr.toLocaleString("en-IN")} cash → ${updated.totalChipValueInr.toLocaleString("en-IN")} chips) was ${isVerified ? "verified by Cashier" : `rejected by Cashier${note ? `: ${note}` : ""}`}.`,
        href: "/member-dashboard",
      },
    ]);

    this.realtime.publish("chip-requests.updated");
    this.realtime.publish("cashier.updated");
    this.realtime.publish("tokens.updated");

    return {
      success: true,
      id: updated.id,
      requestCode: updated.requestCode,
      status: updated.status,
      verifiedAt: now.toISOString(),
      verifiedByName: cashierName,
    };
  }

  @Post(":id/cancel")
  @Roles("GAME_RUNNER", "CASHIER")
  async cancelRequest(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @Body() body: { reason?: string; isWithdrawal?: boolean }
  ) {
    assertUuid(id, "chip request ID");
    const reason =
      typeof body.reason === "string" ? body.reason.trim().slice(0, 400) : "";
    if (reason.length < 5) {
      throw new BadRequestException(
        "Enter a withdrawal / cancellation remark (at least 5 characters)."
      );
    }
    const actorName = request.user.fullName || request.user.role;
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          requestCode: string;
          seatBookingId: string;
          userId: string;
          status: ChipRequestStatus;
          requestedAmountInr: number;
          totalChipValueInr: number;
          paymentMethod: ChipPaymentMethod;
        }>
      >`SELECT "id", "requestCode", "seatBookingId", "userId", "status", "requestedAmountInr", "totalChipValueInr", "paymentMethod" FROM "ChipRequest" WHERE "id" = ${id}::uuid FOR UPDATE`;

      const row = locked[0];
      if (!row) {
        throw new NotFoundException("Chip request not found.");
      }
      if (row.status !== "PENDING" && row.status !== "PAYMENT_VERIFIED") {
        throw new ConflictException(
          "Only Pending or unissued Payment Verified chip requests can be cancelled/withdrawn."
        );
      }

      const existingIssue = await tx.chipIssue.findUnique({
        where: { chipRequestId: row.id },
        select: { issueCode: true },
      });
      if (existingIssue) {
        throw new ConflictException(
          `Physical coins were already issued (${existingIssue.issueCode}). Submit an Off Loading request instead so Vault stock balances.`
        );
      }

      const isWithdrawal =
        Boolean(body.isWithdrawal) || row.status === "PAYMENT_VERIFIED";

      // Refund Wallet &/or legacy Club Balance automatically if a verified-but-unissued BALANCE buy-in is cancelled
      if (row.status === "PAYMENT_VERIFIED" && row.paymentMethod === "BALANCE") {
        const priorWalletDebit = await tx.playerWalletTransaction.findUnique({
          where: { idempotencyKey: `wallet-buyin-${row.id}` },
          select: { amountInr: true },
        });
        let refundedWalletInr = 0;
        if (priorWalletDebit && priorWalletDebit.amountInr > 0) {
          const wRows = await tx.$queryRaw<
            Array<{ balanceInr: number; totalDebitedInr: number }>
          >`
            SELECT "balanceInr", "totalDebitedInr"
            FROM "PlayerWalletAccount"
            WHERE "userId" = ${row.userId}::uuid
            FOR UPDATE
          `;
          if (wRows[0]) {
            const amt = priorWalletDebit.amountInr;
            refundedWalletInr = amt;
            const red = Math.min(wRows[0].totalDebitedInr, amt);
            const refundedW = await tx.playerWalletAccount.update({
              where: { userId: row.userId },
              data: {
                balanceInr: { increment: amt },
                totalDebitedInr: { decrement: red },
              },
            });
            const revCode = await nextWalletTxCode(tx);
            await tx.playerWalletTransaction.create({
              data: {
                txCode: revCode,
                idempotencyKey: `wallet-buyin-rev-${row.id}`,
                userId: row.userId,
                type: "REVERSAL",
                amountInr: amt,
                balanceAfterInr: refundedW.balanceInr,
                note: `Refunded Wallet ${amt.toLocaleString("en-IN")} cash for cancelled ${row.requestCode}: ${reason}`,
                actorId: request.user.id,
                actorName,
              },
            });
          }
        }

        const clubRefundNeeded = Math.max(0, row.requestedAmountInr - refundedWalletInr);
        if (clubRefundNeeded > 0) {
          const balRows = await tx.$queryRaw<
            Array<{ balanceInr: number; totalDebitedInr: number }>
          >`
            SELECT "balanceInr", "totalDebitedInr"
            FROM "PlayerBalanceAccount"
            WHERE "userId" = ${row.userId}::uuid
            FOR UPDATE
          `;
          const acct = balRows[0];
          if (acct) {
            const refundDebitReduction = Math.min(acct.totalDebitedInr, clubRefundNeeded);
            const refundedAcct = await tx.playerBalanceAccount.update({
              where: { userId: row.userId },
              data: {
                balanceInr: { increment: clubRefundNeeded },
                totalDebitedInr: { decrement: refundDebitReduction },
              },
            });
            await tx.playerBalanceTransaction.create({
              data: {
                userId: row.userId,
                type: "REVERSAL",
                amountInr: clubRefundNeeded,
                balanceAfterInr: refundedAcct.balanceInr,
                seatBookingId: row.seatBookingId,
                note: `Refunded Club Balance ${clubRefundNeeded.toLocaleString("en-IN")} cash for cancelled ${row.requestCode}: ${reason}`,
                actorId: request.user.id,
                actorName,
                actorRole: request.user.role,
              },
            });
          }
        }
      }

      const saved = await tx.chipRequest.update({
        where: { id: row.id },
        data: {
          status: "CANCELLED",
          isWithdrawal,
          withdrawalRemark: reason,
          cancelledById: request.user.id,
          cancelledByName: actorName,
          cancelledAt: now,
          cancelReason: reason,
        },
      });

      const player = await tx.user.findUnique({
        where: { id: row.userId },
        select: { fullName: true },
      });

      await tx.checkInAuditLog.create({
        data: {
          tableRequestId: row.seatBookingId,
          memberId: row.userId,
          actorId: request.user.id,
          actorName,
          action: isWithdrawal
            ? "CHIP_REQUEST_WITHDRAWN"
            : "CHIP_REQUEST_CANCELLED",
          details: `${row.requestCode} · ${player?.fullName ?? "Guest"} (${row.totalChipValueInr.toLocaleString("en-IN")} ${row.paymentMethod}) ${isWithdrawal ? "withdrawn mid-session" : "cancelled"}: ${reason}`,
        },
      });

      await this.accounting.recordEntry(tx, {
        idempotencyKey: `cr-cancel-${row.id}`,
        playerId: row.userId,
        grId: request.user.role === "GAME_RUNNER" ? request.user.id : null,
        grName: request.user.role === "GAME_RUNNER" ? actorName : null,
        cashierId: request.user.role === "CASHIER" ? request.user.id : null,
        cashierName: request.user.role === "CASHIER" ? actorName : null,
        seatBookingId: row.seatBookingId,
        referenceType: "CHIP_REQUEST",
        referenceId: row.id,
        referenceCode: row.requestCode,
        type:
          row.status === "PAYMENT_VERIFIED" && row.paymentMethod === "BALANCE"
            ? "BALANCE_BUYIN_REVERSAL"
            : "DEPOSIT_CANCELLED",
        amountInr: row.requestedAmountInr,
        tokenQty: row.totalChipValueInr,
        paymentMethod: row.paymentMethod,
        status: "CANCELLED",
        note: reason,
        createdAt: now,
      });

      return { saved, playerName: player?.fullName ?? "Guest", isWithdrawal };
    });

    const otherRole =
      request.user.role === "GAME_RUNNER" ? "CASHIER" : "GAME_RUNNER";
    await this.notifications.createMany([
      {
        recipientRole: otherRole,
        category: "TOKENS",
        type: updated.isWithdrawal ? "CHIP_REQUEST_WITHDRAWN" : "CHIP_REQUEST_CANCELLED",
        title: `${updated.saved.requestCode} · ${updated.isWithdrawal ? "Player Withdrew" : "Cancelled"}`,
        message: `${actorName} (${updated.playerName}, ${updated.saved.totalChipValueInr.toLocaleString("en-IN")}): ${reason}`,
        href: otherRole === "CASHIER" ? "/cashier/remarks" : "/gr/history",
      },
      // Super Admin monitors live /cashier/remarks directly — zero notification spam
    ]);

    this.realtime.publish("chip-requests.updated");
    this.realtime.publish("cashier.updated");
    this.realtime.publish("tokens.updated");

    return {
      success: true,
      id: updated.saved.id,
      requestCode: updated.saved.requestCode,
      status: updated.saved.status,
      isWithdrawal: updated.isWithdrawal,
      withdrawalRemark: reason,
      cancelledAt: now.toISOString(),
    };
  }

  /** Upload UPI payment proof photo directly into PostgreSQL bytea binary column. */
  @Post(":id/payment-proof")
  @Roles("GAME_RUNNER", "SUPER_ADMIN")
  @UseInterceptors(
    FileInterceptor("photo", {
      storage: memoryStorage(),
      limits: { files: 1, fileSize: MAX_PAYMENT_PROOF_BYTES },
      fileFilter: (_req, file, callback) => {
        const ok = ALLOWED_PROOF_MIME_TYPES.includes(file.mimetype);
        callback(
          ok
            ? null
            : new BadRequestException("Upload a JPG, PNG, or WEBP UPI proof photo (max 5 MB)."),
          ok
        );
      },
    })
  )
  async uploadPaymentProof(
    @Param("id") id: string,
    @Req() request: AuthRequest,
    @UploadedFile() file?: UploadedProofFile
  ) {
    assertUuid(id, "chip request ID");
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException("Select a UPI payment proof image to upload.");
    }
    if (file.size > MAX_PAYMENT_PROOF_BYTES || file.buffer.length > MAX_PAYMENT_PROOF_BYTES) {
      throw new BadRequestException("UPI proof photo must be 5 MB or smaller.");
    }
    const detectedMime = detectImageMime(file.buffer);
    if (!detectedMime) {
      throw new BadRequestException("Invalid image file. Upload a genuine JPG, PNG, or WEBP photo.");
    }

    const existing = await this.prisma.chipRequest.findUnique({
      where: { id },
      select: { id: true, requestCode: true, paymentMethod: true, status: true },
    });
    if (!existing) {
      throw new NotFoundException("Chip request not found.");
    }
    if (existing.paymentMethod !== "UPI") {
      throw new BadRequestException("Payment proof photos can only be attached to UPI requests.");
    }

    const fileName = safeProofFileName(file.originalname || "upi-proof", detectedMime);
    const bytes = new Uint8Array(file.buffer);
    await this.prisma.chipRequest.update({
      where: { id: existing.id },
      data: {
        paymentProofData: bytes,
        paymentProofMimeType: detectedMime,
        paymentProofFileName: fileName,
        paymentProofSize: file.buffer.length,
      },
    });

    this.realtime.publish("chip-requests.updated");
    this.realtime.publish("cashier.updated");
    return {
      success: true,
      id: existing.id,
      requestCode: existing.requestCode,
      hasPaymentProof: true,
      paymentProofUrl: `/api/chip-requests/${existing.id}/payment-proof`,
      paymentProofFileName: fileName,
      paymentProofSize: file.buffer.length,
    };
  }

  /** Stream binary UPI payment proof image from PostgreSQL bytea. */
  @Get(":id/payment-proof")
  @Roles("GAME_RUNNER", "CASHIER", "SUPER_ADMIN", "MANAGER", "ADMIN")
  async getPaymentProof(
    @Param("id") id: string,
    @Res({ passthrough: true }) response: Response
  ) {
    assertUuid(id, "chip request ID");
    const row = await this.prisma.chipRequest.findUnique({
      where: { id },
      select: {
        paymentProofData: true,
        paymentProofMimeType: true,
        paymentProofFileName: true,
      },
    });
    if (!row || !row.paymentProofData || !row.paymentProofMimeType) {
      throw new NotFoundException("No UPI payment proof uploaded for this request.");
    }
    const safeName = (row.paymentProofFileName || "upi-proof.jpg").replace(/[^a-zA-Z0-9._-]/g, "_");
    response.setHeader("Content-Type", row.paymentProofMimeType);
    response.setHeader("Content-Disposition", `inline; filename="${safeName}"`);
    response.setHeader("Cache-Control", "private, max-age=300");
    response.setHeader("X-Content-Type-Options", "nosniff");
    return new StreamableFile(Buffer.from(row.paymentProofData));
  }
}

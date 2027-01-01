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
import { ChipPaymentMethod, ChipRequestStatus, Prisma } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { OFFICIAL_CHIP_DENOMINATIONS } from "./chip-vault.controller";
import { NotificationsService } from "./notifications.service";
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
    private readonly notifications: NotificationsService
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
        _sum: { totalChipValueInr: true },
      }),
      this.prisma.chipRequest.count({
        where: { isExtraRequest: true },
      }),
      this.prisma.chipRequest.findMany({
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
    const activeBookingStats =
      activeBookingIds.length > 0
        ? await this.prisma.chipRequest.groupBy({
            by: ["seatBookingId", "status"],
            where: {
              seatBookingId: { in: activeBookingIds },
              status: { not: "CANCELLED" },
            },
            _count: { _all: true },
            _sum: { totalChipValueInr: true },
          })
        : [];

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

    for (const g of statusGroups) {
      const cnt = g._count._all;
      const sum = g._sum.totalChipValueInr ?? 0;
      totalRequests += cnt;
      if (g.status === "PENDING") {
        pending = cnt;
        pendingValueInr = sum;
      } else if (g.status === "PAYMENT_VERIFIED") {
        verified = cnt;
        verifiedValueInr = sum;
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
        cur.verifiedInr += row._sum.totalChipValueInr ?? 0;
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
          playerBalanceInr: r.user.balanceAccount?.balanceInr ?? 0,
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
          items,
          compactBreakdown: compactItems(items),
          totalChipValueInr: r.totalChipValueInr,
          totalChipCount: r.totalChipCount,
          paymentMethod: r.paymentMethod,
          paymentReference: r.paymentReference,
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
          balanceInr: b.user.balanceAccount?.balanceInr ?? 0,
          profilePhotoUrl: b.user.profilePhotoUrl,
          tableId: b.table.id,
          tableNumber: b.table.number,
          tableName: b.table.name,
          zone: b.table.zone,
          chairs: b.chairs.map((c) => c.chairLabel),
          checkedInAt: b.checkedInAt?.toISOString() ?? null,
          seatInAt: b.seatInAt?.toISOString() ?? null,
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
    }
  ) {
    const seatBookingId = (body.seatBookingId ?? "").trim();
    if (!seatBookingId) {
      throw new BadRequestException("Select a checked-in player first.");
    }
    assertUuid(seatBookingId, "booking ID");

    const requestedAmountInr =
      typeof body.requestedAmountInr === "number"
        ? body.requestedAmountInr
        : typeof body.requestedAmountInr === "string"
          ? Number(body.requestedAmountInr.trim())
          : NaN;
    if (
      !Number.isInteger(requestedAmountInr) ||
      requestedAmountInr < 50 ||
      requestedAmountInr > MAX_AMOUNT_INR ||
      requestedAmountInr % 50 !== 0
    ) {
      throw new BadRequestException(
        "Enter a valid requested amount (whole multiple of 50, between 50 and 1,00,00,000)."
      );
    }

    if (!Array.isArray(body.items) || body.items.length === 0) {
      throw new BadRequestException(
        "Select at least one chip denomination and quantity."
      );
    }

    const seenDenoms = new Set<number>();
    const normalizedItems: ChipRequestItemPayload[] = [];
    let totalChipValueInr = 0;
    let totalChipCount = 0;

    for (const rawItem of body.items) {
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

    if (totalChipValueInr !== requestedAmountInr) {
      throw new BadRequestException(
        `Selected chip total (${totalChipValueInr.toLocaleString("en-IN")}) must match the requested amount (${requestedAmountInr.toLocaleString("en-IN")}).`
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
      const requestCode = generateRequestCode();
      try {
        created = await this.prisma.$transaction(async (tx) => {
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
            const balRows = await tx.$queryRaw<Array<{ balanceInr: number }>>`
              SELECT "balanceInr" FROM "PlayerBalanceAccount"
              WHERE "userId" = ${booking.userId}::uuid
              FOR UPDATE
            `;
            const currentBalance = balRows[0]?.balanceInr ?? 0;
            const openReserved = await tx.chipRequest.aggregate({
              where: {
                userId: booking.userId,
                paymentMethod: "BALANCE",
                status: "PENDING",
              },
              _sum: { totalChipValueInr: true },
            });
            const reservedInr = openReserved._sum.totalChipValueInr ?? 0;
            const availableBalance = Math.max(0, currentBalance - reservedInr);
            if (availableBalance < requestedAmountInr) {
              throw new ConflictException(
                `Insufficient Club Balance. Available: ${availableBalance.toLocaleString("en-IN")}` +
                  (reservedInr > 0
                    ? ` (Balance: ${currentBalance.toLocaleString("en-IN")}, ${reservedInr.toLocaleString("en-IN")} pending in another request).`
                    : `. Requested: ${requestedAmountInr.toLocaleString("en-IN")}.`)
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
              details: `${requestCode}${isExtraRequest ? " [EXTRA]" : ""} · ${playerName} (${playerCode}) · ${totalChipValueInr.toLocaleString("en-IN")} (${breakdown}) · ${paymentMethod}${paymentReference ? ` Ref: ${paymentReference}` : ""} · Time: ${givenAtLabel} · Forwarded to Cashier (Pending)`,
            },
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
        title: `${extraPrefix}Chip Request ${created.requestCode} · ${created.totalChipValueInr.toLocaleString("en-IN")}`,
        message: `${created.playerName} (${created.playerCode}) at ${created.tableLabel}${created.seatLabels.length ? ` (${created.seatLabels.join(", ")})` : ""} · ${compactItems(normalizedItems)} · ${paymentMethod}${paymentReference ? ` (${paymentReference})` : ""} · Submitted by ${grName} at ${givenAtLabel}.`,
        href: "/cashier/requests",
      },
      {
        recipientRole: "GAME_RUNNER",
        category: "TOKENS",
        type: "CHIP_REQUEST_SENT",
        title: `Sent to Cashier · ${created.requestCode}`,
        message: `${extraPrefix}${created.totalChipValueInr.toLocaleString("en-IN")} (${compactItems(normalizedItems)}) for ${created.playerName} forwarded to Cashier.`,
        href: "/gr/history",
      },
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
          totalChipValueInr: number;
          paymentMethod: ChipPaymentMethod;
          paymentReference: string | null;
        }>
      >`SELECT "id", "requestCode", "seatBookingId", "userId", "tableLabel", "status", "totalChipValueInr", "paymentMethod", "paymentReference" FROM "ChipRequest" WHERE "id" = ${id}::uuid FOR UPDATE`;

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

      // Atomically debit PlayerBalanceAccount when Cashier verifies a BALANCE buy-in
      if (decision === "PAYMENT_VERIFIED" && row.paymentMethod === "BALANCE") {
        const balRows = await tx.$queryRaw<
          Array<{ balanceInr: number; totalDebitedInr: number }>
        >`
          SELECT "balanceInr", "totalDebitedInr"
          FROM "PlayerBalanceAccount"
          WHERE "userId" = ${row.userId}::uuid
          FOR UPDATE
        `;
        const acct = balRows[0];
        if (!acct || acct.balanceInr < row.totalChipValueInr) {
          throw new ConflictException(
            `Insufficient Club Balance to verify ${row.requestCode}. Available: ${(acct?.balanceInr ?? 0).toLocaleString("en-IN")}, Needed: ${row.totalChipValueInr.toLocaleString("en-IN")}.`
          );
        }
        const updatedAcct = await tx.playerBalanceAccount.update({
          where: { userId: row.userId },
          data: {
            balanceInr: { decrement: row.totalChipValueInr },
            totalDebitedInr: { increment: row.totalChipValueInr },
          },
        });
        debitedBalanceAfter = updatedAcct.balanceInr;
        await tx.playerBalanceTransaction.create({
          data: {
            userId: row.userId,
            type: "BUYIN_DEBIT",
            amountInr: row.totalChipValueInr,
            balanceAfterInr: updatedAcct.balanceInr,
            seatBookingId: row.seatBookingId,
            note: `Used Club Balance for ${row.requestCode} buy-in`,
            actorId: request.user.id,
            actorName: cashierName,
            actorRole: request.user.role,
          },
        });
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
          details: `${row.requestCode} · ${player?.fullName ?? "Guest"} · ${row.totalChipValueInr.toLocaleString("en-IN")} (${row.paymentMethod}${finalRef ? ` Ref: ${finalRef}` : ""}) marked ${decision === "PAYMENT_VERIFIED" ? "Payment Verified" : "Payment Rejected"}${debitedBalanceAfter !== null ? ` · Balance after: ${debitedBalanceAfter.toLocaleString("en-IN")}` : ""}${note ? ` · ${note}` : ""}`,
        },
      });

      return {
        id: saved.id,
        requestCode: saved.requestCode,
        userId: saved.userId,
        playerName: player?.fullName ?? "Guest",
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
        message: `Cashier (${cashierName}) marked ${updated.totalChipValueInr.toLocaleString("en-IN")} for ${updated.playerName} as ${isVerified ? "Payment Verified — Cashier will issue coins to you" : "Payment Rejected"}${note ? ` — ${note}` : ""}.`,
        href: "/gr/history",
      },
      // Dealer paused & Super Admin monitors live dashboards without notifications
      {
        recipientUserId: updated.userId,
        category: "TOKENS",
        type: updated.status,
        title: isVerified ? "Chip Payment Verified" : "Chip Payment Rejected",
        message: `Request ${updated.requestCode} (${updated.totalChipValueInr.toLocaleString("en-IN")}) was ${isVerified ? "verified by Cashier" : `rejected by Cashier${note ? `: ${note}` : ""}`}.`,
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
          totalChipValueInr: number;
          paymentMethod: ChipPaymentMethod;
        }>
      >`SELECT "id", "requestCode", "seatBookingId", "userId", "status", "totalChipValueInr", "paymentMethod" FROM "ChipRequest" WHERE "id" = ${id}::uuid FOR UPDATE`;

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
          `Physical coins were already issued (${existingIssue.issueCode}). Submit a Leftover Return instead so Vault stock balances.`
        );
      }

      const isWithdrawal =
        Boolean(body.isWithdrawal) || row.status === "PAYMENT_VERIFIED";

      // Refund saved Club Balance automatically if a verified-but-unissued BALANCE buy-in is cancelled
      if (row.status === "PAYMENT_VERIFIED" && row.paymentMethod === "BALANCE") {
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
          const refundDebitReduction = Math.min(
            acct.totalDebitedInr,
            row.totalChipValueInr
          );
          const refundedAcct = await tx.playerBalanceAccount.update({
            where: { userId: row.userId },
            data: {
              balanceInr: { increment: row.totalChipValueInr },
              totalDebitedInr: { decrement: refundDebitReduction },
            },
          });
          await tx.playerBalanceTransaction.create({
            data: {
              userId: row.userId,
              type: "REVERSAL",
              amountInr: row.totalChipValueInr,
              balanceAfterInr: refundedAcct.balanceInr,
              seatBookingId: row.seatBookingId,
              note: `Refunded Club Balance for cancelled ${row.requestCode}: ${reason}`,
              actorId: request.user.id,
              actorName,
              actorRole: request.user.role,
            },
          });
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
}

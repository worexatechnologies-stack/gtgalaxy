import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  OnModuleInit,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ChipVaultTxType, Prisma } from "@prisma/client";
import { resolveActiveDealersMap, todayIstDateKey } from "./active-dealer";
import { chipsToCash } from "./chip-ratio";
import { NotificationsService } from "./notifications.service";
import { PrismaService } from "./prisma.service";
import { RealtimeService } from "./realtime.service";
import { AuthRequest, Roles, RolesGuard, SessionGuard } from "./security";

export const OFFICIAL_CHIP_DENOMINATIONS = [
  { denomination: 50, colorName: "Black", label: "50 Chip", isBigCoin: false },
  { denomination: 100, colorName: "White", label: "100 Chip", isBigCoin: false },
  { denomination: 500, colorName: "Blue", label: "500 Chip", isBigCoin: false },
  { denomination: 1000, colorName: "Green", label: "1,000 Chip", isBigCoin: false },
  { denomination: 5000, colorName: "Pink", label: "5,000 Chip", isBigCoin: false },
  {
    denomination: 25000,
    colorName: "Purple",
    label: "25,000 Big Coin",
    isBigCoin: true,
  },
] as const;

const VALID_DENOMS = new Set<number>(
  OFFICIAL_CHIP_DENOMINATIONS.map((c) => c.denomination)
);
const MAX_VAULT_QTY = 1_000_000;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseDenomination(raw: unknown): number {
  const num =
    typeof raw === "number"
      ? raw
      : typeof raw === "string"
        ? Number(raw.trim())
        : NaN;
  if (!Number.isInteger(num) || !VALID_DENOMS.has(num)) {
    throw new BadRequestException(
      "Choose a valid chip denomination: 50, 100, 500, 1,000, 5,000, or 25,000."
    );
  }
  return num;
}

function parseQuantity(raw: unknown): number {
  const num =
    typeof raw === "number"
      ? raw
      : typeof raw === "string"
        ? Number(raw.trim())
        : NaN;
  if (!Number.isInteger(num) || num < 1 || num > MAX_VAULT_QTY) {
    throw new BadRequestException(
      `Enter a whole chip quantity between 1 and ${MAX_VAULT_QTY.toLocaleString("en-IN")}.`
    );
  }
  return num;
}

@Controller("api/chip-vault")
@UseGuards(SessionGuard, RolesGuard)
export class ChipVaultController implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService
  ) {}

  async onModuleInit() {
    await this.ensureSeeded();
  }

  private async ensureSeeded() {
    try {
      for (const spec of OFFICIAL_CHIP_DENOMINATIONS) {
        await this.prisma.chipInventory.upsert({
          where: { denomination: spec.denomination },
          create: {
            denomination: spec.denomination,
            colorName: spec.colorName,
            label: spec.label,
            isBigCoin: spec.isBigCoin,
          },
          update: {
            colorName: spec.colorName,
            label: spec.label,
            isBigCoin: spec.isBigCoin,
          },
        });
      }
      await this.prisma.chipVaultCompliance.upsert({
        where: { id: "default" },
        create: {
          id: "default",
          cashRedemptionEnabled: false,
          refundsEnabled: false,
        },
        update: {},
      });
    } catch (error) {
      console.error("Failed to seed chip vault denominations.", error);
    }
  }

  @Get()
  @Roles("SUPER_ADMIN", "MANAGER", "ADMIN", "CASHIER", "DEALER", "GAME_RUNNER", "RECEPTIONIST")
  async getVault(
    @Query("denomination") denomQuery?: string,
    @Query("type") typeQuery?: string,
    @Query("page") pageQuery?: string,
    @Query("limit") limitQuery?: string
  ) {
    const where: Prisma.ChipVaultTransactionWhereInput = {};
    if (denomQuery && denomQuery !== "ALL") {
      const parsed = Number(denomQuery);
      if (VALID_DENOMS.has(parsed)) {
        where.denomination = parsed;
      }
    }
    if (typeQuery && typeQuery !== "ALL") {
      const validTypes = Object.values(ChipVaultTxType) as string[];
      if (validTypes.includes(typeQuery)) {
        where.type = typeQuery as ChipVaultTxType;
      }
    }

    const page = Math.max(1, Number.parseInt(pageQuery ?? "1", 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(limitQuery ?? "25", 10) || 25)
    );
    const skip = (page - 1) * limit;

    const [inventory, compliance, totalTransactions, transactions, dealers, players, tables] =
      await Promise.all([
        this.prisma.chipInventory.findMany({
          orderBy: { denomination: "asc" },
        }),
        this.prisma.chipVaultCompliance.findUnique({ where: { id: "default" } }),
        this.prisma.chipVaultTransaction.count({ where }),
        this.prisma.chipVaultTransaction.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        this.prisma.user.findMany({
          where: { role: { in: ["DEALER", "GAME_RUNNER"] } },
          select: { id: true, fullName: true, role: true, employeeId: true },
          orderBy: { fullName: "asc" },
        }),
        this.prisma.user.findMany({
          where: { role: "PLAYER" },
          select: { id: true, fullName: true, phone: true },
          orderBy: { fullName: "asc" },
          take: 200,
        }),
        this.prisma.clubTable.findMany({
          where: { active: true },
          select: { id: true, number: true, name: true, zone: true },
          orderBy: [{ zone: "asc" }, { number: "asc" }],
        }),
      ]);

    const summary = inventory.reduce(
      (acc, row) => {
        acc.availableQty += row.availableQty;
        acc.availableValueInr += row.availableQty * row.denomination;
        acc.issuedToPlayersQty += row.issuedToPlayersQty;
        acc.issuedToPlayersValueInr += row.issuedToPlayersQty * row.denomination;
        acc.allocatedToDealersQty += row.allocatedToDealersQty;
        acc.allocatedToDealersValueInr +=
          row.allocatedToDealersQty * row.denomination;
        acc.returnedQty += row.returnedQty;
        acc.returnedValueInr += row.returnedQty * row.denomination;
        acc.damagedQty += row.damagedQty;
        acc.damagedValueInr += row.damagedQty * row.denomination;
        acc.missingQty += row.missingQty;
        acc.missingValueInr += row.missingQty * row.denomination;
        return acc;
      },
      {
        availableQty: 0,
        availableValueInr: 0,
        issuedToPlayersQty: 0,
        issuedToPlayersValueInr: 0,
        allocatedToDealersQty: 0,
        allocatedToDealersValueInr: 0,
        returnedQty: 0,
        returnedValueInr: 0,
        damagedQty: 0,
        damagedValueInr: 0,
        missingQty: 0,
        missingValueInr: 0,
      }
    );

    return {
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
        updatedByName: row.updatedByName,
        updatedAt: row.updatedAt.toISOString(),
      })),
      summary,
      compliance: {
        cashRedemptionEnabled: compliance?.cashRedemptionEnabled ?? false,
        refundsEnabled: compliance?.refundsEnabled ?? false,
        legalApprovalNote: compliance?.legalApprovalNote ?? null,
        approvedAt: compliance?.approvedAt?.toISOString() ?? null,
        updatedByName: compliance?.updatedByName ?? null,
      },
      transactions: transactions.map((tx) => ({
        id: tx.id,
        denomination: tx.denomination,
        type: tx.type,
        quantity: tx.quantity,
        source: tx.source,
        totalValueInr: tx.totalValueInr,
        paymentStatus: tx.paymentStatus,
        actorName: tx.actorName,
        actorRole: tx.actorRole,
        playerName: tx.playerName,
        dealerName: tx.dealerName,
        tableLabel: tx.tableLabel,
        note: tx.note,
        createdAt: tx.createdAt.toISOString(),
      })),
      pagination: {
        page,
        limit,
        total: totalTransactions,
        totalPages: Math.max(1, Math.ceil(totalTransactions / limit)),
      },
      options: { dealers, players, tables },
    };
  }

  /** Complete per-day chip usage & return report with Player, Dealer at table, GR handover, and Cashier names. */
  @Get("daily-report")
  @Roles("SUPER_ADMIN", "MANAGER", "ADMIN", "CASHIER", "GAME_RUNNER")
  async getDailyReport(@Query("date") dateParam?: string) {
    const raw = (dateParam ?? "").trim() || todayIstDateKey();
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (!m) {
      throw new BadRequestException("Date must be formatted as YYYY-MM-DD.");
    }
    const startMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - 330 * 60 * 1000;
    const start = new Date(startMs);
    const end = new Date(startMs + 24 * 60 * 60 * 1000);

    const [inventory, dayVaultTxs, dayIssues, dayWithdrawals, dayLegacyReturns, dealersMap] =
      await Promise.all([
        this.prisma.chipInventory.findMany({ orderBy: { denomination: "asc" } }),
        this.prisma.chipVaultTransaction.findMany({
          where: { createdAt: { gte: start, lt: end } },
          orderBy: { createdAt: "desc" },
        }),
        this.prisma.chipIssue.findMany({
          where: { createdAt: { gte: start, lt: end } },
          include: {
            user: { select: { id: true, fullName: true, employeeId: true } },
            chipRequest: {
              select: {
                requestCode: true,
                requestedAmountInr: true,
                paymentMethod: true,
                requestedByName: true,
                verifiedByName: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
        }),
        this.prisma.withdrawalSettlement.findMany({
          where: {
            status: { in: ["PAID_CASH", "WALLET_CREDITED", "PAID"] },
            OR: [
              { paidAt: { gte: start, lt: end } },
              { paidAt: null, updatedAt: { gte: start, lt: end } },
            ],
          },
          include: {
            user: { select: { id: true, fullName: true, employeeId: true } },
            seatBooking: { select: { tableId: true, tableLabel: true } },
          },
          orderBy: { updatedAt: "desc" },
        }),
        this.prisma.chipReturnRequest.findMany({
          where: { status: "CLOSED", reconciledAt: { gte: start, lt: end } },
          include: {
            user: { select: { id: true, fullName: true, employeeId: true } },
          },
          orderBy: { reconciledAt: "desc" },
        }),
        resolveActiveDealersMap(this.prisma, raw),
      ]);

    const perCoinMap = new Map<
      number,
      {
        denomination: number;
        colorName: string;
        label: string;
        isBigCoin: boolean;
        currentAvailableQty: number;
        restockedQty: number;
        issuedQty: number;
        returnedQty: number;
        damagedQty: number;
        missingQty: number;
        recoveredQty: number;
      }
    >();
    for (const inv of inventory) {
      perCoinMap.set(inv.denomination, {
        denomination: inv.denomination,
        colorName: inv.colorName,
        label: inv.label,
        isBigCoin: inv.isBigCoin,
        currentAvailableQty: inv.availableQty,
        restockedQty: 0,
        issuedQty: 0,
        returnedQty: 0,
        damagedQty: 0,
        missingQty: 0,
        recoveredQty: 0,
      });
    }

    for (const tx of dayVaultTxs) {
      const bucket = perCoinMap.get(tx.denomination);
      if (!bucket) continue;
      if (tx.type === "RESTOCK") bucket.restockedQty += tx.quantity;
      else if (tx.type === "ISSUE_TO_PLAYER" || tx.type === "ALLOCATE_TO_DEALER") bucket.issuedQty += tx.quantity;
      else if (tx.type === "RETURN_FROM_PLAYER" || tx.type === "RETURN_FROM_DEALER") bucket.returnedQty += tx.quantity;
      else if (tx.type === "MARK_DAMAGED") bucket.damagedQty += tx.quantity;
      else if (tx.type === "MARK_MISSING") bucket.missingQty += tx.quantity;
      else if (tx.type === "RECOVER_MISSING") bucket.recoveredQty += tx.quantity;
    }

    const perCoin = Array.from(perCoinMap.values()).sort((a, b) => a.denomination - b.denomination);
    const totals = perCoin.reduce(
      (acc, c) => {
        acc.currentVaultQty += c.currentAvailableQty;
        acc.currentVaultChips += c.currentAvailableQty * c.denomination;
        acc.restockedQty += c.restockedQty;
        acc.restockedChips += c.restockedQty * c.denomination;
        acc.issuedQty += c.issuedQty;
        acc.issuedChips += c.issuedQty * c.denomination;
        acc.returnedQty += c.returnedQty;
        acc.returnedChips += c.returnedQty * c.denomination;
        acc.damagedQty += c.damagedQty;
        acc.missingQty += c.missingQty;
        return acc;
      },
      {
        currentVaultQty: 0,
        currentVaultChips: 0,
        restockedQty: 0,
        restockedChips: 0,
        issuedQty: 0,
        issuedChips: 0,
        returnedQty: 0,
        returnedChips: 0,
        damagedQty: 0,
        missingQty: 0,
      }
    );

    const parseBreakdown = (rawJson: Prisma.JsonValue | null | undefined) => {
      if (!Array.isArray(rawJson)) return [] as Array<{ denomination: number; quantity: number }>;
      return rawJson
        .map((e) => {
          const obj = e as { denomination?: unknown; quantity?: unknown };
          return { denomination: Number(obj.denomination), quantity: Math.floor(Number(obj.quantity)) };
        })
        .filter((i) => Number.isFinite(i.denomination) && Number.isFinite(i.quantity) && i.quantity > 0);
    };

    const formatMix = (items: Array<{ denomination: number; quantity: number }>) =>
      items.map((i) => `${i.denomination}×${i.quantity}`).join(" · ");

    const movements: Array<{
      id: string;
      code: string;
      direction: "ISSUED" | "RETURNED" | "VAULT";
      actionLabel: string;
      timestamp: string;
      tableLabel: string | null;
      seatLabels: string[];
      playerId: string | null;
      playerCode: string | null;
      playerName: string | null;
      dealerName: string | null;
      grName: string | null;
      cashierName: string | null;
      chips: number;
      cashInr: number;
      coinCount: number;
      breakdown: string;
      paymentMethod: string | null;
      note: string | null;
    }> = [];

    for (const iss of dayIssues) {
      const items = parseBreakdown(iss.items);
      const tableDealer = dealersMap.get(iss.tableId);
      movements.push({
        id: `iss-${iss.id}`,
        code: iss.issueCode,
        direction: "ISSUED",
        actionLabel: iss.grHandedAt ? "Issued & Handed" : "Issued to GR",
        timestamp: iss.createdAt.toISOString(),
        tableLabel: iss.tableLabel,
        seatLabels: iss.seatLabels,
        playerId: iss.user.id,
        playerCode: iss.user.employeeId || `GT-${iss.user.id.slice(0, 4).toUpperCase()}`,
        playerName: iss.user.fullName,
        dealerName: iss.dealerConfirmedByName || tableDealer?.dealerName || null,
        grName: iss.grCollectedByName || iss.chipRequest.requestedByName || null,
        cashierName: iss.issuedByName,
        chips: iss.totalChipValueInr,
        cashInr: iss.chipRequest.requestedAmountInr,
        coinCount: iss.totalChipCount,
        breakdown: formatMix(items),
        paymentMethod: iss.chipRequest.paymentMethod,
        note: iss.note,
      });
    }

    for (const wd of dayWithdrawals) {
      const items = parseBreakdown(wd.returnedChipBreakdown);
      const tableDealer = wd.seatBooking?.tableId ? dealersMap.get(wd.seatBooking.tableId) : null;
      movements.push({
        id: `wd-${wd.id}`,
        code: wd.settlementCode,
        direction: "RETURNED",
        actionLabel:
          wd.status === "WALLET_CREDITED" ? "Off Loaded (Wallet)" : "Off Loaded (Cash)",
        timestamp: (wd.paidAt ?? wd.updatedAt).toISOString(),
        tableLabel: wd.seatBooking?.tableLabel ?? null,
        seatLabels: [],
        playerId: wd.user.id,
        playerCode: wd.user.employeeId || `GT-${wd.user.id.slice(0, 4).toUpperCase()}`,
        playerName: wd.user.fullName,
        dealerName: tableDealer?.dealerName || null,
        grName: wd.grName,
        cashierName: wd.cashierName,
        chips: wd.tokenQty,
        cashInr: wd.amountInr,
        coinCount: items.reduce((s, i) => s + i.quantity, 0),
        breakdown: formatMix(items),
        paymentMethod: wd.paymentMethod,
        note: wd.note,
      });
    }

    for (const ret of dayLegacyReturns) {
      const items = parseBreakdown(ret.countedItems ?? ret.dealerItems);
      const tableDealer = dealersMap.get(ret.tableId);
      const chips = ret.countedTotalInr ?? ret.dealerTotalInr;
      movements.push({
        id: `ret-${ret.id}`,
        code: ret.returnCode,
        direction: "RETURNED",
        actionLabel: "Legacy Return Closed",
        timestamp: (ret.reconciledAt ?? ret.createdAt).toISOString(),
        tableLabel: ret.tableLabel,
        seatLabels: ret.seatLabels,
        playerId: ret.user.id,
        playerCode: ret.user.employeeId || `GT-${ret.user.id.slice(0, 4).toUpperCase()}`,
        playerName: ret.user.fullName,
        dealerName: tableDealer?.dealerName || null,
        grName: ret.dealerName,
        cashierName: ret.reconciledByName,
        chips,
        cashInr: chipsToCash(chips),
        coinCount: ret.countedTotalCount ?? ret.dealerTotalCount,
        breakdown: formatMix(items),
        paymentMethod: ret.settlementChoice ?? null,
        note: ret.dealerNote,
      });
    }

    // Add manual Vault Restock / Damaged / Missing entries for that day
    for (const tx of dayVaultTxs) {
      if (
        tx.type !== "RESTOCK" &&
        tx.type !== "MARK_DAMAGED" &&
        tx.type !== "MARK_MISSING" &&
        tx.type !== "RECOVER_MISSING"
      ) {
        continue;
      }
      movements.push({
        id: `vtx-${tx.id}`,
        code: tx.type,
        direction: "VAULT",
        actionLabel: tx.type.replaceAll("_", " "),
        timestamp: tx.createdAt.toISOString(),
        tableLabel: tx.tableLabel,
        seatLabels: [],
        playerId: tx.playerUserId,
        playerCode: null,
        playerName: tx.playerName,
        dealerName: tx.dealerName,
        grName: null,
        cashierName: tx.actorName,
        chips: tx.totalValueInr,
        cashInr: chipsToCash(tx.totalValueInr),
        coinCount: tx.quantity,
        breakdown: `${tx.denomination}×${tx.quantity}`,
        paymentMethod: null,
        note: tx.note,
      });
    }

    movements.sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));

    return {
      date: raw,
      totals: {
        ...totals,
        currentVaultCashInr: chipsToCash(totals.currentVaultChips),
        issuedCashInr: chipsToCash(totals.issuedChips),
        returnedCashInr: chipsToCash(totals.returnedChips),
        restockedCashInr: chipsToCash(totals.restockedChips),
        netOutChips: totals.issuedChips - totals.returnedChips,
      },
      activeDealers: Array.from(dealersMap.entries()).map(([tableId, d]) => ({
        tableId,
        dealerId: d.dealerId,
        dealerName: d.dealerName,
        dealerCode: d.dealerCode,
        lastRoundAt: d.lastRoundAt.toISOString(),
      })),
      perCoin,
      movements,
    };
  }

  @Post("requests")
  @Roles("CASHIER", "DEALER", "GAME_RUNNER", "RECEPTIONIST", "SUPER_ADMIN")
  async logChipRequest(
    @Req() request: AuthRequest,
    @Body()
    body: {
      denomination?: number | string;
      quantity?: number | string;
      playerUserId?: string;
      dealerUserId?: string;
      tableId?: string;
      note?: string;
    }
  ) {
    const denomination = parseDenomination(body.denomination);
    const quantity = parseQuantity(body.quantity);
    const note =
      typeof body.note === "string" ? body.note.trim().slice(0, 300) || null : null;
    const ref = await this.resolveReferences(body);

    const created = await this.prisma.chipVaultTransaction.create({
      data: {
        denomination,
        type: "REQUEST_LOG",
        quantity,
        source: "REQUEST",
        totalValueInr: denomination * quantity,
        paymentStatus: "REQUEST_NOT_PAYMENT",
        actorId: request.user.id,
        actorName: request.user.fullName || request.user.role,
        actorRole: request.user.role,
        ...ref,
        note: note ?? "Chip request logged (does NOT represent a completed payment).",
      },
    });

    this.realtime.publish("chip-vault.updated");
    await this.notifications.notifyRole("CASHIER", {
      category: "TOKENS",
      type: "CHIP_REQUEST_LOGGED",
      title: `Chip Request · ${quantity} × ${denomination.toLocaleString("en-IN")}`,
      message: `${request.user.fullName || request.user.role} logged a chip request${ref.tableLabel ? ` for ${ref.tableLabel}` : ""}. Not a completed payment.`,
      href: "/chips",
    });

    return {
      success: true,
      transactionId: created.id,
      paymentStatus: "REQUEST_NOT_PAYMENT",
    };
  }

  @Post("transactions")
  @Roles("CASHIER", "SUPER_ADMIN")
  async recordVaultMovement(
    @Req() request: AuthRequest,
    @Body()
    body: {
      type?: string;
      denomination?: number | string;
      quantity?: number | string;
      source?: "VAULT" | "PLAYER" | "DEALER";
      playerUserId?: string;
      dealerUserId?: string;
      tableId?: string;
      note?: string;
    }
  ) {
    const type = (body.type ?? "").trim().toUpperCase() as ChipVaultTxType;
    const allowed: ChipVaultTxType[] = [
      "RESTOCK",
      "ISSUE_TO_PLAYER",
      "ALLOCATE_TO_DEALER",
      "RETURN_FROM_PLAYER",
      "RETURN_FROM_DEALER",
      "MARK_DAMAGED",
      "MARK_MISSING",
      "RECOVER_MISSING",
    ];
    if (!allowed.includes(type)) {
      throw new BadRequestException("Unsupported chip vault transaction type.");
    }

    const denomination = parseDenomination(body.denomination);
    const quantity = parseQuantity(body.quantity);
    const source =
      body.source === "PLAYER" || body.source === "DEALER"
        ? body.source
        : "VAULT";
    const note =
      typeof body.note === "string" ? body.note.trim().slice(0, 300) || null : null;
    const ref = await this.resolveReferences(body);

    const result = await this.prisma.$transaction(async (tx) => {
      // Lock row atomically so inventory can never become negative under concurrency
      const rows = await tx.$queryRaw<
        Array<{
          denomination: number;
          availableQty: number;
          issuedToPlayersQty: number;
          allocatedToDealersQty: number;
          returnedQty: number;
          damagedQty: number;
          missingQty: number;
        }>
      >`SELECT "denomination", "availableQty", "issuedToPlayersQty", "allocatedToDealersQty", "returnedQty", "damagedQty", "missingQty" FROM "ChipInventory" WHERE "denomination" = ${denomination} FOR UPDATE`;
      const current = rows[0];
      if (!current) {
        throw new BadRequestException(
          `Chip denomination ${denomination.toLocaleString("en-IN")} is not initialized.`
        );
      }

      const update: Prisma.ChipInventoryUpdateInput = {
        updatedById: request.user.id,
        updatedByName: request.user.fullName || "Cashier",
      };
      let recordedSource: string | null = null;
      let paymentStatus = "NOT_APPLICABLE";

      switch (type) {
        case "RESTOCK":
          update.availableQty = current.availableQty + quantity;
          recordedSource = "VAULT";
          break;
        case "ISSUE_TO_PLAYER":
          if (current.availableQty < quantity) {
            throw new ConflictException(
              `Insufficient vault stock for ${denomination.toLocaleString("en-IN")} chips. Available: ${current.availableQty}.`
            );
          }
          update.availableQty = current.availableQty - quantity;
          update.issuedToPlayersQty = current.issuedToPlayersQty + quantity;
          recordedSource = "VAULT";
          // Chip issuance from vault is NOT automatically treated as a completed cash payment
          paymentStatus = "UNVERIFIED_PAYMENT";
          break;
        case "ALLOCATE_TO_DEALER":
          if (current.availableQty < quantity) {
            throw new ConflictException(
              `Insufficient vault stock for ${denomination.toLocaleString("en-IN")} chips. Available: ${current.availableQty}.`
            );
          }
          update.availableQty = current.availableQty - quantity;
          update.allocatedToDealersQty = current.allocatedToDealersQty + quantity;
          recordedSource = "VAULT";
          break;
        case "RETURN_FROM_PLAYER":
          if (current.issuedToPlayersQty < quantity) {
            throw new ConflictException(
              `Cannot return ${quantity} chips: only ${current.issuedToPlayersQty} ${denomination.toLocaleString("en-IN")} chips are currently issued to players.`
            );
          }
          update.issuedToPlayersQty = current.issuedToPlayersQty - quantity;
          update.availableQty = current.availableQty + quantity;
          update.returnedQty = current.returnedQty + quantity;
          recordedSource = "PLAYER";
          break;
        case "RETURN_FROM_DEALER":
          if (current.allocatedToDealersQty < quantity) {
            throw new ConflictException(
              `Cannot return ${quantity} chips: only ${current.allocatedToDealersQty} ${denomination.toLocaleString("en-IN")} chips are allocated to dealers.`
            );
          }
          update.allocatedToDealersQty = current.allocatedToDealersQty - quantity;
          update.availableQty = current.availableQty + quantity;
          update.returnedQty = current.returnedQty + quantity;
          recordedSource = "DEALER";
          break;
        case "MARK_DAMAGED":
        case "MARK_MISSING": {
          recordedSource = source;
          if (source === "VAULT") {
            if (current.availableQty < quantity) {
              throw new ConflictException(
                `Only ${current.availableQty} available ${denomination.toLocaleString("en-IN")} chips in vault.`
              );
            }
            update.availableQty = current.availableQty - quantity;
          } else if (source === "PLAYER") {
            if (current.issuedToPlayersQty < quantity) {
              throw new ConflictException(
                `Only ${current.issuedToPlayersQty} ${denomination.toLocaleString("en-IN")} chips currently issued to players.`
              );
            }
            update.issuedToPlayersQty = current.issuedToPlayersQty - quantity;
          } else {
            if (current.allocatedToDealersQty < quantity) {
              throw new ConflictException(
                `Only ${current.allocatedToDealersQty} ${denomination.toLocaleString("en-IN")} chips allocated to dealers.`
              );
            }
            update.allocatedToDealersQty = current.allocatedToDealersQty - quantity;
          }
          if (type === "MARK_DAMAGED") {
            update.damagedQty = current.damagedQty + quantity;
          } else {
            update.missingQty = current.missingQty + quantity;
          }
          break;
        }
        case "RECOVER_MISSING":
          if (current.missingQty < quantity) {
            throw new ConflictException(
              `Cannot recover ${quantity} chips: only ${current.missingQty} ${denomination.toLocaleString("en-IN")} chips are marked missing.`
            );
          }
          update.missingQty = current.missingQty - quantity;
          update.availableQty = current.availableQty + quantity;
          recordedSource = "MISSING";
          break;
      }

      const updated = await tx.chipInventory.update({
        where: { denomination },
        data: update,
      });

      const createdTx = await tx.chipVaultTransaction.create({
        data: {
          denomination,
          type,
          quantity,
          source: recordedSource,
          totalValueInr: denomination * quantity,
          paymentStatus,
          actorId: request.user.id,
          actorName: request.user.fullName || "Cashier",
          actorRole: request.user.role,
          ...ref,
          note,
        },
      });

      return { updated, transactionId: createdTx.id };
    });

    this.realtime.publish("chip-vault.updated");
    // Dealer workflow paused/commented out; Super Admin monitors live dashboards instead of notifications
    // if (type === "ALLOCATE_TO_DEALER") {
    //   await this.notifications.notifyRole("DEALER", { ... });
    // }

    return {
      success: true,
      transactionId: result.transactionId,
      inventory: result.updated,
    };
  }

  /** Super Admin compliance toggle for legally approved cash redemption & refunds. */
  @Patch("compliance")
  @Roles("SUPER_ADMIN")
  async updateCompliance(
    @Req() request: AuthRequest,
    @Body()
    body: {
      cashRedemptionEnabled?: boolean;
      refundsEnabled?: boolean;
      legalApprovalNote?: string;
    }
  ) {
    const cleanNote =
      typeof body.legalApprovalNote === "string"
        ? body.legalApprovalNote.replace(/\u20B9/g, "").trim().slice(0, 400) || null
        : undefined;
    const enablingAny =
      body.cashRedemptionEnabled === true || body.refundsEnabled === true;
    const existing = await this.prisma.chipVaultCompliance.findUnique({
      where: { id: "default" },
    });
    const nextCash =
      typeof body.cashRedemptionEnabled === "boolean"
        ? body.cashRedemptionEnabled
        : Boolean(existing?.cashRedemptionEnabled);
    const nextRefund =
      typeof body.refundsEnabled === "boolean"
        ? body.refundsEnabled
        : Boolean(existing?.refundsEnabled);
    const nextNote = cleanNote !== undefined ? cleanNote : existing?.legalApprovalNote ?? null;
    if (enablingAny && (!nextNote || nextNote.length < 5)) {
      throw new BadRequestException(
        "Enter a legal approval / authorization note (min 5 characters) before enabling cash redemption or refunds."
      );
    }
    const now = new Date();
    const updated = await this.prisma.chipVaultCompliance.upsert({
      where: { id: "default" },
      create: {
        id: "default",
        cashRedemptionEnabled: nextCash,
        refundsEnabled: nextRefund,
        legalApprovalNote: nextNote,
        approvedAt: nextCash || nextRefund ? now : null,
        updatedById: request.user.id,
        updatedByName: request.user.fullName || "Super Admin",
      },
      update: {
        cashRedemptionEnabled: nextCash,
        refundsEnabled: nextRefund,
        legalApprovalNote: nextNote,
        approvedAt: nextCash || nextRefund ? now : existing?.approvedAt ?? null,
        updatedById: request.user.id,
        updatedByName: request.user.fullName || "Super Admin",
      },
    });
    this.realtime.publish("chip-vault.updated");
    this.realtime.publish("accounting.updated");
    return { success: true, compliance: updated };
  }

  /** Cash redemption is strictly blocked unless legally approved and enabled. */
  @Post("redeem")
  @Roles("CASHIER", "SUPER_ADMIN")
  async redeemCash() {
    const compliance = await this.prisma.chipVaultCompliance.findUnique({
      where: { id: "default" },
    });
    if (!compliance?.cashRedemptionEnabled) {
      throw new ForbiddenException(
        "Cash redemption is disabled. It cannot be processed unless legally approved and explicitly enabled by an authorized administrator."
      );
    }
    throw new ForbiddenException(
      "Cash redemption workflow requires authorized settlement configuration before processing."
    );
  }

  /** Refunds are strictly blocked unless legally approved and enabled. */
  @Post("refund")
  @Roles("CASHIER", "SUPER_ADMIN")
  async issueRefund() {
    const compliance = await this.prisma.chipVaultCompliance.findUnique({
      where: { id: "default" },
    });
    if (!compliance?.refundsEnabled) {
      throw new ForbiddenException(
        "Refunds are disabled. They cannot be processed unless legally approved and explicitly enabled by an authorized administrator."
      );
    }
    throw new ForbiddenException(
      "Refund workflow requires authorized settlement configuration before processing."
    );
  }

  private async resolveReferences(body: {
    playerUserId?: string;
    dealerUserId?: string;
    tableId?: string;
  }) {
    let playerUserId: string | null = null;
    let playerName: string | null = null;
    let dealerUserId: string | null = null;
    let dealerName: string | null = null;
    let tableId: string | null = null;
    let tableLabel: string | null = null;

    if (body.playerUserId?.trim()) {
      const id = body.playerUserId.trim();
      if (!UUID_REGEX.test(id)) {
        throw new BadRequestException("Invalid player ID.");
      }
      const p = await this.prisma.user.findUnique({
        where: { id },
        select: { id: true, fullName: true },
      });
      if (!p) throw new BadRequestException("Selected player was not found.");
      playerUserId = p.id;
      playerName = p.fullName;
    }

    if (body.dealerUserId?.trim()) {
      const id = body.dealerUserId.trim();
      if (!UUID_REGEX.test(id)) {
        throw new BadRequestException("Invalid dealer ID.");
      }
      const d = await this.prisma.user.findUnique({
        where: { id },
        select: { id: true, fullName: true },
      });
      if (!d) throw new BadRequestException("Selected dealer was not found.");
      dealerUserId = d.id;
      dealerName = d.fullName;
    }

    if (body.tableId?.trim()) {
      const t = await this.prisma.clubTable.findUnique({
        where: { id: body.tableId.trim() },
        select: { id: true, number: true, name: true },
      });
      if (!t) throw new BadRequestException("Selected table was not found.");
      tableId = t.id;
      tableLabel = t.name;
    }

    return {
      playerUserId,
      playerName,
      dealerUserId,
      dealerName,
      tableId,
      tableLabel,
    };
  }
}

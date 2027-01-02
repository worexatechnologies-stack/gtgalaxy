import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { PrismaService } from "./prisma.service";
import { RealtimeService } from "./realtime.service";
import { AuthRequest, SessionGuard } from "./security";

const ALLOWED_MENU_KEYS = [
  "reception",
  "reception-activity",
  "players",
  "kyc",
  "superadmin",
  "cashier-requests",
  "cashier-issue",
  "cashier-returns",
  "cashier-statements",
  "cashier-remarks",
  "gr-handover",
  "gr-returns",
  "gr-history",
  "kitchen",
  "dealer-rounds-monitor",
  "notifications",
] as const;

type BadgeMenuKey = (typeof ALLOWED_MENU_KEYS)[number];
const ALLOWED_SET = new Set<string>(ALLOWED_MENU_KEYS);

function formatBadgeDisplay(count: number): string | null {
  if (count <= 0) return null;
  if (count >= 6) return "6+";
  return String(count);
}

interface RawBadgeResult {
  count: number;
  latestAt: Date | null;
  latestLabel: string | null;
}

@Controller("api/sidebar-badges")
@UseGuards(SessionGuard)
export class SidebarBadgesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService
  ) {}

  @Get()
  async getBadges(@Req() request: AuthRequest) {
    const user = request.user;
    if (user.role === "PLAYER") {
      return {
        badges: {},
        lastMenuKey: null,
        lastActivityAt: null,
        totalUnread: 0,
        serverNow: new Date().toISOString(),
      };
    }

    const now = new Date();
    const defaultLogFloor = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const states = await this.prisma.sidebarBadgeState.findMany({
      where: { userId: user.id },
    });
    const seenMap = new Map<string, Date>(
      states.map((s) => [s.menuKey, s.lastSeenAt])
    );

    const seenFor = (key: BadgeMenuKey, isLogStream = false): Date | null => {
      const val = seenMap.get(key);
      if (val) return val;
      return isLogStream ? defaultLogFloor : null;
    };

    const roleKeys = this.keysForRole(user.role);
    const entries = await Promise.all(
      roleKeys.map(async (key) => {
        const res = await this.computeCount(key, user, seenFor(key, this.isLogStream(key)));
        return [key, res] as const;
      })
    );

    let lastMenuKey: BadgeMenuKey | null = null;
    let lastActivityAt: Date | null = null;
    let totalUnread = 0;

    for (const [key, res] of entries) {
      if (res.count > 0) {
        totalUnread += res.count;
        if (res.latestAt && (!lastActivityAt || res.latestAt > lastActivityAt)) {
          lastActivityAt = res.latestAt;
          lastMenuKey = key;
        }
      }
    }

    const badges: Record<
      string,
      {
        count: number;
        display: string | null;
        latestAt: string | null;
        latestLabel: string | null;
        isLast: boolean;
      }
    > = {};

    for (const [key, res] of entries) {
      badges[key] = {
        count: res.count,
        display: formatBadgeDisplay(res.count),
        latestAt: res.latestAt ? res.latestAt.toISOString() : null,
        latestLabel: res.latestLabel,
        isLast: res.count > 0 && key === lastMenuKey,
      };
    }

    return {
      badges,
      lastMenuKey,
      lastActivityAt: lastActivityAt ? lastActivityAt.toISOString() : null,
      totalUnread,
      serverNow: now.toISOString(),
    };
  }

  /** Clear unread indicator for a single viewed menu item (never deletes DB records). */
  @Post("mark-viewed")
  async markViewed(
    @Req() request: AuthRequest,
    @Body() body: { menuKey?: string; viewedUpTo?: string }
  ) {
    const menuKey = (body?.menuKey ?? "").trim();
    if (!ALLOWED_SET.has(menuKey)) {
      throw new BadRequestException("Unsupported sidebar menu key.");
    }
    const now = new Date();
    let seenAt = now;
    if (body?.viewedUpTo) {
      const parsed = new Date(body.viewedUpTo);
      if (!Number.isNaN(parsed.getTime()) && parsed <= now) {
        seenAt = parsed;
      }
    }

    await this.prisma.sidebarBadgeState.upsert({
      where: {
        userId_menuKey: { userId: request.user.id, menuKey },
      },
      create: {
        userId: request.user.id,
        menuKey,
        lastSeenAt: seenAt,
      },
      update: {
        lastSeenAt: seenAt,
      },
    });

    this.realtime.publish("sidebar-badges.updated");
    return { success: true, menuKey, lastSeenAt: seenAt.toISOString() };
  }

  /** Clear sidebar badge indicators for this user (pending records stay untouched in DB). */
  @Post("clear-all")
  async clearAll(
    @Req() request: AuthRequest,
    @Body() body?: { menuKeys?: string[] }
  ) {
    const now = new Date();
    const roleKeys = this.keysForRole(request.user.role);
    const requested = Array.isArray(body?.menuKeys)
      ? body.menuKeys.filter((k) => ALLOWED_SET.has(k))
      : [];
    const targetKeys = requested.length > 0 ? requested : roleKeys;

    await this.prisma.$transaction(
      targetKeys.map((menuKey) =>
        this.prisma.sidebarBadgeState.upsert({
          where: {
            userId_menuKey: { userId: request.user.id, menuKey },
          },
          create: {
            userId: request.user.id,
            menuKey,
            lastSeenAt: now,
          },
          update: {
            lastSeenAt: now,
          },
        })
      )
    );

    // For non-Super-Admin users, mark notifications read (never deleted or dismissed)
    if (targetKeys.includes("notifications") && request.user.role !== "SUPER_ADMIN") {
      const unreadRows = await this.prisma.notification.findMany({
        where: {
          OR: [{ recipientUserId: request.user.id }, { recipientRole: request.user.role }],
          NOT: {
            reads: { some: { userId: request.user.id } },
          },
        },
        select: { id: true },
        take: 100,
      });
      if (unreadRows.length > 0) {
        await this.prisma.notificationRead.createMany({
          data: unreadRows.map((n) => ({
            notificationId: n.id,
            userId: request.user.id,
          })),
          skipDuplicates: true,
        });
      }
    }

    this.realtime.publish("sidebar-badges.updated");
    return { success: true, cleared: targetKeys.length, clearedAt: now.toISOString() };
  }

  private isLogStream(key: BadgeMenuKey): boolean {
    return (
      key === "reception-activity" ||
      key === "players" ||
      key === "gr-history" ||
      key === "dealer-rounds-monitor"
    );
  }

  private keysForRole(role: string): BadgeMenuKey[] {
    if (role === "SUPER_ADMIN" || role === "ADMIN") {
      return [...ALLOWED_MENU_KEYS];
    }
    if (role === "RECEPTIONIST") {
      return ["reception", "reception-activity", "players", "kyc"];
    }
    if (role === "CASHIER") {
      return [
        "cashier-requests",
        "cashier-issue",
        "cashier-returns",
        "cashier-statements",
        "cashier-remarks",
        "notifications",
      ];
    }
    if (role === "GAME_RUNNER") {
      return [
        "gr-handover",
        "gr-returns",
        "gr-history",
        "dealer-rounds-monitor",
        "notifications",
      ];
    }
    if (role === "MANAGER") {
      return [
        "cashier-returns",
        "cashier-remarks",
        "cashier-statements",
        "gr-history",
        "notifications",
      ];
    }
    if (role === "KITCHEN_STAFF") {
      return ["kitchen", "notifications"];
    }
    return ["notifications"];
  }

  private async computeCount(
    key: BadgeMenuKey,
    user: AuthRequest["user"],
    since: Date | null
  ): Promise<RawBadgeResult> {
    const gtSince = since ? { gt: since } : undefined;

    switch (key) {
      case "reception": {
        const where = {
          status: "APPROVED" as const,
          checkedInAt: null,
          checkedOutAt: null,
          ...(gtSince ? { createdAt: gtSince } : {}),
        };
        const [count, latest] = await Promise.all([
          this.prisma.seatBooking.count({ where }),
          this.prisma.seatBooking.findFirst({
            where,
            orderBy: { createdAt: "desc" },
            select: { createdAt: true, tableLabel: true },
          }),
        ]);
        return {
          count,
          latestAt: latest?.createdAt ?? null,
          latestLabel: latest ? `Pending check-in · ${latest.tableLabel}` : null,
        };
      }
      case "reception-activity": {
        const where = gtSince ? { createdAt: gtSince } : {};
        const [count, latest] = await Promise.all([
          this.prisma.checkInAuditLog.count({ where }),
          this.prisma.checkInAuditLog.findFirst({
            where,
            orderBy: { createdAt: "desc" },
            select: { createdAt: true, action: true },
          }),
        ]);
        return {
          count,
          latestAt: latest?.createdAt ?? null,
          latestLabel: latest ? latest.action.replaceAll("_", " ") : null,
        };
      }
      case "players": {
        const where = {
          role: "PLAYER" as const,
          ...(gtSince ? { createdAt: gtSince } : {}),
        };
        const [count, latest] = await Promise.all([
          this.prisma.user.count({ where }),
          this.prisma.user.findFirst({
            where,
            orderBy: { createdAt: "desc" },
            select: { createdAt: true, fullName: true },
          }),
        ]);
        return {
          count,
          latestAt: latest?.createdAt ?? null,
          latestLabel: latest ? `New member · ${latest.fullName}` : null,
        };
      }
      case "kyc":
      case "superadmin": {
        const where = {
          status: "PENDING_REVIEW" as const,
          ...(gtSince ? { submittedAt: gtSince } : {}),
        };
        const [count, latest] = await Promise.all([
          this.prisma.memberKycApplication.count({ where }),
          this.prisma.memberKycApplication.findFirst({
            where,
            orderBy: { submittedAt: "desc" },
            select: { submittedAt: true, fullName: true },
          }),
        ]);
        return {
          count,
          latestAt: latest?.submittedAt ?? null,
          latestLabel: latest ? `KYC pending · ${latest.fullName}` : null,
        };
      }
      case "cashier-requests": {
        const where = {
          status: "PENDING" as const,
          ...(gtSince ? { createdAt: gtSince } : {}),
        };
        const [count, latest] = await Promise.all([
          this.prisma.chipRequest.count({ where }),
          this.prisma.chipRequest.findFirst({
            where,
            orderBy: { createdAt: "desc" },
            select: { createdAt: true, requestCode: true },
          }),
        ]);
        return {
          count,
          latestAt: latest?.createdAt ?? null,
          latestLabel: latest ? `GR request · ${latest.requestCode}` : null,
        };
      }
      case "cashier-issue": {
        const where = {
          status: "PAYMENT_VERIFIED" as const,
          chipIssue: null,
          ...(gtSince ? { verifiedAt: gtSince } : {}),
        };
        const [count, latest] = await Promise.all([
          this.prisma.chipRequest.count({ where }),
          this.prisma.chipRequest.findFirst({
            where,
            orderBy: { verifiedAt: "desc" },
            select: { verifiedAt: true, requestCode: true },
          }),
        ]);
        return {
          count,
          latestAt: latest?.verifiedAt ?? null,
          latestLabel: latest ? `Ready to issue · ${latest.requestCode}` : null,
        };
      }
      case "cashier-returns": {
        const where = {
          status: { in: ["PENDING_COUNT", "DISCREPANCY_HOLD"] as ("PENDING_COUNT" | "DISCREPANCY_HOLD")[] },
          ...(gtSince ? { createdAt: gtSince } : {}),
        };
        const [count, latest] = await Promise.all([
          this.prisma.chipReturnRequest.count({ where }),
          this.prisma.chipReturnRequest.findFirst({
            where,
            orderBy: { createdAt: "desc" },
            select: { createdAt: true, returnCode: true },
          }),
        ]);
        return {
          count,
          latestAt: latest?.createdAt ?? null,
          latestLabel: latest ? `Return pending · ${latest.returnCode}` : null,
        };
      }
      case "cashier-statements": {
        const where = {
          status: { in: ["PENDING", "APPROVED"] as ("PENDING" | "APPROVED")[] },
          ...(gtSince ? { createdAt: gtSince } : {}),
        };
        const [count, latest] = await Promise.all([
          this.prisma.withdrawalSettlement.count({ where }),
          this.prisma.withdrawalSettlement.findFirst({
            where,
            orderBy: { createdAt: "desc" },
            select: { createdAt: true, settlementCode: true },
          }),
        ]);
        return {
          count,
          latestAt: latest?.createdAt ?? null,
          latestLabel: latest ? `Settlement · ${latest.settlementCode}` : null,
        };
      }
      case "cashier-remarks": {
        const where = {
          status: "CANCELLED" as const,
          isWithdrawal: true,
          ...(gtSince ? { cancelledAt: gtSince } : {}),
        };
        const [count, latest] = await Promise.all([
          this.prisma.chipRequest.count({ where }),
          this.prisma.chipRequest.findFirst({
            where,
            orderBy: { cancelledAt: "desc" },
            select: { cancelledAt: true, requestCode: true },
          }),
        ]);
        return {
          count,
          latestAt: latest?.cancelledAt ?? null,
          latestLabel: latest ? `Withdrawal remark · ${latest.requestCode}` : null,
        };
      }
      case "gr-handover": {
        const where = {
          grHandedAt: null,
          ...(gtSince ? { createdAt: gtSince } : {}),
        };
        const [count, latest] = await Promise.all([
          this.prisma.chipIssue.count({ where }),
          this.prisma.chipIssue.findFirst({
            where,
            orderBy: { createdAt: "desc" },
            select: { createdAt: true, issueCode: true },
          }),
        ]);
        return {
          count,
          latestAt: latest?.createdAt ?? null,
          latestLabel: latest ? `Handover ready · ${latest.issueCode}` : null,
        };
      }
      case "gr-returns": {
        const where = {
          status: "PENDING_COUNT" as const,
          ...(gtSince ? { createdAt: gtSince } : {}),
        };
        const [count, latest] = await Promise.all([
          this.prisma.chipReturnRequest.count({ where }),
          this.prisma.chipReturnRequest.findFirst({
            where,
            orderBy: { createdAt: "desc" },
            select: { createdAt: true, returnCode: true },
          }),
        ]);
        return {
          count,
          latestAt: latest?.createdAt ?? null,
          latestLabel: latest ? `Return open · ${latest.returnCode}` : null,
        };
      }
      case "gr-history": {
        const where = gtSince ? { createdAt: gtSince } : {};
        const [count, latest] = await Promise.all([
          this.prisma.chipRequest.count({ where }),
          this.prisma.chipRequest.findFirst({
            where,
            orderBy: { createdAt: "desc" },
            select: { createdAt: true, requestCode: true },
          }),
        ]);
        return {
          count,
          latestAt: latest?.createdAt ?? null,
          latestLabel: latest ? `Request · ${latest.requestCode}` : null,
        };
      }
      case "kitchen": {
        const where = {
          status: { in: ["NEW", "ACCEPTED", "PREPARING", "READY"] as ("NEW" | "ACCEPTED" | "PREPARING" | "READY")[] },
          ...(gtSince ? { createdAt: gtSince } : {}),
        };
        const [count, latest] = await Promise.all([
          this.prisma.memberOrder.count({ where }),
          this.prisma.memberOrder.findFirst({
            where,
            orderBy: { createdAt: "desc" },
            select: { createdAt: true, id: true },
          }),
        ]);
        return {
          count,
          latestAt: latest?.createdAt ?? null,
          latestLabel: latest ? "Kitchen order active" : null,
        };
      }
      case "dealer-rounds-monitor": {
        const where = {
          isUndone: false,
          ...(gtSince ? { playedAt: gtSince } : {}),
        };
        const [count, latest] = await Promise.all([
          this.prisma.dealerGameRound.count({ where }),
          this.prisma.dealerGameRound.findFirst({
            where,
            orderBy: { playedAt: "desc" },
            select: { playedAt: true, dealerName: true },
          }),
        ]);
        return {
          count,
          latestAt: latest?.playedAt ?? null,
          latestLabel: latest ? `Round buzz · ${latest.dealerName}` : null,
        };
      }
      case "notifications": {
        if (user.role === "SUPER_ADMIN") {
          return { count: 0, latestAt: null, latestLabel: null };
        }
        const where = {
          OR: [{ recipientUserId: user.id }, { recipientRole: user.role }],
          NOT: {
            reads: { some: { userId: user.id } },
          },
          ...(gtSince ? { createdAt: gtSince } : {}),
        };
        const [count, latest] = await Promise.all([
          this.prisma.notification.count({ where }),
          this.prisma.notification.findFirst({
            where,
            orderBy: { createdAt: "desc" },
            select: { createdAt: true, title: true },
          }),
        ]);
        return {
          count,
          latestAt: latest?.createdAt ?? null,
          latestLabel: latest?.title ?? null,
        };
      }
    }
  }
}

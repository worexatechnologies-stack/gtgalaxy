import { Controller, Get, Header, NotFoundException, Param, Query, StreamableFile } from "@nestjs/common";
import { ensureFloorPlanSeeded } from "./floor-plan";
import { CacheService } from "./cache.service";
import {
  buildMenuQrTargetUrl,
  persistMenuSnapshot,
  renderMenuQrPngBuffer,
  type PublicMenuItemPayload,
} from "./menu-version";
import { PrismaService } from "./prisma.service";

export const BRANDING_CACHE_KEY = "public:branding";
export const PUBLIC_MENU_CACHE_KEY = "public:menu";

export type PublicBrandingPayload = {
  clubName: string;
  logoUrl: string | null;
  updatedAt: string | null;
};

@Controller("api/public")
export class PublicController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService
  ) {}

  @Get("menu")
  @Header("Cache-Control", "no-store")
  async getPublicMenu(@Query("v") rawVersion?: string) {
    const requestedVersion = (rawVersion ?? "").trim();
    const safeVersion =
      requestedVersion && /^[a-zA-Z0-9_-]{1,32}$/.test(requestedVersion)
        ? requestedVersion
        : "";

    const loadLivePayload = async () => {
      const cached = await this.cache.get<{
        menu: PublicMenuItemPayload[];
        menuVersion: string;
        menuUpdatedAt: string | null;
        itemCount: number;
        menuQrImageUrl?: string;
        menuQrUrl?: string;
      }>(PUBLIC_MENU_CACHE_KEY);
      if (cached && typeof cached.menuVersion === "string") {
        return {
          ...cached,
          menuQrImageUrl: `/api/public/menu-qr/${cached.menuVersion}`,
          menuQrUrl: buildMenuQrTargetUrl(cached.menuVersion),
        };
      }

      const rows = await this.prisma.menuItem.findMany({
        select: {
          id: true,
          name: true,
          description: true,
          category: true,
          imageUrl: true,
          isAvailable: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: [{ category: "asc" }, { name: "asc" }],
      });

      const { meta, items } = await persistMenuSnapshot(this.prisma, rows);
      const payload = {
        menu: items,
        ...meta,
      };
      await this.cache.set(PUBLIC_MENU_CACHE_KEY, payload, 60);
      return payload;
    };

    const livePayload = await loadLivePayload();

    // Ensure the current live version is always snapshotted even if served from Redis
    if (!safeVersion) {
      return {
        ...livePayload,
        isSnapshot: false,
        isOutdated: false,
        snapshotMissing: false,
        latestMenuVersion: livePayload.menuVersion,
      };
    }

    if (safeVersion === livePayload.menuVersion) {
      return {
        ...livePayload,
        isSnapshot: true,
        isOutdated: false,
        snapshotMissing: false,
        latestMenuVersion: livePayload.menuVersion,
      };
    }

    const snapshot = await this.prisma.menuSnapshot.findUnique({
      where: { version: safeVersion },
    });

    if (!snapshot) {
      return {
        ...livePayload,
        isSnapshot: false,
        isOutdated: true,
        snapshotMissing: true,
        requestedVersion: safeVersion,
        latestMenuVersion: livePayload.menuVersion,
      };
    }

    const snapshotItems = Array.isArray(snapshot.items)
      ? (snapshot.items as PublicMenuItemPayload[])
      : [];
    const liveIds = new Set(livePayload.menu.map((item) => item.id));

    return {
      menu: snapshotItems.map((item) => ({
        ...item,
        currently_available: liveIds.has(item.id),
      })),
      menuVersion: snapshot.version,
      menuUpdatedAt: snapshot.createdAt.toISOString(),
      itemCount: snapshot.itemCount,
      isSnapshot: true,
      isOutdated: true,
      snapshotMissing: false,
      latestMenuVersion: livePayload.menuVersion,
    };
  }

  @Get("menu-qr/:version")
  @Header("Cache-Control", "no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async getMenuQrImage(@Param("version") version: string) {
    const clean = (version ?? "").trim();
    if (!clean || !/^[a-zA-Z0-9_-]{1,32}$/.test(clean)) {
      throw new NotFoundException("Invalid menu QR version.");
    }
    const snap = await this.prisma.menuSnapshot.findUnique({
      where: { version: clean },
      select: { version: true, qrPngData: true, qrUrl: true },
    });
    if (!snap) {
      throw new NotFoundException("Menu QR version not found.");
    }
    const expectedQrUrl = buildMenuQrTargetUrl(clean);
    let pngBuffer: Buffer;
    if (snap.qrPngData && snap.qrPngData.length > 0 && snap.qrUrl === expectedQrUrl) {
      pngBuffer = Buffer.from(snap.qrPngData);
    } else {
      const rendered = await renderMenuQrPngBuffer(clean);
      pngBuffer = rendered.buffer;
      await this.prisma.menuSnapshot.update({
        where: { version: clean },
        data: {
          qrPngData: new Uint8Array(pngBuffer),
          qrUrl: rendered.qrUrl,
        },
      });
    }
    return new StreamableFile(pngBuffer, {
      type: "image/png",
      disposition: `inline; filename="gt-galaxy-menu-qr-${clean}.png"`,
    });
  }

  @Get("menu/:id/photo")
  @Header("Cache-Control", "public, max-age=300")
  @Header("X-Content-Type-Options", "nosniff")
  async getPublicMenuPhoto(@Param("id") id: string) {
    const item = await this.prisma.menuItem.findUnique({
      where: { id },
      select: { imageData: true, imageMimeType: true },
    });
    if (!item?.imageData) {
      throw new NotFoundException("Food photo not found.");
    }
    return new StreamableFile(Buffer.from(item.imageData), {
      type: item.imageMimeType || "image/jpeg",
      disposition: 'inline; filename="menu-item"',
    });
  }

  @Get("branding")
  @Header("Cache-Control", "no-store")
  async getBranding(): Promise<PublicBrandingPayload> {
    const cached = await this.cache.get<PublicBrandingPayload>(BRANDING_CACHE_KEY);
    if (cached) return cached;

    const row = await this.prisma.clubBranding.findUnique({
      where: { id: "default" },
      select: { clubName: true, logoUpdatedAt: true },
    });

    const payload: PublicBrandingPayload = {
      clubName: row?.clubName?.trim() || "GT Galaxy",
      logoUrl: row?.logoUpdatedAt
        ? `/api/public/logo?v=${row.logoUpdatedAt.getTime()}`
        : null,
      updatedAt: row?.logoUpdatedAt?.toISOString() ?? null,
    };

    await this.cache.set(BRANDING_CACHE_KEY, payload, 300);
    return payload;
  }

  @Get("logo")
  @Header("Cache-Control", "public, max-age=300")
  @Header("X-Content-Type-Options", "nosniff")
  async getLogo() {
    const row = await this.prisma.clubBranding.findUnique({
      where: { id: "default" },
      select: { logoData: true, logoMimeType: true },
    });

    if (!row?.logoData || !row.logoMimeType) {
      throw new NotFoundException("No custom club logo has been uploaded.");
    }

    return new StreamableFile(Buffer.from(row.logoData), {
      type: row.logoMimeType,
      disposition: "inline",
    });
  }

  @Get("overview")
  async getOverview() {
    const cached = await this.cache.get<{ tables: unknown[]; menuCount: number }>(
      "public:overview"
    );
    if (cached) return cached;

    await ensureFloorPlanSeeded(this.prisma);

    const [tables, chairLinks, menuCount] = await Promise.all([
      this.prisma.clubTable.findMany({
        where: { active: true },
        orderBy: [{ zone: "asc" }, { number: "asc" }],
      }),
      this.prisma.seatBookingChair.findMany({
        where: { activeKey: { not: null } },
        include: { chair: { select: { tableId: true } } },
      }),
      this.prisma.menuItem.count({ where: { isAvailable: true } }),
    ]);

    const occupiedMap = new Map<string, number>();
    for (const link of chairLinks) {
      occupiedMap.set(
        link.chair.tableId,
        (occupiedMap.get(link.chair.tableId) ?? 0) + 1
      );
    }

    const payload = {
      tables: tables.map((table) => {
        const occupiedSeats = Math.min(
          table.seats,
          occupiedMap.get(table.id) ?? 0
        );
        return {
          id: table.id,
          number: table.number,
          name: table.name,
          zone: table.zone,
          game: table.game,
          stakes: table.stakes,
          seats: table.seats,
          openSeats: Math.max(0, table.seats - occupiedSeats),
          image: table.image,
        };
      }),
      menuCount,
    };

    await this.cache.set("public:overview", payload, 30);
    return payload;
  }
}

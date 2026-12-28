import { Controller, Get, Header, NotFoundException, Param, StreamableFile } from "@nestjs/common";
import { ensureFloorPlanSeeded } from "./floor-plan";
import { CacheService } from "./cache.service";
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
  async getPublicMenu() {
    const cached = await this.cache.get<{ menu: unknown[] }>(PUBLIC_MENU_CACHE_KEY);
    if (cached) return cached;

    const rows = await this.prisma.menuItem.findMany({
      where: { isAvailable: true },
      select: {
        id: true,
        name: true,
        description: true,
        category: true,
        imageUrl: true,
        isAvailable: true,
        createdAt: true,
      },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    });

    const payload = {
      menu: rows.map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        category: item.category,
        price: 0,
        image_url: item.imageUrl
          ? `/api/public/menu/${item.id}/photo?v=${encodeURIComponent(
              item.imageUrl.split("v=")[1] || "1"
            )}`
          : null,
        is_available: item.isAvailable,
        created_at: item.createdAt.toISOString(),
      })),
    };

    await this.cache.set(PUBLIC_MENU_CACHE_KEY, payload, 60);
    return payload;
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

import { Controller, Get, Header, NotFoundException, StreamableFile } from "@nestjs/common";
import { ensureFloorPlanSeeded } from "./floor-plan";
import { CacheService } from "./cache.service";
import { PrismaService } from "./prisma.service";

export const BRANDING_CACHE_KEY = "public:branding";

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

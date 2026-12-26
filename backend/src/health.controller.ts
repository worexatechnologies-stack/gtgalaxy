import { Controller, Get } from "@nestjs/common";
import { CacheService } from "./cache.service";
import { PrismaService } from "./prisma.service";

@Controller("api/health")
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService
  ) {}

  @Get()
  async check() {
    await this.prisma.$queryRaw`SELECT 1`;
    return {
      ok: true,
      database: "postgresql",
      redis: this.cache.isReady() ? "connected" : "fallback",
      authConfigured:
        Boolean(process.env.AUTH_SECRET) ||
        process.env.NODE_ENV !== "production",
    };
  }
}

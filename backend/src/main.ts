import "reflect-metadata";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";
import { AppModule } from "./app.module";
import { ApiExceptionFilter } from "./api-exception.filter";
import { RealtimeService } from "./realtime.service";

function parseAllowedOrigins(): string[] {
  const raw = process.env.FRONTEND_URL || "http://localhost:3000";
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

async function bootstrap() {
  process.on("unhandledRejection", (reason) => {
    console.error("Unhandled promise rejection:", reason);
  });
  process.on("uncaughtException", (error) => {
    console.error("Uncaught exception — exiting cleanly for restart:", error);
    process.exit(1);
  });

  const authSecret = process.env.AUTH_SECRET ?? "";
  if (process.env.NODE_ENV === "production" && authSecret.length < 32) {
    console.warn("SECURITY WARNING: AUTH_SECRET should be at least 32 random characters in production.");
  }

  const app = await NestFactory.create(AppModule);
  const httpInstance = app.getHttpAdapter().getInstance() as {
    disable?: (setting: string) => void;
    set?: (setting: string, value: unknown) => void;
  };
  httpInstance.disable?.("x-powered-by");
  httpInstance.set?.("trust proxy", 1);

  const enableHsts = process.env.COOKIE_SECURE?.trim().toLowerCase() === "true";
  app.use((req: Request, res: Response, next: NextFunction) => {
    const isSameOriginDocument =
      /^\/api\/(?:admin\/kyc\/[^/]+\/documents\/[^/?]+|member\/kyc\/documents\/[^/?]+|chip-requests\/[^/]+\/payment-proof)(?:\?|$)/.test(
        req.originalUrl || req.url
      );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", isSameOriginDocument ? "SAMEORIGIN" : "DENY");
    if (isSameOriginDocument) {
      res.setHeader("Content-Security-Policy", "frame-ancestors 'self'");
    }
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
    if (enableHsts) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });

  app.get(RealtimeService).attach(app.getHttpServer());
  const origins = parseAllowedOrigins();
  app.enableCors({
    origin: origins.length === 1 ? origins[0] : origins,
    credentials: true,
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: false }));
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableShutdownHooks();
  const port = Number(process.env.PORT || 4001);
  await app.listen(port, "0.0.0.0");
  console.log(`GT Galaxy NestJS API listening on ${port}`);
}
void bootstrap();

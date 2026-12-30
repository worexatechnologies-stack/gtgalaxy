import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { ConfigModule } from "@nestjs/config";
import { PrismaService } from "./prisma.service";
import { AuthService } from "./auth.service";
import { AuthController } from "./auth.controller";
import { MemberController } from "./member.controller";
import { AdminController } from "./admin.controller";
import { TablesController } from "./tables.controller";
import { OrdersController } from "./orders.controller";
import { HealthController } from "./health.controller";
import { PublicController } from "./public.controller";
import { ReceptionController } from "./reception.controller";
import { BookingsController } from "./bookings.controller";
import { AttendanceController } from "./attendance.controller";
import { TokensController } from "./tokens.controller";
import { NotificationsController } from "./notifications.controller";
import { NotificationsService } from "./notifications.service";
import { RolesGuard, SessionGuard } from "./security";
import { RealtimeService } from "./realtime.service";
import { CacheService } from "./cache.service";
import { QueueService } from "./queue.service";
import { SeatHoldService } from "./seat-hold.service";

function sessionSecret() {
  const value = process.env.AUTH_SECRET;
  if (value) return value;
  if (process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET is required in production.");
  return "local-poker-club-development-secret-change-before-deploying";
}

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, envFilePath: [".env"] }), JwtModule.register({ global: true, secret: sessionSecret(), signOptions: { algorithm: "HS256" } })],
  controllers: [AuthController, MemberController, AdminController, TablesController, OrdersController, HealthController, PublicController, ReceptionController, BookingsController, AttendanceController, TokensController, NotificationsController],
  providers: [PrismaService, AuthService, SessionGuard, RolesGuard, RealtimeService, CacheService, QueueService, SeatHoldService, NotificationsService],
})
export class AppModule {}

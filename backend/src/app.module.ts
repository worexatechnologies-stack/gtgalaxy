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
import { ChipVaultController } from "./chip-vault.controller";
import { ChipRequestsController } from "./chip-requests.controller";
import { ChipCustodyController } from "./chip-custody.controller";
import { CashierRecordsController, PlayerFullHistoryController } from "./cashier-records.controller";
import { SuperAdminSheetController } from "./superadmin-sheet.controller";
import { DealerRoundsController } from "./dealer-rounds.controller";
import { DealerTipsController } from "./dealer-tips.controller";
import { FinancialAccountingController } from "./financial-accounting.controller";
import { FinancialAccountingService } from "./financial-accounting.service";
import { BouncerController } from "./bouncer.controller";
import { NotificationsController } from "./notifications.controller";
import { SidebarBadgesController } from "./sidebar-badges.controller";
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
  controllers: [AuthController, MemberController, AdminController, TablesController, OrdersController, HealthController, PublicController, ReceptionController, BookingsController, AttendanceController, TokensController, ChipVaultController, ChipRequestsController, ChipCustodyController, CashierRecordsController, PlayerFullHistoryController, SuperAdminSheetController, DealerRoundsController, DealerTipsController, FinancialAccountingController, BouncerController, NotificationsController, SidebarBadgesController],
  providers: [PrismaService, AuthService, SessionGuard, RolesGuard, RealtimeService, CacheService, QueueService, SeatHoldService, NotificationsService, FinancialAccountingService],
})
export class AppModule {}

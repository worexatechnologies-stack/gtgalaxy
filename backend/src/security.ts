import { CanActivate, ExecutionContext, Injectable, SetMetadata, UnauthorizedException, ForbiddenException, HttpException, HttpStatus } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { JwtService } from "@nestjs/jwt";
import { PrismaService } from "./prisma.service";
import type { User } from "@prisma/client";

export type AuthRequest = Request & { user: User };
const ROLES_KEY = "poker.roles";
const attendanceActionWindows = new Map<string, { startedAt: number; count: number }>();
export const Roles = (...roles: User["role"][]) => SetMetadata(ROLES_KEY, roles);

export function isCookieSecure(): boolean {
  const configured = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (configured === "true") return true;
  if (configured === "false") return false;
  return process.env.NODE_ENV === "production";
}

function cookieValue(request: Request, name: string) {
  return request.headers.cookie?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
}

function bearerToken(request: Request) {
  const header = request.headers.authorization;
  if (!header) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim();
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly prisma: PrismaService) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const token = bearerToken(request) || cookieValue(request, "poker_club_session");
    if (!token) throw new UnauthorizedException("Sign in to continue.");
    let claims: { sub: string };
    try {
      claims = await this.jwt.verifyAsync<{ sub: string }>(token);
    } catch {
      throw new UnauthorizedException("Your session expired. Sign in again.");
    }
    const user = await this.prisma.user.findUnique({ where: { id: claims.sub } });
    if (!user) throw new UnauthorizedException("Account no longer exists.");
    request.user = user;
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const roles = this.reflector.getAllAndOverride<User["role"][]>(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (!roles?.length) return true;
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const isSuperAdminStaffRoute =
      request.user?.role === "SUPER_ADMIN" &&
      roles.some((role) => role !== "PLAYER");
    if (!request.user || (!roles.includes(request.user.role) && !isSuperAdminStaffRoute)) {
      throw new ForbiddenException("You do not have permission to do that.");
    }
    return true;
  }
}

export function authUser(user: User) {
  const roleLabel: Record<User["role"], string> = {
    SUPER_ADMIN: "Super Admin", ADMIN: "Administrator", MANAGER: "Manager", CASHIER: "Cashier", DEALER: "Dealer", RECEPTIONIST: "Receptionist", CHIP_RUNNER: "Chip Runner", GAME_RUNNER: "Game Runner (GR)", KITCHEN_STAFF: "Kitchen Staff", LEADERBOARD: "Leaderboard", BOUNCER: "Bouncer", PLAYER: "Member",
  };
  const name = user.fullName || "Club Member";
  return {
    id: user.id,
    employeeId: user.employeeId || (user.role === "PLAYER" && user.phone ? `MEM-${user.phone.slice(-4)}` : "STAFF"),
    name,
    email: user.email ?? "",
    role: user.role,
    roleLabel: roleLabel[user.role],
    shift: user.shift ?? "Unassigned",
    avatarInitials: name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "M",
    mobileNumber: user.phone?.replace(/\D/g, "").slice(-10),
    profilePhotoUrl: user.profilePhotoUrl ?? undefined,
    memberKycStatus: user.role === "PLAYER" ? user.kycStatus : undefined,
  };
}

export function cleanPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function requiredUser(request: AuthRequest) {
  if (!request.user) throw new UnauthorizedException("Sign in to continue.");
  return request.user;
}

/** Check that state-changing attendance requests came from the configured club UI. */
export function protectAttendanceMutation(request: AuthRequest) {
  const origin = request.headers.origin;
  const allowed = (process.env.FRONTEND_URL || "http://localhost:3000")
    .split(",")
    .map((value) => {
      try {
        return new URL(value.trim()).origin;
      } catch {
        return "";
      }
    })
    .filter(Boolean);
  let sameHost = false;
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const forwardedHost = String(request.headers["x-forwarded-host"] ?? "").split(",")[0].trim().toLowerCase();
      const reqHost = String(request.headers.host ?? "").trim().toLowerCase();
      sameHost = Boolean(originHost && (originHost === forwardedHost || originHost === reqHost));
    } catch {
      sameHost = false;
    }
  }
  if (!origin || (!allowed.includes(origin) && !sameHost)) {
    throw new ForbiddenException("Attendance changes must come from the club website.");
  }

  const now = Date.now();
  const key = request.user.id;
  const entry = attendanceActionWindows.get(key);
  if (!entry || now - entry.startedAt >= 60_000) {
    attendanceActionWindows.set(key, { startedAt: now, count: 1 });
  } else {
    entry.count += 1;
    if (entry.count > 30) {
      throw new HttpException("Too many attendance changes. Wait a moment and try again.", HttpStatus.TOO_MANY_REQUESTS);
    }
  }
  if (attendanceActionWindows.size > 10_000) {
    for (const [entryKey, value] of attendanceActionWindows) {
      if (now - value.startedAt >= 60_000) attendanceActionWindows.delete(entryKey);
    }
  }
}

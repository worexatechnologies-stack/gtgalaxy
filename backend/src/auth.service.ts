import { HttpException, HttpStatus, Injectable, OnModuleInit, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { createHmac, pbkdf2, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Response } from "express";
import type { User, UserRole } from "@prisma/client";
import { PrismaService } from "./prisma.service";
import { nextPlayerCode } from "./player-code";
import { authUser, isCookieSecure } from "./security";

const pbkdf2Async = promisify(pbkdf2);
const COOKIE = "poker_club_session";
const AGE_SECONDS = 60 * 60 * 24 * 7;

function secret() {
  const value = process.env.AUTH_SECRET || (process.env.NODE_ENV !== "production" ? "local-poker-club-development-secret-change-before-deploying" : "");
  if (!value) throw new Error("AUTH_SECRET is required in production.");
  return value;
}
export function hashOtp(phone: string, code: string) { return createHmac("sha256", secret()).update(`${phone}:${code}`).digest("hex"); }
export function hashReset(token: string) { return createHmac("sha256", secret()).update(token).digest("hex"); }
function safeEqual(left: string, right: string) { const a = Buffer.from(left); const b = Buffer.from(right); return a.length === b.length && timingSafeEqual(a, b); }

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await pbkdf2Async(password, salt, 310_000, 32, "sha256") as Buffer;
  return `${salt.toString("hex")}:${key.toString("hex")}`;
}
async function verifyPassword(password: string, stored: string) {
  const [saltHex, keyHex] = stored.split(":");
  if (!saltHex || !keyHex || !/^[a-f\d]+$/i.test(saltHex) || !/^[a-f\d]+$/i.test(keyHex)) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = await pbkdf2Async(password, Buffer.from(saltHex, "hex"), 310_000, expected.length, "sha256") as Buffer;
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

type BootstrapStaff = {
  email: string;
  password: string;
  fullName: string;
  role: UserRole;
  employeeId: string;
  shift: string;
};

function configuredBootstrapStaff(): BootstrapStaff[] {
  const definitions: Array<Omit<BootstrapStaff, "password"> & { password?: string }> = [
    {
      email: (process.env.ADMIN_EMAIL || "admin@gtgalaxy.com").trim().toLowerCase(),
      password: process.env.ADMIN_PASSWORD,
      fullName: process.env.ADMIN_NAME?.trim() || "Club Super Admin",
      role: "SUPER_ADMIN",
      employeeId: "ADMIN-001",
      shift: "Management",
    },
    {
      email: (process.env.LEADERBOARD_EMAIL || "gtgalaxy@leaderboard").trim().toLowerCase(),
      password: process.env.LEADERBOARD_PASSWORD,
      fullName: process.env.LEADERBOARD_NAME?.trim() || "Leaderboard Display",
      role: "LEADERBOARD",
      employeeId: "LB-001",
      shift: "Rankings",
    },
    {
      email: (process.env.CASHIER_EMAIL || "gtgalaxy@cashier").trim().toLowerCase(),
      password: process.env.CASHIER_PASSWORD,
      fullName: process.env.CASHIER_NAME?.trim() || "Club Cashier",
      role: "CASHIER",
      employeeId: "CSH-001",
      shift: "Cage & Table Chips",
    },
    {
      email: (process.env.DEALER_EMAIL || "dealer@gtgalaxy.com").trim().toLowerCase(),
      password: process.env.DEALER_PASSWORD,
      fullName: process.env.DEALER_NAME?.trim() || "Club Dealer",
      role: "DEALER",
      employeeId: "DLR-001",
      shift: "Table Games",
    },
    {
      email: (process.env.GAME_RUNNER_EMAIL || "gtgalaxy@gr").trim().toLowerCase(),
      password: process.env.GAME_RUNNER_PASSWORD,
      fullName: process.env.GAME_RUNNER_NAME?.trim() || "Game Runner",
      role: "GAME_RUNNER",
      employeeId: "GR-001",
      shift: "Table & Chip Runner",
    },
    {
      email: (process.env.RECEPTION_EMAIL || "reception@gtgalaxy.com").trim().toLowerCase(),
      password: process.env.RECEPTION_PASSWORD,
      fullName: process.env.RECEPTION_NAME?.trim() || "Club Receptionist",
      role: "RECEPTIONIST",
      employeeId: "REC-001",
      shift: "Front Desk & Check-In",
    },
    {
      email: (process.env.KITCHEN_EMAIL || "kitchen@gtgalaxy.com").trim().toLowerCase(),
      password: process.env.KITCHEN_PASSWORD,
      fullName: process.env.KITCHEN_NAME?.trim() || "Kitchen & Bar Chef",
      role: "KITCHEN_STAFF",
      employeeId: "KIT-001",
      shift: "Kitchen Service",
    },
  ];

  return definitions.flatMap((account) =>
    account.password
      ? [{ ...account, password: account.password }]
      : []
  );
}

export async function ensureHardcodedStaff(prisma: { user: PrismaService["user"] }) {
  for (const account of configuredBootstrapStaff()) {
    const existing = await prisma.user.findUnique({
      where: { email: account.email },
    });
    if (existing) continue;
    const employeeIdOwner = await prisma.user.findFirst({
      where: { employeeId: account.employeeId },
      select: { id: true },
    });
    if (employeeIdOwner) continue;
    const passwordHash = await hashPassword(account.password);
    await prisma.user.upsert({
      where: { email: account.email },
      create: {
        email: account.email,
        fullName: account.fullName,
        role: account.role,
        employeeId: account.employeeId,
        shift: account.shift,
        passwordHash,
      },
      update: {},
    });
  }
}

@Injectable()
export class AuthService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService) {}

  async onModuleInit() {
    if (process.env.NODE_ENV === "production") {
      if (!process.env.RENFLAIR_API_KEY?.trim() && !process.env.SMS_WEBHOOK_URL?.trim()) {
        console.warn("WARNING: Neither RENFLAIR_API_KEY nor SMS_WEBHOOK_URL is set. Phone OTP will fail in production.");
      }
    }
    try {
      await ensureHardcodedStaff(this.prisma);
    } catch (error) {
      console.error("Could not ensure hardcoded staff accounts on startup.", error);
    }
  }

  async issueSession(response: Response, user: User) {
    const sessionUser = authUser(user);
    const token = await this.jwt.signAsync(
      { role: user.role },
      { subject: user.id, expiresIn: AGE_SECONDS }
    );
    response.cookie(COOKIE, token, {
      httpOnly: true,
      secure: isCookieSecure(),
      sameSite: "lax",
      path: "/",
      maxAge: AGE_SECONDS * 1000,
    });
    return { user: sessionUser, accessToken: token };
  }

  async setSession(response: Response, user: User) {
    const { user: sessionUser } = await this.issueSession(response, user);
    return sessionUser;
  }

  clearSession(response: Response) { response.clearCookie(COOKIE, { httpOnly: true, secure: isCookieSecure(), sameSite: "lax", path: "/" }); }

  async staffLogin(identifier: string, password: string) {
    const normalizedIdentifier = identifier.trim();
    const email = normalizedIdentifier.toLowerCase();
    let user = await this.prisma.user.findUnique({ where: { email } });

    // The staff login form accepts either the account email or employee ID.
    // Employee IDs are not unique in the schema, so reject an ambiguous match.
    if (!user) {
      const employeeMatches = await this.prisma.user.findMany({
        where: { employeeId: normalizedIdentifier.toUpperCase() },
        take: 2,
      });
      if (employeeMatches.length === 1) user = employeeMatches[0];
    }

    if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
      throw new UnauthorizedException("Login ID or password is incorrect.");
    }
    return user;
  }

  async requestOtp(phone: string) {
    const now = new Date();
    const existing = await this.prisma.otpCode.findUnique({ where: { phone } });
    if (existing && now.getTime() - existing.createdAt.getTime() < 60_000) throw new HttpException("Wait one minute before requesting another code.", HttpStatus.TOO_MANY_REQUESTS);
    const renflairApiKey = process.env.RENFLAIR_API_KEY?.trim();
    const webhook = process.env.SMS_WEBHOOK_URL?.trim();
    const development = process.env.NODE_ENV !== "production";
    const usesLiveSms = Boolean(renflairApiKey || webhook);
    if (!development && !usesLiveSms) throw new Error("Phone OTP delivery is not configured. Set RENFLAIR_API_KEY or SMS_WEBHOOK_URL.");

    const code = usesLiveSms
      ? String(randomInt(100_000, 1_000_000))
      : process.env.DEMO_OTP_CODE || "123456";

    await this.prisma.otpCode.upsert({
      where: { phone },
      create: { phone, codeHash: hashOtp(phone, code), expiresAt: new Date(now.getTime() + 300_000), attempts: 0 },
      update: { codeHash: hashOtp(phone, code), expiresAt: new Date(now.getTime() + 300_000), createdAt: now, attempts: 0 },
    });

    try {
      if (renflairApiKey) {
        const url = new URL("https://sms.renflair.in/V1.php");
        url.searchParams.set("API", renflairApiKey);
        url.searchParams.set("PHONE", phone);
        url.searchParams.set("OTP", code);

        const smsResponse = await fetch(url.toString(), {
          method: "GET",
          signal: AbortSignal.timeout(10_000),
        });
        const rawText = await smsResponse.text();
        let data: { status?: string; message?: string; msg?: string; return?: boolean } | null = null;
        try {
          data = JSON.parse(rawText) as { status?: string; message?: string; msg?: string; return?: boolean };
        } catch {
          data = null;
        }
        const okStatus =
          smsResponse.ok &&
          (data?.status?.toUpperCase() === "SUCCESS" || data?.return === true);
        if (!okStatus) {
          const providerMsg = data?.message || data?.msg || rawText.slice(0, 160) || `HTTP ${smsResponse.status}`;
          console.error(`Renflair OTP delivery failed (HTTP ${smsResponse.status}): ${providerMsg}`);
          throw new Error("SMS provider rejected the OTP request.");
        }
      } else if (webhook) {
        const delivered = await fetch(webhook, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(process.env.SMS_WEBHOOK_TOKEN ? { authorization: `Bearer ${process.env.SMS_WEBHOOK_TOKEN}` } : {}),
          },
          body: JSON.stringify({ phone: `+91${phone}`, code }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!delivered.ok) throw new Error("SMS provider rejected the OTP request.");
      }
    } catch (error) {
      await this.prisma.otpCode.deleteMany({ where: { phone } }).catch(() => undefined);
      throw error;
    }

    return { success: true, ...(!usesLiveSms && development ? { demoOtp: code } : {}) };
  }

  async verifyOtp(phone: string, code: string) {
    const otp = await this.prisma.otpCode.findUnique({ where: { phone } });
    if (!otp || otp.expiresAt <= new Date() || otp.attempts >= 5 || !safeEqual(otp.codeHash, hashOtp(phone, code))) {
      if (otp) await this.prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      throw new UnauthorizedException("OTP is incorrect or expired. Request a new code and try again.");
    }
    await this.prisma.otpCode.delete({ where: { id: otp.id } });
    let user = await this.prisma.user.findUnique({ where: { phone } });
    if (user && user.role !== "PLAYER") throw new UnauthorizedException("This mobile number belongs to staff. Use Staff Sign In.");
    if (!user) {
      user = await this.prisma.$transaction(async (tx) => {
        const playerCode = await nextPlayerCode(tx);
        return tx.user.create({
          data: {
            phone,
            fullName: `Member ${phone.slice(-4)}`,
            employeeId: playerCode,
            role: "PLAYER",
            kycStatus: "KYC_REQUIRED",
          },
        });
      });
    }
    return user;
  }
}

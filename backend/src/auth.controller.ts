import { BadRequestException, Controller, Get, Post, Body, Req, Res, Query, UseGuards, ServiceUnavailableException, HttpException } from "@nestjs/common";
import type { Request, Response } from "express";
import { randomBytes } from "node:crypto";
import { AuthService, hashPassword, hashReset } from "./auth.service";
import { authUser, cleanPhone, isCookieSecure, SessionGuard, AuthRequest } from "./security";
import { PrismaService } from "./prisma.service";
import { nextPlayerCode } from "./player-code";

function setShortCookie(response: Response, name: string, value: string, maxAge: number) {
  response.cookie(name, value, { httpOnly: true, secure: isCookieSecure(), sameSite: "lax", path: "/", maxAge });
}

@Controller("api/auth")
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly prisma: PrismaService) {}

  @Post("login")
  async staffLogin(@Body() body: { identifier?: string; password?: string }, @Res({ passthrough: true }) response: Response) {
    const identifier = body.identifier?.trim().toLowerCase();
    const password = body.password ?? "";
    if (!identifier || !password) throw new BadRequestException("Enter your email and password.");
    const user = await this.auth.staffLogin(identifier, password);
    return { user: await this.auth.setSession(response, user) };
  }

  @Post("logout")
  logout(@Res({ passthrough: true }) response: Response) { this.auth.clearSession(response); return { success: true }; }

  @Get("me")
  @UseGuards(SessionGuard)
  me(@Req() request: AuthRequest) { return { user: authUser(request.user) }; }

  @Post("otp/request")
  async requestOtp(@Body() body: { mobileNumber?: string }) {
    const phone = cleanPhone(body.mobileNumber ?? "");
    if (phone.length !== 10) throw new BadRequestException("Enter a valid 10-digit mobile number.");
    try { return await this.auth.requestOtp(phone); }
    catch (error) {
      if (error instanceof HttpException) throw error;
      if (error instanceof Error && error.message.includes("not configured")) throw new ServiceUnavailableException(error.message);
      throw new ServiceUnavailableException("Could not send an OTP. Try again shortly.");
    }
  }

  @Post("otp/verify")
  async verifyOtp(@Body() body: { mobileNumber?: string; otp?: string }, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const phone = cleanPhone(body.mobileNumber ?? "");
    const code = body.otp?.trim() ?? "";
    if (phone.length !== 10 || !/^\d{6}$/.test(code)) throw new BadRequestException("Enter a valid mobile number and 6-digit OTP.");
    const user = await this.auth.verifyOtp(phone, code);
    const clientPlatform = String(request.headers["x-client-platform"] ?? "").toLowerCase();
    if (clientPlatform === "mobile") {
      return this.auth.issueSession(response, user);
    }
    return { user: await this.auth.setSession(response, user) };
  }

  @Post("google")
  googleStart(@Res({ passthrough: true }) response: Response) {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) throw new ServiceUnavailableException("Google OAuth is not configured. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.");
    const state = randomBytes(24).toString("hex");
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", process.env.GOOGLE_REDIRECT_URI || `${process.env.FRONTEND_URL || "http://localhost:3000"}/api/auth/google/callback`);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("state", state);
    setShortCookie(response, "poker_google_state", state, 600_000);
    return { redirectUrl: url.toString() };
  }

  @Get("google/callback")
  async googleCallback(@Req() request: Request, @Query() query: { code?: string; state?: string }, @Res() response: Response) {
    const origin = process.env.FRONTEND_URL || "http://localhost:3000";
    const savedState = request.headers.cookie?.split(";").map((part) => part.trim()).find((part) => part.startsWith("poker_google_state="))?.slice("poker_google_state=".length);
    if (!query.code || !query.state || query.state !== savedState) return response.redirect(`${origin}/member-login?error=oauth-state`);
    try {
      const clientId = process.env.GOOGLE_CLIENT_ID;
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
      if (!clientId || !clientSecret) throw new Error("Google OAuth is not configured.");
      const redirectUri = process.env.GOOGLE_REDIRECT_URI || `${origin}/api/auth/google/callback`;
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code: query.code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }) });
      if (!tokenResponse.ok) throw new Error("Google rejected the OAuth code.");
      const tokenData = await tokenResponse.json() as { access_token: string };
      const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${tokenData.access_token}` } });
      if (!profileResponse.ok) throw new Error("Could not load the Google account profile.");
      const profile = await profileResponse.json() as { email?: string; email_verified?: boolean; name?: string };
      if (!profile.email || !profile.email_verified) throw new Error("Google account email is not verified.");
      let user = await this.prisma.user.findUnique({ where: { email: profile.email.toLowerCase() } });
      if (user && user.role !== "PLAYER") return response.redirect(`${origin}/member-login?error=staff-account`);
      if (!user) {
        user = await this.prisma.$transaction(async (tx) => {
          const playerCode = await nextPlayerCode(tx);
          return tx.user.create({
            data: {
              email: profile.email!.toLowerCase(),
              fullName: profile.name || "Club Member",
              employeeId: playerCode,
              role: "PLAYER",
              kycStatus: "KYC_REQUIRED",
            },
          });
        });
      }
      await this.auth.setSession(response, user);
      response.clearCookie("poker_google_state", { httpOnly: true, secure: isCookieSecure(), sameSite: "lax", path: "/" });
      return response.redirect(`${origin}/${user.kycStatus === "APPROVED" ? "member-dashboard" : "member-kyc"}`);
    } catch (error) {
      console.error("Google sign-in failed.", error);
      return response.redirect(`${origin}/member-login?error=oauth`);
    }
  }

  @Post("password-reset/request")
  async requestPasswordReset(@Body() body: { email?: string }, @Req() request: Request) {
    const email = body.email?.trim().toLowerCase() ?? "";
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new BadRequestException("Enter a valid staff email or login ID.");
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.role === "PLAYER") return { success: true };
    if (process.env.NODE_ENV === "production" && !process.env.EMAIL_WEBHOOK_URL) throw new ServiceUnavailableException("Staff password reset email delivery is not configured.");
    const token = randomBytes(32).toString("base64url");
    await this.prisma.passwordReset.create({ data: { userId: user.id, email, tokenHash: hashReset(token), expiresAt: new Date(Date.now() + 1_800_000) } });
    const frontend = process.env.FRONTEND_URL || `${request.protocol}://${request.get("host")}`;
    const resetUrl = `${frontend}/reset-password?token=${encodeURIComponent(token)}`;
    if (process.env.EMAIL_WEBHOOK_URL) {
      const delivered = await fetch(process.env.EMAIL_WEBHOOK_URL, { method: "POST", headers: { "content-type": "application/json", ...(process.env.EMAIL_WEBHOOK_TOKEN ? { authorization: `Bearer ${process.env.EMAIL_WEBHOOK_TOKEN}` } : {}) }, body: JSON.stringify({ email, resetUrl }) });
      if (!delivered.ok) throw new ServiceUnavailableException("Email service rejected the reset link.");
    }
    return { success: true, ...(process.env.NODE_ENV !== "production" ? { resetUrl } : {}) };
  }

  @Post("password-reset/confirm")
  async confirmPasswordReset(@Body() body: { token?: string; password?: string }) {
    const token = body.token?.trim() ?? "";
    const password = body.password ?? "";
    if (!token || password.length < 8 || password.length > 128) throw new BadRequestException("Use a valid reset link and a password between 8 and 128 characters.");
    const reset = await this.prisma.passwordReset.findFirst({ where: { tokenHash: hashReset(token), expiresAt: { gt: new Date() } } });
    if (!reset) throw new BadRequestException("This reset link is invalid or expired.");
    await this.prisma.$transaction([this.prisma.user.update({ where: { id: reset.userId }, data: { passwordHash: await hashPassword(password) } }), this.prisma.passwordReset.deleteMany({ where: { userId: reset.userId } })]);
    return { success: true };
  }
}

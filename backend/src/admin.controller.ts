import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ReviewStatus } from "@prisma/client";
import { memoryStorage } from "multer";
import { hashPassword } from "./auth.service";
import { CacheService } from "./cache.service";
import { NotificationsService } from "./notifications.service";
import { PrismaService } from "./prisma.service";
import { BRANDING_CACHE_KEY } from "./public.controller";
import { RealtimeService } from "./realtime.service";
import { AuthRequest, Roles, RolesGuard, SessionGuard } from "./security";

const KYC_DOCUMENT_FIELDS = ["photo", "pan", "aadhaar", "drivingLicense", "passport"] as const;
const MAX_LOGO_BYTES = 3 * 1024 * 1024;
const ALLOWED_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
type UploadedLogoFile = { originalname: string; mimetype: string; size: number; buffer: Buffer };

function hasValidImageMagic(buffer: Buffer, mimeType: string) {
  if (mimeType === "image/png") {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/webp") {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}
const MANAGED_STAFF_ROLES = [
  "RECEPTIONIST",
  "KITCHEN_STAFF",
  "CASHIER",
  "DEALER",
  "GAME_RUNNER",
  "MANAGER",
  "LEADERBOARD",
  "BOUNCER",
] as const;
type ManagedStaffRole = (typeof MANAGED_STAFF_ROLES)[number];

const STAFF_SELECT = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  role: true,
  employeeId: true,
  shift: true,
  createdAt: true,
  updatedAt: true,
} as const;

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+$/.test(email);
}

@Controller("api/admin")
@UseGuards(SessionGuard, RolesGuard)
@Roles("SUPER_ADMIN")
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService
  ) {}

  @Get("overview")
  async overview() {
    const [members, pendingKyc, pendingTableRequests, openOrders] = await Promise.all([
      this.prisma.user.count({ where: { role: "PLAYER" } }),
      this.prisma.memberKycApplication.count({ where: { status: "PENDING_REVIEW" } }),
      this.prisma.tableRequest.count({ where: { status: "PENDING_REVIEW" } }),
      this.prisma.memberOrder.count({ where: { status: { not: "COMPLETED" } } }),
    ]);
    return { members, pendingKyc, pendingTableRequests, openOrders };
  }

  @Get("staff")
  async listStaff() {
    const rows = await this.prisma.user.findMany({
      where: {
        role: {
          in: [
            "SUPER_ADMIN",
            "RECEPTIONIST",
            "KITCHEN_STAFF",
            "CASHIER",
            "DEALER",
            "GAME_RUNNER",
            "LEADERBOARD",
            "BOUNCER",
          ],
        },
      },
      select: STAFF_SELECT,
      orderBy: [{ role: "asc" }, { createdAt: "desc" }],
    });
    return {
      staff: rows.map((row) => ({
        id: row.id,
        fullName: row.fullName,
        email: row.email ?? "",
        phone: row.phone ?? "",
        role: row.role,
        employeeId: row.employeeId ?? "",
        shift: row.shift ?? "",
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
    };
  }

  @Post("staff")
  async createStaff(
    @Body()
    body: {
      fullName?: string;
      email?: string;
      password?: string;
      role?: string;
      phone?: string;
      shift?: string;
    }
  ) {
    const fullName = body.fullName?.trim() ?? "";
    const email = body.email?.trim().toLowerCase() ?? "";
    const password = body.password ?? "";
    const role = body.role?.trim().toUpperCase() as ManagedStaffRole;
    const phone = body.phone?.trim().replace(/\D/g, "").slice(-10) || null;
    const shift =
      body.shift?.trim() ||
      (role === "RECEPTIONIST"
        ? "Front Desk & Check-In"
        : role === "LEADERBOARD"
          ? "Rankings"
          : role === "CASHIER"
            ? "Cage & Table Chips"
            : role === "DEALER"
              ? "Table Games"
              : role === "GAME_RUNNER"
                ? "Table & Chip Runner"
                : role === "MANAGER"
                  ? "Floor Supervisor"
                  : role === "BOUNCER"
                    ? "Entrance Gate Security"
                    : "Kitchen Service");

    if (fullName.length < 2) {
      throw new BadRequestException("Enter a full name (at least 2 characters).");
    }
    if (!isValidEmail(email)) {
      throw new BadRequestException("Enter a valid login email or ID.");
    }
    if (password.length < 4 || password.length > 128) {
      throw new BadRequestException("Password must be between 4 and 128 characters.");
    }
    if (!MANAGED_STAFF_ROLES.includes(role)) {
      throw new BadRequestException("Role must be Receptionist, Kitchen Staff, Cashier, Dealer, Game Runner (GR), Manager, Bouncer, or Leaderboard.");
    }

    const existingEmail = await this.prisma.user.findUnique({ where: { email } });
    if (existingEmail) {
      throw new ConflictException("An account with this email already exists.");
    }
    if (phone) {
      const existingPhone = await this.prisma.user.findUnique({ where: { phone } });
      if (existingPhone) {
        throw new ConflictException("An account with this mobile number already exists.");
      }
    }

    const count = await this.prisma.user.count({ where: { role } });
    const prefix =
      role === "RECEPTIONIST"
        ? "REC"
        : role === "LEADERBOARD"
          ? "LB"
          : role === "CASHIER"
            ? "CSH"
            : role === "DEALER"
              ? "DLR"
              : role === "GAME_RUNNER"
                ? "GR"
                : role === "MANAGER"
                  ? "MGR"
                  : role === "BOUNCER"
                    ? "BNC"
                    : "KIT";
    const employeeId = `${prefix}-${String(count + 1).padStart(3, "0")}`;
    const passwordHash = await hashPassword(password);

    const created = await this.prisma.user.create({
      data: {
        fullName,
        email,
        phone,
        role,
        employeeId,
        shift,
        passwordHash,
      },
      select: STAFF_SELECT,
    });

    this.realtime.publish("staff.updated");
    return {
      staff: {
        id: created.id,
        fullName: created.fullName,
        email: created.email ?? "",
        phone: created.phone ?? "",
        role: created.role,
        employeeId: created.employeeId ?? "",
        shift: created.shift ?? "",
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      },
    };
  }

  @Patch("staff/:id")
  async updateStaff(
    @Param("id") id: string,
    @Body()
    body: {
      fullName?: string;
      email?: string;
      password?: string;
      role?: string;
      phone?: string;
      shift?: string;
    }
  ) {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    const isSuperAdminRow = existing?.role === "SUPER_ADMIN";
    if (!existing || (!isSuperAdminRow && !MANAGED_STAFF_ROLES.includes(existing.role as ManagedStaffRole))) {
      throw new NotFoundException("Staff account was not found.");
    }

    const data: {
      fullName?: string;
      email?: string;
      passwordHash?: string;
      role?: ManagedStaffRole;
      phone?: string | null;
      shift?: string;
    } = {};

    if (body.fullName !== undefined) {
      const fullName = body.fullName.trim();
      if (fullName.length < 2) {
        throw new BadRequestException("Enter a full name (at least 2 characters).");
      }
      data.fullName = fullName;
    }

    if (body.email !== undefined) {
      const email = body.email.trim().toLowerCase();
      if (!isValidEmail(email)) {
        throw new BadRequestException("Enter a valid login email or ID.");
      }
      if (email !== existing.email) {
        const conflict = await this.prisma.user.findUnique({ where: { email } });
        if (conflict) {
          throw new ConflictException("An account with this email already exists.");
        }
      }
      data.email = email;
    }

    if (body.role !== undefined && !isSuperAdminRow) {
      const role = body.role.trim().toUpperCase() as ManagedStaffRole;
      if (!MANAGED_STAFF_ROLES.includes(role)) {
        throw new BadRequestException("Role must be Receptionist, Kitchen Staff, Cashier, Dealer, Game Runner (GR), Bouncer, or Leaderboard.");
      }
      data.role = role;
    }

    if (body.phone !== undefined) {
      const phone = body.phone.trim().replace(/\D/g, "").slice(-10) || null;
      if (phone && phone !== existing.phone) {
        const conflict = await this.prisma.user.findUnique({ where: { phone } });
        if (conflict) {
          throw new ConflictException("An account with this mobile number already exists.");
        }
      }
      data.phone = phone;
    }

    if (body.shift !== undefined) {
      data.shift = body.shift.trim();
    }

    if (body.password && body.password.length > 0) {
      if (body.password.length < 4 || body.password.length > 128) {
        throw new BadRequestException("Password must be between 4 and 128 characters.");
      }
      data.passwordHash = await hashPassword(body.password);
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data,
      select: STAFF_SELECT,
    });

    this.realtime.publish("staff.updated");
    return {
      staff: {
        id: updated.id,
        fullName: updated.fullName,
        email: updated.email ?? "",
        phone: updated.phone ?? "",
        role: updated.role,
        employeeId: updated.employeeId ?? "",
        shift: updated.shift ?? "",
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    };
  }

  @Delete("staff/:id")
  async deleteStaff(@Param("id") id: string, @Req() request: AuthRequest) {
    if (id === request.user.id) {
      throw new BadRequestException("You cannot delete your own account.");
    }
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing || !MANAGED_STAFF_ROLES.includes(existing.role as ManagedStaffRole)) {
      throw new NotFoundException("Staff account was not found.");
    }
    await this.prisma.user.delete({ where: { id } });
    this.realtime.publish("staff.updated");
    return { success: true };
  }

  @Get("kyc")
  @Roles("RECEPTIONIST", "SUPER_ADMIN")
  async listKyc() {
    const rows = await this.prisma.memberKycApplication.findMany({
      orderBy: { submittedAt: "desc" },
      include: {
        user: { select: { profilePhotoUrl: true } },
        uploadedDocuments: {
          select: { field: true, fileName: true, mimeType: true, size: true },
        },
      },
    });
    const reviewerIds = Array.from(
      new Set(
        rows
          .map((row) => row.reviewedBy)
          .filter((value): value is string => Boolean(value))
      )
    );
    const reviewers = reviewerIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: reviewerIds } },
          select: { id: true, fullName: true },
        })
      : [];
    const reviewerNameById = new Map(
      reviewers.map((reviewer) => [reviewer.id, reviewer.fullName || "Staff"])
    );
    return {
      applications: rows.map((row) => {
        const documents = Object.fromEntries(
          row.uploadedDocuments.map((document) => [
            document.field,
            {
              fileName: document.fileName,
              mimeType: document.mimeType,
              size: document.size,
              url: `/api/admin/kyc/${row.userId}/documents/${document.field}`,
            },
          ])
        );
        return {
          id: row.userId,
          mobileNumber: row.phone,
          fullName: row.fullName,
          email: row.email,
          panNumber: row.panNumber,
          address: row.address,
          profilePhotoUrl: row.user?.profilePhotoUrl ?? undefined,
          documents,
          status: row.status,
          submittedAt: row.submittedAt.toISOString(),
          reviewedAt: row.reviewedAt?.toISOString(),
          reviewedBy: row.reviewedBy ?? undefined,
          reviewedByName: row.reviewedBy
            ? reviewerNameById.get(row.reviewedBy) ?? "Receptionist"
            : undefined,
        };
      }),
    };
  }

  @Get("kyc/:id/documents/:type")
  @Roles("RECEPTIONIST", "SUPER_ADMIN")
  async downloadKycDocument(@Param("id") id: string, @Param("type") type: string, @Query("inline") inline?: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new BadRequestException("Invalid user ID.");
    if (!KYC_DOCUMENT_FIELDS.includes(type as (typeof KYC_DOCUMENT_FIELDS)[number])) throw new NotFoundException("KYC document was not found.");
    const application = await this.prisma.memberKycApplication.findUnique({ where: { userId: id }, select: { id: true } });
    const document = application ? await this.prisma.memberKycDocument.findUnique({ where: { applicationId_field: { applicationId: application.id, field: type } } }) : null;
    if (!document) throw new NotFoundException("KYC document was not found.");
    const fileName = document.fileName.replace(/[\r\n\"']/g, "_").replace(/[^\x20-\x7E]/g, "_");
    return new StreamableFile(Buffer.from(document.data), { type: document.mimeType, disposition: `${inline === "1" ? "inline" : "attachment"}; filename="${fileName}"` });
  }

  @Patch("kyc/:id")
  @Roles("RECEPTIONIST", "SUPER_ADMIN")
  async reviewKyc(@Param("id") id: string, @Body() body: { status?: string }, @Req() request: AuthRequest) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new BadRequestException("Invalid user ID.");
    if (!["APPROVED", "REJECTED"].includes(body.status ?? "")) throw new BadRequestException("Invalid KYC review request.");
    const nextStatus = body.status as "APPROVED" | "REJECTED";
    const actorName = request.user.fullName || "Receptionist";
    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await tx.memberKycApplication.findUnique({ where: { userId: id }, select: { status: true, fullName: true } });
      if (!current) throw new NotFoundException("Member KYC application was not found.");
      const changed = await tx.memberKycApplication.updateMany({ where: { userId: id, status: current.status }, data: { status: nextStatus, reviewedAt: new Date(), reviewedBy: request.user.id } });
      if (!changed.count) throw new ConflictException("This application changed while it was being reviewed. Refresh and try again.");
      await tx.user.update({ where: { id }, data: { kycStatus: nextStatus } });
      return current;
    });
    await this.cache.del("reception:bookings");
    this.realtime.publish("member.kyc.updated");
    this.realtime.publish("booking.updated");
    await this.notifications.createMany([
      {
        recipientUserId: id,
        category: "KYC",
        type: nextStatus === "APPROVED" ? "KYC_APPROVED" : "KYC_REJECTED",
        title: nextStatus === "APPROVED" ? "KYC Approved" : "KYC Declined",
        message:
          nextStatus === "APPROVED"
            ? "Your identity verification was approved by Reception. You can now book tables."
            : "Your KYC submission was declined by Reception. Please review and resubmit.",
        href: nextStatus === "APPROVED" ? "/member-dashboard" : "/member-kyc",
      },
      // Super Admin monitors KYC live on dashboard without notifications
    ]);
    return { success: true, reviewedByName: actorName };
  }

  @Patch("members/:id")
  async updateMember(
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
    @Body()
    body: {
      fullName?: string;
      phone?: string;
      email?: string;
      employeeId?: string;
      kycStatus?: string;
    }
  ) {
    const existing = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, fullName: true, phone: true, email: true, employeeId: true, kycStatus: true },
    });
    if (!existing || existing.role !== "PLAYER") {
      throw new NotFoundException("Member profile was not found.");
    }

    const data: {
      fullName?: string;
      phone?: string | null;
      email?: string | null;
      employeeId?: string | null;
      kycStatus?: ReviewStatus;
    } = {};

    if (body.fullName !== undefined) {
      const fullName = body.fullName.replace(/\u20B9/g, "").trim();
      if (fullName.length < 2 || fullName.length > 100) {
        throw new BadRequestException("Full name must be between 2 and 100 characters.");
      }
      data.fullName = fullName;
    }

    if (body.phone !== undefined) {
      const cleaned = body.phone.trim().replace(/\D/g, "").slice(-10) || null;
      if (cleaned && cleaned.length !== 10) {
        throw new BadRequestException("Enter a valid 10-digit mobile number.");
      }
      if (cleaned && cleaned !== existing.phone) {
        const conflict = await this.prisma.user.findUnique({ where: { phone: cleaned } });
        if (conflict && conflict.id !== id) {
          throw new ConflictException("Another account already uses this mobile number.");
        }
      }
      data.phone = cleaned;
    }

    if (body.email !== undefined) {
      const email = body.email.trim().toLowerCase() || null;
      if (email && !isValidEmail(email)) {
        throw new BadRequestException("Enter a valid email address.");
      }
      if (email && email !== existing.email) {
        const conflict = await this.prisma.user.findUnique({ where: { email } });
        if (conflict && conflict.id !== id) {
          throw new ConflictException("Another account already uses this email address.");
        }
      }
      data.email = email;
    }

    if (body.employeeId !== undefined) {
      const code = body.employeeId.trim().toUpperCase().slice(0, 32) || null;
      if (code && code !== existing.employeeId) {
        const conflict = await this.prisma.user.findFirst({ where: { employeeId: code, id: { not: id } } });
        if (conflict) {
          throw new ConflictException("Another account already uses this Player ID.");
        }
      }
      data.employeeId = code;
    }

    if (body.kycStatus !== undefined) {
      const rawStatus = body.kycStatus.trim().toUpperCase();
      const mapped = rawStatus === "PENDING" ? "PENDING_REVIEW" : rawStatus;
      if (!["KYC_REQUIRED", "PENDING_REVIEW", "APPROVED", "REJECTED"].includes(mapped)) {
        throw new BadRequestException(
          "KYC status must be KYC_REQUIRED, PENDING_REVIEW, APPROVED, or REJECTED."
        );
      }
      data.kycStatus = mapped as ReviewStatus;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id },
        data,
        select: {
          id: true,
          fullName: true,
          phone: true,
          email: true,
          employeeId: true,
          kycStatus: true,
        },
      });
      if (data.fullName !== undefined || data.kycStatus !== undefined) {
        await tx.memberKycApplication.updateMany({
          where: { userId: id },
          data: {
            ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
            ...(data.kycStatus !== undefined ? { status: data.kycStatus } : {}),
          },
        });
      }
      return u;
    });

    await this.cache.del("reception:bookings", "floor:plan", "club:tables:staff", "public:overview");
    this.realtime.publish("member.kyc.updated");
    this.realtime.publish("booking.updated");
    this.realtime.publish("players.updated");
    return { success: true, member: updated };
  }

  @Delete("members/:id")
  async deleteMember(@Param("id", new ParseUUIDPipe({ version: "4" })) id: string, @Req() request: AuthRequest) {
    const member = await this.prisma.user.findUnique({ where: { id }, select: { role: true } });
    if (!member || member.role !== "PLAYER") throw new NotFoundException("Member profile was not found.");

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id}::uuid FOR UPDATE`;
      const lockedMember = await tx.user.findUnique({ where: { id }, select: { id: true, role: true, phone: true } });
      if (!lockedMember || lockedMember.role !== "PLAYER") throw new NotFoundException("Member profile was not found.");

      await tx.passwordReset.deleteMany({ where: { userId: id } });
      await tx.checkInAuditLog.deleteMany({ where: { memberId: id } });
      if (lockedMember.phone) await tx.otpCode.deleteMany({ where: { phone: lockedMember.phone } });
      await tx.user.delete({ where: { id } });
    });

    await this.cache.del("reception:bookings", "floor:plan", "club:tables:staff", "club:tables:member", "public:overview");
    this.realtime.publish("member.deleted");
    this.realtime.publish("member.kyc.updated");
    this.realtime.publish("table.requests.updated");
    this.realtime.publish("booking.updated");
    this.realtime.publish("seat.updated");
    this.realtime.publish("orders.updated");
    return { success: true };
  }

  @Post("branding/logo")
  @UseInterceptors(
    FileInterceptor("logo", {
      storage: memoryStorage(),
      limits: { fileSize: MAX_LOGO_BYTES },
    })
  )
  async uploadClubLogo(
    @UploadedFile() file: UploadedLogoFile | undefined,
    @Req() request: AuthRequest
  ) {
    if (!file || !file.buffer?.length) {
      throw new BadRequestException("Select a PNG, JPG, or WebP logo image to upload.");
    }
    if (file.size > MAX_LOGO_BYTES) {
      throw new BadRequestException("Logo image must be 3 MB or smaller.");
    }
    if (!ALLOWED_LOGO_TYPES.includes(file.mimetype as (typeof ALLOWED_LOGO_TYPES)[number])) {
      throw new BadRequestException("Upload a PNG, JPG, or WebP image for the club logo.");
    }
    if (!hasValidImageMagic(file.buffer, file.mimetype)) {
      throw new BadRequestException("The uploaded file does not appear to be a valid PNG, JPG, or WebP image.");
    }

    const now = new Date();
    const updated = await this.prisma.clubBranding.upsert({
      where: { id: "default" },
      create: {
        id: "default",
        clubName: "GT Galaxy",
        logoData: new Uint8Array(file.buffer),
        logoMimeType: file.mimetype,
        logoUpdatedAt: now,
        updatedBy: request.user.id,
      },
      update: {
        logoData: new Uint8Array(file.buffer),
        logoMimeType: file.mimetype,
        logoUpdatedAt: now,
        updatedBy: request.user.id,
      },
      select: { clubName: true, logoUpdatedAt: true },
    });

    await this.cache.del(BRANDING_CACHE_KEY);
    this.realtime.publish("branding.updated");

    const updatedAt = updated.logoUpdatedAt ?? now;
    return {
      clubName: updated.clubName,
      logoUrl: `/api/public/logo?v=${updatedAt.getTime()}`,
      updatedAt: updatedAt.toISOString(),
    };
  }

  @Delete("branding/logo")
  async removeClubLogo(@Req() request: AuthRequest) {
    const updated = await this.prisma.clubBranding.upsert({
      where: { id: "default" },
      create: {
        id: "default",
        clubName: "GT Galaxy",
        logoData: null,
        logoMimeType: null,
        logoUpdatedAt: null,
        updatedBy: request.user.id,
      },
      update: {
        logoData: null,
        logoMimeType: null,
        logoUpdatedAt: null,
        updatedBy: request.user.id,
      },
      select: { clubName: true },
    });

    await this.cache.del(BRANDING_CACHE_KEY);
    this.realtime.publish("branding.updated");

    return {
      clubName: updated.clubName,
      logoUrl: null,
      updatedAt: null,
    };
  }

  @Patch("branding")
  async updateClubBranding(
    @Body() body: { clubName?: string },
    @Req() request: AuthRequest
  ) {
    const clubName = body.clubName?.trim() ?? "";
    if (clubName.length < 2 || clubName.length > 80) {
      throw new BadRequestException("Club name must be between 2 and 80 characters.");
    }

    const updated = await this.prisma.clubBranding.upsert({
      where: { id: "default" },
      create: {
        id: "default",
        clubName,
        updatedBy: request.user.id,
      },
      update: {
        clubName,
        updatedBy: request.user.id,
      },
      select: { clubName: true, logoUpdatedAt: true },
    });

    await this.cache.del(BRANDING_CACHE_KEY);
    this.realtime.publish("branding.updated");

    return {
      clubName: updated.clubName,
      logoUrl: updated.logoUpdatedAt
        ? `/api/public/logo?v=${updated.logoUpdatedAt.getTime()}`
        : null,
      updatedAt: updated.logoUpdatedAt?.toISOString() ?? null,
    };
  }
}

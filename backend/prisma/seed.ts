import "dotenv/config";
import * as fs from "node:fs";
import * as path from "node:path";
import { PrismaClient } from "@prisma/client";
import { ensureHardcodedStaff } from "../src/auth.service";
import { ensureFloorPlanSeeded } from "../src/floor-plan";

const prisma = new PrismaClient();

async function ensureDefaultBranding() {
  const existing = await prisma.clubBranding.findUnique({
    where: { id: "default" },
    select: { id: true },
  });
  if (existing) return;

  const logoPath = path.resolve(__dirname, "..", "assets", "gt-galaxy-logo.jpg");
  const hasLogo = fs.existsSync(logoPath);
  const logoBytes = hasLogo ? new Uint8Array(fs.readFileSync(logoPath)) : null;

  await prisma.clubBranding.create({
    data: {
      id: "default",
      clubName: "GT Galaxy",
      logoData: logoBytes,
      logoMimeType: logoBytes ? "image/jpeg" : null,
      logoUpdatedAt: logoBytes ? new Date() : null,
    },
  });
}

async function main() {
  await ensureFloorPlanSeeded(prisma as never);
  await ensureHardcodedStaff(prisma as never);
  await ensureDefaultBranding();
  console.log("Seeded GT Galaxy tables (VIP Table 1 + Tables 1-5), default branding, and Super Admin account.");
}

main().finally(() => prisma.$disconnect());

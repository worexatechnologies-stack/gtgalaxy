import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/auth.service";

const prisma = new PrismaClient();

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const fullName = process.env.ADMIN_NAME?.trim() || "Club Super Admin";
  if (!email || !password || password.length < 12) throw new Error("Set ADMIN_EMAIL and an ADMIN_PASSWORD with at least 12 characters in backend/.env.");
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing?.role === "PLAYER") throw new Error("That email already belongs to a member account.");
  await prisma.user.upsert({
    where: { email },
    create: { email, fullName, role: "SUPER_ADMIN", employeeId: "ADMIN-001", shift: "Management", passwordHash: await hashPassword(password) },
    update: { fullName, role: "SUPER_ADMIN", employeeId: "ADMIN-001", shift: "Management", passwordHash: await hashPassword(password) },
  });
  console.log(`Super Admin account ready for ${email}.`);
}

main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Could not create Super Admin."); process.exitCode = 1; }).finally(() => prisma.$disconnect());

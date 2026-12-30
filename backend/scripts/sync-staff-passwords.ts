import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/auth.service";

const accounts = [
  {
    email: "admin@gtgalaxy.com",
    employeeId: "ADMIN-001",
    fullName: "Club Super Admin",
    role: "SUPER_ADMIN" as const,
    shift: "Management",
  },
  {
    email: "reception@gtgalaxy.com",
    employeeId: "REC-001",
    fullName: "Club Receptionist",
    role: "RECEPTIONIST" as const,
    shift: "Front Desk & Check-In",
  },
  {
    email: "gtgalaxy@cashier",
    employeeId: "CSH-001",
    fullName: "Club Cashier",
    role: "CASHIER" as const,
    shift: "Cage & Table Chips",
  },
  {
    email: "gtgalaxy@leaderboard",
    employeeId: "LB-001",
    fullName: "Leaderboard Display",
    role: "LEADERBOARD" as const,
    shift: "Rankings",
  },
  {
    email: "kitchen@gtgalaxy.com",
    employeeId: "KIT-001",
    fullName: "Kitchen & Bar Chef",
    role: "KITCHEN_STAFF" as const,
    shift: "Kitchen Service",
  },
];

type RawInput = NodeJS.ReadStream & { setRawMode?: (enabled: boolean) => void };

function readHidden(prompt: string): Promise<string> {
  const input = process.stdin as RawInput;
  if (!input.isTTY || !input.setRawMode) {
    return Promise.reject(new Error("Run this password sync in an interactive terminal."));
  }

  return new Promise((resolve, reject) => {
    let value = "";
    process.stdout.write(prompt);
    input.setRawMode?.(true);
    input.resume();

    const cleanup = () => {
      input.off("data", onData);
      input.setRawMode?.(false);
      input.pause();
      process.stdout.write("\n");
    };

    const onData = (chunk: Buffer) => {
      for (const character of chunk.toString("utf8")) {
        if (character === "\r" || character === "\n") {
          cleanup();
          resolve(value);
          return;
        }
        if (character === "\u0003" || character === "\u0004") {
          cleanup();
          reject(new Error("Password sync cancelled."));
          return;
        }
        if (character === "\u007f" || character === "\b") {
          value = Array.from(value).slice(0, -1).join("");
          continue;
        }
        value += character;
      }
    };

    input.on("data", onData);
  });
}

async function readPassword(label: string) {
  for (;;) {
    const password = await readHidden(`New password for ${label}: `);
    const confirmation = await readHidden(`Confirm password for ${label}: `);
    if (password.length < 8 || password.length > 128) {
      console.log("Use a password between 8 and 128 characters.");
      continue;
    }
    if (password !== confirmation) {
      console.log("Those entries did not match. Try again.");
      continue;
    }
    return password;
  }
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not configured.");

  type PreparedAccount = (typeof accounts)[number] & { passwordHash: string };
  const prepared: PreparedAccount[] = [];
  for (const account of accounts) {
    const password = await readPassword(`${account.fullName} (${account.employeeId})`);
    prepared.push({ ...account, passwordHash: await hashPassword(password) });
  }

  const prisma = new PrismaClient();
  try {
    await prisma.$transaction(async (tx) => {
      for (const account of prepared) {
        const matches = await tx.user.findMany({
          where: { OR: [{ email: account.email }, { employeeId: account.employeeId }] },
          select: { id: true, role: true },
        });
        if (matches.length > 1) {
          throw new Error(`The account ${account.employeeId} matches multiple users. Resolve that conflict first.`);
        }

        const existing = matches[0];
        if (
          existing &&
          existing.role !== account.role &&
          !(account.role === "SUPER_ADMIN" && existing.role === "ADMIN")
        ) {
          throw new Error(`The account ${account.employeeId} has an unexpected role. Resolve that conflict first.`);
        }

        const data = {
          email: account.email,
          employeeId: account.employeeId,
          fullName: account.fullName,
          role: account.role,
          shift: account.shift,
          passwordHash: account.passwordHash,
        };

        if (existing) {
          await tx.user.update({ where: { id: existing.id }, data });
        } else {
          await tx.user.create({ data });
        }
      }
    });
    console.log("Updated five staff password hashes in the database. Passwords were not printed or saved by this script.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Could not update staff passwords.");
  process.exitCode = 1;
});

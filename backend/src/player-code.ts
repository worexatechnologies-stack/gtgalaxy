import { Prisma } from "@prisma/client";

/**
 * Generates the next sequential club Player ID: GT-001, GT-002, GT-003...
 * Uses a PostgreSQL transaction advisory lock to prevent duplicates under concurrency.
 */
export async function nextPlayerCode(tx: Prisma.TransactionClient): Promise<string> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('gtgalaxy-player-code-seq'))`;
  const rows = await tx.$queryRaw<Array<{ maxNum: number | null }>>`
    SELECT MAX(CAST(SUBSTRING("employeeId" FROM 4) AS INTEGER)) AS "maxNum"
    FROM "User"
    WHERE "role" = 'PLAYER'
      AND "employeeId" ~ '^GT-[0-9]+$'
  `;
  const next = Number(rows[0]?.maxNum ?? 0) + 1;
  return `GT-${String(next).padStart(3, "0")}`;
}

import { Prisma } from "@prisma/client";

async function nextSeqCode(
  tx: Prisma.TransactionClient,
  lockKey: string,
  table: string,
  column: string,
  prefix: string,
  pad = 3
): Promise<string> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
  const regex = `^${prefix}-[0-9]+$`;
  const rows = await tx.$queryRawUnsafe<Array<{ maxNum: number | null }>>(
    `SELECT MAX(CAST(SUBSTRING("${column}" FROM ${prefix.length + 2}) AS INTEGER)) AS "maxNum"
     FROM "${table}"
     WHERE "${column}" ~ $1`,
    regex
  );
  const next = Number(rows[0]?.maxNum ?? 0) + 1;
  return `${prefix}-${String(next).padStart(pad, "0")}`;
}

export const nextChipRequestCode = (tx: Prisma.TransactionClient) =>
  nextSeqCode(tx, "gt-seq-cr", "ChipRequest", "requestCode", "CR", 3);

export const nextChipIssueCode = (tx: Prisma.TransactionClient) =>
  nextSeqCode(tx, "gt-seq-ci", "ChipIssue", "issueCode", "CI", 3);

export const nextChipReturnCode = (tx: Prisma.TransactionClient) =>
  nextSeqCode(tx, "gt-seq-rt", "ChipReturnRequest", "returnCode", "RT", 3);

export const nextWithdrawalCode = (tx: Prisma.TransactionClient) =>
  nextSeqCode(tx, "gt-seq-wd", "WithdrawalSettlement", "settlementCode", "WD", 3);

export const nextRoundCode = (tx: Prisma.TransactionClient) =>
  nextSeqCode(tx, "gt-seq-rnd", "PlayerGameRound", "roundCode", "RND", 3);

export const nextSessionResultCode = (tx: Prisma.TransactionClient) =>
  nextSeqCode(tx, "gt-seq-gs", "GameSessionResult", "sessionCode", "GS", 3);

export const nextLedgerCode = (tx: Prisma.TransactionClient) =>
  nextSeqCode(tx, "gt-seq-fl", "FinancialLedgerEntry", "transactionCode", "FL", 3);

export const nextWalletTxCode = (tx: Prisma.TransactionClient) =>
  nextSeqCode(tx, "gt-seq-wl", "PlayerWalletTransaction", "txCode", "WL", 3);

export const nextDealerTipCode = (tx: Prisma.TransactionClient) =>
  nextSeqCode(tx, "gt-seq-tip", "DealerTip", "tipCode", "TIP", 3);

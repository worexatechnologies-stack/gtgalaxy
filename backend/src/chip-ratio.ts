/**
 * Official club cash-to-chip conversion rule:
 *   Buy-in: cash / 100 (drop 2 zeros) -> e.g. 15,000 cash = 150 chip points
 *   Return: chips * 100 (add 2 zeros) -> e.g. 150 chip points = 15,000 cash
 * Smallest physical coin denomination is 50 -> min cash buy-in is 5,000.
 */
export const CHIP_CASH_RATIO = 100;
export const MIN_CASH_BUYIN_INR = 5_000;
export const CASH_BUYIN_STEP_INR = 5_000;
export const MAX_CASH_BUYIN_INR = 100_000_000;

export type PnlStatus = "IN_PLAY" | "PROFIT" | "LOSS" | "EVEN";

export function cashToChips(cashInr: number): number {
  return Math.round(cashInr / CHIP_CASH_RATIO);
}

export function chipsToCash(chipPoints: number): number {
  return Math.round(chipPoints * CHIP_CASH_RATIO);
}

export function computePnl(
  investedCashInr: number,
  returnedChips: number,
  hasAnyReturn: boolean
): {
  investedCashInr: number;
  issuedChips: number;
  returnedChips: number;
  returnedCashInr: number;
  netPnlCashInr: number;
  netPnlChips: number;
  pnlStatus: PnlStatus;
} {
  const safeInvested = Math.max(0, Math.round(investedCashInr));
  const issuedChips = cashToChips(safeInvested);
  const safeReturnedChips = Math.max(0, Math.round(returnedChips));
  const returnedCashInr = chipsToCash(safeReturnedChips);
  const netPnlCashInr = returnedCashInr - safeInvested;
  const netPnlChips = safeReturnedChips - issuedChips;

  let pnlStatus: PnlStatus;
  if (!hasAnyReturn && safeInvested > 0) {
    pnlStatus = "IN_PLAY";
  } else if (netPnlCashInr > 0) {
    pnlStatus = "PROFIT";
  } else if (netPnlCashInr < 0) {
    pnlStatus = "LOSS";
  } else {
    pnlStatus = "EVEN";
  }

  return {
    investedCashInr: safeInvested,
    issuedChips,
    returnedChips: safeReturnedChips,
    returnedCashInr,
    netPnlCashInr,
    netPnlChips,
    pnlStatus,
  };
}

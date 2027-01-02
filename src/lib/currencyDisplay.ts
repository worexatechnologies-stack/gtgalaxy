/**
 * Role-based money vs chips display helper:
 * - Only CASHIER and SUPER_ADMIN see exact INR amounts (e.g. "50,000 INR").
 * - GR, Player, Dealer, Reception, and Manager see chip units only (e.g. "500 chips").
 * Conversion rule: 100 INR = 1 chip.
 */
export function canSeeExactInr(role?: string | null): boolean {
  return role === "CASHIER" || role === "SUPER_ADMIN";
}

export function inrToChips(amountInr: number): number {
  return Math.round((amountInr || 0) / 100);
}

export function formatChips(chips: number): string {
  return `${Math.round(chips || 0).toLocaleString("en-IN")} chips`;
}

export function formatChipsSigned(chips: number): string {
  const safe = Math.round(chips || 0);
  if (safe > 0) return `+${safe.toLocaleString("en-IN")} chips`;
  if (safe < 0) return `-${Math.abs(safe).toLocaleString("en-IN")} chips`;
  return "0 chips";
}

export function formatInrOrChips(
  amountInr: number,
  role?: string | null,
  explicitChips?: number
): string {
  if (canSeeExactInr(role)) {
    return `${Math.round(amountInr || 0).toLocaleString("en-IN")} INR`;
  }
  const chips =
    typeof explicitChips === "number"
      ? Math.round(explicitChips)
      : inrToChips(amountInr);
  return formatChips(chips);
}

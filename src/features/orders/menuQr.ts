function sanitizeMenuVersion(rawVersion?: string | null): string {
  const clean = (rawVersion ?? "").trim();
  if (!clean || clean.length > 32) return "";
  return /^[a-zA-Z0-9_-]+$/.test(clean) ? clean : "";
}

export function buildMenuQrUrl(
  origin: string,
  tableLabel?: string | null,
  seatLabel?: string | null,
  menuVersion?: string | null
): string {
  const url = new URL("/menu", origin);
  const cleanTable = (tableLabel ?? "").trim().slice(0, 80);
  const cleanSeat = (seatLabel ?? "").trim().slice(0, 40);
  const cleanVersion = sanitizeMenuVersion(menuVersion);
  if (cleanTable) url.searchParams.set("table", cleanTable);
  if (cleanSeat) url.searchParams.set("seat", cleanSeat);
  if (cleanVersion) url.searchParams.set("v", cleanVersion);
  return url.toString();
}

export function parseScannedMenuQr(
  rawValue: string,
  currentOrigin: string
): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed || trimmed.length > 500) return null;

  let parsed: URL;
  try {
    if (trimmed.startsWith("/")) {
      parsed = new URL(trimmed, currentOrigin);
    } else {
      parsed = new URL(trimmed);
    }
  } catch {
    return null;
  }

  // Strictly permit only GT Galaxy menu QR codes:
  // same origin, localhost/127.0.0.1 loopback (for previously printed dev QRs),
  // or HTTPS Cloudflare quick tunnel origins (*.trycloudflare.com).
  const isSameOrigin = parsed.origin === currentOrigin;
  const loopbackHosts = new Set(["localhost", "127.0.0.1"]);
  const isLoopback =
    (parsed.protocol === "http:" || parsed.protocol === "https:") &&
    loopbackHosts.has(parsed.hostname);
  const isCloudflareTunnel =
    parsed.protocol === "https:" &&
    parsed.hostname.toLowerCase().endsWith(".trycloudflare.com");
  if (!isSameOrigin && !isLoopback && !isCloudflareTunnel) return null;
  if (parsed.pathname !== "/menu") return null;

  const safe = new URLSearchParams();
  const table = parsed.searchParams.get("table")?.trim().slice(0, 80);
  const seat = parsed.searchParams.get("seat")?.trim().slice(0, 40);
  const version = sanitizeMenuVersion(parsed.searchParams.get("v"));
  if (table) safe.set("table", table);
  if (seat) safe.set("seat", seat);
  if (version) safe.set("v", version);

  const query = safe.toString();
  return query ? `/menu?${query}` : "/menu";
}

export function sanitizeMenuRedirectPath(rawNext: string | null): string | null {
  if (!rawNext) return null;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith("/menu")) return null;
  return parseScannedMenuQr(trimmed, "http://local.placeholder");
}

const SCANNED_MENU_VERSION_KEY = "gt_scanned_menu_version";

export function extractVersionFromMenuPath(path: string): string {
  try {
    const parsed = new URL(path, "http://local.placeholder");
    return sanitizeMenuVersion(parsed.searchParams.get("v"));
  } catch {
    return "";
  }
}

export function saveScannedMenuVersion(version?: string | null): void {
  const clean = sanitizeMenuVersion(version);
  if (!clean || typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(SCANNED_MENU_VERSION_KEY, clean);
  } catch {
    // Storage optional in private browsing
  }
}

export function readScannedMenuVersion(): string {
  if (typeof window === "undefined") return "";
  try {
    return sanitizeMenuVersion(window.sessionStorage.getItem(SCANNED_MENU_VERSION_KEY));
  } catch {
    return "";
  }
}

export function clearScannedMenuVersion(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(SCANNED_MENU_VERSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

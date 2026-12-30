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

  // Strictly permit only same-origin GT Galaxy menu QR codes
  // (also allow localhost <-> 127.0.0.1 loopback alias on the same port)
  const isSameOrigin = parsed.origin === currentOrigin;
  const currentUrl = new URL(currentOrigin);
  const loopbackHosts = new Set(["localhost", "127.0.0.1"]);
  const isSameLoopback =
    parsed.protocol === currentUrl.protocol &&
    parsed.port === currentUrl.port &&
    loopbackHosts.has(parsed.hostname) &&
    loopbackHosts.has(currentUrl.hostname);
  if (!isSameOrigin && !isSameLoopback) return null;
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

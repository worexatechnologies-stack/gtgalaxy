import { createHash } from "node:crypto";
import QRCode from "qrcode";
import type { Prisma } from "@prisma/client";

export type MenuVersionItem = {
  id: string;
  name: string;
  description: string;
  category: string;
  imageUrl: string | null;
  isAvailable: boolean;
  createdAt?: Date;
  updatedAt: Date;
};

export type PublicMenuItemPayload = {
  id: string;
  name: string;
  description: string;
  category: string;
  price: number;
  image_url: string | null;
  is_available: boolean;
  created_at: string;
  updated_at: string;
};

export type MenuVersionMeta = {
  menuVersion: string;
  menuUpdatedAt: string | null;
  itemCount: number;
  menuQrImageUrl: string;
  menuQrUrl: string;
};

export function resolveMenuQrBaseUrl(): string {
  const publicBase = (process.env.PUBLIC_QR_BASE_URL || "")
    .split(",")
    .map((entry) => entry.trim())
    .find(Boolean);
  if (publicBase) {
    return publicBase.replace(/\/+$/, "");
  }
  const configured = (process.env.FRONTEND_URL || "http://localhost:3001")
    .split(",")
    .map((entry) => entry.trim())
    .find(Boolean);
  return (configured || "http://localhost:3001").replace(/\/+$/, "");
}

export function buildMenuQrTargetUrl(menuVersion: string): string {
  return `${resolveMenuQrBaseUrl()}/menu?v=${encodeURIComponent(menuVersion)}`;
}

export async function renderMenuQrPngBuffer(menuVersion: string): Promise<{
  qrUrl: string;
  buffer: Buffer;
}> {
  const qrUrl = buildMenuQrTargetUrl(menuVersion);
  const buffer = await QRCode.toBuffer(qrUrl, {
    type: "png",
    width: 512,
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#000000", light: "#FFFFFF" },
  });
  return { qrUrl, buffer };
}

/**
 * Computes a deterministic short SHA-256 fingerprint across ALL menu items
 * (including availability toggles and out-of-stock edits/deletions) so the QR
 * code automatically changes after EVERY kitchen menu edit while remaining
 * stable across read-only fetches.
 */
export function computeMenuVersion(items: MenuVersionItem[]): MenuVersionMeta {
  const allSorted = items
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id));

  const canonical = allSorted.map((item) => ({
    id: item.id,
    name: item.name,
    description: item.description,
    category: item.category,
    imageUrl: item.imageUrl ?? "",
    isAvailable: item.isAvailable,
    updatedAt: item.updatedAt.toISOString(),
  }));

  const digest = createHash("sha256")
    .update(JSON.stringify(canonical))
    .digest("hex")
    .slice(0, 10);

  let latestMs = 0;
  let availableCount = 0;
  for (const item of allSorted) {
    if (item.isAvailable) availableCount += 1;
    const ms = item.updatedAt.getTime();
    if (Number.isFinite(ms) && ms > latestMs) latestMs = ms;
  }

  return {
    menuVersion: digest,
    menuUpdatedAt: latestMs > 0 ? new Date(latestMs).toISOString() : null,
    itemCount: availableCount,
    menuQrImageUrl: `/api/public/menu-qr/${digest}`,
    menuQrUrl: buildMenuQrTargetUrl(digest),
  };
}

export function buildPublicMenuItems(items: MenuVersionItem[]): PublicMenuItemPayload[] {
  return items
    .filter((item) => item.isAvailable)
    .map((item) => ({
      id: item.id,
      name: item.name,
      description: item.description,
      category: item.category,
      price: 0,
      image_url: item.imageUrl
        ? `/api/public/menu/${item.id}/photo?v=${encodeURIComponent(
            item.imageUrl.split("v=")[1] || "1"
          )}`
        : null,
      is_available: item.isAvailable,
      created_at: (item.createdAt ?? item.updatedAt).toISOString(),
      updated_at: item.updatedAt.toISOString(),
    }));
}

/**
 * Persists an immutable menu snapshot AND its auto-generated QR code PNG bytes
 * into PostgreSQL so every menu edit produces and stores a fresh QR code in DB.
 */
export async function persistMenuSnapshot(
  prisma: {
    menuSnapshot: {
      findUnique: (args: {
        where: { version: string };
        select: { version: true; qrPngData: true; qrUrl: true };
      }) => Promise<{ version: string; qrPngData: Uint8Array | null; qrUrl: string | null } | null>;
      upsert: (args: {
        where: { version: string };
        create: {
          version: string;
          items: Prisma.InputJsonValue;
          itemCount: number;
          qrPngData: Uint8Array<ArrayBuffer>;
          qrUrl: string;
          createdBy?: string | null;
        };
        update: {
          qrPngData?: Uint8Array<ArrayBuffer>;
          qrUrl?: string;
        };
      }) => Promise<unknown>;
    };
  },
  allItems: MenuVersionItem[],
  createdBy?: string | null
): Promise<{ meta: MenuVersionMeta; items: PublicMenuItemPayload[] }> {
  const availableSorted = allItems
    .filter((item) => item.isAvailable)
    .slice()
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  const meta = computeMenuVersion(allItems);
  const items = buildPublicMenuItems(availableSorted);

  const existing = await prisma.menuSnapshot.findUnique({
    where: { version: meta.menuVersion },
    select: { version: true, qrPngData: true, qrUrl: true },
  });

  if (!existing || !existing.qrPngData || existing.qrUrl !== meta.menuQrUrl) {
    const { qrUrl, buffer } = await renderMenuQrPngBuffer(meta.menuVersion);
    const pngBytes = new Uint8Array(buffer) as Uint8Array<ArrayBuffer>;
    await prisma.menuSnapshot.upsert({
      where: { version: meta.menuVersion },
      create: {
        version: meta.menuVersion,
        items: items as unknown as Prisma.InputJsonValue,
        itemCount: items.length,
        qrPngData: pngBytes,
        qrUrl,
        createdBy: createdBy ?? null,
      },
      update: {
        qrPngData: pngBytes,
        qrUrl,
      },
    });
  }

  return { meta, items };
}

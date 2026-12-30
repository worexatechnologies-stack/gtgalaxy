import { createHash } from "node:crypto";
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
};

/**
 * Computes a deterministic short SHA-256 fingerprint for the currently
 * available menu so QR codes automatically regenerate whenever any item is
 * added, edited, re-photographed, toggled, or deleted.
 */
export function computeMenuVersion(items: MenuVersionItem[]): MenuVersionMeta {
  const available = items
    .filter((item) => item.isAvailable)
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id));

  const canonical = available.map((item) => ({
    id: item.id,
    name: item.name,
    description: item.description,
    category: item.category,
    imageUrl: item.imageUrl ?? "",
    updatedAt: item.updatedAt.toISOString(),
  }));

  const digest = createHash("sha256")
    .update(JSON.stringify(canonical))
    .digest("hex")
    .slice(0, 10);

  let latestMs = 0;
  for (const item of available) {
    const ms = item.updatedAt.getTime();
    if (Number.isFinite(ms) && ms > latestMs) latestMs = ms;
  }

  return {
    menuVersion: digest,
    menuUpdatedAt: latestMs > 0 ? new Date(latestMs).toISOString() : null,
    itemCount: available.length,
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
 * Persists an immutable snapshot for the computed menuVersion so older
 * downloaded/printed QR codes continue displaying only the exact menu items
 * that existed when that QR code was generated.
 */
export async function persistMenuSnapshot(
  prisma: {
    menuSnapshot: {
      upsert: (args: {
        where: { version: string };
        create: { version: string; items: Prisma.InputJsonValue; itemCount: number };
        update: Record<string, never>;
      }) => Promise<unknown>;
    };
  },
  availableItems: MenuVersionItem[]
): Promise<{ meta: MenuVersionMeta; items: PublicMenuItemPayload[] }> {
  const sorted = availableItems
    .filter((item) => item.isAvailable)
    .slice()
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  const meta = computeMenuVersion(sorted);
  const items = buildPublicMenuItems(sorted);

  await prisma.menuSnapshot.upsert({
    where: { version: meta.menuVersion },
    create: {
      version: meta.menuVersion,
      items: items as unknown as Prisma.InputJsonValue,
      itemCount: items.length,
    },
    update: {},
  });

  return { meta, items };
}

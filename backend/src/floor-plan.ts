import type { PrismaClient } from "@prisma/client";

export const ZONE_TABLES = [
  {
    id: "vip-table-01",
    number: "VIP-T1",
    name: "VIP Table 1",
    zone: "VIP" as const,
    game: "Texas Hold’em VIP",
    stakes: "VIP",
    seats: 7,
    image: "/images/tables/poker-table-03.svg",
  },
  {
    id: "club-table-01",
    number: "N-T1",
    name: "Table 1",
    zone: "NORMAL" as const,
    game: "Texas Hold’em",
    stakes: "Normal",
    seats: 7,
    image: "/images/tables/poker-table-01.svg",
  },
  {
    id: "club-table-02",
    number: "N-T2",
    name: "Table 2",
    zone: "NORMAL" as const,
    game: "Omaha Hi",
    stakes: "Normal",
    seats: 7,
    image: "/images/tables/poker-table-02.svg",
  },
  {
    id: "club-table-03",
    number: "N-T3",
    name: "Table 3",
    zone: "NORMAL" as const,
    game: "Texas Hold’em",
    stakes: "Normal",
    seats: 7,
    image: "/images/tables/poker-table-03.svg",
  },
  {
    id: "club-table-04",
    number: "N-T4",
    name: "Table 4",
    zone: "NORMAL" as const,
    game: "Omaha Hi-Lo",
    stakes: "Normal",
    seats: 7,
    image: "/images/tables/poker-table-04.svg",
  },
  {
    id: "club-table-05",
    number: "N-T5",
    name: "Table 5",
    zone: "NORMAL" as const,
    game: "Texas Hold’em",
    stakes: "Normal",
    seats: 7,
    image: "/images/tables/poker-table-05.svg",
  },
];

export async function ensureFloorPlanSeeded(prisma: PrismaClient) {
  await Promise.all(
    ZONE_TABLES.map((t) =>
      prisma.clubTable.upsert({
        where: { id: t.id },
        create: t,
        update: {
          zone: t.zone,
          seats: 7,
          number: t.number,
          name: t.name,
          stakes: t.stakes,
        },
      })
    )
  );

  const chairRows: {
    id: string;
    tableId: string;
    chairNumber: number;
    label: string;
  }[] = [];
  for (const t of ZONE_TABLES) {
    for (let c = 1; c <= 7; c += 1) {
      const label = `${t.number}-C${c}`;
      chairRows.push({ id: label, tableId: t.id, chairNumber: c, label });
    }
  }
  await Promise.all(
    chairRows.map((ch) =>
      prisma.tableChair.upsert({
        where: { id: ch.id },
        create: ch,
        update: { label: ch.label },
      })
    )
  );
}

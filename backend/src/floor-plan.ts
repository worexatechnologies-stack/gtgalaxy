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
  if ((await prisma.clubTable.count()) === 0) {
    await prisma.clubTable.createMany({ data: ZONE_TABLES, skipDuplicates: true });
  }

  const tables = await prisma.clubTable.findMany({
    select: { id: true, number: true, seats: true },
  });
  for (const table of tables) {
    const chairRows = Array.from({ length: table.seats }, (_, index) => {
      const chairNumber = index + 1;
      const label = `${table.number}-C${chairNumber}`;
      return { id: label, tableId: table.id, chairNumber, label };
    });
    if (chairRows.length) {
      await prisma.tableChair.createMany({ data: chairRows, skipDuplicates: true });
    }
  }
}

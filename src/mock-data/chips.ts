import type { ChipInventoryItem, ChipWorkflowTransaction } from "@/types";

export const INITIAL_CHIP_INVENTORY: ChipInventoryItem[] = [
  {
    denomination: 100,
    label: "₹100 Chip",
    chipColor: "Slate / Navy",
    availableQty: 0,
    issuedQty: 0,
    returnedQty: 0,
  },
  {
    denomination: 500,
    label: "₹500 Chip",
    chipColor: "Emerald / Gold",
    availableQty: 0,
    issuedQty: 0,
    returnedQty: 0,
  },
  {
    denomination: 1000,
    label: "₹1,000 Chip",
    chipColor: "Crimson / Gold",
    availableQty: 0,
    issuedQty: 0,
    returnedQty: 0,
  },
  {
    denomination: 5000,
    label: "₹5,000 Plaque",
    chipColor: "Rose Gold / Espresso",
    availableQty: 0,
    issuedQty: 0,
    returnedQty: 0,
  },
];

export const INITIAL_CHIP_TRANSACTIONS: ChipWorkflowTransaction[] = [];

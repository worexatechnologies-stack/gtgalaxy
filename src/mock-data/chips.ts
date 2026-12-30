import type { ChipInventoryItem, ChipWorkflowTransaction } from "@/types";

export const INITIAL_CHIP_INVENTORY: ChipInventoryItem[] = [
  {
    denomination: 50,
    label: "₹50 Chip",
    chipColor: "Black",
    availableQty: 0,
    issuedQty: 0,
    returnedQty: 0,
  },
  {
    denomination: 100,
    label: "₹100 Chip",
    chipColor: "White",
    availableQty: 0,
    issuedQty: 0,
    returnedQty: 0,
  },
  {
    denomination: 500,
    label: "₹500 Chip",
    chipColor: "Blue",
    availableQty: 0,
    issuedQty: 0,
    returnedQty: 0,
  },
  {
    denomination: 1000,
    label: "₹1,000 Chip",
    chipColor: "Green",
    availableQty: 0,
    issuedQty: 0,
    returnedQty: 0,
  },
  {
    denomination: 5000,
    label: "₹5,000 Chip",
    chipColor: "Pink",
    availableQty: 0,
    issuedQty: 0,
    returnedQty: 0,
  },
  {
    denomination: 25000,
    label: "₹25,000 Big Coin",
    chipColor: "Purple",
    availableQty: 0,
    issuedQty: 0,
    returnedQty: 0,
  },
];

export const INITIAL_CHIP_TRANSACTIONS: ChipWorkflowTransaction[] = [];
